// Local-preview stand-in for the Devvit server's /api routes. Uses our own puzzle file and the
// real shared game rules; answer counts are made up (fakeCounts), never Reddit data.
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect } from 'vite';
import {
  applyAnswer,
  checkAnswer,
  CLOCK_GRACE_MS,
  CLOCK_MS,
  currentLayer,
  deadline,
  mineral,
  rarityBand,
  runStatus,
  scoreRun,
  shareText,
  startRun,
  tickClock,
  timeOut,
  TIME_RAN_OUT,
  type RunState,
  type Verdict,
} from '../../src/shared/game';
import { matchAnswer, normalise, type Puzzle } from '../../src/shared/puzzle';
import { fakeCounts } from '../../src/server/core/fakeCounts';

const DATE = process.env.PREVIEW_PUZZLE ?? '2026-12-17';
const puzzle: Puzzle = JSON.parse(
  fs.readFileSync(path.resolve('content/puzzles', `${DATE}.json`), 'utf8')
);
let seed = 28;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const counts = fakeCounts(puzzle, 1240, rand);

/** Force an answer's share of its layer, counting the player's own answer, so a preview run can
 *  show every band. */
export const setShare = (layer: number, canonical: string, pct: number): void => {
  const c = counts.answers[layer - 1]!;
  const others = Object.entries(c)
    .filter(([k]) => k !== canonical)
    .reduce((a, [, n]) => a + n, 0);
  c[canonical] = Math.max(0, Math.round((pct / (100 - pct)) * others) - 1);
};
// Matches the animal puzzle's play-through used for the redesign (all five bands appear).
if (DATE === '2026-12-17') {
  for (const [l, c, p] of [
    [1, 'octopus', 14.1], [2, 'penguin', 34], [3, 'lion', 38], [4, 'hippopotamus', 13.1], [5, 'zebra', 36],
    [6, 'african buffalo', 7.2], [7, 'oribi', 3], [8, 'tsessebe', 9], [9, 'sable antelope', 4], [10, 'bontebok', 1.2],
  ] as const) setShare(l, c, p);
}
// Stand-in wording for the AI judge, which preview does not call.
const WRONG: Record<string, string> = {
  hyena: 'Hyenas hunt, they don’t graze',
  giraffe: 'Those are ossicones, not horns',
};
const NEUTRAL = new Set(['unchecked']); // type "unchecked" to see the judge-unavailable state

let run: RunState = startRun(puzzle.number);
let onboarding = true;

const json = (res: ServerResponse, body: unknown, status = 200) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};
const read = (req: IncomingMessage) =>
  new Promise<{ answer?: string; secs?: number; layer?: number; canonical?: string; pct?: number | null }>((r) => {
    let s = '';
    req.on('data', (c: Buffer) => (s += c));
    req.on('end', () => {
      try { r(JSON.parse(s || '{}')); } catch { r({}); }
    });
  });
const chainLinks = () =>
  run.cleared.map((c) => ({ layer: c.layer, clue: puzzle.layers[c.layer - 1]!.clue, answer: c.answer, canonical: c.canonical, band: c.band, estimated: c.estimated, points: c.points }));
const total = () => (runStatus(run) === 'playing' ? run.cleared.reduce((s, c) => s + c.points, 0) : scoreRun(run).total);

export const mock: Connect.NextHandleFunction = async (req, res, next) => {
  const url: string = req.url ?? '';
  if (!url.startsWith('/api/')) return next();
  const p = url.slice(5).split('?')[0];
  if (p === 'reset') { run = startRun(puzzle.number); onboarding = true; return json(res, { ok: true }); }
  // Preview only: a page opened with ?closed is a past day's post (?closed=played: one you dug).
  const closed = new URL(req.headers.referer ?? 'http://x/').searchParams.get('closed');
  const todayUrl = closed === null ? null : 'https://www.reddit.com/r/UnearthDaily/comments/today/';
  if (p === 'feed') return json(res, { puzzleNumber: puzzle.number, date: puzzle.date, clue: puzzle.layers[0]!.clue, players: 1240, closed: closed !== null, todayUrl });
  if (p === 'start' && todayUrl && closed !== 'played') return json(res, { error: 'This dig has closed. Today’s puzzle has its own post.', todayUrl }, 410);
  // Preview only: POST /api/clock-at { secs } sets the running clock to that many seconds left.
  if (p === 'clock-at') {
    const body: { secs?: number } = await read(req);
    run = { ...run, clockStart: Date.now() - CLOCK_MS + (body.secs ?? 30) * 1000 };
    return json(res, { ok: true });
  }
  // Preview only: POST /api/share-at { layer, canonical, pct } forces an answer's share (so any band
  // shows at any layer); pct null empties the layer's counts, so its next answer is estimated.
  if (p === 'share-at') {
    const body: { layer?: number; canonical?: string; pct?: number | null } = await read(req);
    const layer = body.layer ?? 1;
    if (body.pct === null || body.pct === undefined) counts.answers[layer - 1] = {};
    else {
      // Deep layers have few fake diggers; keep them past the cold start so the forced band shows.
      const c = counts.answers[layer - 1]!;
      const others = Object.entries(c).filter(([k]) => k !== body.canonical).reduce((a, [, n]) => a + n, 0);
      if (others < 200) c['something else'] = (c['something else'] ?? 0) + 200 - others;
      setShare(layer, body.canonical ?? '', body.pct);
    }
    return json(res, { ok: true });
  }
  if (p === 'onboarded') { onboarding = false; return json(res, { ok: true }); }
  if (p === 'start') {
    const st = runStatus(run); const l = currentLayer(run);
    return json(res, { puzzleNumber: puzzle.number, date: puzzle.date, status: st, layer: l, clue: st === 'playing' ? puzzle.layers[l - 1]!.clue : null, chain: chainLinks(), lives: run.pickaxes, score: total(), onboarding, deadline: deadline(run), serverNow: Date.now() });
  }
  if (p === 'clock') {
    if (runStatus(run) !== 'playing') return json(res, { error: 'This run is over' }, 409);
    const now = Date.now(); const t = tickClock(run, now); run = t.run;
    return json(res, { deadline: deadline(run), serverNow: now, timedOut: t.timedOut, status: runStatus(run), layer: currentLayer(run), lives: run.pickaxes, score: total() });
  }
  if (p === 'answer') {
    const body = await read(req);
    const now = Date.now(); const end = deadline(run);
    const layer = currentLayer(run);
    const pool = puzzle.layers[layer - 1]!.pool;
    const checked = checkAnswer(run, body.answer ?? '', pool);
    const base = { answer: normalise(body.answer ?? ''), total: total(), lives: run.pickaxes, canonical: null, mineral: null, base: null, band: null, estimated: false, bonus: null, percent: null, nextClue: null, ended: false, deadline: end, serverNow: now };
    if (end !== null && now > end + CLOCK_GRACE_MS) {
      run = timeOut(run, now); const over = runStatus(run) !== 'playing';
      return json(res, { ...base, outcome: 'timeout', valid: false, reason: TIME_RAN_OUT, total: total(), lives: run.pickaxes, nextClue: over ? null : puzzle.layers[layer - 1]!.clue, ended: over, deadline: deadline(run) });
    }
    if (checked.kind === 'ignored') return json(res, { ...base, outcome: 'ignored', valid: false, reason: checked.reason });
    if (NEUTRAL.has(checked.answer)) return json(res, { ...base, outcome: 'unchecked', valid: false, reason: 'Couldn’t check that, try again' });
    let verdict: Verdict; let percent: number | null = null;
    if (checked.match) {
      const m = checked.match; const c = counts.answers[layer - 1]!;
      c[m.canonical] = (c[m.canonical] ?? 0) + 1;
      const t = Object.values(c).reduce((a, b) => a + b, 0);
      verdict = { valid: true, answer: checked.answer, canonical: m.canonical, ...rarityBand(c[m.canonical]!, t, m.commonness) };
      percent = Math.round((c[m.canonical]! * 1000) / t) / 10;
    } else {
      const reason = WRONG[checked.answer] ?? (matchAnswer(puzzle.layers[0]!.pool, checked.answer) ? 'Doesn’t fit every clue' : 'Not one we can dig');
      verdict = { valid: false, answer: checked.answer, reason };
    }
    const r = applyAnswer(run, verdict); run = r.run; const res2 = r.result;
    const ended = runStatus(run) !== 'playing'; const nl = currentLayer(run);
    const v = res2.kind === 'valid' ? res2 : null;
    return json(res, {
      outcome: res2.kind, valid: !!v, answer: checked.answer, reason: res2.kind === 'invalid' ? res2.reason : null,
      canonical: v?.canonical ?? null, mineral: v ? mineral(v.layer).name : null, base: v ? mineral(v.layer).base : null,
      band: v?.band ?? null, estimated: v?.estimated ?? false, bonus: v ? v.points - mineral(v.layer).base : null, percent,
      total: total(), lives: run.pickaxes, nextClue: ended ? null : puzzle.layers[nl - 1]!.clue, ended,
      deadline: deadline(run), serverNow: Date.now(),
    });
  }
  if (p === 'stats') {
    const cleared = run.cleared.length; const playing = runStatus(run) === 'playing';
    const hidden = new Set(playing ? puzzle.layers[currentLayer(run) - 1]!.pool.map((a) => a.canonical) : []);
    const fossils = counts.answers.slice(0, cleared).map((c) => {
      const m = new Map<string, number>();
      for (const [k, n] of Object.entries(c)) { const name = hidden.has(k) ? 'something else' : k; m.set(name, (m.get(name) ?? 0) + n); }
      const t = [...m.values()].reduce((a, b) => a + b, 0);
      return [...m].map(([answer, count]) => ({ answer, count, percent: Math.round((count * 1000) / t) / 10 })).sort((a, b) => b.count - a.count);
    });
    const reached = counts.ends.map((_, l) => counts.ends.slice(l).reduce((a, b) => a + b, 0));
    return json(res, { players: 1240, graveyard: counts.ends, reached, fossils, deeperThan: playing ? null : Math.floor((counts.ends.slice(0, cleared).reduce((a, b) => a + b, 0) * 100) / 1239) });
  }
  if (p === 'result') {
    const s = scoreRun(run);
    return json(res, {
      puzzleNumber: puzzle.number, date: puzzle.date, status: runStatus(run), hero: s.hero.name, total: s.total, rareFinds: s.rareFinds, lives: run.pickaxes, streak: 4, share: shareText(run),
      chain: puzzle.layers.map((l, i) => {
        const c = run.cleared.find((x) => x.layer === i + 1);
        return { layer: i + 1, clue: l.clue, cleared: c ? { layer: c.layer, clue: l.clue, answer: c.answer, canonical: c.canonical, band: c.band, estimated: c.estimated, points: c.points } : null, missed: (run.misses ?? []).filter((m) => m.layer === i + 1).map(({ answer, reason }) => ({ answer, reason })) };
      }),
      finalAnswer: puzzle.layers[9]!.pool.at(-1)?.canonical ?? '', username: 'preview_digger', subreddit: 'UnearthDaily', postUrl: 'https://www.reddit.com/r/UnearthDaily/', commented: false, joinPrompt: true,
    });
  }
  return json(res, { ok: true });
};
