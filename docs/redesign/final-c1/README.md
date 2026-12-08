# Final C1: the play, reveal, cave-in and end-screen redesign

This folder is the design source for the redesign prompts in [PROMPTS.md](PROMPTS.md). It replaces the Figma handoff for everything it covers. Where this folder and the older Figma frames disagree, **this folder wins**.

## What is here

| Path | What it is |
| --- | --- |
| `reference/index.html` | A runnable reference of the final design. Open it in a browser at 390×844 (DevTools device mode). Mock data and a mock judge; it is a design reference, not code to copy. |
| `Final-C1.dc.html` | The design-canvas source the reference is built from. Read it for exact styles, keyframes, timings and copy: the markup is the `<x-dc>` block, the logic is the `Component` class at the bottom (`renderVals()` returns every value the markup uses). |
| `frames/*.png` | Screenshots of every state at 390×844 @2x, taken from `reference/index.html` (list below). |
| `assets/pickaxe-broken-badge.svg` | The redrawn broken pickaxe used in the wrong-answer popup badge (the old `pickaxe-broken.svg` had its head clipping the handle). |
| `reference/assets/`, `reference/fonts/` | Copies of the art and font files the reference uses. The real art already lives in `public/world/` and `public/icons/`; fonts come from `@fontsource` packages. |

### Reference: how to drive it

- Tap the answer box (the mock starts its clock on first tap; the real game starts it when the clue is shown, see "Clock" below).
- Wrong answers on the first clue: `giraffe`, `hyena`, `lion`, `zebra`. Anything else is a correct answer. Level 07 misses: `giraffe`, `rhino`, `african buffalo`. Level 08: `gazelle`, `dikdik`.
- Enter digs, and Enter continues from the reveal and the end screen.
- In DevTools, `__comp.setState({ secs: 3 })` jumps the clock to 3 seconds.

### Frames

| Frame | State |
| --- | --- |
| `01-idle-three-pickaxes` | Play, 3 pickaxes, clock not started |
| `02-typing-clock-running` | Typing, fuse burning |
| `03-checking` | Dig pressed: spinner in the DIG button while the answer is checked |
| `04-wrong-answer-popup-two-pickaxes` | Wrong answer: red edge glow, red answer border, kraft popup, header pickaxe broken |
| `05-two-pickaxes-small-rockfall` | 2 pickaxes: small rocks, light haze |
| `06`, `07` | 1 pickaxe: medium rocks, thicker haze, lamp dims and gutters |
| `08a`–`08c` | Last pickaxe lost: cave-in (large rocks pile, hard shake, lamp out, "CAVE-IN!") |
| `09-end-screen-shift-log` | End screen field-book page |
| `10a`, `10b` | Clock under 10 s (red, pulsing), then "Time’s up." popup and the clock reset to 0:30 |
| `11a`–`11d` | Correct answer reveal: gauge zoom, needle settles, band and field-book card, Continue |
| `12-next-level-silver` | After Continue: next clue on the sign, clock running |

## Type

All five are Google Fonts, bundled with `@fontsource` (pin exact versions, as `package.json` already does). They replace EB Garamond and Atkinson Hyperlegible Next everywhere, including the feed card and splash.

| Role | Family | Used for |
| --- | --- | --- |
| Display | **Instrument Serif** italic 400 | band names, mineral names, headlines ("The shaft caved in."), gauge zone labels |
| Body | **Schibsted Grotesk** 400 / 700 | clue (25 px bold), body text, hints, input text (20 px) |
| Labels | **Graduate** 400 | stencil caps: seam label, FUSE, DIG, buttons, tags, "CAVE-IN!" |
| Hand | **Gochi Hand** 400 | anything written in the field book: answers, flavour lines, popup lines |
| Numbers | **Sometype Mono** 700 | level number, score, clock, points, totals |

## Colour

The existing tokens stay (chrome `#1a1512` / `#1d1815`, panel `#26201d`, bone `#efe6d2`, survey red `#b3291b`, brass `#8c6a3f` / `#b08a56`, stratum ore colours). New ones:

| Token | Value | Use |
| --- | --- | --- |
| kraft | `#c9a874`, ruled with `rgba(255,255,255,.25)` every 26 px | field-book pages and popups |
| kraft ink | `#2b1e10` | text on kraft |
| paper | `#fbf8f0` / `#f4efe4` | Polaroid frame, FIND tag |
| alarm | `#e0533f`, glow `rgba(224,64,40,.75)` | wrong-answer edge glow, answer border, popup ring |
| miss ink | `#8a1f12` | "Not quite." on kraft |
| clock gold / clock red | `#f0c64a` / `#ff6a4d` (at 10 s and under) | clock digits and spark |
| band inks on paper | Rubble `#3a3530`, Nugget `#7a3a0e`, Pocket `#1d3f73`, Vein `#4b1f7a`, Mother Lode `#6b4a00` | band names written on kraft |

Band colours and glows on dark stay as SPEC §3.2 (`#b9b0a3`, `#f39a4a`, `#6fa8ff`, `#c88bff`, `#ffd54f`).

## Layout (phone, 390×844 reference)

Top to bottom, over the world (the reference uses one static iron-shaft frame; the real game keeps the Phaser world):

1. **Header** (always in front, `z-index` above everything in play): left, level number (Sometype Mono 42) + "of 10" + mineral name (Instrument Serif, ore colour); right, three pickaxe icons, score "201 pts", sound toggle (44×44). Each group sits on a very light black haze (`background: rgba(0,0,0,.22); box-shadow: 0 0 18px 8px rgba(0,0,0,.22)`, radius 12) plus a top gradient, so it reads on any art.
2. **Hanging sign**: two chains from the very top edge of the screen (brass brackets at the top), 298 px wide sign 128 px from the top, brass 3 px border, rivets, swaying ±1° over 5 s around the brackets. Seam label "06 · IRON SEAM" (Graduate 16, ore colour), clue (Schibsted Grotesk 25 bold), "Every clue above still applies." (14, not on layer 1).
3. **Answer panel** (bottom, 164 px tall, `#26201d`, 2 px brass top rule; nothing else above the fuse, no ore strip, no layer count):
   - **Fuse**: "FUSE" label, a rope that shortens left to right with a flickering spark at its end, clock `0:30` on the right.
   - **Answer box** (64 px, 2 px brass border, radius 10, gold focus ring) and a red **DIG** knob (76×64).
   - One hint line under them (14 px).
4. **Wrong-answer popup**: a kraft slip 12 px above the panel, rotated −1°, red ring and glow, the broken-pickaxe badge on the left (44 px dark disc, red ring), then "Not quite." (Gochi Hand, miss ink) and the reason. Nothing else.

On desktop, keep the existing desktop arrangement and put this exact phone composition in the play column. Do not invent desktop-only elements.

## Behaviour

### Clock

- 30 seconds per clue, shown as the fuse and `0:SS`. Red and pulsing at 10 s and under.
- A **wrong answer** breaks a pickaxe and the clock **keeps running** (no reset).
- **Running out** breaks a pickaxe, shows "Time’s up. The clock ran out on this clue." and resets the clock to 0:30 on the **same** clue.
- The clock stops while the correct-answer reveal waits for Continue, and starts again when the next clue is on screen.
- Neutral results (empty, already used, too long, "Couldn't check that, try again") cost nothing and do not touch the clock.
- The server owns the clock (a reload must not reset it). See PROMPTS.md prompt 1.

### Wrong answer (no popup screen, no interruption)

- DIG shows a spinner while the server checks (pool, cache or AI judge).
- On a miss: the screen edges flash red (1.6 s), the answer box border turns red and shakes (0.45 s), one header pickaxe switches to broken, the box clears and keeps focus, and the popup shows for 4.5 s then fades. Typing never blocks.

### Danger rises as pickaxes break

| Pickaxes left | Rocks | Shake | Haze | Lamp |
| --- | --- | --- | --- | --- |
| 3 | none | none | none | steady |
| 2 | 3 small rocks (10–16 px), one about every 2.3 s, each with a dust puff where it starts | light (2 px) about every 7 s | 15 % | edges dim 22 %, gutters (flickers dark) about every 5 s |
| 1 | 6 medium rocks (18–30 px), more often (4 s loop) | stronger (4 px) about every 4 s | 30 % | edges dim 42 %, gutters about every 2.6 s |
| 0 | cave-in (below) | | | |

Rocks use the current stratum's rock sprites and fall behind nothing but the header. Everything stops during the correct-answer reveal.

### Cave-in (last pickaxe lost, by a miss or by the clock)

About 20 large rocks (34–72 px) fall 0.13 s apart and pile at the bottom. The screen shakes hard (8 px, continuous), the lamp sputters out, and dust thickens to black over 3.4 s. "CAVE-IN!" (Graduate 56) slams in at 1.5 s and "Get out, digger!" (Gochi Hand) follows at 2.1 s. The end screen follows at about 3.8 s. Input and DIG are disabled throughout.

### Correct answer: the reveal

The panel slides down and the sign lifts away (0.4 s) so only the world shows, then:

| t (s) | Step |
| --- | --- |
| 0.15 | Tape: "06 · Iron" + the answer on a red tape |
| 0.05–0.5 | Full pressure gauge zooms up (340×196, five zones Rubble → Mother Lode, ticks, "RARITY") |
| 0.45–1.55 | Needle sweeps from rest, overshoots and settles on the band; the zone glows at 1.3 |
| 0.5 | Light screen judder |
| 1.2 | Band name slams in, Instrument Serif 76 in the band colour with a glow (no rays or stripes) |
| 1.45 | "Scarce · 7.2% of diggers found it" ("Estimated" while the band is estimated) |
| 1.6 | Field-book card tosses in (kraft, spiral holes, rotated −1.2°): Polaroid of the find sprite with its caption, "FIND 06" tag, the answer (hand), band (band ink), rarity line, dashed rule, the flavour line, "100 + 50 Pocket" and a dark "+150" tag |
| 2.0 | Red **ON TO 07 ↓** button (same knob style and Graduate type as DIG) and "or press Enter" |
| 2.3 | "+150" flies up into the header score |

The find sprite follows the band, from the current stratum's set in `public/world/`: Rubble gravel, Nugget nugget, Pocket geode, Vein vein, Mother Lode lode. The reveal **waits** for Continue (button or Enter). An Enter during the animation finishes it at once, and a second Enter continues. Continue then descends to the next layer.

### End screen

A kraft field-book page tosses in over the dark mine:

- "SHIFT LOG · #28" tag and the date.
- Headline: "The shaft caved in." (or "You reached the bottom." for a cleared run).
- "Made it to level 06 · Iron with 5 finds."
- One row per layer: number, stratum rock icon, your answer (hand), band (band ink), points. Failed attempts are struck through under their layer; unreached clues are shown faintly.
- The total in a dark tag, and "A new shaft opens in …" with the live countdown to 00:00 UTC.

Below the page, the existing end-screen sections (share text and copy, comments, join, flair, streak, graveyard, "deeper than X%", example final answer) stay, restyled on the same kraft and type. The bottom red button keeps the reference's style (prompt 5 says what it does in the real game).

## Accessibility and reduced motion

- The clock is `role="timer"` with an `aria-label` of the seconds left. The popup is `role="status"`. The input keeps focus through misses. Targets are at least 44 px.
- Under `prefers-reduced-motion`: no falling rocks, shake, sway or flicker. Haze and lamp dimming still step up with lost pickaxes. The cave-in becomes a fade to dark with the same text. In the reveal the gauge appears with the needle already on the band and the card fades in. The information and timings stay the same.
