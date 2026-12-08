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
  /** The current clue. Null once the run has ended (then call /api/result), and while `waiting` after
   *  layer 1: the next clue is only sent by /api/next (SPEC §2). */
  clue: string | null;
  chain: ChainLink[];
  lives: number;
  score: number;
  /** True until this player has seen the How to play screen (SPEC §6.2). */
  onboarding: boolean;
  /** No clock is running: the player has yet to press Keep digging (always true on a fresh run). */
  waiting: boolean;
  /** Milliseconds left on the running clock; null while waiting or over. */
  msLeft: number | null;
  /** A clock ran out while the player was away: a pickaxe broke and a fresh clock started. */
  timedOut: boolean;
};

/** POST /api/next (Keep digging): releases the current clue and starts its clock (SPEC §2). */
export type NextResponse = {
  layer: number;
  clue: string;
  msLeft: number;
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
};

/** POST /api/answer. `layer` is the layer the client thinks it is on; a stale one is rejected. */
export type AnswerRequest = { answer: string; layer: number };

/**
 * - `valid`: layer cleared.
 * - `invalid`: a pickaxe broke; `reason` says why.
 * - `ignored`: empty, too long or reused; nothing lost. Also the answer to a /api/timeout sent too early.
 * - `unchecked`: "Couldn't check that, try again"; nothing lost (SPEC §4 failure handling).
 * - `timeout`: the clock ran out (or the answer came in after it); a pickaxe broke and a fresh clock started.
 */
export type AnswerOutcome =
  | 'valid'
  | 'invalid'
  | 'ignored'
  | 'unchecked'
  | 'timeout';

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
  /** Milliseconds left on the clock after this answer: null once a layer is cleared (the next clue
   *  waits for Keep digging) or the run is over. */
  msLeft: number | null;
  ended: boolean;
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
    /** This player's answers that broke a pickaxe at this layer. */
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

export type ErrorResponse = { error: string };
