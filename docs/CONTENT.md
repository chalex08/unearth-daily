# Content pipeline

Daily puzzles live in `content/puzzles/YYYY-MM-DD.json` (format: `Puzzle` in [src/shared/puzzle.ts](../src/shared/puzzle.ts)). Claude writes them in a Claude Code session with the `/write-puzzle` project skill; you review them by hand, then commit. The server bundles them at build time; the client never sees them. No API key is involved: Gemini (paid tier) is used only for in-game answer checking.

## The data rule (SPEC §5.3)

No AI tool or session used for content may ever receive Reddit data:

- Its **only inputs** are seed themes you write and our own puzzle files.
- Never paste or point it at Redis, the Reddit API, player answers, the non-pool answer log, answer counts, usernames or anything else that came from Reddit. Not in a seed theme either.
- Adding answers to pools from the non-pool answer log is **manual only**.
- The scripts in `tools/` start with a guard comment saying so. Keep it there.

## How to write puzzles

1. **Write:** in Claude Code, run `/write-puzzle 2026-11-27` (optionally add a seed theme: `/write-puzzle 2026-11-27 Name something round`). It writes `content/puzzles/drafts/2026-11-27.json`, which passes the validator, and `drafts/2026-11-27.review.md` with the judgement calls for you to check.
2. **Review:** `npm run review -- 2026-11-27` prints each layer's clue, answers by commonness (with aliases) and what each clue ruled out. Settle the points in the `.review.md`, editing the JSON if needed.
3. **Approve:** answer `y` to move the draft to `content/puzzles/`, run `npm run validate:puzzles`, delete the `.review.md` and commit.

What the skill does: reads the existing puzzles so it doesn't repeat a theme or first clue (`npm run puzzle:taken`); picks a clue 1 whose category holds 500 real answers, plans the final 5 to 10 answers first and builds the 10 clues outwards from them, one testable constraint each; writes the pools as a compact depth list (`drafts/<date>.ladder.txt`, gitignored, one answer per line under `== depth` headings) that `npm run puzzle:build -- <date>` expands into per-layer pools and checks (validator, clues that remove nothing, and the funnel of pool sizes); then a fresh-context critic subagent sees only the clues and looks for answers missing from the pools and for a final group that is too big.

What reviewers check: early clues are generous; each clue adds one yes/no constraint; later clues are more specific, not more obscure, and every layer keeps everyday answers an average adult can give (the floors in the `/write-puzzle` skill), with niche answers alongside for the bigger bonuses; layer 10 has a familiar anchor; no dates, records or statistics; nothing subjective; no made-up variants or brand names used as padding; nothing misfiled (an answer at depth N really satisfies clues 1..N and fails clue N+1); layer 10 leaves 5 to 10 answers, with at least one at each of the five commonness levels (so every rarity band can be struck at every layer); common answers are in the pool (pool hits need no AI call, and only pool answers are ever shown to other players; when the AI judge is unavailable anything else gets "Couldn't check that").

`npm run validate:puzzles` checks every file in `content/puzzles/` (not drafts): the shared validator, the funnel of pool sizes (500+ at layer 1, 5 to 10 at layer 10, each layer keeping 35% to 85% of the one above), at least one answer of each commonness level in every layer, file name = date, unique numbers. CI runs it on every push.

## Fake answer counts for dev installs

Devvit Redis can only be reached from app code (the `devvit` CLI 0.15.4 has no Redis command), so seeding goes through a moderator menu item:

1. `npm run dev` (playtests under your personal `DEVVIT_APP_NAME`).
2. In the playtest subreddit's mod menu, choose **Seed fake answer counts (dev)**.

It writes 600 made-up runs for today's puzzle (or the latest bundled one): `answers:{date}:{layer}` sorted sets (canonical → count, pool answers only, weighted by commonness) and the `ends:{date}` hash (deepest layer → runs ended there). The previous keys for that day are cleared first. The numbers come from `Math.random` and our puzzle file, never from Reddit data or AI. It refuses on the canonical app (`unearth-daily`).

## Replaying today's puzzle on a dev install

One run per account per UTC day also applies in playtest. To play again, choose **Reset my run (dev)** in the playtest subreddit's mod menu, then reopen the post. It deletes only your own `run:{date}:{userId}` and its lock; answer counts, the graveyard and your streak stay as they were. It refuses on the canonical app (`unearth-daily`).

## Jumping to any layer on a dev install

To check deep layers or the end screen without playing through, choose **Jump to a layer (dev)** in the playtest subreddit's mod menu, pick a layer (or "End screen, Uranium finish"), then reopen the post. It rewrites only your own run for today with pool answers. In the local preview, open `game.html?jump=6` (or `?jump=11` for the end screen). Both refuse on the canonical app (`unearth-daily`).
