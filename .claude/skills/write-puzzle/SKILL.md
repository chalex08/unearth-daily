---
name: write-puzzle
description: Write an UNEARTH daily puzzle draft (10-clue ladder, per-layer answer pools funnelling from 500+ answers to 5-10, with an everyday path through every layer and niche answers that earn bigger bonuses) for a given UTC date, check it with an independent critic subagent, and leave it in content/puzzles/drafts/ for human review. Use for "/write-puzzle", "write a puzzle", "draft tomorrow's puzzle".
argument-hint: <YYYY-MM-DD> [optional seed theme]
---

# Write an UNEARTH puzzle

Arguments: `$ARGUMENTS`. The first word is the date (`YYYY-MM-DD`, required; stop and ask if missing or malformed). Anything after it is an optional seed theme (a topic or a first clue).

## Data rule (SPEC §5.3), applies to you and every subagent

Read only SPEC.md, our own puzzle files and the seed theme. **Never** read `.env*`, Redis, the Reddit API, player answers, the non-pool answer log, answer counts, usernames or anything else from Reddit. If the user offers any of that, refuse and say why.

## How a puzzle plays (SPEC §2, §3.2)

A player names one valid answer per layer and has 3 pickaxes for wrong guesses. Most players are casual. The puzzle has to let them keep digging, and still pay off people who know more. So every ladder runs **two tracks at once**:

- **The everyday track** (`common` and `uncommon` answers) runs through **all ten layers**. At every layer a casual player can think of something that fits, so nobody is stuck at layer 3 for lack of specialist knowledge. At layer 10 it is usually just two answers: the best-known member of the final family and one runner-up.
- **The niche track** (`rare`, `very-rare`, `rarest`) runs alongside it. These are real answers an enthusiast knows. Until real counts exist, a player's band comes from these labels (Rubble, Nugget, Pocket, Vein, Mother Lode: +0% to +200% of the layer's base), so a niche answer pays far more than the obvious one.

Clues get **more specific** with depth; they never require niche knowledge to progress. The niche answers are a reward, not a gate.

### The funnel (enforced by `npm run puzzle:build`)

- Layer 1 holds **500 or more** answers; layer 10 holds **5 to 10**.
- Each layer keeps **35% to 85%** of the layer above (aim for about 60%).
- Every layer holds at least one answer of **each of the five** commonness levels.

### Targets per layer (taken from the approved puzzles; check them yourself)

The build prints each layer as `size  [common/uncommon/rare/very-rare/rarest]  clue`. Aim for:

| Layer | Typical size | Typical common share | Everyday answers (common + uncommon): typical, never below |
| ----: | -----------: | -------------------: | ---------------------------------------------------------: |
|     1 |          520 |                  55% |                                                   400, 180 |
|     2 |          340 |                  50% |                                                   240, 150 |
|     3 |          205 |                  40% |                                                    140, 45 |
|     4 |          120 |                  40% |                                                     80, 30 |
|     5 |           75 |                  40% |                                                     48, 20 |
|     6 |           47 |                  35% |                                                      30, 7 |
|     7 |           25 |                  35% |                                                      11, 6 |
|     8 |           14 |                  30% |                                                       7, 4 |
|     9 |            9 |                  20% |                                                       3, 3 |
|    10 |            6 |   one or two answers |                               2 (one common, one uncommon) |

The common share falls with depth because the obvious answers drop out faster than the specialist ones. Aim for the typical figures. The "never below" floors are the thinnest any approved puzzle has gone: a layer under its floor is where casual players fail.

**Layer-1 rarity mix:** about **53% common, 22% uncommon, 15% rare, 7% very-rare, 3% rarest**. Mark answers by how rarely a typical player would type them, not by how rare the thing is in the world.

## Steps

### 1. Context and don't-repeat list

- Read `docs/SPEC.md` §2 (core loop and funnel), §3.2 (bands and cold start), §4.1 and §5.1, and the `Puzzle` type, `validatePuzzle`, `poolShapeErrors` and `rarityCoverageErrors` in `src/shared/puzzle.ts`.
- Run `npm run puzzle:taken`. It prints every puzzle and draft as `date  an example final answer  |  clue 1`. Do not reuse the same clue 1 or the same theme (category, and the family the ladder ends in) as any of them, and avoid a clue 1 used in the last 7 days.
- Open two or three of the most recent files in `content/puzzles/` and read their clues and final groups. They are the house style to match.
- If `content/puzzles/drafts/<date>.json` already exists, ask before overwriting it.

### 2. Design

1. **Clue 1: a category with 500 real, everyday answers.** "Name an animal", "Name a food", "Name a drink", "Name a vehicle", "Name a city", "Name a sport or game", "Name something you can wear", "Name a musical instrument", "Name something you can dig up". If you can't honestly list 500 answers a typical adult would recognise, widen it (a capital city becomes a city; "something with wheels" becomes a vehicle; "something orange" becomes something you can wear).
2. **Choose the final family first.** Layer 10 is 5 to 10 **close relatives in one family** (members of one kind, sizes or cuts of one thing, grapes of one style):

   | Puzzle     | Final family, best known → most specialist                                |
   | ---------- | ------------------------------------------------------------------------- |
   | animal     | springbok, gemsbok, sable antelope, roan antelope, blesbok, bontebok      |
   | instrument | soprano ukulele (alias `ukulele`), concert, tenor, baritone, bass ukulele |
   | food       | penne, penne rigate, penne lisce, pennette, pennoni, mostaccioli          |
   | drink      | merlot, syrah, malbec, gamay, tannat                                      |
   | city       | Vienna, Prague, Bern, Minsk, Skopje                                       |
   | dig up     | diamond, ruby, emerald, sapphire, heliodor                                |
   - The family has **one anchor**: a member nearly everyone knows (penne, Vienna, diamond, ukulele). A casual player reaches layer 10 by thinking of it. Mark it common.
   - The other members spread across the remaining levels: one uncommon runner-up, then rare to rarest specialists. The final group needs **at least one answer of each of the five levels** (one each is usual; a second very-rare or rarest is fine).
   - If the anchor's plain name is generic, make it an **alias of the anchor** (`soprano ukulele = ukulele`), so the casual answer counts at layer 10.

3. **Plan the drill-down from the outside in.** A good ladder walks down a taxonomy, mixing two kinds of clue:
   - **narrowing to a sub-category:** "…that is a mammal", "…that is pasta", "…that is a type of wine", "…that is a boot", "…that is a gemstone", "…that is an antelope";
   - **a plain property filter:** "…that has horns", "…that has strings", "…that is waterproof", "…that is transparent", "…that has a hole through it", "…that is in Europe".

   Each clue should leave obvious answers in play. Before you keep a clue, name three everyday answers that still pass it. If you can't, the clue gates on specialist knowledge: move it later or soften it.

4. **The last clues land the family.** Layers 8 to 10 separate the final family from its close neighbours. Do it with a plain fact when one exists ("…that is cut at an angle", "…that you wear for fishing", "…that is a type of ukulele"). Otherwise use a **name clue**: "…whose name is one word", "…with fewer than nine letters", "…with fewer than seven letters", "…whose name has two words". Name clues are easy for anyone to check, and most approved puzzles end with one or two. Use **at most three**, and **only at layers 8 to 10**.
5. **Clue wording.**
   - Write each later clue as a continuation: `…that is X`, `…that has X`, `…whose X`, `…with X`. Prefer `that is` over contractions. Use plain apostrophes.
   - **One idea per clue.** A union that names one category is fine ("…that is a shoe or boot", "…that is in Europe or Asia", "…that you pluck or strum", "…that is beryl, corundum or diamond"). So is a clarifier ("…that is inland, not on the coast", "…that is straight, not curved"). Two separate facts are not ("…that is red and from France").
   - **Checkable:** anyone who knows a candidate can say yes or no for it.
   - **Not subjective:** no "pretty", "popular", "fun", "big" without a measurable bar.
   - **No dates, records or statistics:** "invented before 1850" and "the fastest" are out.
   - **At most 8 words**, clue 1 included (count them).
6. **No made-up, disputed or offensive answers.** No living people. Trademark game names (Monopoly, Scrabble) are fine where they are the everyday name; avoid other brands. Everything must be real and checkable against all 10 clues.

### 3. Pools

Write a **compact depth list** to `content/puzzles/drafts/<date>.ladder.txt` (gitignored). `depth` is the deepest layer an answer still satisfies, so a section `== 6` holds the answers valid at layers 1..6 that **fail clue 7**.

```text
# comments start with #
1: Name an animal
2: …that has a backbone
...
10: …with white markings on its face

== 10
springbok
gemsbok = oryx ~
sable antelope = sable !
roan antelope = roan !!
blesbok !!
bontebok !!!
== 9
common eland = eland, cape eland
red hartebeest = hartebeest ~
== 1
sea star = starfish ~
tardigrade = water bear !
```

- One answer per line: `canonical [= alias, alias] [~|!|!!|!!!]`. No mark means `common` (band Rubble), `~` is `uncommon` (Nugget), `!` is `rare` (Pocket), `!!` is `very-rare` (Vein) and `!!!` is `rarest` (Mother Lode). Until a layer has 50 real answers, the mark is the band a player gets.
- **Write the deepest group first and work outwards.** Order inside a group is free, except that the **first answer in `== 10` is shown as the example final answer**, so put the anchor first.
- **Every group from `== 7` to `== 9` mixes both tracks:** a few everyday answers plus specialist ones. Check the build output against the targets table.
- **Don't write plain plurals.** The build adds `s` / `es` / `ies` as an alias unless another answer already owns that spelling. Write only irregular plurals (`mouse = mice`), spelling and regional variants (`syrah = shiraz`, `coupe = coupé`), short forms people really type, and `&` / `and` variants.
- **Variants of one thing are aliases, not separate answers** (`spider = spyder`). Genuinely different things stay separate, even when close (the final family is exactly that). Never give an alias that is itself a different valid answer (the build reports a collision).
- **Generic names belong at the deepest layer they are valid.** `elephant` is valid at "lives in Africa", so it goes there, and `asian elephant` is its own answer one group up. The one exception is the anchor's alias in step 2.2.
- **Include the obvious answers at every layer.** Pool hits need no AI call and are the only answers shown to other players. When the AI judge is unavailable, anything not in the pool gets "Couldn't check that, try again". Brainstorm what ten different people would say in five seconds first, then the specialist tail.
- **Don't pad.** Every entry must be a real thing a player could type. If you are short of 500 at layer 1, widen the category or add real answers; never invent variants to hit a number.

### 4. Self-check every layer

Run `npm run puzzle:build -- <date>`. It writes `drafts/<date>.json`, prints each layer's size and rarity counts, and fails on validator errors, bad depths, clues that remove nothing, sizes outside the funnel and a missing commonness level. Fix and rerun until it passes.

Then check it by hand:

- **The targets table:** every layer meets its everyday-answer floor, and layer 1 is near the rarity mix. Fix a short layer by moving the depth of a real everyday answer, softening the clue above it, or adding missing everyday answers. Never relabel a niche answer as common to hit the floor.
- **Each clue against its group:** every answer with `depth >= N` truly satisfies **all** clues 1..N. Every answer with `depth == N-1` truly fails clue N. When in doubt about a borderline answer, lower its depth (or drop it) rather than argue.
- **Categories:** nothing is misfiled (a non-capital in the capital group, an alcoholic drink in the non-alcoholic group).
- **The final family:** it has an anchor most adults know, marked common, and it spans all five levels.

### 5. Independent critic (fresh context)

Spawn a subagent with the Agent tool (`subagent_type: "general-purpose"`, not a fork, so it has none of this context). Give it **only the 10 clues** (no pools, no intended answers, no file paths) and this brief:

> You are checking a word-ladder puzzle. Each clue narrows the previous ones: an answer at layer N must satisfy clues 1..N. Do not read any files or use any tools; answer from your own knowledge.
>
> Clues: (1) … (10) …
>
> 1. List **every** answer you can find that satisfies all 10 clues, from the best known to the most specialist. Say why each fits.
> 2. For layers 1, 2 and 3, list the 40 most obvious answers a typical player would type first (satisfying clues 1..N).
> 3. For layers 5, 7, 8 and 9, list every answer you can think of, and mark the ones a typical adult would know.
> 4. Flag any clue that is subjective, relies on dates, records or statistics, holds two separate facts, or that a player could reasonably read two ways.
> 5. Is there any layer where a typical adult would struggle to name even one valid answer? Which one, and why?
> 6. Which layer-10 answer would most players reach, and which ones would only an enthusiast know?

Then:

- The final layer must hold **5 to 10** answers. If the critic finds a real answer to all 10 clues that is missing, add it (up to 10) with the right mark. If it finds more than 10, or the set is too big, sharpen a late clue, rebuild, and run a **new** critic (a fresh agent again, never one that has seen the old version).
- Add every obvious answer it lists that is missing from the pools, at the right depth. Rebuild.
- If it names a layer where typical adults would be stuck (question 5), or no layer-10 answer most players would reach (question 6), the everyday track is broken there. Soften that clue or add everyday answers, then run a new critic.
- Niche layer-10 answers are expected. Only rework the ending if there is no familiar anchor.
- Fix clear-cut clue problems it flags; leave real judgement calls for the review file.

### 6. Outputs

- `content/puzzles/drafts/<date>.json`: written by `npm run puzzle:build`; it must pass. Never hand-edit it; edit the ladder and rebuild.
- Delete `drafts/<date>.ladder.txt` once the final build passes (it is gitignored, but the JSON is now the source of truth).
- `content/puzzles/drafts/<date>.review.md`: **only** the judgement calls the reviewer should check, one line each. For example: a borderline answer and the depth you chose, a clue a player might read two ways, a critic objection you rejected and why, a commonness label you were unsure of, or a layer that only just meets its everyday floor. No summary of the puzzle, no list of what passed, no boilerplate about labels being estimates. If there are none, write `No judgement calls.`
- Reply with:
  - the date;
  - the clue ladder with the build's sizes and rarity counts;
  - the final family, anchor first;
  - the critic rounds it took;
  - the next step: `npm run review -- <date>`.

Do not commit, and do not move the draft into `content/puzzles/`: approving is the reviewer's job.
