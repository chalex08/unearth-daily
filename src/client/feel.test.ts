import { describe, expect, it } from 'vitest';
import {
  DESCENT,
  GLOW,
  OPENING,
  PULL_BACK,
  REVEAL,
  STRIKE,
  WRONG,
  WRONG_MS,
  type Look,
} from './feel';

const BANDS: Look[] = ['Rubble', 'Nugget', 'Pocket', 'Vein', 'Mother Lode'];

describe('feel timings', () => {
  it('matches the motion timing panel', () => {
    expect(
      BANDS.map((b) => [STRIKE.oreMs[b], STRIKE.hold[b], STRIKE.shakeBy[b]])
    ).toEqual([
      [160, 1000, 0.003],
      [240, 1400, 0.004],
      [320, 1700, 0.005],
      [420, 2100, 0.006],
      [560, 2600, 0.008],
    ]);
    expect([
      STRIKE.impact,
      STRIKE.shake,
      STRIKE.impact + STRIKE.chisel,
      STRIKE.ore,
    ]).toEqual([110, 140, 290, 200]);
    expect(STRIKE.chips).toEqual([10, 30]);
    expect(DESCENT).toBe(600);
    expect([WRONG.hit, WRONG_MS]).toEqual([120, 420]);
    expect(OPENING).toEqual({ surface: 450, drop: 1600 });
    expect([GLOW.from, GLOW.to, GLOW.ms]).toEqual([0.5, 0.85, 1800]);
    expect(PULL_BACK).toEqual({ zoom: 600, lift: 900, tagGap: 60, rise: 28 });
  });

  it('runs the reveal on the README timeline, and waits only once it has landed', () => {
    expect([REVEAL.judder, REVEAL.card, REVEAL.fly, REVEAL.flyMs]).toEqual([500, 1600, 2300, 1200]);
    expect(REVEAL.slam).toBeGreaterThan(1200);
    expect(REVEAL.score).toBeLessThan(REVEAL.done);
    expect(Math.max(REVEAL.slam, REVEAL.score, REVEAL.judder + REVEAL.judderMs)).toBeLessThanOrEqual(REVEAL.done);
  });

  it('lets you type again in under 600ms after a wrong answer', () => {
    expect(WRONG_MS).toBeLessThan(600);
  });

  it('lands the lockup (at ore completion) inside every hold', () => {
    for (const band of BANDS)
      expect(STRIKE.ore + STRIKE.oreMs[band]).toBeLessThan(STRIKE.hold[band]);
  });

  it('lingers longer on rarer bands', () => {
    for (const [i, band] of BANDS.entries()) {
      const next = BANDS[i + 1];
      if (next) {
        expect(STRIKE.hold[next]).toBeGreaterThan(STRIKE.hold[band]);
        expect(STRIKE.oreMs[next]).toBeGreaterThan(STRIKE.oreMs[band]);
        expect(STRIKE.shakeBy[next]).toBeGreaterThan(STRIKE.shakeBy[band]);
      }
    }
  });
});
