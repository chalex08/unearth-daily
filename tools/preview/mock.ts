// Local-preview stand-in for the Devvit server's /api routes. Uses our own puzzle file and the
// real shared game rules; answer counts are made up (fakeCounts), never Reddit data.
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect } from 'vite';
import {
  ANSWER_MS,
  applyAnswer,
  applyTimeout,
  checkAnswer,
  currentLayer,
  isLate,
  mineral,
  msLeft as clockLeft,
  rarityBand,
  releaseClue,
  runStatus,
  scoreRun,
  shareText,
  startRun,
  type RunState,
  type Verdict,
} from '../../src/shared/game';
import { matchAnswer, normalise, type Puzzle } from '../../src/shared/puzzle';
import { fakeCounts } from '../../src/server/core/fakeCounts';

const DATE = process.env.PREVIEW_PUZZLE ?? '2026-12-05';
// Found by its `date` field, not its file name: the puzzle files get re-dated and re-ordered.
const puzzle: Puzzle = fs
  .readdirSync(path.resolve('content/puzzles'))
  .filter((f) => f.endsWith('.json'))
  .map((f): Puzzle => JSON.parse(fs.readFileSync(path.resolve('content/puzzles', f), 'utf8')))
  .find((p) => p.date === DATE)!;
if (!puzzle) throw new Error(`No puzzle dated ${DATE} in content/puzzles`);
let seed = 28;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let counts = fakeCounts(puzzle, 1240, rand);

/** Force an answer's share of its layer, counting the player's own answer, so a preview run can
 *  show every band. */
export const setShare = (layer: number, canonical: string, pct: number): void => {
  const c = counts.answers[layer - 1]!;
  const others = Object.entries(c)
    .filter(([k]) => k !== canonical)
    .reduce((a, [, n]) => a + n, 0);
  c[canonical] = Math.max(0, Math.round((pct / (100 - pct)) * others) - 1);
};
// Matches the Unearth #28 play-through used for the redesign (all five bands appear).
const seedCounts = () => {
  seed = 28;
  counts = fakeCounts(puzzle, 1240, rand);
  if (DATE === '2026-12-05') {
    for (const [l, c, p] of [
      [1, 'octopus', 14.1], [2, 'penguin', 34], [3, 'lion', 38], [4, 'hippopotamus', 13.1], [5, 'zebra', 36],
      [6, 'african buffalo', 7.2], [7, 'oribi', 3], [8, 'tsessebe', 9], [9, 'sable antelope', 4], [10, 'bontebok', 1.2],
    ] as const) setShare(l, c, p);
  }
};
// Every answer adds to the counts, so reset rebuilds them: each run then sees the same shares.
seedCounts();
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
  new Promise<{ answer?: string }>((r) => {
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
  if (p === 'reset') { run = startRun(puzzle.number); onboarding = true; seedCounts(); return json(res, { ok: true }); }
  if (p === 'feed') return json(res, { puzzleNumber: puzzle.number, date: puzzle.date, clue: puzzle.layers[0]!.clue, players: 1240, closed: false });
  if (p === 'onboarded') { onboarding = false; return json(res, { ok: true }); }
  if (p === 'start') {
    // As the server does: a clock that ran out while away costs one pickaxe; later clues wait for /next.
    const now = Date.now();
    const timedOut = isLate(run, now);
    if (timedOut) run = applyTimeout(run, now);
    const st = runStatus(run); const l = currentLayer(run);
    const waiting = st === 'playing' && run.deadline === undefined;
    const left = clockLeft(run, now);
    return json(res, { puzzleNumber: puzzle.number, date: puzzle.date, status: st, layer: l, clue: st === 'playing' && (!waiting || l === 1) ? puzzle.layers[l - 1]!.clue : null, chain: chainLinks(), lives: run.pickaxes, score: total(), onboarding, waiting, msLeft: left === null ? null : Math.max(0, left), timedOut });
  }
  if (p === 'next') {
    const now = Date.now();
    if (isLate(run, now)) run = applyTimeout(run, now);
    if (runStatus(run) !== 'playing') return json(res, { error: 'This run is over' }, 409);
    run = releaseClue(run, now);
    const l = currentLayer(run);
    return json(res, { layer: l, clue: puzzle.layers[l - 1]!.clue, msLeft: Math.max(0, clockLeft(run, now) ?? 0) });
  }
  if (p === 'timeout') {
    const now = Date.now();
    if (runStatus(run) !== 'playing') return json(res, { error: 'This run is over' }, 409);
    if (run.deadline === undefined) return json(res, { error: 'Press Keep digging first' }, 409);
    const left = Math.max(0, clockLeft(run, now) ?? 0);
    const out = { answer: '', total: total(), lives: run.pickaxes, canonical: null, mineral: null, base: null, band: null, estimated: false, bonus: null, percent: null, valid: false };
    if (left > 0) return json(res, { ...out, outcome: 'ignored', reason: 'early', msLeft: left, ended: false });
    run = applyTimeout(run, now);
    const ended = runStatus(run) !== 'playing';
    return json(res, { ...out, total: total(), lives: run.pickaxes, outcome: 'timeout', reason: 'Out of time', msLeft: ended ? null : ANSWER_MS, ended });
  }
  if (p === 'answer') {
    const body = await read(req);
    const layer = currentLayer(run);
    if (run.deadline === undefined) return json(res, { error: 'Press Keep digging first' }, 409);
    if (isLate(run, Date.now())) {
      run = applyTimeout(run, Date.now());
      const gone = runStatus(run) !== 'playing';
      return json(res, { outcome: 'timeout', valid: false, answer: '', reason: 'Out of time', canonical: null, mineral: null, base: null, band: null, estimated: false, bonus: null, percent: null, total: total(), lives: run.pickaxes, msLeft: gone ? null : ANSWER_MS, ended: gone });
    }
    const pool = puzzle.layers[layer - 1]!.pool;
    const checked = checkAnswer(run, body.answer ?? '', pool);
    const base = { answer: normalise(body.answer ?? ''), total: total(), lives: run.pickaxes, canonical: null, mineral: null, base: null, band: null, estimated: false, bonus: null, percent: null, msLeft: clockLeft(run, Date.now()), ended: false };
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
    const ended = runStatus(run) !== 'playing';
    const v = res2.kind === 'valid' ? res2 : null;
    return json(res, {
      outcome: res2.kind, valid: !!v, answer: checked.answer, reason: res2.kind === 'invalid' ? res2.reason : null,
      canonical: v?.canonical ?? null, mineral: v ? mineral(v.layer).name : null, base: v ? mineral(v.layer).base : null,
      band: v?.band ?? null, estimated: v?.estimated ?? false, bonus: v ? v.points - mineral(v.layer).base : null, percent,
      total: total(), lives: run.pickaxes, msLeft: ended ? null : clockLeft(run, Date.now()), ended,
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
