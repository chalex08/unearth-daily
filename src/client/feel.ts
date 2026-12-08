// Timings (ms) for the moment-to-moment feel, from the motion timing panel
// (docs/redesign/figma/frames/motion/00-timing-panel.png). The table in docs/DESIGN.md §13 is written
// from this file. Only transform and opacity animate; reduced motion keeps every timing but fades in place.
import type { RarityBand } from '../shared/game';

/** Layer 10 has no band (SPEC §3.2) but gets the Mother Lode treatment. */
export type Look = RarityBand;

/** A strike, in ms from the server's answer. Rarer bands linger longer; then the camera descends. */
export const STRIKE = {
  /** 0–110ms the pickaxe swings in and the lamp flares; at 110 it hits. Sound, shake, chips and haptics fire here. */
  impact: 110,
  shake: 140,
  /** 10 chips on Rubble, 30 on Mother Lode. */
  chips: [10, 30],
  /** The answer is engraved into the plate, and dust falls, for this long from the impact (110–290ms). */
  chisel: 180,
  /** The ore begins at 200ms and takes oreMs to break out of the rock; the lockup lands when it is done. */
  ore: 200,
  oreMs: {
    Rubble: 160,
    Nugget: 240,
    Pocket: 320,
    Vein: 420,
    'Mother Lode': 560,
  },
  /** Shake strength, as a fraction of the screen. */
  shakeBy: {
    Rubble: 0.003,
    Nugget: 0.004,
    Pocket: 0.005,
    Vein: 0.006,
    'Mother Lode': 0.008,
  },
  /** How long the world keeps its frame rate up after a strike (World.strike). */
  hold: {
    Rubble: 1000,
    Nugget: 1400,
    Pocket: 1700,
    Vein: 2100,
    'Mother Lode': 2600,
  },
} as const;

/** The camera descends a layer after the hold. */
export const DESCENT = 600;

/** A wrong answer: the word flies at the rock (0–120ms), hits, then fades as a pickaxe snaps (to 420ms). */
export const WRONG = { hit: 120, bounce: 300 } as const;
export const WRONG_MS = WRONG.hit + WRONG.bounce;

/** A fresh run: 450ms on the Surface, then a 1,600ms drop into Dirt. */
export const OPENING = { surface: 450, drop: 1600 } as const;

/** The Uranium core glow pulses between these alphas, each way over `ms`. Fixed at `still` with reduced motion. */
export const GLOW = { from: 0.5, to: 0.85, ms: 1800, still: 0.7 } as const;

/** End of run: a 600ms zoom out, then the darkness lifts over 900ms; the core-sample tags come in
 *  60ms apart and the hero rises 28px. */
export const PULL_BACK = {
  zoom: 600,
  lift: 900,
  tagGap: 60,
  rise: 28,
} as const;

/** Final C1 (docs/redesign/final-c1/Final-C1.dc.html): a miss or a timeout flashes the screen edges
 *  red, shakes the answer box and shows the kraft popup; the clock keeps running. */
export const MISS = { edge: 1600, shake: 450, popup: 4500 } as const;

/** The hanging sign lifts away before a descent and drops in on its chains on the new layer. */
export const SIGN = { lift: 450, drop: 650 } as const;

/** Final C1 correct-answer reveal (docs/redesign/final-c1/README.md "Correct answer: the reveal"),
 *  ms from `start`, when the panel slides down and the sign lifts away. The steps CSS runs (tape,
 *  gauge zoom, needle, zone glow, band slam, rarity, card toss, Continue) keep their delays in
 *  game.css #reveal; these are the ones game.ts runs. */
export const REVEAL = {
  /** After the answer: the pickaxe's impact in the world. */
  start: STRIKE.impact,
  /** The panel slides down (and back up on Continue). */
  out: 400,
  judder: 500,
  judderMs: 450,
  /** The band name lands (the slam's peak, 55% of 500ms from 1.2s): the chime. */
  slam: 1200 + 275,
  card: 1600,
  fly: 2300,
  flyMs: 1200,
  /** The points reach the header score, which then counts up. */
  score: 2300 + 900,
  /** Everything has landed; from here Enter continues. */
  done: 2300 + 1200,
} as const;
