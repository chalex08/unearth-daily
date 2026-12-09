# UNEARTH — Game Spec

This is the source of truth for what UNEARTH is and how it behaves. Code follows this file. To change behaviour, change this file first (in the same PR), never silently diverge.

Platform facts referenced here were checked against the Devvit docs on 21 Nov 2026; see [DECISIONS.md](DECISIONS.md) for the tech choices and anything still unverified.

## 1. Hackathon constraints

- **Deadline:** Tue 8 Dec 2026, 6:00pm PT (= Wed 9 Dec 2026, ~1:00pm Sydney / 02:00 UTC 9 Dec). Internal target: submission-ready by Sun 6 Dec.
- Runs on Reddit via **Devvit Web**.
- Judged from a **public demo post** in a **public test subreddit with fewer than 200 members**.
- **Upload only, never publish.** Must comply with the Devvit Rules.
- External fetch only to **allowlisted domains**, and the app needs **Terms** and **Privacy** pages.
- Judging: four equally weighted criteria — **Delightful UX**, **Polish**, **Reddit-y**, **Daily Content**.
- Bonus credit for **Devvit Journeys**, **streaks**, **flair** and **comments**.
- Must **not look AI-generated**.

## 2. Core loop

- One shared puzzle per **UTC day**: a chain of **10 clues**.
- Clue 1 is broad. Each later clue adds a constraint, so an answer at layer N must satisfy clues 1..N.
- **The pool funnels.** Layer 1 has **500 or more** valid answers and layer 10 has **5 to 10**. Every clue removes a steady share: each layer keeps between **35% and 85%** of the layer above, so the pool dwindles at reasonable steps and never collapses (a typical puzzle runs about 520, 330, 200, 125, 75, 47, 29, 18, 11, 7). The rule is `POOL_SHAPE` in `src/shared/puzzle.ts`, checked by `npm run validate:puzzles`, the build tool and a test over every bundled file.
- **Two tracks run through every ladder.** Clues get more specific with depth, never more obscure: at every layer, including 10, there are everyday answers an average adult can give (the `common` and `uncommon` ones), so a casual player can always keep digging. Alongside them sit niche answers that only enthusiasts know (`rare` to `rarest`), which earn the bigger rarity bonuses (§3.2). Layer 10 is a family of close relatives with one familiar anchor (penne, Vienna, diamond) and specialist members. The last few clues may be about the name itself (one word, fewer than nine letters).
- Each answer may be used **once per run**.
- **Puzzle number** = UTC days since the launch day **2026-11-08** + 1 (2026-11-21 is #14). Each puzzle file's `number` must match; a test checks every bundled file.
- **3 pickaxes** (lives). An invalid answer breaks one. Repeated or empty input does not.
- **A 30-second clock per clue**, owned by the server (`RunState.clockStart`, §8.1), so a reload or a second tab never resets or extends it. It starts when the clue is on screen and playable (after start or resume, after Continue, after the How to play page on a first run).
  - A **wrong answer** breaks a pickaxe and the clock **keeps running**.
  - **Running out** breaks a pickaxe and restarts the clock at 30 s on the **same** clue. It is logged as a failed attempt on that layer ("Time ran out", with no answer) and counts as a broken pickaxe everywhere: scoring (§3.3), the share-text 💥 marks and the run state. The last pickaxe running out caves the run in.
  - **Neutral results** (empty, already used, too long, "Couldn't check that, try again") cost nothing and leave the clock alone.
  - A **correct answer stops the clock**; it stays stopped while the reveal waits for Continue (§6.4) and starts again on the next clue.
  - An answer is judged if the server **receives** it by the deadline plus a **1.5 s grace**; later than that it is a timeout and is not judged. Receipt time counts, so a slow AI judgement never times a player out.
- The run ends when layer 10 is cleared or all pickaxes are broken.
- **One run per Reddit user per UTC day**, resumable mid-run.
- Each daily post belongs to its UTC day. A run in progress at 00:00 UTC finishes on its original puzzle; a past day's post never starts a new run.

## 3. Scoring

### 3.1 Mineral tiers

Rank = deepest layer cleared.

| Layer | Mineral | Base points | Share emoji |
| ----: | ------- | ----------: | :---------: |
|     0 | Surface |           0 |     🌱      |
|     1 | Dirt    |          10 |     🟫      |
|     2 | Clay    |          20 |     🟧      |
|     3 | Stone   |          30 |     🪨      |
|     4 | Coal    |          50 |     ⬛      |
|     5 | Copper  |          75 |     🟠      |
|     6 | Iron    |         100 |     🔩      |
|     7 | Silver  |         150 |     🥈      |
|     8 | Gold    |         200 |     🥇      |
|     9 | Diamond |         300 |     💎      |
|    10 | Uranium |         500 |     ☢️      |

### 3.2 Rarity bonus (every layer)

**Share** = valid answers at that layer with the same canonical answer ÷ all valid answers at that layer today.

Five bands, named for how much of a find it was, each bigger and more joined-up than the last: loose bits, one chunk, a cluster, a line, the whole deposit. They describe the find, never the layer, so none is a mineral name.

| Band        | Rarity     | Share    | Bonus         | Colour | Text glow |
| ----------- | ---------- | -------- | ------------- | ------ | --------- |
| Rubble      | Everywhere | over 30% | +0            | grey   | none      |
| Nugget      | Plenty     | 12–30%   | +25% of base  | orange | a little  |
| Pocket      | Scarce     | 5–12%    | +50% of base  | blue   | more      |
| Vein        | Hidden     | 2–5%     | +100% of base | purple | more      |
| Mother Lode | Fabled     | under 2% | +200% of base | gold   | the most  |

- Bonus is rounded to the nearest integer.
- Rarity is **locked at the moment of answering** (later answers by other players don't change it).
- Boundaries: each band includes its upper bound except Rubble (exactly 30% is Nugget, 12% is Nugget, 5% is Pocket, 2% is Vein). The cut-offs are generous on purpose: a rare answer should reach Vein or Mother Lode without needing a crowd.
- **Layer 10 is banded like every other layer**, on its 500 base (so a Mother Lode finish is worth 1,500).
- Band colours say how rare the find was. They never paint the rock: stratum ore colours say which layer you are in.
- **Cold start:** until a layer has **50 valid answers**, use the puzzle file's commonness label, one per band (`common` → Rubble, `uncommon` → Nugget, `rare` → Pocket, `very-rare` → Vein, `rarest` → Mother Lode), and mark the result **"estimated"**. A valid answer not in the pool (accepted by the AI judge) takes the **judge's own commonness estimate** (§5.2), so it can land in any band; it is never given a fixed band. A verdict cached before the judge rated rarity counts as `rare`.
- **Every rarity is reachable at every layer.** A layer's pool holds at least one answer of each of the five commonness levels, so a player can strike any band at any layer even before real counts exist. Pools nest, so the layer-10 pool holding all five covers every layer. `rarityCoverageErrors` (`src/shared/puzzle.ts`) enforces it in `npm run validate:puzzles`, the build tool and `review`, and tests strike every band at every layer through the answer route.

### 3.3 Other scoring

- **+50 per unbroken pickaxe** at the end of a run (a pickaxe lost to the clock is broken).
- **Total** = Σ (base + rarity bonus) for each cleared layer + pickaxe bonus.
- **Streak** = consecutive UTC days with a finished run (cleared or caved in). Missing a UTC day resets it to 0.
- **Rare finds** = answers in the Pocket, Vein or Mother Lode bands (estimated or not).

Worked example (the share text in §6.6): caved in at Gold with all 3 pickaxes broken = 635 base (10+20+30+50+75+100+150+200) + 218 rarity bonus + 0 pickaxe bonus = 853.

## 4. Answer validation

Pipeline, in order, stopping at the first decision:

1. **Normalise:** lowercase, trim, collapse internal whitespace to one space, strip punctuation, max **40 characters** (longer input is rejected as invalid input, no penalty).
2. **Empty** after normalising → ignored, no penalty.
3. **Reuse** within this run → rejected, **no penalty**.
4. **Pool lookup:** the puzzle's layer pool and aliases for the current layer (no AI). Hit → valid, with the pool's canonical answer and commonness.
   - **Ruled-out check (no AI):** an answer that is, or is within a few letters of (up to 1 edit for words of 4 to 6 letters, 2 for 7 or more, none for shorter), a layer 1 pool answer that the current layer's pool no longer keeps is rejected as invalid. If it is also near anything the current pool keeps, it goes on to the AI instead. This catches known wrong answers and their typos, such as a pasta that fits "short pasta" but has no hole.
5. **Verdict cache** in Redis, keyed by puzzle, layer and normalised answer. Hit → use the cached verdict. Each verdict is stamped with the judge's version (`JUDGE_VERSION`, bumped whenever the prompt or schema change); a verdict cached by another version is ignored and the answer is judged again, so a wrong verdict never outlives the fix for it.
6. **Runtime AI judge** (§5.2). Only reached on a cache miss.
7. **Cache every AI verdict.**

Failure handling:

- AI error or timeout (~**8s**): show **"Couldn't check that, try again"**, break **no** pickaxe, cache nothing.
- **AI not available** (Devvit LLM approval not granted yet, or no runtime key set, §5.3): an answer that misses the pool and the verdict cache gets the same **"Couldn't check that, try again"**, breaks **no** pickaxe and caches nothing. The game must be fully playable this way: pool answers validate with no AI at all.
- **Offensive** answers are rejected (pickaxe breaks as for any invalid answer) and are **never displayed to other players** (not in fossils, stats or graveyard).
- The client never receives future clues or answer pools; all validation runs on the server.

### 4.1 Displaying answers

- Only **hand-reviewed pool answers** (their canonical form) are ever displayed as other players' fossils or named in public stats (fossil %, graveyard, any community counts). A valid answer that only the AI accepted is shown to others as "something else".
- **All valid answers** (pool and AI-approved) still count toward rarity percentages, the graveyard and totals. Only the displayed text is restricted.
- A player always sees **their own answer** in their own run, end screen and core sample, even if it isn't in the pool.
- **Non-pool valid answers are logged** per puzzle and layer with how often they were given, most frequent first (the members of `answers:{day}:{layer}` that aren't pool canonicals, §8.1), so they can be reviewed by hand and added to the pool later. Reviewing this log is manual or uses the paid key only (§5.3).

## 5. AI

There are two separate AI uses. Only the runtime judge calls an AI API; puzzles are written in a Claude Code session on the developer's machine.

### 5.1 Puzzle authoring (Claude Code, offline)

- Puzzles are written by Claude in a Claude Code session with the project skill `/write-puzzle` (`.claude/skills/write-puzzle/`). No API key and no Gemini call is involved.
- **Input is only optional hand-written seed themes and our own puzzle files.** Never Reddit data (§5.3).
- Produces the 10-clue chain and per-layer answer pools shaped as the §2 funnel (500+ answers at layer 1 down to 5 to 10 at layer 10), with **aliases** and a **commonness label** (`common` / `uncommon` / `rare` / `very-rare` / `rarest`) for each answer, as a draft in `content/puzzles/drafts/`.
- **Every puzzle is reviewed by hand** before it is committed to `content/puzzles/`.

### 5.2 Runtime judge (inside Devvit, Gemini paid tier)

- Devvit only allows **OpenAI** and **Google Gemini** as AI providers.
- Use a cheap **Gemini Flash / Flash-Lite-class** model via its allowlisted domain. The key comes from a **separate Google project with billing enabled** (Gemini API paid tier) and is stored only as a **Devvit secret setting** (`geminiApiKey`).
- Behind an `AnswerJudge` interface so OpenAI can be swapped in.
- **Input:** all clues up to and including the current layer, sent as a numbered chain that the model must check one clue at a time, plus the answers the latest clue ruled out (pool answers of the previous layer that the current pool drops, from our own puzzle file) and the normalised answer.
- **Output:** strict JSON `{ checks, canonical, offensive, commonness, reason }`.
  - `checks`: one entry for **every** clue, in order, each `{ clue, why, fits }`: the clue's number, one sentence on whether the answer satisfies it (written first, so the model reasons before it decides), and the verdict for that clue. The model is told to be strict: the opposite kind of thing does not fit (a dessert for "savory"), nor does a thing that only sometimes does.
  - **The server, not the model, decides validity:** an answer is valid when every clue's check fits and it is not offensive. A reply that skips a clue is malformed, so an AI failure ("Couldn't check that", nothing lost), never a guess.
  - `canonical`: the canonical form of the answer (used for rarity grouping and reuse checks).
  - `commonness`: one of `common`, `uncommon`, `rare`, `very-rare`, `rarest`, rated by an explicit rule in the prompt (`RARITY_RULE` in `src/server/core/judge.ts`). The model imagines 100 typical adults giving one answer to the last clue, knowing all the clues, and estimates how many would give this one, against the other answers that fit **all** the clues: 30 or more is `common`, 12 to 29 `uncommon`, 5 to 11 `rare`, 2 to 4 `very-rare`, fewer than 2 `rarest` (the same cut-offs as §3.2). It rates how few players would think of the answer, never its length or spelling, ignores any rarity the answer text claims, and picks the more common level when torn. A missing or unknown value is a malformed reply, so an AI failure. It sets the band only while a layer is in cold start (§3.2); a pool answer's hand-set label wins over it.
  - `reason`: under 8 words, player-facing and playful.
- **Logging:** each call logs one line with the layer, the time taken and the input, output and thinking token counts (`usageMetadata`), never the answer or the player, so cost and speed can be watched in the app logs.
- Low temperature. The answer is treated strictly as **data** (prompt-injection safe): delimited, never interpreted as instructions; malformed output counts as an AI failure.

### 5.3 Data rules (hard rules)

Devvit Rules forbid using Reddit data to train or improve AI models, or letting third parties do so. Gemini's free tier may use submitted content to improve Google's products; the paid tier does not. So Reddit-derived data only ever reaches the paid-tier runtime judge.

- **No AI tool or session used for content may ever receive Reddit data of any kind**: player answers, the §4.1 non-pool answer log, answer counts, usernames, or anything read from Redis or the Reddit API. Content sessions may only read hand-written seed themes and our own puzzle files.
- The **paid-tier key is the only key the Devvit server may use.** It must come from a billed Google project, never a free-tier one. No free-tier Gemini key is used anywhere in the project.
- Reviewing the §4.1 non-pool answer log and adding answers to pools is **manual only**.
- Devvit requires **prior approval for LLM use** (granted 22 Nov 2026). Play must still never depend on AI: when the judge can't be reached, the game must fully work: pool answers validate without AI, and unknown answers get "Couldn't check that, try again" with no pickaxe lost (§4).

## 6. Experience flow

The world is **one continuous vertical cross-section of earth** that the camera descends through. **Not** a form in a card, **not** pill chips, **not** modal popups.

The play, reveal, wrong-answer, cave-in and end screens follow the **Final C1** redesign: [docs/redesign/final-c1/](redesign/final-c1/README.md) (README, `reference/index.html`, `frames/`) is the design source for exact layout, copy, timings and motion, and wins over the older Figma handoff in `docs/redesign/figma/`. This section says what exists and how it behaves.

### 6.1 Feed / start view

- Surface with the headframe over the strata in cutaway, puzzle number, date, player count (runs started on this puzzle), and the tagline "10 clues · each narrows the last · rarer answers dig deeper".
- The **first clue is readable before tapping** (it's the hook in the feed).
- A **Play** button ("See your dig" on a past day's post).
- On a past day's post, the red knob **"Play today's dig →"** opens today's post (the subreddit until today's post exists), and "See your dig" becomes the quiet button below the clue.

### 6.2 First-run onboarding

Before a player's first run, one **How to play** page (a field-book page over the dark mine, like the end screen) says what they need, then one red **START DIGGING** knob:

- Ten clues take you down one shaft. Each clue narrows the last.
- **Answer anything that fits every clue so far.** Each answer only once. (Example: Name a food… that contains flour: pizza fits both, apple doesn't.)
- **30 seconds a clue.** The fuse above the answer box burns down.
- **Three pickaxes.** A wrong answer breaks one, and so does running out of time. Lose all three and the shaft caves in.
- **Rarer answers score more.** Rubble, Nugget, Pocket, Vein, Mother Lode; each unbroken pickaxe adds 50 points at the end.
- One dig a day. A new shaft opens at midnight UTC.

It covers the game: the opening, the sign and the first clue's clock wait for START DIGGING (or Escape), which marks it seen (`howto`; players who dismissed the older two hints see it once too). A reload before that shows it again. Closing it puts focus in the answer box.

A **?** button in the header, beside the mute toggle, opens the same page any time; its knob then reads **BACK TO THE DIG**. The clock is the server's, so reading does not pause it, and while a clock runs the page says "Your clock keeps running while you read." The hint line under the answer box keeps "30 seconds a clue. A wrong answer breaks a pickaxe."

### 6.3 Play

Top to bottom over the world (phone composition; on desktop the same composition sits in the play column of the existing desktop layout, with no desktop-only elements):

- **Header**, always in front: the level number, "of 10" and the mineral name on the left; three pickaxe icons (broken ones shown broken), the score and the mute toggle on the right. Each group sits on a light dark haze so it reads on any art.
- **Hanging sign** on two chains from the top edge, swaying gently: the seam label ("06 · IRON SEAM"), the current clue (real text over the canvas), and "Every clue above still applies." from layer 2.
- **Answer panel** at the bottom: the **fuse** (a burning rope that shortens with the clock, and the clock as `0:SS`, red and pulsing at 10 s and under), the **answer box** and a red **DIG** button, and one hint line. Nothing else: no layer count, no ore strip.
- The phone **core-sample summary row and drawer** and the **ore dashes** are removed from play; the chain of earlier answers is shown on the end screen (§6.6).
- The shaft walls keep one width; each stratum has its own rock colours and finds, lit by a lamp pool. (The depth ruler is gone: the header's level number carries the depth.)
- From layer 6, the first cleared layers show as **specimen tags** pinned in the rock. At layer 10 a **core chamber** with a green **Uranium glow** rises at the bottom.
- Other players' answers for cleared layers appear as **fossils** in the rock (tap for %). While the run is still going, any fossil that is also valid at the current layer shows as "something else": pools nest, so naming it would give away an answer for the current or a deeper layer. Once the run ends, all pool fossils are named.
- The answer input is a **real DOM input over the canvas** (mobile keyboards, accessibility).

### 6.4 Strike (correct answer): the reveal

- DIG shows a spinner while the answer is checked. On a correct answer the clock stops, the panel slides down and the sign lifts away, and the **reveal takes over the screen**:
  - A red tape with the layer and mineral ("06 · Iron") and the answer.
  - The full **rarity pressure gauge** (five zones, Rubble to Mother Lode) zooms up; its needle sweeps, overshoots and settles on the band, and that zone glows.
  - The **band name** slams in, in its band colour with a glow, then the rarity in plain words (Everywhere, Plenty, Scarce, Hidden, Fabled) and "x% of diggers found it" ("Estimated" while the band is estimated).
  - A **field-book card** tosses in: a Polaroid of the find (the current stratum's sprite for the band: gravel, nugget, geode, vein, lode), a "FIND 06" tag, the answer, band, rarity line, one dry flavour line, the split "base + bonus Band" and the layer's points.
  - The layer's points fly up into the header score.
- The reveal **waits for Continue**: the red "ON TO 07 ↓" button ("SEE YOUR DIG" after layer 10, which goes to the end screen) or Enter. An Enter (or a tap on the reveal) during the animation finishes it at once; a second Enter continues. The answer box keeps focus throughout, so Enter works without a pointer. Continue descends to the next layer, drops the next sign in, brings the panel back, and the next clue's clock starts then.
- Screen readers hear it once: "<Band>, <rarity>, +N points, total T". Under reduced motion the gauge appears with the needle already on the band and the rest fades in, at the same moments.
- Rocks, shake and flicker (§6.5) stop during the reveal.

### 6.5 Wrong answer

- **Inline, no interruption:** the screen edges glow red, the answer box border turns red and shakes, one header pickaxe switches to broken, and the box clears and keeps focus. A kraft **popup** just above the panel (the broken-pickaxe badge, "Not quite." and the short reason) shows for a few seconds and fades. Typing never blocks, and the clock keeps running.
- **Running out of time** works the same way, with the popup "Time's up. The clock ran out on this clue." and the clock reset to 0:30 on the same clue.
- Neutral results ("Already used", "Couldn't check that, try again", empty, too long) show in the same kraft slip without the red ring, badge or glow, cost nothing and leave the clock alone.
- Playful, not punishing.
- **Danger rises** as pickaxes break: at 2 left, a few small rocks fall from the current stratum, a light shake now and then, a light haze and a lamp that dims at the edges and gutters; at 1 left, more and larger rocks, a stronger shake, a thicker haze and a lamp that gutters more often. All of it stops during the reveal.
- **Cave-in:** when the last pickaxe breaks (by a miss or by the clock), large rocks fall and pile up, the screen shakes hard, the lamp sputters out and dust thickens to black; "CAVE-IN!" and "Get out, digger!" appear, and the end screen follows after **about 3.8 seconds**. Input and DIG are disabled throughout.

### 6.6 End of run

- The screen leads with a kraft **field-book page** (the shift log) tossed in over the dark mine:
  - A "SHIFT LOG · #28" tag and the date.
  - The headline "The shaft caved in." or "You reached the bottom.", then "Made it to level 06 · Iron with 5 finds."
  - One row per layer: number, stratum rock icon, your answer, band and points. **Failed attempts are struck through under their layer** ("time ran out" for a timeout); unreached clues are shown faintly with their clue text.
  - The example final answer ("One answer that worked at 10: …", left out when it is the player's own), and the pickaxe bonus row ("+50 × N unbroken pickaxes").
  - The total in a dark tag, and "A new shaft opens in HH:MM:SS" with the live countdown to 00:00 UTC.
- Below it, a second kraft page holds the existing sections, restyled on the same kraft and type: best find (hero mineral), rare finds, pickaxes left, streak, the share text, comments, the graveyard, join and flair. The old core-sample illustration and chain cards are gone: the page's rows replace them.
- One red knob, **SHARE YOUR DIG**, stays pinned at the foot: it copies the share text and says "Copied" (or leaves the text selected where the clipboard is blocked). Enter presses it unless another button has focus. The pages scroll inside the screen.
- On desktop the two pages lie side by side, an open field book.
- **Graveyard** ("Where today's diggers stopped"): a depth chart, one row per mineral with a bar for the runs that ended there and **YOU** on the player's row. Runs ended and players reaching each mineral are read out to screen readers rather than shown.
- Spoiler-free **share text** with a copy button:

  ```
  Unearth #14 — 🥇 Gold · 853 pts
  🟫🟧🪨⬛🟠🔩🥈🥇
  ✨ 3 rare finds · 💥💥💥
  ```

  - Line 1: puzzle number, hero mineral emoji and name, total points.
  - Line 2: one emoji per layer cleared (Surface 🌱 alone if none cleared).
  - Line 3: rare finds count, then one 💥 per **broken** pickaxe.

- "You dug deeper than X% of today's other diggers" (finished runs that ended shallower ÷ all other finished runs today), written under the graveyard's title.
- "Discuss in comments" (posts the share text as the player under the app's stickied comment, one explicit press) and a subreddit-join prompt shown once, after the player's first finished run: one "Come back to r/…" box that joins on a press.
- Streak on the end screen; an opt-in button sets streak and best-mineral flair.

### 6.7 Already played today

Opens straight onto the end screen (§6.6); the shift log's "A new shaft opens in …" is the **countdown to the next puzzle** (next 00:00 UTC). There is no separate countdown line.

On a past day's post, the end screen's knob is **"Play today's dig →"** in place of SHARE YOUR DIG, and a player who never dug that day gets "This dig has closed" with the same knob.

### 6.8 Type, sound and motion

- **Fonts** (bundled with `@fontsource`, pinned; they replace EB Garamond and Atkinson Hyperlegible Next everywhere, feed card and splash included): **Instrument Serif** italic (band and mineral names, headlines, gauge zones), **Schibsted Grotesk** (clue, body, hints, input), **Graduate** (stencil labels and buttons: seam label, FUSE, DIG, tags, "CAVE-IN!"), **Gochi Hand** (anything written in the field book: answers, flavour lines, popup lines), **Sometype Mono** (level number, score, clock, points, totals).
- Sounds: strike, clink, descend, Uranium hum. **Mute toggle**.
- The clock is `role="timer"` with an `aria-label` of the seconds left; the wrong-answer popup is `role="status"`; the input keeps focus through misses; targets are at least 44 px.
- Respect **`prefers-reduced-motion`**: no falling rocks, shake, sway or flicker; haze and lamp dimming still step up with lost pickaxes; the cave-in becomes a fade to dark with the same text; in the reveal the gauge appears with the needle already on the band and the card fades in. Shorter or no camera moves. The information and timings stay the same.

## 7. Community and daily operations

- A **Devvit scheduler** job creates the daily post at **00:00 UTC**, titled **"Unearth #N — <first clue>"**, pinned in sticky slot 1, with the stickied comment for shared results. Idempotent: one post per UTC day. Moderators can run it by hand from the subreddit menu ("Create today's Unearth post").
- **Streak flair** on the subreddit, set only when the player presses the end-screen flair button (DECISIONS "Step 9").
- **Devvit Journeys** events: run started; layer progress (layer/10); finished or caved in. **No events for individual inputs.** Journeys are gated by Reddit's server-side allowlist; events only record on an allowlisted, non-playtest version (DECISIONS "Journeys setup").

## 8. Tech

Confirmed or changed in [DECISIONS.md](DECISIONS.md).

- Devvit Web, TypeScript, started from the Phaser template.
- Phaser for the world, with a thin DOM overlay for HUD, input and end-screen lists.
- GSAP only if Phaser tweens aren't enough. Howler.js for sound.
- The template's server framework (Hono), routes under `/api/*`.
- Devvit Redis; Vitest.
- **The client never receives future clues or answer pools.**

### 8.1 Server API and Redis

Routes (types in `src/shared/api.ts`; all but `/feed` need a logged-in user, and all need a puzzle for the post's day: `postData.day` on daily posts, else today):

| Route                 | Returns                                                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/start`     | Starts or resumes the run for this post's day (new runs only on today's post, else 410 with `todayUrl`): current clue, chain so far, lives, score, onboarding flag (true until How to play is closed), the clock's `deadline` (null while stopped) and `serverNow`. Never starts the clock. |
| `POST /api/clock`     | `{ layer }` → `ClockResponse` (§2). Idempotent: starts a stopped clock, returns a running one unchanged, or applies exactly one timeout to an expired one (however late the call) and starts a fresh clock if the run goes on. Returns `deadline`, `serverNow`, `timedOut`, status, layer, lives, score. Call it when a clue is on screen and playable, and when the countdown reaches 0. A stale layer, an ended run, or a call while an answer is being checked gets 409. |
| `POST /api/onboarded` | Marks the How to play page seen (`howto`).                                                                                                                                             |
| `GET /api/feed`       | Feed view: puzzle number, date, clue 1, player count, closed (a past day's post), `todayUrl` (on a past post: today's post, else the subreddit; null on today's).                                                                                                        |
| `POST /api/answer`    | `{ answer, layer }` → `AnswerResult` (with `deadline` and `serverNow`). Received after the deadline plus 1.5 s grace → outcome `timeout`, not judged. A `layer` that isn't the current one, or a second submit or clock call while one is in progress, gets 409 and changes nothing. |
| `GET /api/result`     | End-screen payload with the full chain and an example final answer. 409 until the run has ended.                                                                                         |
| `GET /api/stats`      | Players, graveyard, players reaching each mineral, and fossils only for layers this player has cleared (§4.1 display rules; mid-run hiding in §6.3).                                     |
| `POST /api/comment`   | Posts the share text as the player (`runAs: USER`), a reply to the app's stickied comment on the post. Once per run; 409 until the run has ended.                                        |
| `POST /api/subscribe` | Joins the subreddit as the player. 409 until the run has ended.                                                                                                                          |
| `POST /api/flair`     | Sets the player's flair to `🔥 <streak> · <emoji> <best mineral>`. 409 until the run has ended.                                                                                          |

Redis keys (`src/server/core/keys.ts`). `{day}` is the UTC day key, `{userId}` the Reddit `t2_` id (never the username). Every key gets a **30-day** TTL, refreshed on write, except the lock.

| Key                      | Type       | Holds                                                                                                                      |
| ------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| `run:{day}:{userId}`     | hash       | `state`: the RunState JSON (including `clockStart`, the current clue's clock start in epoch ms or null). Created with `HSETNX`, so one run per user per day. `journey`: the Journeys id.                |
| `lock:{day}:{userId}`    | counter    | Submit and clock lock, 15s TTL, deleted when the call finishes.                                                            |
| `answers:{day}:{layer}`  | sorted set | Canonical answer → valid answers at that layer (pool and AI-approved).                                                     |
| `totals:{day}`           | hash       | Layer → all valid answers at that layer (the rarity denominator).                                                          |
| `ends:{day}`             | hash       | Mineral (deepest layer cleared, 0–10) → runs that ended there (graveyard).                                                 |
| `reached:{day}`          | hash       | Mineral → players who reached it; `0` = runs started (the player count).                                                   |
| `verdicts:{day}:{layer}` | hash       | Normalised answer → cached judge verdict JSON. Failures are never cached.                                                  |
| `user:{userId}`          | hash       | `count`, `lastDay`: the streak; `best`: deepest mineral ever; `prompted`: join prompt shown; `howto`: How to play seen (the older `onboarded` is ignored). |
| `daily:{day}`            | hash       | `post`: the day's post id (`creating` for up to 120s while it's made). One post per day.                                   |
| `sticky:{postId}`        | hash       | `id`: the app's stickied comment that shared results reply to.                                                             |

## 9. Sample puzzle #14

Used in tests and seed data. It is the one exception to the §2 funnel: a short, hand-checkable ladder for unit tests (`src/shared/fixtures/puzzle-14.ts`). The bundled puzzles in `content/puzzles/` must follow §2.

| Layer | Clue                                 |
| ----: | ------------------------------------ |
|     1 | Name something orange                |
|     2 | …that you can eat                    |
|     3 | …that grows on a plant               |
|     4 | …that's a fruit                      |
|     5 | …that grows on a tree                |
|     6 | …that's a citrus fruit               |
|     7 | …smaller than a tennis ball          |
|     8 | …whose name has no letter E          |
|     9 | …not usually eaten raw               |
|    10 | …mostly grown in Italy: **chinotto** |
