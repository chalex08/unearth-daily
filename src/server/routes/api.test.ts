import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AnswerResult,
  ClockResponse,
  FeedResponse,
  ResultResponse,
  RunResponse,
  StatsResponse,
} from '../../shared/api';
import { BANDS, puzzleNumber } from '../../shared/game';
import { COMMONNESS_LEVELS, LAYER_COUNT } from '../../shared/puzzle';
import { JUDGE_VERSION } from '../core/judge';
import type { Commonness } from '../../shared/puzzle';
import { puzzles } from '../core/puzzles';

// In-memory stand-in for the few Devvit Redis calls the routes use.
const env = vi.hoisted(() => {
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  const strings = new Map<string, number>();
  const hash = (k: string) => hashes.get(k) ?? hashes.set(k, new Map()).get(k)!;
  const zset = (k: string) => zsets.get(k) ?? zsets.set(k, new Map()).get(k)!;
  const redis = {
    hGet: async (k: string, f: string) => hash(k).get(f),
    hGetAll: async (k: string) => Object.fromEntries(hash(k)),
    hSet: async (k: string, v: Record<string, string>) => {
      for (const [f, x] of Object.entries(v)) hash(k).set(f, x);
      return Object.keys(v).length;
    },
    hSetNX: async (k: string, f: string, v: string) => {
      if (hash(k).has(f)) return 0;
      hash(k).set(f, v);
      return 1;
    },
    hIncrBy: async (k: string, f: string, n: number) => {
      const v = Number(hash(k).get(f) ?? 0) + n;
      hash(k).set(f, String(v));
      return v;
    },
    zIncrBy: async (k: string, m: string, n: number) => {
      const v = (zset(k).get(m) ?? 0) + n;
      zset(k).set(m, v);
      return v;
    },
    zRange: async (k: string) =>
      [...zset(k)].map(([member, score]) => ({ member, score })),
    incrBy: async (k: string, n: number) => {
      strings.set(k, (strings.get(k) ?? 0) + n);
      return strings.get(k)!;
    },
    hDel: async (k: string, fs: string[]) => {
      for (const f of fs) hash(k).delete(f);
    },
    expire: async () => {},
    del: async (...ks: string[]) => {
      for (const k of ks) {
        hashes.delete(k);
        zsets.delete(k);
        strings.delete(k);
      }
    },
  };
  const state: {
    userId: string | undefined;
    key: string | undefined;
    postData: { day: string } | undefined;
  } = {
    userId: 't2_alice',
    key: undefined,
    postData: undefined,
  };
  const reset = () => {
    hashes.clear();
    zsets.clear();
    strings.clear();
    state.userId = 't2_alice';
    state.key = undefined;
    state.postData = undefined;
    comments.length = 0;
    posts.length = 0;
    journeys.length = 0;
  };
  const comments: { id: string; text: string; runAs: string }[] = [];
  const posts: { title: string; postData: unknown; stickied: boolean }[] = [];
  const journeys: [string, unknown][] = [];
  const receipt = { receipt: { status: 'JOURNEY_RECEIPT_VALID', message: '' } };
  const telemetry = {
    startJourney: async () => {
      journeys.push(['start', null]);
      return { journeyId: 'j1', ...receipt };
    },
    journeyProgress: async (r: unknown) => {
      journeys.push(['progress', r]);
      return receipt;
    },
    endJourney: async (r: unknown) => {
      journeys.push(['end', r]);
      return receipt;
    },
  };
  const reddit = {
    getCurrentUsername: async () => 'alice',
    submitComment: async (o: { id: string; text: string; runAs: string }) => {
      comments.push(o);
      return {
        id: `t1_c${comments.length}`,
        url: `https://reddit.test/c${comments.length}`,
        distinguish: async () => {},
      };
    },
    getPostById: async (id: string) => ({
      permalink: `/r/UnearthDaily/comments/${id.slice(3)}/unearth/`,
    }),
    subscribeToCurrentSubreddit: vi.fn(async () => {}),
    setUserFlair: vi.fn(async () => {}),
    submitCustomPost: async (o: { title: string; postData: unknown }) => {
      const post = { ...o, stickied: false };
      posts.push(post);
      return {
        id: `t3_p${posts.length}`,
        sticky: async () => {
          post.stickied = true;
        },
      };
    },
  };
  return {
    redis,
    state,
    reset,
    hashes,
    zsets,
    reddit,
    comments,
    posts,
    journeys,
    telemetry,
  };
});

vi.mock('@devvit/web/server', () => ({
  redis: env.redis,
  reddit: env.reddit,
  context: {
    postId: 't3_post',
    subredditName: 'UnearthDaily',
    get userId() {
      return env.state.userId;
    },
    get postData() {
      return env.state.postData;
    },
  },
  settings: { get: async () => env.state.key },
}));

vi.mock('@devvit/analytics/server/reddit', () => ({
  telemetry: env.telemetry,
}));

const { api } = await import('./api');
const { dailyPost } = await import('../core/post');

const json = async <T>(res: Response | Promise<Response>): Promise<T> =>
  (await res).json();

const start = async () =>
  await json<RunResponse>(api.request('/start', { method: 'POST' }));
const submit = (answer: string, layer: number) =>
  api.request('/answer', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answer, layer }),
  });
const answer = async (text: string, layer: number) =>
  await json<AnswerResult>(submit(text, layer));

/** Gemini REST response wrapping the given verdict text. */
const gemini = (text: string) =>
  new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { status: 200 }
  );
const verdict = (
  valid: boolean,
  canonical: string,
  reason = '',
  commonness: Commonness = 'rare'
) =>
  gemini(
    JSON.stringify({
      // One check per clue (extras past the layer are ignored): all fit, or none do.
      checks: Array.from({ length: LAYER_COUNT }, (_, i) => ({
        clue: i + 1,
        why: 'because',
        fits: valid,
      })),
      canonical,
      offensive: false,
      commonness,
      reason,
    })
  );

// The tests play whatever puzzle #34 (content/puzzles/2026-12-11.json) holds, so rewriting that
// puzzle doesn't break them. Pools nest, so a winning path is picked from the deepest layer up.
const P = puzzles.find((p) => p.date === '2026-12-11')!;
const inPool = (layer: number, canonical: string) =>
  P.layers[layer - 1]!.pool.some((a) => a.canonical === canonical);
const LAYER = (n: number) => P.layers[n - 1]!.clue;
const WIN = (() => {
  const path: string[] = [];
  for (let layer = 10; layer >= 1; layer--)
    path[layer - 1] = P.layers[layer - 1]!.pool.find(
      (a) => !path.includes(a.canonical)
    )!.canonical;
  return path;
})();
/** A common answer valid at layer 1 only, with an alias to type (so Rubble while estimated). */
const FIRST = P.layers[0]!.pool.find(
  (a) =>
    a.commonness === 'common' && a.aliases.length > 0 && !inPool(2, a.canonical)
)!;
/** Another layer-1-only answer: it fits clue 1 but is dropped by clue 2. */
const DROPPED = P.layers[0]!.pool.find(
  (a) => a.canonical !== FIRST.canonical && !inPool(2, a.canonical)
)!;
/** A common answer valid at layers 1 and 2: a mid-run fossil of it must read "something else". */
const SHARED = P.layers[0]!.pool.find(
  (a) => a.commonness === 'common' && inPool(2, a.canonical)
)!;

beforeEach(() => {
  env.reset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('puzzles', () => {
  it('numbers every bundled puzzle from the launch day', () => {
    for (const p of puzzles) expect(p.number).toBe(puzzleNumber(p.date));
  });
});

describe('POST /start', () => {
  it('starts a run with only the first clue, then resumes it', async () => {
    const run = await start();
    expect(run).toMatchObject({
      puzzleNumber: 34,
      date: '2026-12-11',
      status: 'playing',
      layer: 1,
      clue: LAYER(1),
      chain: [],
      lives: 3,
      score: 0,
      onboarding: true,
    });
    await answer(FIRST.canonical, 1);
    const again = await start();
    expect(again.layer).toBe(2);
    expect(again.chain.map((c) => c.answer)).toEqual([FIRST.canonical]);
    expect(env.hashes.get('reached:2026-12-11')?.get('0')).toBe('1');
  });

  it('never sends future clues or pools', async () => {
    const body = JSON.stringify(await start());
    expect(body).not.toContain(LAYER(2));
    expect(body).not.toContain(WIN[9]!);
    expect(body).not.toContain(WIN[8]!);
  });

  it('needs a logged-in user and a puzzle for today', async () => {
    env.state.userId = undefined;
    expect((await api.request('/start', { method: 'POST' })).status).toBe(401);
    env.state.userId = 't2_alice';
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    expect((await api.request('/start', { method: 'POST' })).status).toBe(404);
  });
});

describe('POST /answer', () => {
  beforeEach(start);

  it('validates pool answers with no AI and locks rarity', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const r = await answer(`${FIRST.aliases[0]!}!`, 1);
    expect(r).toMatchObject({
      outcome: 'valid',
      valid: true,
      canonical: FIRST.canonical,
      mineral: 'Dirt',
      base: 10,
      band: 'Rubble',
      estimated: true,
      bonus: 0,
      percent: 100,
      total: 10,
      lives: 3,
      nextClue: LAYER(2),
      ended: false,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(env.zsets.get('answers:2026-12-11:1')?.get(FIRST.canonical)).toBe(1);
  });

  it('ignores empty, too-long and reused answers at no cost', async () => {
    await answer(FIRST.canonical, 1);
    for (const text of ['  ', 'x'.repeat(41), FIRST.aliases[0]!]) {
      const r = await answer(text, 2);
      expect(r.outcome).toBe('ignored');
      expect(r.lives).toBe(3);
    }
  });

  it('rejects a stale layer (double submit) and concurrent submits', async () => {
    await answer(FIRST.canonical, 1);
    expect((await submit('fox', 1)).status).toBe(409);
    const [a, b] = await Promise.all([
      submit(P.layers[1]!.pool[0]!.canonical, 2),
      submit(P.layers[1]!.pool[1]!.canonical, 2),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((await start()).chain).toHaveLength(2);
  });

  it('rejects a bad body', async () => {
    const res = await api.request('/answer', {
      method: 'POST',
      body: '{"answer":1}',
    });
    expect(res.status).toBe(400);
  });

  it('with no key, unknown answers are unchecked and cost nothing', async () => {
    const r = await answer('zzz unknown thing', 1);
    expect(r).toMatchObject({
      outcome: 'unchecked',
      reason: 'Couldn’t check that, try again',
      lives: 3,
    });
    expect(env.hashes.get('verdicts:2026-12-11:1')?.size ?? 0).toBe(0);
    expect((await start()).layer).toBe(1);
  });

  it.each([
    ['times out', () => Promise.reject(new DOMException('t', 'TimeoutError'))],
    ['returns HTTP 500', async () => new Response('', { status: 500 })],
    ['returns malformed JSON', async () => gemini('{"valid": "yes"}')],
    [
      'is not approved (fetch denied)',
      () => Promise.reject(new TypeError('denied')),
    ],
  ])(
    'when the AI %s, the answer is unchecked and nothing is cached',
    async (_, impl) => {
      env.state.key = 'test-key';
      vi.stubGlobal('fetch', vi.fn(impl));
      const r = await answer('ripe persimmon slice', 1);
      expect(r).toMatchObject({ outcome: 'unchecked', lives: 3 });
      expect(env.hashes.get('verdicts:2026-12-11:1')?.size ?? 0).toBe(0);
    }
  );

  it('mid-run fossils never name an answer valid at the current layer', async () => {
    env.state.userId = 't2_bob';
    await start();
    await answer(SHARED.canonical, 1); // also valid at layer 2
    env.state.userId = 't2_alice';
    await answer(FIRST.canonical, 1);
    const stats = await json<StatsResponse>(api.request('/stats'));
    expect(stats.fossils[0]).toHaveLength(2);
    expect(stats.fossils[0]).toEqual(
      expect.arrayContaining([
        { answer: 'something else', count: 1, percent: 50 },
        { answer: FIRST.canonical, count: 1, percent: 50 },
      ])
    );
  });

  it('AI-approved answers count, are cached, and show as "something else" to others', async () => {
    env.state.key = 'test-key';
    const fetchSpy = vi.fn(async () => verdict(true, 'orange kazoo'));
    vi.stubGlobal('fetch', fetchSpy);
    const r = await answer('orange kazoo', 1);
    expect(r).toMatchObject({
      outcome: 'valid',
      canonical: 'orange kazoo',
      band: 'Pocket', // the judge's "rare", not a fixed default
      estimated: true,
      bonus: 5,
    });

    env.state.userId = 't2_bob';
    await start();
    await answer('orange  kazoo', 1);
    expect(fetchSpy).toHaveBeenCalledTimes(1); // second time came from the cache
    const stats = await json<StatsResponse>(api.request('/stats'));
    expect(stats.fossils[0]).toEqual([
      { answer: 'something else', count: 2, percent: 100 },
    ]);
    expect(JSON.stringify(stats)).not.toContain('kazoo');
  });

  it.each(COMMONNESS_LEVELS.map((level, i) => [level, BANDS[i]!] as const))(
    'an unlisted answer the judge rates %s earns %s',
    async (level, band) => {
      env.state.key = 'test-key';
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => verdict(true, 'orange kazoo', '', level))
      );
      expect(await answer('orange kazoo', 1)).toMatchObject({
        outcome: 'valid',
        band,
        estimated: true,
      });
    }
  );

  it('a listed answer keeps its hand-set label over the judge', async () => {
    env.state.key = 'test-key';
    const fetchSpy = vi.fn(async () =>
      verdict(true, FIRST.canonical, '', 'rarest')
    );
    vi.stubGlobal('fetch', fetchSpy);
    // The text is not in the pool, but the judge names a pool answer: that entry's label counts.
    const r = await answer('not an alias of anything', 1);
    expect(r).toMatchObject({ outcome: 'valid', canonical: FIRST.canonical });
    expect(r.band).toBe('Rubble'); // FIRST is labelled common in the puzzle
  });

  describe('the verdict cache is tied to the judge that made it', () => {
    const cache = (verdict: object) =>
      env.hashes.set(
        'verdicts:2026-12-11:1',
        new Map([['orange kazoo', JSON.stringify(verdict)]])
      );
    const old = {
      valid: true,
      canonical: 'orange kazoo',
      offensive: false,
      commonness: 'rare',
      reason: '',
    };

    it('ignores a verdict cached by an older judge and asks again', async () => {
      env.state.key = 'test-key';
      cache(old); // e.g. a wrong "valid" the earlier prompt let through
      const fetchSpy = vi.fn(async () =>
        verdict(false, 'orange kazoo', 'Not a fit')
      );
      vi.stubGlobal('fetch', fetchSpy);
      expect(await answer('orange kazoo', 1)).toMatchObject({
        outcome: 'invalid',
        reason: 'Not a fit',
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('replaces the stale entry with one stamped by the current judge, then reuses it', async () => {
      env.state.key = 'test-key';
      cache(old);
      const fetchSpy = vi.fn(async () => verdict(true, 'orange kazoo'));
      vi.stubGlobal('fetch', fetchSpy);
      await answer('orange kazoo', 1);
      const saved = JSON.parse(
        env.hashes.get('verdicts:2026-12-11:1')!.get('orange kazoo')!
      );
      expect(saved.v).toBe(JUDGE_VERSION);

      env.state.userId = 't2_bob';
      await start();
      await answer('orange kazoo', 1);
      expect(fetchSpy).toHaveBeenCalledTimes(1); // the second player came from the cache
    });

    it('trusts a verdict cached by the current judge without asking', async () => {
      env.state.key = 'test-key';
      cache({ ...old, v: JUDGE_VERSION });
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      expect(await answer('orange kazoo', 1)).toMatchObject({ band: 'Pocket' });
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  it('an AI rejection breaks a pickaxe and is cached', async () => {
    env.state.key = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => verdict(false, 'blue whale', 'Whales are blue'))
    );
    const r = await answer('blue whale', 1);
    expect(r).toMatchObject({
      outcome: 'invalid',
      valid: false,
      reason: 'Whales are blue',
      lives: 2,
    });
    expect(env.hashes.get('verdicts:2026-12-11:1')?.has('blue whale')).toBe(
      true
    );
  });

  it('refuses an answer the clue dropped, or a typo of it, without asking the AI', async () => {
    env.state.key = 'test-key';
    const fetchSpy = vi.fn(async () => verdict(true, DROPPED.canonical));
    vi.stubGlobal('fetch', fetchSpy);
    await answer(FIRST.canonical, 1);
    const typo = DROPPED.canonical.replace(/.$/, '') + 'q'; // last letter changed
    for (const [i, text] of [DROPPED.canonical, typo].entries()) {
      const r = await answer(text, 2);
      expect(r).toMatchObject({ outcome: 'invalid', lives: 2 - i });
      expect(r.reason).toBe('Fits some clues, not them all');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('tells the judge what the last clue ruled out', async () => {
    env.state.key = 'test-key';
    const fetchSpy = vi.fn(async (_url: string, _init: RequestInit) =>
      verdict(false, 'x', 'no')
    );
    vi.stubGlobal('fetch', fetchSpy);
    await answer(FIRST.canonical, 1);
    await answer('orange lego', 2);
    const sent = String(fetchSpy.mock.calls[0]![1].body);
    expect(sent).toContain('RULED OUT');
    expect(sent).toContain(DROPPED.canonical);
  });

  it('sends the judge only the clues so far and the normalised answer', async () => {
    env.state.key = 'test-key';
    const fetchSpy = vi.fn(async (_url: string, _init: RequestInit) =>
      verdict(false, 'x', 'no')
    );
    vi.stubGlobal('fetch', fetchSpy);
    await answer(FIRST.canonical, 1);
    await answer('Orange  Lego!', 2);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toContain('generativelanguage.googleapis.com');
    expect(new Headers(init.headers).get('x-goog-api-key')).toBe('test-key');
    const sent = String(init.body);
    expect(sent).toContain('\\"orange lego\\"');
    expect(sent).toContain(LAYER(2));
    expect(sent).not.toContain(LAYER(3));
    expect(sent).not.toContain('alice');
    expect(sent).not.toContain(`\\"${FIRST.canonical}\\"`);
  });
});

describe('a full run', () => {
  it('reaches Uranium, then reveals the result and stats', async () => {
    await start();
    expect((await api.request('/result')).status).toBe(409);
    for (const [i, text] of WIN.entries()) {
      const stats = await json<StatsResponse>(api.request('/stats'));
      expect(stats.fossils).toHaveLength(i);
      await answer(text, i + 1);
    }
    const res = await json<ResultResponse>(api.request('/result'));
    expect(res).toMatchObject({
      status: 'cleared',
      hero: 'Uranium',
      lives: 3,
      streak: 1,
      finalAnswer: WIN[9],
    });
    expect(res.chain).toHaveLength(10);
    expect(res.chain.every((c) => c.cleared)).toBe(true);
    // 935 base for layers 1–9 + estimated bonuses + 500 + 150 pickaxe bonus
    expect(res.total).toBe(
      res.chain.reduce((s, c) => s + c.cleared!.points, 0) + 150
    );
    const stats = await json<StatsResponse>(api.request('/stats'));
    expect(stats).toMatchObject({ players: 1 });
    expect(stats.graveyard[10]).toBe(1);
    expect(stats.reached[10]).toBe(1);
    expect((await submit('anything', 11)).status).toBe(409);
  });

  it('caves in after three wrong answers', async () => {
    env.state.key = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => verdict(false, 'x', 'Nope'))
    );
    await start();
    let r: AnswerResult | undefined;
    for (const text of ['blue whale', 'green pea', 'red brick'])
      r = await answer(text, 1);
    expect(r).toMatchObject({
      outcome: 'invalid',
      lives: 0,
      ended: true,
      nextClue: null,
      total: 0,
    });
    const res = await json<ResultResponse>(api.request('/result'));
    expect(res).toMatchObject({
      status: 'caved-in',
      hero: 'Surface',
      total: 0,
    });
    expect(res.chain[0]).toMatchObject({
      clue: LAYER(1),
      cleared: null,
    });
  });
});

describe('POST /clock', () => {
  const NOON = Date.parse('2026-12-11T12:00:00Z');
  const tick = (layer = 1) =>
    api.request('/clock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ layer }),
    });
  const clock = async (layer = 1) => await json<ClockResponse>(tick(layer));
  const at = (ms: number) => vi.setSystemTime(new Date(NOON + ms));
  const wrongJudge = () => {
    env.state.key = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => verdict(false, 'x', 'Nope'))
    );
  };
  beforeEach(start);

  it('starts once; a repeat or a reload never resets or extends it', async () => {
    expect((await start()).deadline).toBeNull();
    expect(await clock()).toEqual({
      deadline: NOON + 30_000,
      serverNow: NOON,
      timedOut: false,
      status: 'playing',
      layer: 1,
      lives: 3,
      score: 0,
    });
    at(20_000);
    expect(await clock()).toMatchObject({
      deadline: NOON + 30_000,
      serverNow: NOON + 20_000,
      lives: 3,
    });
    expect(await start()).toMatchObject({
      deadline: NOON + 30_000,
      serverNow: NOON + 20_000,
    });
  });

  it('expiry breaks exactly one pickaxe however late, and restarts the clock', async () => {
    await clock();
    at(3_600_000);
    expect(await clock()).toMatchObject({
      timedOut: true,
      lives: 2,
      layer: 1,
      deadline: NOON + 3_630_000,
    });
    expect(await clock()).toMatchObject({ timedOut: false, lives: 2 });
    expect(env.journeys.map(([e]) => e)).toEqual(['start']);
  });

  it('a timeout on the last pickaxe caves in, shown as time ran out', async () => {
    await clock();
    for (let i = 1; i <= 3; i++) {
      at(i * 30_000);
      await clock();
    }
    expect(await start()).toMatchObject({
      status: 'caved-in',
      lives: 0,
      deadline: null,
    });
    expect((await tick()).status).toBe(409);
    const res = await json<ResultResponse>(api.request('/result'));
    expect(res).toMatchObject({ status: 'caved-in', total: 0 });
    expect(res.share).toContain('💥💥💥');
    expect(res.chain[0]!.missed).toEqual(
      Array(3).fill({ answer: '', reason: 'Time ran out' })
    );
    expect(env.hashes.get('ends:2026-12-11')?.get('0')).toBe('1');
  });

  it('judges an answer inside the grace, and a correct one stops the clock', async () => {
    await clock();
    at(31_500);
    expect(await answer(FIRST.canonical, 1)).toMatchObject({
      outcome: 'valid',
      deadline: null,
    });
    at(40_000);
    expect((await start()).deadline).toBeNull();
    expect((await clock(2)).deadline).toBe(NOON + 70_000);
  });

  it('an answer after the grace is a timeout and is not judged', async () => {
    wrongJudge();
    await clock();
    at(31_501);
    expect(await answer(FIRST.canonical, 1)).toMatchObject({
      outcome: 'timeout',
      valid: false,
      lives: 2,
      ended: false,
      nextClue: LAYER(1),
      deadline: NOON + 61_501,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(env.zsets.get('answers:2026-12-11:1')).toBeUndefined();
    expect((await start()).layer).toBe(1);
  });

  it('a wrong answer keeps the deadline; neutral results change nothing', async () => {
    await clock();
    at(10_000);
    for (const text of ['  ', 'x'.repeat(41), 'unknown thing'])
      expect(await answer(text, 1)).toMatchObject({
        lives: 3,
        deadline: NOON + 30_000,
      }); // empty, too long, unchecked (no key)
    wrongJudge();
    expect(await answer('blue whale', 1)).toMatchObject({
      outcome: 'invalid',
      lives: 2,
      deadline: NOON + 30_000,
    });
    expect(await answer('blue whale', 1)).toMatchObject({
      outcome: 'ignored',
      lives: 2,
      deadline: NOON + 30_000,
    });
    expect((await start()).deadline).toBe(NOON + 30_000);
  });

  it('shares the submit lock, and rejects a stale layer or a bad body', async () => {
    const [a, b] = await Promise.all([tick(), submit(FIRST.canonical, 1)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    await answer(FIRST.canonical, 1);
    expect((await tick(1)).status).toBe(409);
    const bad = await api.request('/clock', { method: 'POST', body: '{}' });
    expect(bad.status).toBe(400);
  });
});

describe('rarity at every layer', () => {
  // Fresh run to `layer`, with every earlier layer answered from other pool entries.
  const pathTo = (layer: number, avoid: string) => {
    const used = new Set([avoid]);
    const path: string[] = [];
    for (let l = layer - 1; l >= 1; l--) {
      const pick = P.layers[l - 1]!.pool.find((a) => !used.has(a.canonical))!;
      used.add(pick.canonical);
      path[l - 1] = pick.canonical;
    }
    return path;
  };

  it('can strike every one of the five rarities at every one of the ten layers', async () => {
    for (let layer = 1; layer <= LAYER_COUNT; layer++) {
      for (const [i, level] of COMMONNESS_LEVELS.entries()) {
        const target = P.layers[layer - 1]!.pool.find(
          (a) => a.commonness === level
        );
        expect(target, `layer ${layer} needs a ${level} answer`).toBeDefined();
        env.reset();
        await start();
        for (const [j, text] of pathTo(layer, target!.canonical).entries())
          await answer(text, j + 1);
        const r = await answer(target!.canonical, layer);
        expect(r, `layer ${layer}, ${level}`).toMatchObject({
          outcome: 'valid',
          band: BANDS[i],
          estimated: true,
        });
      }
    }
  });
});

describe('end screen and community', () => {
  const finish = async () => {
    env.state.key = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => verdict(false, 'x', 'Nope'))
    );
    await start();
    for (const text of ['blue whale', 'green pea', 'red brick'])
      await answer(text, 1);
  };
  const post = (path: string) => api.request(path, { method: 'POST' });

  it('lists the failed attempts per layer', async () => {
    await finish();
    const res = await json<ResultResponse>(api.request('/result'));
    expect(res.chain[0]!.missed).toEqual([
      { answer: 'blue whale', reason: 'Nope' },
      { answer: 'green pea', reason: 'Nope' },
      { answer: 'red brick', reason: 'Nope' },
    ]);
    expect(res.chain[1]!.missed).toEqual([]);
  });

  it('shows the join prompt once', async () => {
    await finish();
    const first = await json<ResultResponse>(api.request('/result'));
    const again = await json<ResultResponse>(api.request('/result'));
    expect([first.joinPrompt, again.joinPrompt]).toEqual([true, false]);
  });

  it('says how many other players this run out-dug', async () => {
    // Two earlier runs ended at Dirt and Uranium; alice ends at Surface (0), so she beat nobody.
    env.hashes.set(
      'ends:2026-12-11',
      new Map([
        ['1', '1'],
        ['10', '1'],
      ])
    );
    await finish();
    let stats = await json<StatsResponse>(api.request('/stats'));
    expect(stats.deeperThan).toBe(0);
    // Bob's Dirt run joins Surface, Dirt and Uranium: only the Surface run is shallower, 1 of 3 others.
    env.hashes.set(
      'ends:2026-12-11',
      new Map([
        ['0', '1'],
        ['1', '1'],
        ['10', '1'],
      ])
    );
    env.state.userId = 't2_bob';
    await start();
    await answer(FIRST.canonical, 1);
    for (const text of ['x1', 'x2', 'x3']) await answer(text, 2);
    stats = await json<StatsResponse>(api.request('/stats'));
    expect(stats.deeperThan).toBe(33);
  });

  it('has no percentile while the run goes on', async () => {
    await start();
    expect(
      (await json<StatsResponse>(api.request('/stats'))).deeperThan
    ).toBeNull();
  });

  it('comments as the user under a sticky, once', async () => {
    await finish();
    expect((await post('/comment')).status).toBe(200);
    expect(env.comments.map((c) => [c.id, c.runAs])).toEqual([
      ['t3_post', 'APP'],
      ['t1_c1', 'USER'],
    ]);
    expect(env.comments[1]!.text).toContain('Unearth #34');
    expect((await post('/comment')).status).toBe(409);
    expect((await json<ResultResponse>(api.request('/result'))).commented).toBe(
      true
    );
  });

  it('posts one comment when pressed twice at once', async () => {
    await finish();
    const codes = await Promise.all([post('/comment'), post('/comment')]);
    expect(codes.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(env.comments.filter((c) => c.runAs === 'USER')).toHaveLength(1);
  });

  it('refuses the actions until the run has ended', async () => {
    await start();
    for (const path of ['/comment', '/subscribe', '/flair'])
      expect((await post(path)).status).toBe(409);
    expect(env.comments).toHaveLength(0);
  });

  it('subscribes and sets streak flair on request', async () => {
    await finish();
    expect((await post('/subscribe')).status).toBe(200);
    expect(env.reddit.subscribeToCurrentSubreddit).toHaveBeenCalled();
    const res = await json<{ flair: string }>(post('/flair'));
    expect(res.flair).toBe('🔥 1 · 🌱 Surface');
    expect(env.reddit.setUserFlair).toHaveBeenCalledWith({
      subredditName: 'UnearthDaily',
      username: 'alice',
      text: '🔥 1 · 🌱 Surface',
    });
  });
});

describe('daily post', () => {
  it('makes one post per UTC day, titled with clue 1, pinned, with its day in postData', async () => {
    const first = await dailyPost(new Date('2026-12-11T00:00:05Z'));
    const again = await dailyPost(new Date('2026-12-11T23:59:00Z'));
    expect(first).toEqual({ id: 't3_p1', created: true });
    expect(again).toEqual({ id: 't3_p1', created: false });
    expect(env.posts).toEqual([
      {
        title: `Unearth #34 — ${LAYER(1)}`,
        postData: { day: '2026-12-11' },
        stickied: true,
      },
    ]);
    // The sticky comment that shared results reply to is made with the post.
    expect(env.comments).toMatchObject([{ id: 't3_p1', runAs: 'APP' }]);
    expect((await dailyPost(new Date('2026-12-12T00:00:01Z'))).created).toBe(
      true
    );
  });

  it('refuses a day with no puzzle, and frees the day if posting fails', async () => {
    await expect(dailyPost(new Date('2030-01-01T00:00:00Z'))).rejects.toThrow(
      'No puzzle'
    );
    const submit = env.reddit.submitCustomPost;
    env.reddit.submitCustomPost = async () => {
      throw new Error('down');
    };
    await expect(dailyPost(new Date('2026-12-11T00:00:00Z'))).rejects.toThrow(
      'down'
    );
    env.reddit.submitCustomPost = submit;
    expect((await dailyPost(new Date('2026-12-11T00:01:00Z'))).created).toBe(
      true
    );
  });
});

describe('UTC midnight', () => {
  it('a run going at 00:00 finishes on its own post and puzzle', async () => {
    env.state.postData = { day: '2026-12-11' };
    vi.setSystemTime(new Date('2026-12-11T23:59:30Z'));
    await start();
    await answer(FIRST.canonical, 1);
    vi.setSystemTime(new Date('2026-12-12T00:00:30Z'));
    expect(await start()).toMatchObject({ puzzleNumber: 34, layer: 2 });
    for (const [i, a] of WIN.entries()) if (i > 0) await answer(a, i + 1);
    const result = await json<ResultResponse>(api.request('/result'));
    expect(result).toMatchObject({ status: 'cleared', puzzleNumber: 34 });
    expect(env.hashes.get('ends:2026-12-11')?.get('10')).toBe('1');
  });

  it("a past day's post makes no new runs", async () => {
    env.state.postData = { day: '2026-12-11' };
    vi.setSystemTime(new Date('2026-12-12T08:00:00Z'));
    expect((await api.request('/start', { method: 'POST' })).status).toBe(410);
    expect(env.hashes.get('reached:2026-12-11')).toBeUndefined();
    const feed = await json<FeedResponse>(api.request('/feed'));
    expect(feed).toMatchObject({ puzzleNumber: 34, closed: true });
  });

  it("a past day's post links to today's post, or the subreddit until it exists", async () => {
    env.state.postData = { day: '2026-12-11' };
    vi.setSystemTime(new Date('2026-12-12T08:00:00Z'));
    const sub = 'https://www.reddit.com/r/UnearthDaily';
    const links = async () => [
      (await json<FeedResponse>(api.request('/feed'))).todayUrl,
      (await json<{ todayUrl: string }>(api.request('/start', { method: 'POST' })))
        .todayUrl,
    ];
    expect(await links()).toEqual([sub, sub]);
    env.hashes.set('daily:2026-12-12', new Map([['post', 'creating']]));
    expect(await links()).toEqual([sub, sub]);
    env.hashes.set('daily:2026-12-12', new Map([['post', 't3_today']]));
    const today = `${sub}/comments/today/unearth/`;
    expect(await links()).toEqual([today, today]);
  });
});

describe('feed and onboarding', () => {
  it('the feed shows number, date, clue 1 and players, and no later clue', async () => {
    await start();
    const body = await (await api.request('/feed')).text();
    expect(JSON.parse(body)).toEqual({
      puzzleNumber: 34,
      date: '2026-12-11',
      clue: LAYER(1),
      players: 1,
      closed: false,
      todayUrl: null,
    });
    expect(body).not.toContain(LAYER(2));
  });

  it('shows the hints until they are dismissed, then never again', async () => {
    expect((await start()).onboarding).toBe(true);
    await api.request('/onboarded', { method: 'POST' });
    expect((await start()).onboarding).toBe(false);
  });

  it('shows How to play once to a player who dismissed the old hints', async () => {
    env.hashes.set('user:t2_alice', new Map([['onboarded', '1']])); // the old two hints
    expect((await start()).onboarding).toBe(true);
    await api.request('/onboarded', { method: 'POST' });
    expect((await start()).onboarding).toBe(false);
  });
});

describe('Journeys', () => {
  it('starts once, progresses per cleared layer, ends on cave-in; nothing for other inputs', async () => {
    env.state.key = 'k';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => verdict(false, 'x', 'nope'))
    );
    await start();
    await start(); // a resume is not a new journey
    await answer(FIRST.canonical, 1);
    await answer('', 2); // ignored input
    for (const w of ['zzone', 'zztwo', 'zzthree']) await answer(w, 2);
    expect(env.journeys).toEqual([
      ['start', null],
      [
        'progress',
        {
          journeyId: 'j1',
          progress: 0.1,
          action: 'layer_cleared',
          actionDetails: 'layer_1',
        },
      ],
      [
        'end',
        { journeyId: 'j1', complete: false, game: { win: false, score: 10 } },
      ],
    ]);
  });

  it('a failing Journeys call never breaks play', async () => {
    const startJourney = env.telemetry.startJourney;
    env.telemetry.startJourney = async () => {
      throw new Error('not allowlisted');
    };
    expect((await start()).status).toBe('playing');
    expect((await answer(FIRST.canonical, 1)).outcome).toBe('valid');
    env.telemetry.startJourney = startJourney;
  });
});
