# QA (step 11)

Run 23 Nov 2026 (Sydney) / 22 Nov UTC on branch `chore/submission`. Puzzle under test: #15 (2026-11-22, "Name an animal").

## How it was tested

| Where                                                                                                                                                             | What it covers                                                                                                                              | Status                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Headless Chrome 131, scripted** (`qa.mjs` in the session scratchpad, puppeteer-core) against the real `/api` routes on a local Vite server with in-memory Redis | Phone emulation 390×780 at DPR 3, touch, Android UA, **CPU throttled 4×** as a stand-in for a mid-range phone; desktop 1440×900 unthrottled | Done, results below                                                                                                        |
| Unit and route tests (`npm run test`, 97 tests)                                                                                                                   | Every SPEC rule, the judge with a stubbed `fetch`, no-judge mode, timeouts, races                                                           | Green                                                                                                                      |
| **Reddit desktop (logged in and logged out)**                                                                                                                     | The uploaded canonical app in r/UnearthDaily                                                                                                | **Not done here.** The session's built-in browser refuses reddit.com and Claude in Chrome was not connected. See "By hand" |
| **Reddit app, iOS and Android**                                                                                                                                   | Webview, keyboard, audio, haptics, real frame rate                                                                                          | **Not done here.** No Android emulator image exists on this machine and no iOS device. See "By hand"                       |

Local numbers come from a fast desktop CPU with throttling, served unbundled by Vite's dev server. They show relative cost and catch regressions; they are not a phone measurement.

## Results

### Load time

|                                                                        |          Size (gzip) |                                                                          Local, 4× CPU throttle |
| ---------------------------------------------------------------------- | -------------------: | ----------------------------------------------------------------------------------------------: |
| Feed card (`splash.html` + `default.js` + `default.css` + `strata.js`) |                ~8 KB |                                                  text on screen in **444 ms** (cold dev server) |
| Game (`game.js`, Phaser included)                                      | 375 KB (1.44 MB raw) | input usable in **837 ms** after navigation, including `/api/start` with 300 ms of fake latency |
| Fonts (4 latin `.woff2`)                                               |              ~150 KB |                                                              loaded before the rock is lettered |

- `game.js.map` (11 MB) is uploaded too but is only fetched when dev tools are open.
- Feed card budget (DECISIONS: under 1 s, Lighthouse mobile 80+): size is far inside it. **Lighthouse not run** (it needs the post's real webview URL).

### Frame rate (local, 4× throttle, phone viewport at DPR 3)

| Moment                                 | Frames/s |   p95 frame |                             Worst frame |
| -------------------------------------- | -------: | ----------: | --------------------------------------: |
| Opening descent (Surface to layer 1)   |      121 |      8.4 ms |                                  8.5 ms |
| Idle on a layer                        |   82–117 | 8.5–10.2 ms | 387 ms once (lazy stratum texture draw) |
| Strike: shake, debris, chisel, descend |  103–119 | 8.4–10.1 ms |                                 19.6 ms |
| Desktop 1440×900, no throttle          |      104 |     10.1 ms |                                 10.9 ms |

Headless Chrome isn't capped at 60, so frames/s above 60 just means headroom. One 387 ms frame while idle came from drawing an upcoming stratum texture; it's a single hitch at 4× throttle, not seen during strikes. **Real-phone frame rate is still unmeasured** (PLAN step 7 asked for 60 fps on a mid-range phone).

### Final C1 danger at one pickaxe (9 Dec 2026)

One minute on Iron at one pickaxe (six rocks on a 4 s loop, the 4 px shake, haze, lamp and gutter all running), headless Chrome with Playwright and CDP, 390×780 at DPR 3, touch, **CPU throttled 4×**, the clock held off with the preview's `clock-at`. Compared with the same minute on `main` before this branch (no danger effects). Not Chrome DevTools by hand, and not a phone.

|                        | Frames/s | p95 frame | Worst frame | Frames over 20 ms | Layouts | Style recalc | Main thread busy |
| ---------------------- | -------: | --------: | ----------: | ----------------: | ------: | -----------: | ---------------: |
| One pickaxe, danger on |     59.3 |   16.7 ms |      333 ms |                 3 |      60 |        5.6 s |           15.1 s |
| Same minute on `main`  |     58.3 |   16.7 ms |      467 ms |                 6 |      60 |        1.5 s |            8.7 s |

- Frame rate holds at the 60 fps cap; the worst frames are the same one-off hitches as before (a stratum texture drawn while idle).
- **No layout thrash:** layouts stay at one a second (the clock's text), with or without the danger.
- The cost is style recalculation, about 1.6 ms a frame at 4× throttle (the rocks' keyframes use `var()` for their fall and turn). It stays inside the frame budget; if a real phone stutters, give each rock literal keyframes through the Web Animations API.
- The cave-in's animations stay in step with its timer at 4× throttle (their clocks within about 50 ms of the timer); in the captures the end screen came at 3.87–4.02 s.

### Final C1 end screen and full run (9 Dec 2026)

Local preview (`npm run preview:local`, the mock server) at 390×844, then 320×640, 390×440 and 1440×900; reduced motion in Playwright. Screenshots in `docs/screenshots/final-c1/` (`09-end-screen-shift-log`, `c1-end-*`).

| Check | Result |
| --- | --- |
| Frame 09 run (5 cleared, two misses and a timeout on 06) | Shift log matches the frame: tag, date, headline, "Made it to level 06 · Iron with 5 finds.", five rows, misses struck through under 06 with "time ran out", 07–10 faint with their clues, total tag |
| Live cave-in from 1 pickaxe (resumed run) | Clock resumed at its time left, danger at 1-pickaxe stage, a miss caved in, CAVE-IN! then the log tossed in at about 3.8 s |
| Cleared 10-layer run, Enter through the last reveal | "SEE YOUR DIG" → "You reached the bottom.", level 10 · Uranium with 10 finds, +1500 fits, example answer hidden when it is the player's own |
| Already played (reload after the end) | Opens straight onto the end screen with the live countdown |
| Enter on the end screen | Presses SHARE YOUR DIG; in the automated pane the clipboard is blocked, so it fell back to selecting the share text and said so ("SELECT AND COPY") |
| 320×640 | **Fixed:** "hippopotamus" split mid-word; hand and band type step down and words no longer break mid-letter |
| 390×440 | **Fixed:** the knob took a quarter of the screen; it is 52 px with no "or press Enter" on short screens |
| 1440×900 | The two pages lie side by side; knob centred at the foot |
| Graveyard | **Fixed:** YOU overlapped the longest bar; it now sits past the track |
| Join / flair buttons | **Fixed:** Graduate lost the case of r/UnearthDaily; kraft buttons use the body face |
| Reduced motion | Log, second page and knob fade in place (animation `lift` only) |
| Screen readers | Headline focused on arrival; rows are an ordered list "Your shift, layer by layer"; the countdown is `role="timer"` named in hours and minutes (the name changes once a minute); graveyard counts read out |
| Console | No errors (the preview server's favicon 404 only) |

### Final C1 on Reddit (8–9 Dec 2026, playtest v0.0.4.20)

`npm run dev` on r/UnearthDaily (the canonical app, so the dev reset and jump tools refuse there), in a signed-in Chromium at 412×900, 320×640 and 1440×900. Played #31 (23:25 UTC, a run already started) and #32 fresh from its 00:00 UTC post. Screenshots: `docs/screenshots/final-c1/c1-reddit-*`.

| Check | Result |
| --- | --- |
| Feed card | **Fixed:** every world SVG (surface art, strata rocks) showed a broken image. The webview host sniffs the `<?xml` prolog and serves `application/xml`, which `<img>`/`<image>` refuse; the prolog is removed from all 77 files. After: all images load, "9 December · be the first digger today", clue 1, Play |
| Resume with an expired clock (#31) | Exactly one pickaxe broke, "Time’s up." popup, clock back at 0:30 on the same clue |
| Fresh run, no input (#32) | Clock ran out: one pickaxe, popup, clock reset; danger stage 2 |
| Clock under 10 s | Digits turn `#ff6a4d` |
| Correct answer | Reveal (gauge, Rubble, "Everywhere · Estimated", card), Enter continued to 02 |
| Miss, real AI judge | "banana" at 02: Gemini verdict in 1.3 s ("bananas do not contain flour"), pickaxe broke, focus kept, box cleared, danger stage 1 |
| Reload mid-run | 0:18 before, 0:09 nine seconds later: the clock was not reset; level, pickaxes, score and danger stage 1 came back |
| Cave-in by a miss (#31) and by the clock on the last pickaxe (#32) | CAVE-IN!, then the shift log; misses and "time ran out" struck under their layer; unreached clues faint |
| End screen | Headline focused; Enter pressed SHARE YOUR DIG and it said "COPIED" (clipboard allowed in the Reddit webview), back after 2.5 s; graveyard with YOU, "deeper than", comment note, flair button; join prompt hidden (already shown once to this account) |
| Already played | Play reopened straight onto the shift log with the live countdown |
| 320×640 | No horizontal overflow; rows fit |
| Desktop 1440×900 | Reddit opens the expanded view in a 375×596 modal, so desktop players get the phone layout; it fits |
| Console | **Fixed:** `navigator.vibrate` before the first tap (a resumed run's timeout) logged an error; `buzz()` now waits for user activation. Remaining errors are Reddit's (playtest log socket to localhost, preload warnings) and one "focus-without-user-activation" when the game opens, which only means the input can't take focus before a tap |

Not pressed: Discuss in comments (it posts as the signed-in account) and the flair button (it changes the account's flair).

**Not checked on Reddit:** a cleared 10-layer run (both runs this account had there have ended, and the reset tool refuses on the canonical app; checked locally above), reduced motion, the mobile apps, VoiceOver or TalkBack.

**Found, not changed:** a second app, `unearth-dev-khushi` (v0.0.6.42), is installed on r/UnearthDaily and makes its own daily post, so the public demo sub shows two "#32" posts with different puzzles ("Name a food" from `unearth-daily`, "Name a vehicle" from the dev app). It should be uninstalled from the demo subreddit before judging.

**Test-setup note:** with the browser window in the background Chromium throttled animation frames to about 1.5 fps, which stretched the opening descent (and so the first clock start) to about 23 s; with the window in front it ran at full rate.

### Keyboard overlap

With the visual viewport cut to 390×440 (an open phone keyboard): input and Dig sit at 380–428 px, inside the 440 px screen; the clue falls back to the DOM copy above them; no horizontal scroll (document width 390).

**Fixed during QA:** tapping Dig moved focus from the input to the button, which on a phone closes the keyboard, jumps the layout, and reopens it a moment later when the answer is checked. Dig now ignores the focus change on `pointerdown` while the input is focused (`src/client/game.ts`). After the fix a touch tap on Dig leaves focus in the input (`blurredDuringTap: false`). Keyboard and screen-reader activation are unchanged.

### Double taps

Two taps on Dig plus Enter inside 100 ms sent **one** `/api/answer` request and cleared one layer (client `busy` flag; the server also locks per user and rejects a stale layer with 409, covered by tests). **Fixed during the audit:** two presses of "Discuss in comments" from two tabs could post twice; the server now claims the comment before posting (`posts one comment when pressed twice at once` test).

### Resume mid-run

Reload at layer 3 with 2 pickaxes: same layer, pickaxes, pips and 2-link core sample come back; the score counts up again from 0 to its value (cosmetic).

### Offline and AI failure

| Case                      | Result                                                 |  Time | Pickaxes  |
| ------------------------- | ------------------------------------------------------ | ----: | --------- |
| No `geminiApiKey` (no AI) | "Couldn’t check that, try again"                       | 0.4 s | unchanged |
| Gemini call hangs         | "Couldn’t check that, try again" after the 8 s abort   | 8.4 s | unchanged |
| Gemini says invalid       | "“quokka reject”: Not quite, digger. 2 pickaxes left." | 0.4 s | one broke |
| Pool answer, no AI at all | strike, layer cleared                                  |     — | unchanged |
| Reused answer             | "Already used this run. Try another."                  |     — | unchanged |
| Empty input               | "Type an answer first."                                |     — | unchanged |

Focus returned to the input after every case. If `/api/start` itself fails (network off), the game shows the error with a "Try again" button; the feed card keeps its Play button when `/api/feed` fails.

### Empty-data cold start

- Empty Redis: the feed card reads "Be the first digger today"; the first run shows the Surface opening and the two first-run hints; no errors.
- **No puzzle for the day:** `/api/feed` 404 → the card shows its tagline and Play; `/api/start` 404 → "No puzzle today" with Try again; the 00:00 UTC job throws "No puzzle for <day>" and makes no post. Nothing crashes, but there's nothing to play. **Puzzle files currently end on 2026-12-13.** See "By hand".

### Accessibility

- **Contrast:** Hallmark render lint at 375/1280/1440/1920 found the answer field's edge at 1.63:1; it now uses `--color-muted` (≥3:1, WCAG 1.4.11). Text contrast passes (lowest 4.9:1, lettering on Clay, from DESIGN.md).
- **Focus:** every control shows a 2 px survey-red ring on keyboard focus (`:focus-visible`), seen on Mute after Tab.
- **Screen-reader names on the HUD and input:** Mute "Mute sound" (`aria-pressed`), input labelled "Your answer" and described by the layer line and clue, Dig "Dig". Pickaxes `role="img"` "2 of 3 pickaxes left". **Fixed:** the layer pips were an unlabelled list of 10 empty items; now `role="img"` "2 of 10 layers cleared". **Fixed:** the score read "pts" as letters; it now says "points" to screen readers. Live regions: `#status-text`, `#result`, `#announce`.
- **Reduced motion:** strike and pacing run without shake or camera sweeps (existing; screenshot `docs/screenshots/11-reduced-motion-uranium-strike.jpg`).
- **Not done:** a pass with VoiceOver or TalkBack on a phone.

## By hand (on Reddit)

Open the demo post on each surface and tick these off:

| Check                                                                     | Desktop (logged out) | Desktop (logged in) | iOS app | Android app |
| ------------------------------------------------------------------------- | -------------------- | ------------------- | ------- | ----------- |
| Feed card shows number, date, clue 1, players, Play                       |                      |                     |         |             |
| Logged out: Play asks to log in, nothing breaks                           |                      | n/a                 |         |             |
| Play opens the game; first input usable in under ~2 s                     |                      |                     |         |             |
| Keyboard: input and Dig stay visible, keyboard stays open between answers | n/a                  | n/a                 |         |             |
| A pool answer strikes; sound plays after the first tap; Mute works        |                      |                     |         |             |
| A non-pool answer gets a real Gemini verdict (not "Couldn’t check")       |                      |                     |         |             |
| Leave mid-run, reopen: run resumes                                        |                      |                     |         |             |
| Finish: end screen, Copy, Discuss in comments, flair                      |                      |                     |         |             |
| Smooth during strikes (no visible stutter)                                |                      |                     |         |             |
| VoiceOver / TalkBack read the pickaxes, pips, clue and input              | n/a                  | n/a                 |         |             |
