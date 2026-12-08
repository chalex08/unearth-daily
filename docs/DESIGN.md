# UNEARTH: design system

The look and feel of the game. [SPEC.md](SPEC.md) decides what exists and how it behaves; this file decides how it looks. Sources and what each one is for are in [references/REFERENCES.md](references/REFERENCES.md). Agreed 22 Nov 2026 (PLAN step 6), with the adjustments listed under each section.

**The idea:** a hand-tinted geological survey plate, read by headlamp. The rock is a flat watercolour tint with a darker edge line and a printed lithology pattern. Darkness is the default. Ore is the only saturated colour on screen.

Code: palette and patterns in [`src/client/strata.ts`](../src/client/strata.ts), tokens in [`src/client/tokens.css`](../src/client/tokens.css), screens in [`src/client/game.css`](../src/client/game.css), world in [`src/client/world.ts`](../src/client/world.ts).

## 1. Strata

Each of the 10 layers (plus Surface) has its own tint, edge, ore and pattern, so a new layer changes the whole palette at once (Dome Keeper, ref 14). The pattern means the layer never depends on colour alone (lithology chart, ref 19). Patterns are drawn in code on a canvas, seeded so every device draws the same rock.

| #   | Stratum | Tint      | Ore       | Pattern                                      | Ore detail                                |
| --- | ------- | --------- | --------- | -------------------------------------------- | ----------------------------------------- |
| 0   | Surface | `#a8925f` | `#8fb05a` | grass ticks along the top, soil speckle      |                                           |
| 1   | Dirt    | `#5e4330` | `#c08a5c` | speckle                                      |                                           |
| 2   | Clay    | `#87573a` | `#e09a58` | fine horizontal lines                        |                                           |
| 3   | Stone   | `#5d5b57` | `#c4c0b6` | brick (limestone)                            |                                           |
| 4   | Coal    | `#222026` | `#a497ea` | dense dark bands                             | flecks in oil-slick violet, blue and gold |
| 5   | Copper  | `#4f3a33` | `#ec9a7c` | small branching ticks (dendrites)            | green patina flecks                       |
| 6   | Iron    | `#3a2e2c` | `#e07a5c` | pebbles                                      |                                           |
| 7   | Silver  | `#3a3d42` | `#e3e8ee` | curling wire lines                           |                                           |
| 8   | Gold    | `#3b352a` | `#f0c64a` | small hexagonal plates                       |                                           |
| 9   | Diamond | `#2b3036` | `#cfe3ea` | rough octahedra, not the brilliant-cut shape |                                           |
| 10  | Uranium | `#1f2b26` | `#3fd08f` | stacked tabular plates                       | rich blue-green, never neon lime          |

- **Rock stays muted;** the tint darkens with depth. A 2px edge line in the darker shade runs along the top of each stratum, with a soft darker band under it.
- **Ore** appears as a few small flecks per stratum, and is reused for the HUD pip, the band block, the strike tint and the lit edge of the recess.
- **Lettering on the rock** (stratum name, chiselled answers, fossils) is EB Garamond in bone (`#efe6d2`) on every stratum except Surface, where it's dark. The layer number goes before the italic name, as Smith wrote altitudes ("4 Coal"). Lowest contrast: 4.9:1 on Clay; Coal is 13:1.

## 2. Type

Both faces are bundled with the app (see DECISIONS: Devvit's CSP blocks external client requests).

- **EB Garamond** (variable, roman and italic): lettering on the rock, band names in the strike reveal, the end-screen title. Italic is for names lettered along layers; roman for chiselled answers.
- **Atkinson Hyperlegible Next** (400, 700): the clue, the chain, the input, the HUD, every number. It's built for legibility, and that comes first for anything you have to read to play.
- Scale (1.2 ratio from 16px): 13, 14, 16, 19.2, 23, 27.6, 39.8px. Nothing you play from goes under 14px; the current clue is 23px bold on the clue plate in the world (21px at the 320×300 minimum).
- No tracked capitals. Band names are sentence-case italic ("Mother Lode"), and side notes read "+113 Vein".
- A middle dot "·", with a space each side, may separate the parts of a data label only: specimen tags, the chain summary row ("3 / 10  ·  lion   +30 Rubble") and the strip under the world ("14.1% of players · 13 total"). Never in sentences, headings, links or buttons, and never as a decorative bullet or status dot.

## 3. Colour

The shaft UI is dark and warm, in OKLCH (tokens.css). Restrained posture: the accent is a signal, and ore colours are data, not decoration.

| Token                 | Value                 | Use                                                                        | Contrast                   |
| --------------------- | --------------------- | -------------------------------------------------------------------------- | -------------------------- |
| `--color-paper`       | `oklch(17% 0.012 60)` | recess, HUD, end log                                                       |                            |
| `--color-ink`         | `oklch(93% 0.012 85)` | clue, answers                                                              | 15.6:1 on paper            |
| `--color-ink-2`       | `oklch(80% 0.014 80)` | earlier clues                                                              | 10.2:1                     |
| `--color-muted`       | `oklch(68% 0.014 75)` | labels, helper, neutral feedback                                           | 6.6:1                      |
| `--color-accent`      | `oklch(52% 0.19 28)`  | survey red, the painted catalogue number: Dig and Copy buttons, layer tags | white on it 5.7:1          |
| `--color-accent-text` | `oklch(68% 0.17 28)`  | wrong-answer line, focus ring                                              | 6.2:1                      |
| `--color-ore-ink`     | `oklch(22% 0.02 60)`  | text on an ore block                                                       | 5.8:1 or more on every ore |

Every ore colour is at least 6.4:1 on paper, so ore-coloured band names read on the recess.

## 4. Play screen

Built to the approved phone frames (docs/redesign/figma, frames 01 to 19, 23 to 32, 37 and 38). From top to bottom: the HUD, the world window, the panel under it. The world keeps at least half the screen height at every layer.

- **HUD** (88px, chrome): the layer plate ("3 / 10") and the score plate ("13 pts") with the speaker button; under them three pickaxes (the exported Figma icons: whole, snapping for one broken on the layer in view, broken for older breaks; they break from the right) and ten pips (outlined, the current one bone, cleared ones filled in their ore).
- **Clue plate** (kit `.clue-plate`, 270px wide): sits in the shaft a little above the middle of the world. The layer number and name in EB Garamond italic in the stratum's ore, then the clue in Atkinson bold 23px. It is real text over the canvas, so the contrast rule holds on every stratum. The world no longer letters the clue. On a fresh run it waits until the opening descent lands (frame 23).
- **Panel** (230px, chrome, a 2px rule in the stratum's ore): the chain, the layer line ("Layer 3 of 10, Stone"), the helper ("Every clue above still applies.") once there is a chain, one feedback line, then the answer form (the kit field and a 76px Dig).
- **The chain** collapses to one summary row ("N / 10 · newest answer +points Band ⌄") over one ore dash per cleared layer. With one link the row shows that link's clue and answer in full instead. The row is a button (`#chain-toggle`, `aria-expanded`); open, the whole chain shows as a drawer over the foot of the world, one line per link, when every link fits with the world still at half the height (frame 06), or otherwise as link cards scrolling in the panel (frame 32). The world never shrinks for it. A tap on the drawer, the toggle again or Escape closes it.
- **Keyboard open** (frame 24, under 636px tall): only the layer line and the form stay under the world; the chain and helper wait for the keyboard to close.
- **Minimum, 320×300** (frames 37 and 38): a 64px HUD, the plate filling the world, the form under it; the feedback line sits over the foot of the world.
- The input keeps focus while a clue is open, and is disabled (with Dig) once the final answer or the last pickaxe ends the run. During a reveal it gives way to Keep digging (§15).

## 5. Strike reveal and pacing

The reveal is a lockup in the world above the plate (in place, never a modal), in Krillion's order (ref 04): the mineral, the band name (italic, in its band ink, 50px; 30px for Rubble, 43px for Mother Lode), the answer as typed in quotes, the rarity and points ("Plenty  +13 pts"), one dry line. The clue plate under it becomes the engraved answer plate (the answer in EB Garamond 35px, 28px for long answers). Under the world the strip reads "+base base   +bonus Band" over the dashes of the layers cleared before, then "N% of players · total" ("Estimated · total" while the band is estimated).

- **Points** (Balatro, ref 15): the lockup gives the layer's points, the strip splits them into base and band bonus. The HUD score counts up over 600ms.
- **Rubble is modest on purpose** (ref 05): a smaller lockup (30px band name, no flavour), no tint.
- **Vein and Mother Lode** tint the whole screen in the ore colour for about 220ms (ref 07).
- **The Uranium finish** (layer 10, banded like any layer) always gets the full Mother Lode treatment whatever its band: the tint, a 2.5s hold, the chime, and "You hit the core." leading the flavour line. The heading is its band, in that band's colour.
- **Band colour** _(five bands)_: the band name is set in its band ink, a ladder anyone can read: Rubble grey, Nugget orange, Pocket blue, Vein purple, Mother Lode gold (tokens `--band-*`), with no glow (the frames drop it). Band colours never paint the rock; ore colours stay per stratum. Under the band name sit the rarity in plain words (Everywhere, Plenty, Scarce, Hidden, Fabled) and the points scored for that layer. Layer 10 uses its own band's colour like any layer.
- **Flavour lines**, as the frames set them: Nugget "A solid chunk most diggers walked past.", Vein and Mother Lode "Almost nobody dug here.", none for Rubble and Pocket. The percent moves to the strip (not during cold start, where a small-sample percent would contradict the estimated band).
- **Pacing** _(adjustment 3, replaced)_: a reveal no longer moves on by itself. It stays until the player presses **Keep digging** (§15), so the player reads the rarity at their own pace. The old per-band hold times (Rubble 1s up to Mother Lode 2.6s) are no longer used.

### Mineral icons

Eleven SVGs in [`public/icons/`](../public/icons/), 32×32, flat fills with a darker edge line like the strata, recognisable at 20px. Shapes follow REFERENCES §7: Surface a grass tuft on soil, Dirt a speckled clod, Clay a banded slab, Stone a faceted rock, Coal a dark lump with violet, blue and gold sheen strokes, Copper salmon dendrites with green patina spots, Iron botryoidal haematite, Silver curling wires, Gold flat hexagonal plates with dark reflections, Diamond a rough octahedron (not the brilliant cut), Uranium stacked tabular plates in emerald green. Used above the band name in the strike reveal and beside the end-screen title; candidates for the share card and app icon later.

## 6. Wrong answer

One line just above the input, in bone with a 3px survey-red rule on its left (red text on chrome is only 3.15:1), dry in tone (ref 06). The input is cleared (the server has used the guess) and stays focused. The lost pickaxe in the HUD snaps. Neutral feedback (empty, too long, "Already used", "Couldn't check that, try again") uses the same line in bone without the rule and costs nothing.

**Caved in** (frame 30): when the last pickaxe breaks, the plate keeps only "Caved in" in its italic line and the input and Dig stay disabled for 1.5s, then the end screen.

## 7. Fossils

_(Adjustment 4; reworked in step 7 from lettering to objects.)_ Other players' answers at layers this player has cleared, from `GET /api/stats`, sit in the shaft walls as small bone-coloured objects with a dark rim: an ammonite, a trilobite or a frond (picked by the answer's hash, so the same on every device), drawn in code.

- **Placement:** up to four per stratum, two on each wall, just beside the shaft where the headlamp reaches (not out at the screen edge in the dark). Most found first. On a phone the upper walls are only ~20px wide, so a fossil may use the 14px strip of shaft beside the core segment too and sit half out of the wall, as if eroding from it.
- **Size by popularity:** the object's radius is 6px + 1.9 × √percent, capped at 18px and at half the wall plus that strip (about 8px for a 1% answer, 15px at 25%; at 375px wide, layer 1 still ranges 6 to 14px).
- **Names:** where the wall is at least 90px wide (desktop, and the upper layers on a phone), the name sits under the object in EB Garamond italic 13px, faint. Where it isn't, the name appears on tap only.
- **Tap state:** a tap shows "kiwi 12.5%" on a dark plate above everything, so it reads on any stratum. Tapping again, or tapping empty rock, closes it. One open at a time. The tap target is a circle at least 44px across.
- **SPEC §4.1:** the server names only hand-reviewed pool answers. Anything only the AI accepted comes back as "something else", always drawn as the smallest plain pebble, whatever its share. Its percent still shows on tap. During a run, the server also turns any fossil that answers the current layer into "something else". After the run ends, every pool fossil is named.
- **Lit:** fossils are drawn above the darkness (they sit on cleared layers, outside the headlamp, where they'd otherwise be all but invisible), at 60% opacity, 40% for "something else", with names at 50%, so they still read as faint marks in the rock.
- **As text:** the canvas is hidden from screen readers and can't be reached by keyboard, so `#fossils` lists the same four per layer with percents. In the desktop side panel it is visible under the form ("Other diggers' answers", a focusable scroll box); on phones, where the rock shows them, it is for screen readers only. Hidden while there are none.
- **Pulled back** at the end, fossils are only marks in the rock: no names, no taps (at ~0.1 scale a tag can't be read).
- If stats fail to load, the rock simply has no fossils. Play never waits on them.

## 8. End screen

Built to phone frames 33–36 (one scroll) and desktop frame 33. The end screen lies over the whole world, HUD included, and scrolls on its own. Top to bottom:

- **The core sample** (the hero): on a plate, each stratum's rock specimen (`world/<stratum>-rock.svg`, Surface's own `surface-specimen.svg`) stacked Surface to Uranium, each pinned on a leader to a bone specimen tag: "00 Surface", then the layer number in dark survey red (`--color-tag-no`) and your answer, the band ink on the tag's right edge. Layers not reached keep an outlined tag ("caved in here", "not reached") over unlit rock.
- "Struck Uranium" / "Caved in at Copper" in italic EB Garamond in the hero mineral's ore, "3,101 points", then rare finds / pickaxes left / streak in three boxes.
- **Copy result** (the one red button; it says "Copied" for 2.5s), then an outlined **Discuss in comments**.
- "Your result, spoiler-free" over the share text, the comment note, the countdown.
- "Where today’s diggers stopped": a depth chart, a hairline track per mineral with an ore bar for the share of runs that ended there and **YOU** on your row. The counts and "You dug deeper than X%" are read to screen readers.
- The one-time join prompt as one ore-ruled box, "Come back to r/…"; a press joins.
- "Core sample": a card per layer (the chain row: ore rule, clue, answer, "+points Band" in band ink), each broken pickaxe under its layer ("Broke a pickaxe: ~~hyena~~" and the reason on its own line); the estimated-bands note, the last answer, the flair button.

Desktop puts the core sample at 1.6× over the world on the left and the rest in the 26rem column, the share text above the buttons. Motion row 10: dark falls for 600ms and lifts over 900ms as the screen comes up, the tags slide in 60ms apart, the title rises 28px; reduced motion fades in place.

### Feed card

Built to frames 20 and 21 at 390×512: the surface panorama with its headframe (`world/surface-*.svg`, the same art as the opening), a band of shaft dark, then the ten strata in cutaway, each its tint with its rock specimen in the wall (odd strata left, even right). One red Play button straddles the surface and the dark. A chrome plate over the strata holds the italic wordmark ("Unearth #28"), "5 December · 1,240 diggers so far", "Clue 1 of 10" and clue 1; a second plate at the foot holds the tagline. Until `/api/feed` answers (or if it fails) the plate holds only the wordmark and the tagline. A past day's post reads "See your dig".

### How to play

One screen, **How to play**, shown after Play on a player's first run and from the **?** in the top bar (SPEC §6.2). It covers the world and the HUD on a chrome ground, so the opening drop and the first clock wait behind it. Italic EB Garamond 44px title in the Dirt ore, a one-line lede, then four rules as a ruled list: a bold lead-in and one short sentence each, in Atkinson, bone on chrome throughout (15.45:1). Two of the rules carry the game's own pieces drawn small, not new art: three whole pickaxes for the lives and a static fuse line in the ore for the clock. One red **Start digging** at the foot, where the thumb is. On wide screens the same 390px column is centred. Under 400px tall it tightens and scrolls.

The title takes focus on open so a screen reader starts at the top; the button is one Tab away, and Escape closes it. Nothing animates. On a first run the button reads **Start digging** and pressing it marks the screen seen (a reload before that shows it again).

**The ? button:** a 24px ring with a bold question mark, bone on chrome, in a 40×44px target between the layer plate and the score plate (the middle of the top bar has room at every width down to 320). It opens the same screen with the button reading **Got it**, and returns focus to the ? on close. Opened while a clue's clock is running, the screen adds "Your clock keeps running while you read." in bone with the red rule, as the feedback line does: the clock is the server's, so reading cannot pause it.

## 9. Motion

- Only `transform` and `opacity`. Durations: 120ms for press and colour, 220ms for the strike tint, 420ms for the pickaxe snap, 600ms for camera pans and the score count.
- **Reduced motion:** camera moves cut instantly, the score jumps to its total, the snap shows its end state, and the strike tint becomes a soft 600ms fade at 14% instead of a 220ms flash at 35%.

## 10. Still to build

_Step 7 (world) is built: see §12._

- **Step 7 (world):** the headlamp cone and darkness with depth, shaft walls narrowing one notch per layer, the Uranium glow lighting the lowest strata, clues carved on the rock face, keyboard and screen-reader access to fossils. Also: render the canvas at the device pixel ratio (it's 1× now, so rock patterns look soft on phones; lettering is already sharp), a warm daylight band above Surface, and make the end-screen pull-back pan and zoom move together (the pan currently aims at the final zoom, so the 600ms zoom-out briefly shows bedrock).
- **Step 8 (juice), built: see §13.** Was: pickaxe impact, shake and debris, ore by band in the rock (rubble, seam, cracked vein, glowing lode that lights the walls), the bright horizontal seam line on a rare strike, sound.
- **Step 9 (end):** the graveyard as a distribution with a "YOU" marker (ref 09), "deeper than X% of redditors", the band legend, string-tied tags.

## 11. Step 7 asset list

Nothing here needs commissioned art. Everything is drawn in code from the palette in `strata.ts`, so it stays consistent, costs nothing to ship, and changes with the tokens.

| Asset               | How                | Notes                                                                                                                                                                                                                                                             |
| ------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Strata textures** | Code (done)        | Superseded by the exported Figma rock art (world.ts, the feed card); `drawStratum` is gone. Step 7 adds the shaft walls as darker carved edges stepping in one notch per layer, drawn the same way.                                                                  |
| **Fossils**         | Code (done)        | EB Garamond lettering sized by popularity (§7). Optional later: a small string-tied tag drawn behind an opened fossil (REFERENCES ref 27).                                                                                                                        |
| **Debris**          | Code               | Phaser particles from a few generated chip textures (2–5px polygons) in the stratum's tint and edge colours, plus ore-coloured chips on Nugget and above. No particles under reduced motion.                                                                      |
| **Ore glow**        | Code               | A radial-gradient texture generated at runtime, tinted per ore and drawn with additive blending; Mother Lode adds a short-lived light that brightens nearby wall edges. Reduced motion: shown at its final strength, no pulse.                                    |
| **Headlamp**        | Code               | A darkness layer over the world with a soft radial cut-out around the shaft (render texture or mask). Darkness grows with depth; the cone stays still under reduced motion.                                                                                       |
| **Uranium core**    | Code; art optional | Stacked tabular plates built from the Uranium icon's geometry at large scale, with the ore-glow texture lighting the lowest strata green. If we want one hero image for Devpost, a hand-painted core sprite is the only place art would add something code can't. |

## 12. The world (step 7)

Code: [`src/client/world.ts`](../src/client/world.ts); pure size maths (tested) in [`geometry.ts`](../src/client/geometry.ts).

- **One cross-section:** Surface plus ten strata, each 720 units tall (the style frame's board, 480 wide, scaled to the canvas width). Each stratum is the exported boulder wall and background wall (`public/world/`) recoloured with its tint, edge, light and shadow; the shaft between the walls is one dark gradient.
- **Walls:** one width at every depth, as in the frames. Window-relative positions are measured on the phone and desktop frames and interpolated (`fit`).
- **Core sample:** each cleared layer is a dark segment of the stratum, with a 5px ore bar on its left, holding the layer number and name in ore colour, the clue, and the answer in EB Garamond. Segments join into one column. Layers not reached are outlined slots (shown, with their clue, only on the end screen). The current layer has no segment in play: the DOM clue plate (§4) sits in the shaft instead, and the camera aims at the world window between the HUD and the panel. Screen readers hear each new clue, and each strike, through one always-rendered live region (`#announce`).
- **Light:** the exported lamp pool, anchored in the world. The stratum palettes carry the darkening with depth.
- **Uranium:** on layer 10 the core chamber prop rises 1.7s after the descent starts, then a green glow pulses behind it between 50% and 85% over 1.8s (reduced motion: fixed at 70%). From layer 6, specimen tags for the first two links hang in the rock; a DOM depth ruler with YOU runs down the right edge.
- **Camera:** one tween (600ms, sine) moves zoom and centre together, so the end-screen pull-back no longer shows bedrock mid-way. A fresh run opens on the Surface in daylight and sinks into layer 1 over 1.6s after a 450ms beat, so the daylight-to-headlamp change is seen once; a resumed run cuts straight to its layer. Reduced motion cuts instantly, skips the opening and has no dust.
- **Surface:** the exported sky, horizon, rock, roots, headframe and shaft lip over a warm sky fill.
- **Sharpness:** the canvas is rendered at the device pixel ratio capped at 2 (shown at 1/K), and rock textures are drawn at K×.
- **Short screens:** the panel is what gives way (§4: keyboard and minimum layouts) so the input never ends up under the keyboard, down to 320×300.
- **Performance:** stratum textures are drawn within 1 layer of the camera at once, and the rest one at a time (250ms apart) while the camera is still, so neither a descent nor the pull-back has to draw several in one frame. Nothing is recomputed while the camera is still; a layout re-renders only text and fossils that changed; canvas resizes are debounced 100ms (a mobile keyboard animates the height). The only particles are dust motes in the headlamp, capped at 14 alive. The loop is capped at 60fps (90/120Hz phones would double the work) and drops to 30fps whenever nothing is moving; WebGL antialiasing is off (nothing drawn has geometry edges). Smooth gradients (lamp, glows, sky) are drawn at 1×. Glow pulse and dust follow a reduced-motion change live.
- **Side panel:** from 56rem wide, the HUD, chain and form move to a 26rem column on the right and the whole canvas is rock.

## 13. The feel (step 8, redesign motion)

Built to the motion storyboards ([`docs/redesign/figma/frames/motion/`](redesign/figma/frames/motion/), `pdf/05`): rows 01–11, the last frame of each row being the reduced-motion end state. Code: canvas choreography in [`world.ts`](../src/client/world.ts) (`strike`, `showOre`, `bounce`, the opening and pull-back camera), DOM choreography in `game.ts` (`reveal`, `descend`, `cavedIn`, `end`, the HUD pickaxe snap) with the Web Animations API, timings in [`feel.ts`](../src/client/feel.ts) (tested against the timing panel), sound and haptics in [`sound.ts`](../src/client/sound.ts). Only transform and opacity animate. All times are ms from the server's answer.

### Strike (rows 01–05)

| t (ms)       | What |
| ------------ | ---- |
| 0            | The strip and share line show under the world; the plate turns into the engraved answer plate, its letters pressed in faintly. |
| 0 to 110     | The pickaxe (the exported `pickaxe-whole` icon, over the plate) swings in from the upper right onto the word; the lamp pool flares. |
| **110**      | **Impact:** strike sound, haptic, a 140ms shake of the rock and the plates, a spark, 10 (Rubble) to 30 (Mother Lode) chips and dust from where the pickaxe bites. Score, pip and HUD change here. |
| 110 to 290   | The answer is cut into the plate letter by letter. |
| 200          | The band's find (the exported `<stratum>-gravel/-nugget/-geode/-vein/-lode` sprite) breaks out of the rock: it pushes up to full size over the ore time. Mother Lode chime. |
| 200 + ore    | The lockup lands (fade and an 8px rise); the Mother Lode name lands from 2×. Vein and Mother Lode: the ore-colour wash, 220ms up to 35%. |
| **hold**     | Keep digging appears with the lockup and nothing moves on until it is pressed (§15); then the descent (below). |

| Band        | Find                  | Ore | Hold | Shake |
| ----------- | --------------------- | --- | ---- | ----- |
| Rubble      | gravel                | 160 | 1000 | 0.3%  |
| Nugget      | nugget                | 240 | 1400 | 0.4%  |
| Pocket      | geode                 | 320 | 1700 | 0.5%  |
| Vein        | a vein in each wall   | 420 | 2100 | 0.6%  |
| Mother Lode (and the Uranium finish, whatever its band) | lode, with a vein in each wall | 560 | 2600 | 0.8% |

The finds stay in the rock for the rest of the run, so the camera passes them on the way down.

### Descent (row 08)

600ms: the camera sinks a layer while the lockup fades (200ms) and the engraved plate rides up with the rock; the YOU marker slides down the ruler. At 600 the next clue plate, the layer line and the specimen tags are in place.

### Wrong answer (row 07)

| t (ms)     | What |
| ---------- | ---- |
| 0          | The red rule of the feedback line shows. |
| 0 to 120   | The word (italic, bone) flies from under the plate at a shaft wall, tilting. The wall alternates with the word. |
| **120**    | **Contact:** clink sound, haptic, a crack fans out into the wall, the reason line appears, and the HUD pickaxe swaps to `pickaxe-snapping` and snaps into place. |
| 120 to 420 | The word tumbles down the wall and fades; the crack fades. |

The input is never disabled and keeps focus, so you can type from 0ms. The whole beat is 420ms, under the 600ms limit (asserted in `feel.test.ts`).

### Opening (row 06), Uranium (row 09), caved in (row 11), end (row 10)

- Opening: 450ms on the Surface, a 1,600ms drop into Dirt, then the clue plate fades in (200ms) with the ruler.
- Uranium: the core chamber rises once the camera lands; its glow pulses 50–85% over 1,800ms each way.
- Caved in: the "Caved in" plate holds 1,500ms while the light gutters (the world to 60% dark, the plates in the shaft to 40%).
- End: dark falls over the 600ms pull-back zoom and lifts over 900ms; the end panel fades up with it, the hero rising 28px, and the core-sample rows come in 60ms apart.

### Couldn't check

No world effect, no sound, no pickaxe lost. The feedback line (bone, no red rule) gets a 560ms light sweep across it.

### Sound and haptics

Five files in `public/sounds/`, original and synthesised by `tools/make-sounds.ts`: strike 13 KB, clink 12 KB, descend 24 KB, chime 43 KB, hum 26 KB. Strike at impact, clink at contact, descend as the camera moves, chime for Mother Lode (and the Uranium finish), hum looping on layer 10. The HUD speaker button mutes everything and is remembered locally; sound is also muted while the tab is hidden. Haptics: 15ms on a Rubble strike, 20-30-40ms on a rarer one, 12-40-12ms on a clink, where `navigator.vibrate` exists.

### Reduced motion

The same timings, faded in place: no shake, swing, chips, spark, flare, slide, scale or tumble. The answer still engraves (a fade per letter); the find, lockup, word and crack fade in place; the plate fades out and the next one in where they stand; the camera cuts (opening, descent, pull-back); the Uranium glow is fixed at 70%; the wash is a soft 14%; caved in keeps its light; the end panel and its rows fade in. Sound still plays (it is not motion). Haptics are skipped. Keep digging takes focus when it appears, and the fuse (§15) steps down once a second instead of sliding.

## 14. Fidelity pass and audit

The build is checked against the 68 Figma frames and the component sheet with two local tools (`npm run preview:local` in one terminal, then `node tools/preview/capture.mjs all` and `node tools/preview/compare.mjs`; output is git-ignored under `docs/redesign/capture/`) and against the quality bars with `node tools/preview/audit.mjs` (needs `npm run build` first).

### Where the build and the frames differ

Final compare: phone 38 frames, mean 3.6% of pixels differing; desktop 30 frames, mean 2.6%; the component sheet 1.1%. What is left, and why it stays:

| Frames                                  | Difference                                                                                                                                                                                                                  | Why it stays                                                                                                                                                                                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 23, phone and desktop (12–16%)          | The opening drop is caught at a different instant of the camera move.                                                                                                                                                       | A mid-motion frame. The headless browser draws with software GL, so a screenshot lands up to about 0.5s off its timer; the best of eight delays measured was 10.8%. Nothing to fix in the build.                                                  |
| 10 and 11–19 (4–11%, swinging per run)  | Ore, lockup and strike wash are a beat early or late.                                                                                                                                                                       | Same cause: on identical code frame 12 reads 5% to 11%. Layout, copy, colour and sizes match; the rest is animation phase.                                                                                                                         |
| 33–36                                   | Preview username (`preview_digger`), a live next-puzzle countdown, platform emoji in the share text, a curly apostrophe in "today's", and the graveyard drawing its data bars where the frame shows only the empty tracks. | Preview data; the emoji and apostrophe come from the platform and the type; the bars are the data the end screen exists to show. Spacing differs by 3px or less.                                                                                                    |
| HUD, any frame with a lost pickaxe      | The frames draw lost pickaxes as grey shards; the exported `pickaxe-broken.svg` and `pickaxe-snapping.svg` (used as-is, and matching the component sheet) are a different drawing.                                         | A Figma inconsistency between frame and export. Flagged for the designer; the export wins because it is the shipped asset.                                                                                                                         |
| All phone and feed-card frames          | Thin outlines on every edge.                                                                                                                                                                                                | The phone frames are cut 784px wide for a 780px screen, so every edge is offset by up to 2px. Centring the frame on the capture helped some frames and hurt others, so the compare tool does not guess.                                           |

Fixed in this pass:

- **Clue plate side padding 17px to 16px.** The frames fit "…with white markings" on the first line at Uranium; the build wrapped one word early (frame 10, 7.6% to 1.8%).
- **The 320×300 minimum draws the world as a flat wash of the stratum's rock edge** (`--edge`, set with `--ore`) and hides the ruler, as frames 37 and 38 do (8.6% to 2.5%, 4.3% to 3.1%).
- **Feed card:** title 2px higher, clue 2px lower, to the frame's spacing.
- **Preview:** `/api/reset` now rebuilds the fake answer counts, so every capture sees the same rarity bands (before, each run drifted: "+600 Vein" became "+450 Pocket"); frames 37 and 38 now play the two wrong answers of the #28 run (they showed three pickaxes).

### Audit

Measured on the built client (`dist/client`, gzipped, `/api` from the preview mock) in headless Chromium with software GL, so absolute frame rates are pessimistic.

| Check             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console           | Desktop: no errors, warnings or failed requests through a full run. Phone: one Chromium note, "GPU stall due to ReadPixels", once, when the wall-strip canvases upload to WebGL under software GL. No errors.                                                                                                                                                                                                                           |
| Text contrast     | 145 visible text runs in 9 states (How to play and the ? among them), sampled against the pixels behind them (after the lockup and the engraving have settled): all at or above 4.5:1 (3:1 for large text) except the "YOU" label on the graveyard, where the chart's track line runs under the glyphs (3.53:1 at its worst pixels; the text itself is ore on chrome, 6.4:1 or better). Token pairs: bone on chrome 15.45, bone on survey red 4.89, band inks on chrome 7.14 to 11.38, ore on chrome 6.4 (Dirt) to 15.6 (Silver), tag ink on bone 13.6, tag number (red) on bone 4.90, the fuse's red on chrome 3.16 (non-text). Survey red as body text on chrome stays out (3.15). Canvas text (specimen tags) is checked by token, not by pixel. |
| Focus rings       | 11 tab stops on 4 screens (How to play, play, end, feed card), each with a visible ring: a 2px outline, or an inset bone ring on the form controls.                                                                                                                                                                                                                                                                                           |
| Reduced motion    | No transform, translate, scale or rotate animation on any element through two reveals; the camera cuts (`world.ts` reads the query). With motion on, transform animates as designed.                                                                                                                                                                                                                                                   |
| Typing            | After a wrong answer, a letter typed every 200ms while the word flies always landed in the input and the input kept focus, in both motion modes. A correct answer swaps the form for Keep digging (§15), which takes focus. |
| Art weight        | Built client: 1.4 MB of JavaScript (375 KB gzipped, mostly Phaser), fonts 115 KB over the wire, world art 77 SVGs and 1.2 MB on disk, rasterised once per stratum at device size and loaded lazily (22 KB of art on the first screen).                                                                                                                                                                                                  |
| First load, phone | Throttled to 1.6 Mbps, 150ms RTT and 4× CPU: 613 KB over the wire in 62 requests; first paint 2.9s, load event 4.0s, clue plate visible 8.9s, input ready 9.6s. |
| Frame rate        | Software GL gives a low fps whatever the CPU throttle, so fps cannot be read from this setup. Main-thread time can: through a wrong answer, a strike and Keep digging the main thread is busy 19% of the time unthrottled and 58% at 4× (script 7% and 27%), with the worst frame 233ms and 167ms. |

Findings to watch on a real phone: the gap between first paint (2.9s) and the clue plate (8.9s) is the Phaser start, the first wall rasterisation and the opening drop under 4× CPU. An earlier run saw an 800ms worst frame at 4× during the descent (most likely the next stratum's walls rasterising); the latest run's worst was 167ms, so treat it as intermittent and look again on a real device. Neither shows up as an error.

## 15. The clue clock and Keep digging

Not in the Figma frames (they show the form during a reveal and no clock), so designed here to the same system. Rules: [SPEC §2, §6.3–6.5](SPEC.md).

### Keep digging

- A strike no longer moves on by itself. When the lockup lands, one survey-red button, **Keep digging**, takes the form's place under the world (the input and Dig are hidden, not disabled, so there is one primary action on screen). It takes focus, so Enter works. On layer 10 it reads **See your dig** and opens the end screen.
- Pressing it asks the server for the next clue, which starts that clue's clock; while it waits the button is busy. Then the camera descends as before. If the request fails the button comes back with "Couldn't reach the server, try again".
- Reloading between a strike and the press shows the next layer's plate with "Your next clue is ready when you are." and the same button; the clue itself is not in the page until the press.

### The fuse

- A 4px line along the foot of the clue plate (16px in from each side, 9px up), just a fill in the stratum's ore, with no rail behind it. It burns down from the right: the fill's `scaleX` runs from what is left to 0, linear, over the time the server says is left. No numbers.
- For the last 10 seconds the fill is survey red (3.16:1 on chrome, above the 3:1 bar for non-text; any visible rail would have pulled it under, so there is none). Screen readers hear "Ten seconds left." once; the pickaxe loss is announced by the result line.
- It holds still while an answer is out for checking (the AI can take a few seconds), then catches up with the server's clock, never showing more time than the server has. A wrong answer does not refill it.
- It is not shown on the engraved answer plate, on "Caved in", while waiting for Keep digging, or on the first clue until the opening has landed (on a first run, after How to play).
- Reduced motion: no sliding. The fill steps down once a second.
- Only `transform` animates.

### Out of time

The HUD pickaxe snaps as for a wrong answer, with the clink and haptic; no word flies and the world does not crack. The line under the world reads "Out of time. N pickaxes left." in bone with the red rule, and the fuse refills for the same clue. After a long absence the same line reads "Out of time while you were away." The last pickaxe caves in as usual. In the end chain a lost pickaxe with no word reads "Broke a pickaxe: ran out of time".

Code: `armFuse`, `pauseFuse`, `resumeFuse`, `expire`, `outOfTime`, `release` and `keepDigging` in [`game.ts`](../src/client/game.ts); `#fuse` and `#keep` in [`game.css`](../src/client/game.css). The clock itself is the server's: `deadline` in the run state, `/api/next` and `/api/timeout` (SPEC §8.1).
