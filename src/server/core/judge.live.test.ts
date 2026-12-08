// Live check of the answer judge against the real Gemini model. Skipped unless GEMINI_API_KEY is set,
// so `npm run test` never calls out. Run it by hand after any change to the prompt or schema:
//   GEMINI_API_KEY=<the paid-tier key> npx vitest run src/server/core/judge.live.test.ts
// Use the key of the billed project only (SPEC §5.3). The cases are hand-written from our own puzzle
// files (the pasta puzzle, #30, found by its clues because files get re-dated): no player answers
// and nothing from Reddit.
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { droppedAt } from '../../shared/puzzle';
import type { Puzzle } from '../../shared/puzzle';
import { GeminiJudge } from './judge';

const key = process.env['GEMINI_API_KEY'];
const FOLDER = 'content/puzzles';

/** The pasta puzzle (Name a food, …that is savory, …): looked up by its clues, wherever it is dated now. */
function findPastaPuzzle(): Puzzle {
  for (const file of readdirSync(FOLDER).filter((f) => f.endsWith('.json'))) {
    const p: Puzzle = JSON.parse(readFileSync(`${FOLDER}/${file}`, 'utf8'));
    if (
      p.layers[0]?.clue === 'Name a food' &&
      p.layers[2]?.clue === '…that is savory'
    )
      return p;
  }
  throw new Error(
    'The pasta puzzle is no longer in content/puzzles: point these cases at one that is.'
  );
}

// [what it tests, layer, answer, should it be valid]
const CASES: [string, number, string, boolean][] = [
  ['a sweet, at "savory"', 3, 'soan papdi', false],
  ['another sweet made with flour', 3, 'gulab jamun', false],
  ['a dessert', 3, 'brownie', false],
  ['a sweet pastry', 3, 'baklava', false],
  ['a savory flour food in the pool', 3, 'samosa', true],
  ['a savory flour food not in the pool', 3, 'pakora', true],
  ['a long pasta, at "short pasta shape"', 7, 'spaghetti', false],
  ['a spiral pasta, at "has a hole through it"', 8, 'fusilli', false],
  ['a hollow short pasta', 8, 'penne', true],
  ['a hollow short pasta, in the pool', 8, 'rigatoni', true],
  ['the anchor answer at layer 10', 10, 'penne', true],
  ['a straight-cut tube, at "cut at an angle"', 10, 'rigatoni', false],
];

describe.skipIf(!key)('the judge, live', () => {
  const judge = new GeminiJudge(key ?? '');
  let puzzle: Puzzle;
  beforeAll(() => {
    puzzle = findPastaPuzzle();
  });
  it.each(CASES)(
    '%s (layer %i): "%s"',
    async (_what, layer, answer, valid) => {
      const clues = puzzle.layers.slice(0, layer).map((l) => l.clue);
      const verdict = await judge.judge(
        clues,
        answer,
        droppedAt(puzzle, layer)
      );
      // null is an unusable reply (nothing lost for the player), but it is not a pass either.
      expect(verdict, 'the judge gave no usable reply').not.toBeNull();
      expect(verdict?.valid, verdict?.reason).toBe(valid);
    },
    30_000
  );
});
