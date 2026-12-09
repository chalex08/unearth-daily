import { Hono } from 'hono';
import type { Context } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';
import { context, reddit, redis, settings } from '@devvit/web/server';
import type {
  ActionResponse,
  AnswerResult,
  FeedResponse,
  ChainLink,
  ClockResponse,
  ErrorResponse,
  ResultResponse,
  RunResponse,
  StatsResponse,
} from '../../shared/api';
import {
  applyAnswer,
  checkAnswer,
  CLOCK_GRACE_MS,
  currentLayer,
  currentStreak,
  dayKey,
  deadline,
  mineral,
  MINERALS,
  puzzleNumber,
  rarityBand,
  runStatus,
  scoreRun,
  shareText,
  startRun,
  tickClock,
  TIME_RAN_OUT,
  timeOut,
  updateStreak,
} from '../../shared/game';
import type {
  ClearedLayer,
  RunState,
  Streak,
  Verdict,
} from '../../shared/game';
import {
  LAYER_COUNT,
  droppedAt,
  isRuledOut,
  matchAnswer,
  normalise,
} from '../../shared/puzzle';
import type { Commonness, Puzzle } from '../../shared/puzzle';
import { JUDGE_VERSION, judgeFor } from '../core/judge';
import type { JudgeVerdict } from '../core/judge';
import { keys, TTL_SECONDS } from '../core/keys';
import { isId, stickyId } from '../core/post';
import { puzzleFor } from '../core/puzzles';

const LOCK_SECONDS = 15;
const UNCHECKED = 'Couldn’t check that, try again';

export const api = new Hono();

const fail = (c: Context, status: 400 | 401 | 404 | 409 | 410, error: string) =>
  c.json<ErrorResponse>({ error }, status);

/**
 * The puzzle day of this post: the day in its postData (daily posts), else today (older posts).
 * Binding runs to the post is what lets a run going at 00:00 UTC finish on its own puzzle.
 */
function postDay() {
  const day = context.postData?.day;
  return typeof day === 'string' ? day : dayKey(new Date());
}

/** Today's post, for a past day's post to send players on to; the subreddit until it exists. */
async function todayUrl(): Promise<string> {
  const id = await redis.hGet(keys.daily(dayKey(new Date())), 'post');
  if (isId('t3', id)) {
    try {
      return `https://www.reddit.com${(await reddit.getPostById(id)).permalink}`;
    } catch (e) {
      console.error(`today's post lookup failed: ${e}`);
    }
  }
  return `https://www.reddit.com/r/${context.subredditName}`;
}

/** The signed-in user and this post's puzzle, or the error to send. */
function who(c: Context) {
  const userId = context.userId;
  if (!userId) return { error: fail(c, 401, 'Log in to play') };
  const day = postDay();
  const puzzle = puzzleFor(day);
  if (!puzzle) return { error: fail(c, 404, 'No puzzle today') };
  return { userId, day, puzzle };
}

/** Devvit Journeys (SPEC §7) are analytics: log the receipt, never fail or block play. */
async function journey<T extends { receipt: { status: string } }>(
  event: string,
  send: () => Promise<T>
): Promise<T | null> {
  try {
    const r = await send();
    console.log(`journey ${event}: ${r.receipt.status}`);
    return r;
  } catch (e) {
    console.error(`journey ${event} failed: ${e}`);
    return null;
  }
}

async function loadRun(day: string, userId: string): Promise<RunState | null> {
  const json = await redis.hGet(keys.run(day, userId), 'state');
  return json ? JSON.parse(json) : null;
}

async function loadStreak(userId: string): Promise<Streak | null> {
  const { count, lastDay } = await redis.hGetAll(keys.user(userId));
  return count && lastDay ? { count: Number(count), lastDay } : null;
}

const link = (puzzle: Puzzle, c: ClearedLayer): ChainLink => ({
  layer: c.layer,
  clue: puzzle.layers[c.layer - 1]!.clue,
  answer: c.answer,
  canonical: c.canonical,
  band: c.band,
  estimated: c.estimated,
  points: c.points,
});

const score = (run: RunState) =>
  runStatus(run) === 'playing'
    ? run.cleared.reduce((sum, c) => sum + c.points, 0)
    : scoreRun(run).total;

const clueAt = (puzzle: Puzzle, run: RunState) =>
  runStatus(run) === 'playing'
    ? puzzle.layers[currentLayer(run) - 1]!.clue
    : null;

api.post('/start', async (c) => {
  const w = who(c);
  if ('error' in w) return w.error;
  const { userId, day, puzzle } = w;
  const runKey = keys.run(day, userId);
  // A past day's post only resumes or shows a run already made; new runs are for today's puzzle.
  const open = day === dayKey(new Date());
  // hSetNX makes two simultaneous starts create one run and count one player.
  if (
    open &&
    (await redis.hSetNX(
      runKey,
      'state',
      JSON.stringify(startRun(puzzleNumber(day)))
    ))
  ) {
    await redis.expire(runKey, TTL_SECONDS);
    await redis.hIncrBy(keys.reached(day), '0', 1);
    // Run started: only a Play press opens the game, and only a player's first one makes the run.
    const started = await journey('start', () => telemetry.startJourney());
    if (started?.journeyId)
      await redis.hSet(runKey, { journey: started.journeyId });
  }
  const [run, onboarded] = await Promise.all([
    loadRun(day, userId),
    // `howto`, not the old `onboarded` (the two hints): the rules grew, so everyone sees them once.
    redis.hGet(keys.user(userId), 'howto'),
  ]);
  if (!run)
    return open
      ? fail(c, 409, 'Run not found, try again')
      : c.json<ErrorResponse>(
          {
            error: 'This dig has closed. Today’s puzzle has its own post.',
            todayUrl: await todayUrl(),
          },
          410
        );
  return c.json<RunResponse>({
    puzzleNumber: run.puzzleNumber,
    date: day,
    status: runStatus(run),
    layer: currentLayer(run),
    clue: clueAt(puzzle, run),
    chain: run.cleared.map((cl) => link(puzzle, cl)),
    lives: run.pickaxes,
    score: score(run),
    onboarding: !onboarded,
    deadline: deadline(run),
    serverNow: Date.now(),
  });
});

// How to play was read: never open it on its own for this player again (SPEC §6.2).
api.post('/onboarded', async (c) => {
  const userId = context.userId;
  if (!userId) return fail(c, 401, 'Log in to play');
  await redis.hSet(keys.user(userId), { howto: '1' });
  await redis.expire(keys.user(userId), TTL_SECONDS);
  return c.json<ActionResponse>({ ok: true });
});

// The inline feed view (SPEC §6.1). Clue 1 is already public in the post title.
api.get('/feed', async (c) => {
  const day = postDay();
  const puzzle = puzzleFor(day);
  if (!puzzle) return fail(c, 404, 'No puzzle today');
  const players = await redis.hGet(keys.reached(day), '0');
  const closed = day !== dayKey(new Date());
  return c.json<FeedResponse>({
    puzzleNumber: puzzle.number,
    date: day,
    clue: puzzle.layers[0]!.clue,
    players: Number(players ?? 0),
    closed,
    todayUrl: closed ? await todayUrl() : null,
  });
});

api.post('/answer', async (c) => {
  const w = who(c);
  if ('error' in w) return w.error;
  const { userId, day, puzzle } = w;
  const body: unknown = await c.req.json().catch(() => null);
  if (
    typeof body !== 'object' ||
    body === null ||
    !('answer' in body && 'layer' in body) ||
    typeof body.answer !== 'string' ||
    body.answer.length > 200 ||
    !Number.isInteger(body.layer)
  )
    return fail(c, 400, 'Expected { answer, layer }');
  const { answer: raw, layer: asked } = body;
  // Receipt time decides lateness, so a slow AI judgement never times a player out.
  const now = Date.now();

  return locked(c, day, userId, async () => {
    const run = await loadRun(day, userId);
    if (!run) return fail(c, 409, 'Start a run first');
    if (runStatus(run) !== 'playing') return fail(c, 409, 'This run is over');
    const layer = currentLayer(run);
    // A repeated request for a layer already answered is stale: answer it with no change.
    if (asked !== layer) return fail(c, 409, 'That layer is already done');

    const base = {
      answer: normalise(raw),
      total: score(run),
      lives: run.pickaxes,
      deadline: deadline(run),
      serverNow: now,
    };
    // Too late to judge: the clock ran out on this clue (SPEC §2).
    if (base.deadline !== null && now > base.deadline + CLOCK_GRACE_MS) {
      const next = timeOut(run, now);
      await save(day, userId, next, false);
      return c.json<AnswerResult>({
        ...noMove(base, 'timeout', TIME_RAN_OUT),
        total: score(next),
        lives: next.pickaxes,
        nextClue: clueAt(puzzle, next),
        ended: runStatus(next) !== 'playing',
        deadline: deadline(next),
      });
    }

    const pool = puzzle.layers[layer - 1]!.pool;
    const checked = checkAnswer(run, raw, pool);
    if (checked.kind === 'ignored')
      return c.json(noMove(base, 'ignored', checked.reason));
    const { answer } = checked;

    let canonical: string;
    let commonness: Commonness;
    if (checked.match) {
      ({ canonical, commonness } = checked.match);
    } else {
      // Layer 1's pool holds every answer, so this catches aliases of answers already used.
      const earlier = matchAnswer(puzzle.layers[0]!.pool, answer);
      if (earlier && run.used.includes(normalise(earlier.canonical)))
        return c.json(noMove(base, 'ignored', 'reused'));
      // Fits the earlier clues but not this one (or a typo of such an answer): no AI needed.
      if (isRuledOut(puzzle.layers[0]!.pool, pool, answer)) {
        console.log(`answer: layer ${layer} ruled out without the AI`);
        return c.json(
          await settle(day, userId, puzzle, run, {
            valid: false,
            answer,
            reason: 'Fits some clues, not them all',
          })
        );
      }
      const v = await judged(day, layer, puzzle, answer);
      if (!v) return c.json(noMove(base, 'unchecked', UNCHECKED));
      if (!v.valid)
        return c.json(
          await settle(day, userId, puzzle, run, {
            valid: false,
            answer,
            reason: v.reason,
          })
        );
      // The AI may name a pool answer ("mandarin" for "mandarine"): count it as that entry.
      const m = matchAnswer(pool, v.canonical);
      canonical = m?.canonical ?? v.canonical;
      // A pool entry's hand-set label wins; an unlisted answer gets the judge's estimate.
      commonness = m?.commonness ?? v.commonness;
      if (run.used.includes(normalise(canonical)))
        return c.json(noMove(base, 'ignored', 'reused'));
    }

    // Rarity is locked now, counting this answer (SPEC §3.2).
    const [count, total] = await Promise.all([
      redis.zIncrBy(keys.answers(day, layer), canonical, 1),
      redis.hIncrBy(keys.totals(day), String(layer), 1),
      redis.hIncrBy(keys.reached(day), String(layer), 1),
    ]);
    await Promise.all([
      redis.expire(keys.answers(day, layer), TTL_SECONDS),
      redis.expire(keys.totals(day), TTL_SECONDS),
      redis.expire(keys.reached(day), TTL_SECONDS),
    ]);
    const verdict: Verdict = {
      valid: true,
      answer,
      canonical,
      ...rarityBand(count, total, commonness),
    };
    const result = await settle(day, userId, puzzle, run, verdict);
    return c.json<AnswerResult>({
      ...result,
      percent: Math.round((count * 1000) / total) / 10,
    });
  });
});

/** One answer or clock call at a time per user, so a double tap can't spend two pickaxes or count twice. */
async function locked(
  c: Context,
  day: string,
  userId: string,
  fn: () => Promise<Response>
): Promise<Response> {
  const lock = keys.lock(day, userId);
  if ((await redis.incrBy(lock, 1)) !== 1)
    return fail(c, 409, 'Still checking your last answer');
  await redis.expire(lock, LOCK_SECONDS);
  try {
    return await fn();
  } finally {
    await redis.del(lock);
  }
}

// The clue's clock (SPEC §2). The server owns it, so a reload or a second tab never resets it.
api.post('/clock', async (c) => {
  const w = who(c);
  if ('error' in w) return w.error;
  const { userId, day } = w;
  const body: unknown = await c.req.json().catch(() => null);
  if (
    typeof body !== 'object' ||
    body === null ||
    !('layer' in body) ||
    !Number.isInteger(body.layer)
  )
    return fail(c, 400, 'Expected { layer }');
  const asked = body.layer;
  return locked(c, day, userId, async () => {
    const run = await loadRun(day, userId);
    if (!run) return fail(c, 409, 'Start a run first');
    if (runStatus(run) !== 'playing') return fail(c, 409, 'This run is over');
    if (asked !== currentLayer(run))
      return fail(c, 409, 'That layer is already done');
    const now = Date.now();
    const { run: next, timedOut } = tickClock(run, now);
    if (next !== run) await save(day, userId, next, false);
    return c.json<ClockResponse>({
      deadline: deadline(next),
      serverNow: now,
      timedOut,
      status: runStatus(next),
      layer: currentLayer(next),
      lives: next.pickaxes,
      score: score(next),
    });
  });
});

const noMove = (
  base: {
    answer: string;
    total: number;
    lives: number;
    deadline: number | null;
    serverNow: number;
  },
  outcome: 'ignored' | 'unchecked' | 'timeout',
  reason: string
): AnswerResult => ({
  ...base,
  outcome,
  valid: false,
  reason,
  canonical: null,
  mineral: null,
  base: null,
  band: null,
  estimated: false,
  bonus: null,
  percent: null,
  nextClue: null,
  ended: false,
});

/** SPEC §4 steps 5–7: verdict cache, then the judge; every verdict is cached. */
async function judged(
  day: string,
  layer: number,
  puzzle: Puzzle,
  answer: string
): Promise<JudgeVerdict | null> {
  const cacheKey = keys.verdicts(day, layer);
  const cached = await redis.hGet(cacheKey, answer);
  if (cached) {
    const { v, ...verdict } = JSON.parse(cached) as JudgeVerdict & {
      v?: number;
    };
    // A verdict from an older judge (another prompt or schema) is not trusted: ask again (SPEC §4 step 5).
    if (v === JUDGE_VERSION) return verdict;
  }
  const clues = puzzle.layers.slice(0, layer).map((l) => l.clue);
  // The key is only ever the geminiApiKey secret setting (paid tier, SPEC §5.3); no key = no AI.
  const judge = judgeFor(await settings.get<string>('geminiApiKey'));
  const verdict = await judge.judge(clues, answer, droppedAt(puzzle, layer));
  if (verdict) {
    await redis.hSet(cacheKey, {
      [answer]: JSON.stringify({ ...verdict, v: JUDGE_VERSION }),
    });
    await redis.expire(cacheKey, TTL_SECONDS);
  }
  return verdict;
}

/** Applies the verdict and saves the run. */
async function settle(
  day: string,
  userId: string,
  puzzle: Puzzle,
  run: RunState,
  verdict: Verdict
): Promise<AnswerResult> {
  const { run: next, result } = applyAnswer(run, verdict);
  const ended = await save(day, userId, next, result.kind === 'valid');
  const valid = result.kind === 'valid' ? result : null;
  const m = valid ? mineral(valid.layer) : null;
  return {
    outcome: valid ? 'valid' : 'invalid',
    valid: valid !== null,
    answer: verdict.answer,
    reason: result.kind === 'invalid' ? result.reason : null,
    canonical: valid?.canonical ?? null,
    mineral: m?.name ?? null,
    base: m?.base ?? null,
    band: valid?.band ?? null,
    estimated: valid?.estimated ?? false,
    bonus: valid && m ? valid.points - m.base : null,
    percent: null,
    total: score(next),
    lives: next.pickaxes,
    nextClue: clueAt(puzzle, next),
    ended,
    deadline: deadline(next),
    serverNow: Date.now(),
  };
}

/** Saves the run and records its end (Journeys, graveyard, streak). Returns whether it ended. */
async function save(
  day: string,
  userId: string,
  next: RunState,
  cleared: boolean
): Promise<boolean> {
  const runKey = keys.run(day, userId);
  await redis.hSet(runKey, { state: JSON.stringify(next) });
  const status = runStatus(next);
  const ended = status !== 'playing';
  // Journeys: one event per cleared layer and one at the end; none for other inputs.
  const journeyId = await redis.hGet(runKey, 'journey');
  if (journeyId && ended)
    await journey('end', () =>
      telemetry.endJourney({
        journeyId,
        complete: status === 'cleared',
        game: { win: status === 'cleared', score: score(next) },
      })
    );
  else if (journeyId && cleared)
    await journey('progress', () =>
      telemetry.journeyProgress({
        journeyId,
        progress: next.cleared.length / LAYER_COUNT,
        action: 'layer_cleared',
        actionDetails: `layer_${next.cleared.length}`,
      })
    );
  if (ended) {
    await redis.hIncrBy(keys.ends(day), String(next.cleared.length), 1);
    await redis.expire(keys.ends(day), TTL_SECONDS);
    const streak = updateStreak(await loadStreak(userId), day);
    const best = Number((await redis.hGet(keys.user(userId), 'best')) ?? 0);
    await redis.hSet(keys.user(userId), {
      count: String(streak.count),
      lastDay: streak.lastDay,
      best: String(Math.max(best, next.cleared.length)),
    });
    await redis.expire(keys.user(userId), TTL_SECONDS);
  }
  return ended;
}

api.get('/result', async (c) => {
  const w = who(c);
  if ('error' in w) return w.error;
  const { userId, day, puzzle } = w;
  const run = await loadRun(day, userId);
  const status = run ? runStatus(run) : 'playing';
  if (!run || status === 'playing') return fail(c, 409, 'Finish the run first');
  const { total, rareFinds, hero } = scoreRun(run);
  // The join prompt is shown once per player, after their first finished run (SPEC §6.6).
  const userKey = keys.user(userId);
  const joinPrompt = !(await redis.hGet(userKey, 'prompted'));
  if (joinPrompt) {
    await redis.hSet(userKey, { prompted: '1' });
    await redis.expire(userKey, TTL_SECONDS);
  }
  const postId = context.postId;
  return c.json<ResultResponse>({
    puzzleNumber: run.puzzleNumber,
    date: day,
    status,
    hero: hero.name,
    total,
    rareFinds,
    lives: run.pickaxes,
    streak: currentStreak(await loadStreak(userId), day),
    share: shareText(run),
    chain: puzzle.layers.map((l, i) => {
      const cl = run.cleared[i];
      return {
        layer: i + 1,
        clue: l.clue,
        cleared: cl ? link(puzzle, cl) : null,
        missed: (run.misses ?? [])
          .filter((m) => m.layer === i + 1)
          .map(({ answer, reason }) => ({ answer, reason })),
      };
    }),
    finalAnswer: puzzle.layers[LAYER_COUNT - 1]!.pool[0]!.canonical,
    username: (await reddit.getCurrentUsername()) ?? null,
    subreddit: context.subredditName ?? null,
    postUrl: postId
      ? `https://www.reddit.com/comments/${postId.slice(3)}`
      : null,
    commented: (await redis.hGet(keys.run(day, userId), 'commented')) === '1',
    joinPrompt,
  });
});

const SOMETHING_ELSE = 'something else';

api.get('/stats', async (c) => {
  const w = who(c);
  if ('error' in w) return w.error;
  const { userId, day, puzzle } = w;
  const [run, ends, reached] = await Promise.all([
    loadRun(day, userId),
    redis.hGetAll(keys.ends(day)),
    redis.hGetAll(keys.reached(day)),
  ]);
  const minerals = (h: Record<string, string>) =>
    Array.from({ length: LAYER_COUNT + 1 }, (_, l) =>
      Number(h[String(l)] ?? 0)
    );
  const cleared = run?.cleared.length ?? 0;
  // Mid-run, answers valid at the current layer (and so every deeper one) would be free hints.
  const hidden = new Set(
    run && runStatus(run) === 'playing'
      ? puzzle.layers[currentLayer(run) - 1]!.pool.map((a) => a.canonical)
      : []
  );
  const fossils = await Promise.all(
    puzzle.layers.slice(0, cleared).map(async (layer, i) => {
      const counts = await redis.zRange(keys.answers(day, i + 1), 0, -1);
      const pool = new Set(layer.pool.map((a) => a.canonical));
      // Only hand-reviewed pool answers are named to other players (SPEC §4.1).
      const shown = new Map<string, number>();
      for (const { member, score: n } of counts) {
        const name =
          pool.has(member) && !hidden.has(member) ? member : SOMETHING_ELSE;
        shown.set(name, (shown.get(name) ?? 0) + n);
      }
      const total = [...shown.values()].reduce((a, b) => a + b, 0);
      return [...shown]
        .map(([answer, count]) => ({
          answer,
          count,
          percent: Math.round((count * 1000) / total) / 10,
        }))
        .sort((a, b) => b.count - a.count);
    })
  );
  const reachedCounts = minerals(reached);
  const ended = minerals(ends);
  const others = ended.reduce((a, b) => a + b, 0) - 1;
  const finished = run && runStatus(run) !== 'playing';
  const deeperThan =
    finished && others > 0
      ? Math.floor(
          (ended.slice(0, cleared).reduce((a, b) => a + b, 0) * 100) / others
        )
      : null;
  return c.json<StatsResponse>({
    deeperThan,
    players: reachedCounts[0]!,
    graveyard: ended,
    reached: reachedCounts,
    fossils,
  });
});

/** The player's finished run, or the error to send. Every action below needs one. */
async function finished(c: Context) {
  const w = who(c);
  if (w.error) return { error: w.error };
  const run = await loadRun(w.day, w.userId);
  if (!run || runStatus(run) === 'playing')
    return { error: fail(c, 409, 'Finish the run first') };
  return { ...w, run };
}

// The three actions below act as the player, so each runs only from its own button press.
api.post('/comment', async (c) => {
  const f = await finished(c);
  if (f.error) return f.error;
  const postId = context.postId;
  if (!isId('t3', postId))
    return fail(c, 400, 'Open the daily post to comment');
  const runKey = keys.run(f.day, f.userId);
  // Claimed before posting, so two presses (two tabs, two devices) can't post twice.
  if (!(await redis.hSetNX(runKey, 'commented', '1')))
    return fail(c, 409, 'Already posted');
  try {
    const comment = await reddit.submitComment({
      id: await stickyId(postId),
      // Two trailing spaces keep the share text's line breaks in Reddit markdown.
      text: shareText(f.run).replaceAll('\n', '  \n'),
      runAs: 'USER',
    });
    return c.json<ActionResponse>({ ok: true, url: comment.url });
  } catch (e) {
    await redis.hDel(runKey, ['commented']);
    console.error(`comment failed: ${e}`);
    return fail(c, 409, 'Couldn’t post your comment');
  }
});

api.post('/subscribe', async (c) => {
  const f = await finished(c);
  if (f.error) return f.error;
  try {
    await reddit.subscribeToCurrentSubreddit();
    return c.json<ActionResponse>({ ok: true });
  } catch (e) {
    console.error(`subscribe failed: ${e}`);
    return fail(c, 409, 'Couldn’t join the subreddit');
  }
});

api.post('/flair', async (c) => {
  const f = await finished(c);
  if (f.error) return f.error;
  const [username, user] = await Promise.all([
    reddit.getCurrentUsername(),
    redis.hGetAll(keys.user(f.userId)),
  ]);
  const subredditName = context.subredditName;
  if (!username || !subredditName) return fail(c, 400, 'Open the daily post');
  const streak = currentStreak(
    user.count && user.lastDay
      ? { count: Number(user.count), lastDay: user.lastDay }
      : null,
    f.day
  );
  const best = MINERALS[Number(user.best ?? 0)] ?? MINERALS[0]!;
  const text = `🔥 ${streak} · ${best.emoji} ${best.name}`;
  try {
    // Replaces any flair the player has here, which is why it only runs on their say-so.
    await reddit.setUserFlair({ subredditName, username, text });
    return c.json<ActionResponse>({ ok: true, flair: text });
  } catch (e) {
    console.error(`flair failed: ${e}`);
    return fail(c, 409, 'Couldn’t set your flair');
  }
});
