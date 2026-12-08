# Final C1 implementation prompts

Five prompts, run **in order**, one Claude Code session each, each on its own branch merged to `main` before the next starts (they all touch `src/client/game.ts` and `game.css`, so running them in parallel would conflict). Each prompt is self-contained.

| # | Branch | Scope |
| - | --- | --- |
| 1 | `feat/c1-rules-clock` | SPEC delta for the whole redesign, and the server-owned 30 s clock |
| 2 | `feat/c1-play-screen` | New type, header, hanging sign, fuse, answer panel, inline wrong-answer feedback |
| 3 | `feat/c1-reveal` | Correct-answer reveal: full gauge, glowing band, field-book card, Continue |
| 4 | `feat/c1-danger-cave-in` | Rockfall, shake, haze and lamp flicker by pickaxes left; the cave-in |
| 5 | `feat/c1-end-screen` | Field-book end screen, restyled community sections, final full-run QA |

---

## Prompt 1 — Rules and the server-owned clock

```
Read CLAUDE.md, AGENTS.md, docs/SPEC.md, docs/PLAN.md and docs/DECISIONS.md first and follow them (ponytail skill for server and game logic, one branch, typecheck + lint + test green before merging, never publish, never read .env).

We are implementing a final UI redesign called "Final C1". Its full design source is docs/redesign/final-c1/: read README.md there completely, open reference/index.html in a browser at 390x844 (DevTools device mode) and play it (wrong answers on the first clue: giraffe, hyena, lion, zebra; anything else is correct), and look at every PNG in frames/. Where that folder disagrees with the older Figma handoff in docs/redesign/figma/, the new folder wins. Some of what follows may already exist in the repo (for example a clock or timer). Check the code before building anything, but do not assume any of it is done.

Branch: feat/c1-rules-clock. This prompt is rules and server only. Prompts 2 to 5 build the client. docs/redesign/final-c1/ is in the working tree but not committed yet: make committing it the first commit on this branch (docs: add the Final C1 design source).

1. SPEC delta. Update docs/SPEC.md in this branch to describe Final C1, so later prompts follow SPEC rather than this prompt. Cover:
   - §2: a 30-second clock per clue. A wrong answer breaks a pickaxe and the clock keeps running. Running out breaks a pickaxe and restarts the clock at 30 s on the same clue. Neutral results (empty, reuse, too long, couldn't check) cost nothing and leave the clock alone. The clock stops while a correct-answer reveal waits for Continue.
   - §6.3: the new play screen (header, hanging sign on chains, fuse, answer box, DIG). The phone core-sample summary row and drawer, and the ore dashes, are removed from play.
   - §6.4: the reveal is the full-gauge takeover with the field-book card, and it waits for Continue (button or Enter).
   - §6.5: inline wrong-answer feedback (red edge glow, popup, no interruption), the escalating danger as pickaxes break, and the cave-in (about 3.8 s, replacing the 1.5 s "Caved in" plate).
   - §6.6: the field-book end screen, with the existing community features kept below it.
   - §6.8: the new fonts and the reduced-motion rules from the README.
   Also update docs/DESIGN.md (type, colour, play, reveal, wrong answer, end screen, motion) to point at docs/redesign/final-c1/ as the source, and add a PLAN.md step "Final C1 redesign" with these five prompts as its items.

2. The clock, owned by the server (a reload or a second tab must never reset or extend it):
   - RunState gains the current clue's clock start (epoch ms, or null when stopped).
   - Add POST /api/clock { layer }. It is idempotent:
     - If the run is live on that layer and no clock is running, start one.
     - If a clock is running and not expired, return it unchanged.
     - If it has expired, apply exactly one timeout (break a pickaxe, or end the run as caved in when it was the last) and start a fresh clock if the run goes on.
     - Return { deadline, serverNow, lives, timedOut, run status } and whatever RunResponse/AnswerResult fields the client needs to stay in sync. Put the types in src/shared/api.ts.
     - The client calls it when a clue is on screen and play is possible (after start or resume, after Continue, after the first-run hints are dismissed), and again when its own countdown reaches 0.
   - POST /api/answer: an answer received after the deadline plus a 1.5 s grace is treated as a timeout and not judged. Receipt time counts, so a slow AI judgement never times a player out. A wrong answer leaves the deadline alone. A correct answer stops the clock (null) until the next /api/clock.
   - POST /api/start (resume): return the current deadline and serverNow so the client can show the time left.
   - Timeouts count as a broken pickaxe for scoring (+50 per unbroken pickaxe at the end), the share-text 💥 marks and the run state. They are recorded as a failed attempt on that layer (shown as "time ran out" in the chain). No new Journeys events (SPEC §7: none per input).
   - Keep the submit lock behaviour (409 on a second submit) and make /api/clock safe under the same lock.
   - Tests in src/server/routes/api.test.ts and src/shared/game.test.ts: clock start, idempotent repeat, reload does not reset, expiry breaks exactly one pickaxe however late the call is, timeout on the last pickaxe caves in, an answer inside the grace is judged, an answer after the grace is a timeout, a wrong answer keeps the deadline, a correct answer stops the clock, neutral results change nothing.
   - Make tools/preview/mock.ts support the new route so `npm run preview:local` keeps working.

3. Log any new Devvit API or behaviour you rely on in DECISIONS.md, checked against the current Devvit docs, never from memory.

Done when: SPEC, DESIGN and PLAN describe Final C1; the clock rules are enforced and tested on the server; the old client still works (it can ignore the clock for now); typecheck, lint and test are green; merged to main. End with the report CLAUDE.md asks for.
```

---

## Prompt 2 — Play screen, type and inline wrong-answer feedback

```
Read CLAUDE.md, AGENTS.md, docs/SPEC.md (updated for "Final C1" by the previous prompt), docs/DESIGN.md, docs/PLAN.md and docs/DECISIONS.md first and follow them (Hallmark skill + frontend-design skill for all DOM UI, visuals and animation, never ponytail on visual work; one branch; typecheck + lint + test green; never publish).

The design source is docs/redesign/final-c1/. Read README.md there completely and open reference/index.html at 390x844 and play it. Use Final-C1.dc.html for exact styles, keyframes, timings and copy, and match frames/01 to 05 and 10a/10b pixel for pixel in layout, type and colour. Some of this may already exist in the repo; check the code before building anything, but do not assume any of it is done.

Branch: feat/c1-play-screen. Scope: everything on the play screen except the correct-answer reveal (prompt 3), the danger effects and cave-in (prompt 4) and the end screen (prompt 5).

1. Type, app-wide (feed card and splash too):
   - Instrument Serif italic (display), Schibsted Grotesk 400/700 (body), Graduate (labels), Gochi Hand (field-book hand), Sometype Mono 700 (numbers).
   - Add them with @fontsource packages at exact pinned versions, checked on npm (5.3.1 at the time of writing), the same way tokens.css imports fonts today, latin subset only. Remove EB Garamond and Atkinson Hyperlegible Next.
   - Put the roles and the new colour tokens from the README into src/client/tokens.css.

2. Header:
   - Level number, "of 10", mineral name in its ore colour; three pickaxes (public/icons/pickaxe-whole.svg, pickaxe-broken.svg); "NNN pts"; the sound toggle.
   - Always in front of everything in play (above the sign's chains, the world and later the rockfall).
   - Each group gets the very light black haze from the README so it reads on any art.

3. Hanging sign:
   - Replace the current clue plate with the sign: two chains from the very top edge of the screen with brass brackets, the sign hung from them, swaying ±1° over 5 s around the brackets.
   - Seam label (Graduate, ore colour), clue (Schibsted Grotesk 25 bold), "Every clue above still applies." (hidden on layer 1).
   - It sits over the Phaser world as real DOM text. Keep the existing world, camera and strata.
   - On a new layer the sign drops in on its chains.

4. Answer panel at the bottom:
   - Nothing above the fuse: remove the phone core-sample summary row, its drawer, the ore dashes and the layer count from play.
   - Fuse: a rope that shortens with a flickering spark at its end, and the clock 0:SS on the right, gold, then red and pulsing at 10 s and under. role="timer" with an aria-label of the seconds left.
   - The answer box (single brass border, gold focus ring, Schibsted 20) and the red DIG knob. While checking, DIG shows a spinner and the box keeps focus.
   - One hint line under them. The SPEC §6.2 first-run hints and "Got it" live in this line.

5. Clock wiring (server from prompt 1):
   - Call POST /api/clock when the clue is on screen and play is possible: after start or resume, after the hints are dismissed, after Continue (prompt 3 wires Continue).
   - Count down locally from deadline against serverNow, and call /api/clock again at 0.
   - A timeout result plays the same inline feedback as a miss with "Time’s up. The clock ran out on this clue." and the fuse refills to 0:30.

6. Wrong answer, inline, never a screen:
   - Screen edges flash red (1.6 s).
   - The answer box border turns red and shakes (0.45 s); the box clears and keeps focus.
   - One header pickaxe switches to broken. The existing world crack, clink and the pickaxe snap from DESIGN §13 may stay if they read well with this.
   - The kraft popup slips in 12 px above the panel for 4.5 s and fades. It holds only the broken-pickaxe badge (docs/redesign/final-c1/assets/pickaxe-broken-badge.svg, copy it into public/icons/), "Not quite." in Gochi Hand miss ink, and the reason. Nothing else.
   - The clock keeps running.
   - Neutral lines ("Already used", "Couldn't check that, try again", too long) use the same slip without the red ring, badge or glow, and cost nothing.
   - A new miss restarts every animation.

7. Enter submits. Typing is never blocked by animations.

8. Layouts:
   - Phone: match the frames at 390x844.
   - Check 320x640, 390x440 (keyboard open: the panel stays above the keyboard and nothing important is covered) and desktop 1440x900, where the same composition sits in the existing play column with no desktop-only extras.
   - prefers-reduced-motion: no sway, shake or flicker; same information.

9. Update tools/preview so every state here can be shown, and capture screenshots of each state into docs/screenshots/. Compare them side by side with docs/redesign/final-c1/frames and fix differences.

Done when: frames 01–05, 10a and 10b match on a phone-sized preview; the clock is server-backed; misses and timeouts never interrupt play; checks green; merged to main. Report as CLAUDE.md asks, including the playtest steps on Reddit (npm run dev).
```

---

## Prompt 3 — The correct-answer reveal

```
Read CLAUDE.md, AGENTS.md, docs/SPEC.md (Final C1), docs/DESIGN.md, docs/PLAN.md and docs/DECISIONS.md first and follow them (Hallmark + frontend-design skills for the visuals, ponytail only for logic; one branch; checks green; never publish).

The design source is docs/redesign/final-c1/. Read README.md ("Correct answer: the reveal"), play reference/index.html at 390x844 with any answer other than giraffe/hyena/lion/zebra, and match frames/11a to 12. Take exact timings, keyframes and styles from Final-C1.dc.html. Some of this may already exist in the repo; check before building, but do not assume it is done.

Branch: feat/c1-reveal. Build the reveal that follows a valid answer, replacing the current reveal lockup and points strip (SPEC §6.4 as updated).

1. Keep the strike in the world (impact, ore by band in the rock). Then the answer panel slides down and the sign lifts away, so nothing but the world, the header and the reveal is on screen.

2. In order, with the README's timings:
   - The tape (layer + mineral, the answer on red tape).
   - The full pressure gauge zooming up: 340x196, five zones in the band colours, ticks, RARITY, zone labels in Instrument Serif.
   - The needle sweeping from rest, overshooting and settling on the band, with the band's zone glowing.
   - A light judder.
   - The band name slamming in at 76 px in its band colour with a soft glow (no rays or stripes).
   - The rarity line: "<Rarity word> · N% of diggers found it", or "Estimated" while the band is estimated (SPEC §3.2).
   - The field-book card (B5 notebook style: kraft, ruled lines, spiral holes, slight rotation) tossing in. It holds:
     - a Polaroid of the find with its caption. The sprite follows the band from the current stratum's set in public/world/: Rubble <stratum>-gravel, Nugget -nugget, Pocket -geode, Vein -vein, Mother Lode -lode.
     - a "FIND NN" tag
     - the player's own answer in Gochi Hand
     - the band in its paper ink (README colour table)
     - the rarity line
     - a dashed rule
     - the existing one dry flavour line
     - "base + bonus Band" in Sometype Mono
     - a dark "+pts" tag
   - "+pts" flying into the header score, which then updates.
   - The red Continue button, the same knob and Graduate type as DIG: "ON TO NN ↓", or "SEE YOUR DIG" after layer 10. Under it, "or press Enter".

3. The reveal waits for the player:
   - Continue (button or Enter) descends the camera to the next layer, drops the next sign in, brings the panel back, focuses the answer box and calls POST /api/clock.
   - An Enter during the animation finishes it at once; the next Enter continues.
   - Focus stays in the answer box so Enter works without the mouse.
   - The clock is stopped the whole time (prompt 1 rules).

4. Layer 10 cleared: Continue goes to the end screen (prompt 5 builds it; until then, the current end screen).

5. Sound: keep strike, and add the existing chime as the band slams (louder bands, same sound). No new audio files unless tools/make-sounds.ts can generate them.

6. prefers-reduced-motion: no zoom, sweep, judder or toss. The gauge appears with the needle already on the band, and the band and card fade in. Same information and the same wait for Continue.

7. Accessibility: announce "<Band>, <rarity>, +N points, total T" once via a live region. Continue is a real button with a visible focus ring.

8. Check every band at every stratum with the preview harness (all five find sprites, all band colours and paper inks). Check estimated and non-estimated bands, a long answer (40 characters wraps cleanly in the card), 320x640, 390x440 and desktop. Save screenshots to docs/screenshots/ and compare with frames/11a–12.

Done when: the reveal matches the frames, waits for Continue, never shows the clock running, and works for every band and stratum; checks green; merged to main. Report as CLAUDE.md asks.
```

---

## Prompt 4 — Danger by pickaxes left, and the cave-in

```
Read CLAUDE.md, AGENTS.md, docs/SPEC.md (Final C1), docs/DESIGN.md, docs/PLAN.md and docs/DECISIONS.md first and follow them (Hallmark + frontend-design for the effects, ponytail for any logic; one branch; checks green; never publish).

The design source is docs/redesign/final-c1/. Read README.md ("Danger rises as pickaxes break" and "Cave-in"), play reference/index.html at 390x844, and miss with giraffe, then hyena, then lion to see each stage and the cave-in. Match frames/05 to 09. The exact loops, sizes, delays and keyframes (drop, pile, puff, quakeS/M/L, bury, gutter, gutterOut) are in Final-C1.dc.html. Some of this may already exist; check before building, but do not assume it is done.

Branch: feat/c1-danger-cave-in.

1. Danger driven by pickaxes left (it follows the server's lives, so a resumed run shows the right stage at once):
   - 3: nothing.
   - 2: three small rocks (10–16 px), one about every 2.3 s on a 7 s loop, each with a dust puff where it starts; a light 2 px shake about every 7 s; a 15% dust haze at the top; the lamp dims the edges 22% and gutters (flickers dark) about every 5 s.
   - 1: six medium rocks (18–30 px) on a 4 s loop; a 4 px shake about every 4 s; 30% haze; the edges dim 42% and the lamp gutters about every 2.6 s.
   - Rocks use the current stratum's rock sprites from public/world/ (<stratum>-rock / -gravel) and fall over the world and the panel, but behind the header and the wrong-answer popup.
   - The shake moves the whole play screen except the header, so the score and pickaxes stay readable.
   - Everything pauses during the correct-answer reveal and resumes after Continue.
   - Use CSS transforms and opacity only (or Phaser if world.ts already has a cheap debris system that matches the look). Keep 60 fps on a mid-range phone: no layout thrash, no filters animated per frame.

2. Cave-in, when the last pickaxe goes by a miss or by the clock:
   - About 20 large rocks (34–72 px) fall 0.13 s apart and pile at the bottom.
   - Continuous hard shake (8 px).
   - The lamp sputters out (gutterOut).
   - A dark dust curtain thickens to black over 3.4 s.
   - "CAVE-IN!" (Graduate 56, bone with a dark offset shadow) slams in at 1.5 s, then "Get out, digger!" (Gochi Hand) at 2.1 s.
   - The last miss's popup stays readable at the start.
   - Input and DIG are disabled throughout.
   - Then the end screen at about 3.8 s. It replaces SPEC's old 1.5 s "Caved in" plate, as updated in prompt 1.
   - Sound: layer the existing strike/descend sounds for the rumble and stop the Uranium hum if playing. A new rumble only if tools/make-sounds.ts can generate it.

3. prefers-reduced-motion: no falling rocks, shake or flicker. The haze and lamp dimming still step up with each lost pickaxe. The cave-in becomes a fade to dark with the same two lines and timing.

4. Accessibility: when a stage starts, add nothing to screen readers beyond the pickaxe count already announced. The cave-in announces "The shaft caved in."

5. Check with the preview harness: each stage at every stratum (the right rock sprites), a timeout on the last pickaxe, a resumed run at 1 pickaxe, 320x640, 390x440 and desktop. Profile one minute at 1 pickaxe in Chrome DevTools with 4x CPU throttling and record the result in QA.md. Save screenshots to docs/screenshots/ and compare with frames/05–09.

Done when: the three stages and the cave-in match the frames and run smoothly; reduced motion is respected; checks green; merged to main. Report as CLAUDE.md asks.
```

---

## Prompt 5 — Field-book end screen and the final full-run pass

```
Read CLAUDE.md, AGENTS.md, docs/SPEC.md (Final C1, §6.6 and §6.7), docs/DESIGN.md, docs/PLAN.md and docs/DECISIONS.md first and follow them (Hallmark + frontend-design; ponytail for logic; one branch; checks green; never publish).

The design source is docs/redesign/final-c1/. Read README.md ("End screen"), play reference/index.html to the cave-in and the end screen, and match frames/09-end-screen-shift-log.png. Styles are in Final-C1.dc.html (the shift-log page markup under the "over" state). Some of this may already exist; check before building, but do not assume it is done.

Branch: feat/c1-end-screen.

1. The field-book page leads the end screen. It tosses in over the dark mine, after the cave-in or after Continue on layer 10, and shows how the player went:
   - Kraft page with spiral holes and ruled lines, slightly rotated.
   - "SHIFT LOG · #N" tag (Graduate on paper) and the puzzle's UTC date (Sometype Mono).
   - Headline (Instrument Serif 38): "The shaft caved in." or "You reached the bottom." when all 10 are cleared.
   - "Made it to level NN · <Mineral> with N finds." (Gochi Hand).
   - One row per layer in order:
     - number, stratum rock icon, the player's own answer (hand), band (paper ink), "+points";
     - failed attempts struck through in red under their layer, including "time ran out";
     - unreached clues listed faintly with their clue text;
     - the example final answer, as SPEC §6.6 requires.
   - A pickaxe-bonus row ("+50 × N unbroken pickaxes").
   - The total in the dark gold tag.
   - "A new shaft opens in HH:MM:SS" with the live countdown to 00:00 UTC (this replaces the separate countdown line in §6.7).
   - Long runs scroll inside the screen, not the page.

2. Below the page, the existing end-screen features keep working, restyled on the same kraft, type and inks (no feature removed):
   - rare finds, streak, the graveyard depth chart with YOU and its screen-reader readout, "You dug deeper than X%";
   - the share text with copy;
   - "Discuss in comments", the once-only join prompt and the flair button.
   - Replace the old end-screen core-sample illustration and specimen tags with the page's rows, as SPEC now says.

3. The bottom red button keeps the reference's knob style. In the real game it is "SHARE YOUR DIG": it copies the share text and confirms "Copied" (the reference's "BACK TO THE SURFACE" restarts the mock and does not apply). Enter triggers it. Secondary actions use the kraft style.

4. The already-played view (SPEC §6.7) opens straight onto this end screen with the countdown.

5. Final full-run pass across prompts 1 to 5, on a phone-sized preview and then on Reddit with npm run dev:
   - Play from the feed card through every state: start, timeout, misses at each danger stage, a correct reveal for each band, Continue, cave-in, end screen, reload mid-run (clock and danger stage resume correctly), already played, and a cleared 10-layer run.
   - Compare against every frame in docs/redesign/final-c1/frames.
   - Check 320x640, 390x440, desktop 1440x900, reduced motion, keyboard-only play (Enter everywhere), screen reader labels, and console errors.
   - Fix what you find. Record the pass in docs/QA.md, update PLAN.md's "Final C1 redesign" step, and refresh docs/screenshots/.

Done when: the end screen matches frame 09 and keeps every SPEC §6.6 feature; the full run plays end to end on Reddit; checks green; merged to main. Report as CLAUDE.md asks, with the playtest URL and steps.
```
