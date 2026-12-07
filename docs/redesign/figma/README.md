# Unearth redesign: Figma handoff

The Figma designs in this folder are the visual source of truth for the redesign. Build the game so that, state for state, it looks like these frames. Game rules, flow, API and copy stay as in `docs/SPEC.md`; where a frame needs different behaviour, propose a SPEC change rather than diverging silently (see "Known SPEC deltas" below).

## What is here

| Path | What it is |
| --- | --- |
| `pdf/` | The five Figma PDFs, unchanged (vector originals; open them to zoom or read exact text) |
| `pdf/01-art-direction-and-eleven-strata.pdf` | Style frame, type, the 11-strata swatch board (rock, wall boulders, ore per band, props), surface panorama, rarity and chrome colours |
| `pdf/02-phone-numbered-screens-and-states.pdf` | Every phone state at 390×844 (feed card 390×512, small 320×300) |
| `pdf/03-desktop-1280x800.pdf` | Every desktop state at 1280×800 |
| `pdf/04-component-sheets.pdf` | Instruments and form, five kinds of find, minerals and fossils, plates and specimens |
| `pdf/05-motion-storyboards-and-reduced-motion.pdf` | Keyframe storyboards for every sequence, the timing table, reduced motion |
| `boards/art-direction.png`, `boards/components.png` | The two boards above as images (1.5× and 2×) |
| `frames/phone/NN-*.png` | Each phone frame cut out at 2× (measure in px ÷ 2) |
| `frames/desktop/NN-*.png` | Each desktop frame at 1× |
| `frames/motion/*.png` | The motion sheet cut into storyboard rows, plus the timing panel |

Frame numbers are shared between phone and desktop: `15-reveal-pocket-african-buffalo-iron.png` is the same state on both.

## Frame index

| # | State | Phone | Desktop |
| --- | --- | --- | --- |
| 01 | Layer 1 Dirt with first-run hints ("Every clue builds on the last. / Each answer can only be used once." + Got it) | ✓ | ✓ |
| 02–10 | Clue state for layers 2–10 (Clay … Uranium); 06 phone shows the chain drawer open | ✓ | ✓ |
| 11–19 | Strike reveal per band: Nugget octopus, Rubble penguin, Rubble lion, Nugget hippo, Pocket african buffalo, Vein oribi, Pocket tsessebe, Vein sable antelope, Mother Lode bontebok | ✓ | ✓ |
| 20, 21 | Feed card (inline post 390×512): Play, and closed-day "See your dig" | ✓ | – |
| 22, 23 | Opening: Surface with headframe; descent into Dirt with hints | ✓ | ✓ |
| 24 | Typing "octopus" (phone: keyboard open) | ✓ | ✓ |
| 25, 26 | Wrong answer "hyena": impact (word hits wall, crack) and settled (reason line, pickaxe broken) | ✓ | ✓ |
| 27 | Wrong answer "giraffe" at Iron, one pickaxe left | ✓ | ✓ |
| 28, 29 | Neutral feedback: "Already used", "Couldn't check that, try again" (no pickaxe lost) | ✓ | ✓ |
| 30 | Caved in (last pickaxe broken; input disabled) | ✓ | ✓ |
| 31 | Uranium finish: core chamber with glowing plates | ✓ | ✓ |
| 32 | Layer 9 with the chain drawer open | ✓ | – |
| 33–36 | End screen: hero core sample with specimen tags + "Struck Uranium 3,101 points" + stats + Copy result; share text, next-puzzle line, "Where today's diggers stopped" with YOU; core-sample list with broken-pickaxe notes; estimated-bands note, last answer, flair button | ✓ (4 panels of one scroll) | ✓ (33, one frame) |
| 37, 38 | Minimum size 320×300 with keyboard open: L1 and L9 (only HUD, clue plate, input) | ✓ | – |

Every frame uses the Unearth #28 run: octopus, penguin, lion, hyena ✗, hippo, zebra, giraffe ✗, african buffalo, oribi, tsessebe, sable antelope, bontebok → 3,101 pts, 1 pickaxe left. `npm run preview:local` + `node tools/preview/capture.mjs all` reproduces this run so each state can be compared with its frame (see `tools/preview/`).

## Layout summary (phone, 390 wide)

- **HUD** (top, black): instrument plate "N / 10" top-left, plate "N pts" top-right, speaker icon; second row: three pickaxes (whole / snapping / broken) and ten pips (empty, current = outlined, cleared = that layer's ore colour).
- **World** (canvas, about 60% of the height, never less than half): boulder walls per stratum framing a dark shaft, lamp pool, props and ore in the walls, a depth ruler on the right edge with a "YOU" marker that moves down per layer, specimen tags for cleared layers ("01 octopus · 14.1%") pinned at the upper walls.
- **Clue plate** (in-world, centred): dark plate with a 1px rule in the stratum's ore colour; "N Stratum" italic EB Garamond in ore colour, clue in bold Atkinson ≥21px.
- **Reveal**: a lockup card above the clue plate (mineral icon, band name in italic EB Garamond in band colour, "answer" in quotes, "Rarity +N pts", flavour line); the clue plate turns into the engraved answer plate; the band's ore form sits in the shaft below.
- **Under the world**: the collapsed chain summary row ("N / 10 · answer +pts Band ⌄") with a row of ore-coloured dashes; during a reveal it shows "+base base · +bonus Band" and "N% of players · total"; then "Layer N of 10, Stratum / Every clue above still applies." and the feedback line.
- **Chain drawer** (06, 32): tapping the summary opens the full chain list over the lower world; the world never shrinks.
- **Form**: input "One answer" + red Dig; states default / focus / disabled (component sheet).
- **Desktop**: world fills the left; a 26rem right column holds HUD, the chain (always open), layer text, form and "Other diggers' answers".

## Colour, type and timing tokens

Chrome `oklch(17% 0.012 60)` · Bone ink `#efe6d2` · Survey red `oklch(52% 0.19 28)` (one primary action per screen).
Rarity ink (UI only, never rock paint): Rubble `oklch(72% 0.012 75)` Everywhere · Nugget `oklch(76% 0.15 50)` Plenty · Pocket `oklch(74% 0.14 245)` Scarce · Vein `oklch(72% 0.19 310)` Hidden · Mother Lode `oklch(84% 0.17 80)` Fabled.
Contrast: bone/chrome 15.42:1, bone/red 4.89:1, band ink/chrome ≥ 7.13:1. **Survey-red body text on chrome is only 3.15:1, so error copy is bone text with a survey-red left rule** (component sheet, "Plates & specimens").

| # | Stratum | Tint | Edge | Ore | Light | Shadow |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Surface | #a8925f | #7a6a3f | #8fb05a | #bcab84 | #473d28 |
| 1 | Dirt | #5e4330 | #3d2b1e | #c08a5c | #836e60 | #271c14 |
| 2 | Clay | #87573a | #5e3b26 | #e09a58 | #a37e67 | #392518 |
| 3 | Stone | #5d5b57 | #3f3e3b | #c4c0b6 | #82817e | #272625 |
| 4 | Coal | #222026 | #121115 | #a497ea | #555358 | #0e0d10 |
| 5 | Copper | #4f3a33 | #33251f | #ec9a7c | #776762 | #211815 |
| 6 | Iron | #3a2e2c | #231b1a | #e07a5c | #675e5d | #181312 |
| 7 | Silver | #3a3d42 | #24262a | #e3e8ee | #676a6d | #181a1c |
| 8 | Gold | #3b352a | #25201a | #f0c64a | #68635b | #191612 |
| 9 | Diamond | #2b3036 | #1a1d21 | #cfe3ea | #5c6064 | #121417 |
| 10 | Uranium | #1f2b26 | #111915 | #3fd08f | #535c58 | #0d1210 |

Type: EB Garamond (italic: strata, bands, titles; roman: engraved answers) and Atkinson Hyperlegible Next (clues ≥21px bold, all playable text ≥14px, numbers). Both are already bundled.

Motion (from `pdf/05`; only transform and opacity animate):

| Band | Ore | Hold | Shake |
| --- | --- | --- | --- |
| Rubble | 160ms | 1,000ms | 0.3% |
| Nugget | 240ms | 1,400ms | 0.4% |
| Pocket | 320ms | 1,700ms | 0.5% |
| Vein | 420ms | 2,100ms | 0.6% |
| Mother Lode | 560ms | 2,600ms | 0.8% |

Valid strike: 0–110ms swing and lamp flare · 110ms impact, 140ms shake, 10–30 chips · 110–290ms engraving and dust · 200ms ore begins; lockup appears at ore completion · after the hold, 600ms descent; Dig skips the reveal. Vein and Mother Lode add an ore-colour wash, 220ms at 35%; the Mother Lode name lands at 2×.
Wrong: 0–120ms word flies; impact at 120; fade and pickaxe snap to 420ms. Opening: 450ms surface + 1,600ms drop. Uranium glow 50–85% over 1,800ms. End pull-back: 600ms zoom + 900ms darkness lift; tags 60ms apart; hero rises 28px.
Reduced motion: same timings, fade in place; no shake, swing, chips, slide or scale; camera cuts; glows fixed; input focus survives every reveal.

## Known SPEC deltas to raise

These are visible in the frames and may need a `docs/SPEC.md` change (propose it in the branch that implements it):

1. The chain becomes a collapsed summary row with a drawer on phone (was an always-visible list).
2. The reveal lockup moves into the world above the clue plate (was in the recess panel); a base/bonus strip and "% of players · total" line sit under the world.
3. New world elements: depth ruler with YOU marker, specimen tags for cleared layers, surface headframe.
4. Error feedback is bone text with a red rule instead of red text.
5. End screen leads with an illustrated core sample of specimen tags; the graveyard is a depth chart with YOU.
