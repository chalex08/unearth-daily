// Request and response types for /api/*. The client only ever sees cleared clues, the current
// clue, and (after the run ends) the full chain. Never pools or future clues (SPEC §4).
import type { RarityBand, RunStatus } from './game';

/** One cleared layer. `answer` is what this player typed; always shown to them (SPEC §4.1). */
export type ChainLink = {
  layer: number;
  clue: string;
  answer: string;
  canonical: string;
  band: RarityBand | null;
  estimated: boolean;
  points: number;
};

/** POST /api/start: starts today's run or resumes it. */
export type RunResponse = {
  puzzleNumber: number;
  date: string;
  status: RunStatus;
  /** 1–10; the layer being dug. 11 once all ten are cleared. */
  layer: number;
  /** The current clue, or null once the run has ended (then call /api/result). */
  clue: string | null;
  chain: ChainLink[];
  lives: number;
  score: number;
  /** True until this player has closed the How to play page (SPEC §6.2). */
  onboarding: boolean;
  /** The current clue's clock end (epoch ms), or null while stopped. Call /api/clock to start it. */
  deadline: number | null;
  /** Server time when this was sent, so the client can show the time left whatever its own clock says. */
  serverNow: number;
};

/** GET /api/feed: the inline feed view for this post's puzzle (SPEC §6.1). */
export type FeedResponse = {
  puzzleNumber: number;
  date: string;
  /** Clue 1, already public in the post title. */
  clue: string;
  /** Runs started on this puzzle. */
  players: number;
  /** A past day's post: new runs are on today's post. */
  closed: boolean;
  /** On a past day's post, where to play today: today's post, else the subreddit. Null on today's post. */
  todayUrl: string | null;
};

/** POST /api/answer. `layer` is the layer the client thinks it is on; a stale one is rejected. */
export type AnswerRequest = { answer: string; layer: number };

/**
 * - `valid`: layer cleared.
 * - `invalid`: a pickaxe broke; `reason` says why.
 * - `ignored`: empty, too long or reused; nothing lost.
 * - `unchecked`: "Couldn't check that, try again"; nothing lost (SPEC §4 failure handling).
 * - `timeout`: received after the deadline plus grace, so not judged; a pickaxe broke and, if the
 *   run goes on, the clue's clock restarted (SPEC §2).
 */
export type AnswerOutcome =
  'valid' | 'invalid' | 'ignored' | 'unchecked' | 'timeout';

export type AnswerResult = {
  outcome: AnswerOutcome;
  valid: boolean;
  /** Normalised input. */
  answer: string;
  reason: string | null;
  canonical: string | null;
  mineral: string | null;
  base: number | null;
  band: RarityBand | null;
  estimated: boolean;
  bonus: number | null;
  /** Share of valid answers at this layer with this canonical, 0–100, one decimal. */
  percent: number | null;
  /** Running total (pickaxe bonus added once the run ends). */
  total: number;
  lives: number;
  /** Next clue while the run goes on, else null. */
  nextClue: string | null;
  ended: boolean;
  /** The current clue's clock end (epoch ms), or null while stopped. Call /api/clock to start it. */
  deadline: number | null;
  /** Server time when this was sent, so the client can show the time left whatever its own clock says. */
  serverNow: number;
};

/** POST /api/clock: call when a clue is on screen and playable, and when the countdown hits 0. */
export type ClockRequest = { layer: number };

/** Idempotent: starts the clock, returns it unchanged, or applies one timeout (SPEC §2). */
export type ClockResponse = {
  /** Null once the run has ended (then call /api/result). */
  deadline: number | null;
  serverNow: number;
  /** This call broke a pickaxe because the clock had run out. */
  timedOut: boolean;
  status: RunStatus;
  layer: number;
  lives: number;
  score: number;
};

/** GET /api/result: only after the run has ended. */
export type ResultResponse = {
  puzzleNumber: number;
  date: string;
  status: Exclude<RunStatus, 'playing'>;
  hero: string;
  total: number;
  rareFinds: number;
  lives: number;
  streak: number;
  share: string;
  /** All ten layers: the clue, plus this player's answer where cleared. */
  chain: {
    layer: number;
    clue: string;
    cleared: ChainLink | null;
    /** This player's answers that broke a pickaxe at this layer; `answer` is '' when time ran out. */
    missed: { answer: string; reason: string }[];
  }[];
  finalAnswer: string;
  /** The player's own username, shown on the comment button (they post as themselves). */
  username: string | null;
  subreddit: string | null;
  /** Link to the post's comments, for when posting as the user isn't possible. */
  postUrl: string | null;
  /** The player has already posted their result as a comment. */
  commented: boolean;
  /** True once, on the first time a finished run is shown (SPEC §6.6). */
  joinPrompt: boolean;
};

/** POST /api/comment, /api/subscribe, /api/flair: an explicit user action each (Devvit rules). */
export type ActionResponse = { ok: true; url?: string; flair?: string };

export type Fossil = {
  /** Pool canonical, or "something else" for answers only the AI accepted (SPEC §4.1). */
  answer: string;
  count: number;
  percent: number;
};

/** GET /api/stats. */
export type StatsResponse = {
  players: number;
  /** Index = mineral (deepest layer cleared): runs that ended there. */
  graveyard: number[];
  /** Index = mineral: players who reached it (index 0 = everyone who started). */
  reached: number[];
  /** Only for layers this player has cleared, index 0 = layer 1. */
  fossils: Fossil[][];
  /** % of the other finished runs today that ended shallower than this one; null until it ends. */
  deeperThan: number | null;
};

/** `todayUrl`: only on POST /api/start's 410 (a past day's post), as in FeedResponse. */
export type ErrorResponse = { error: string; todayUrl?: string };
