# Figma assets (exported 7 Dec 2026)

Exported straight from the approved Figma file, so these are the exact shapes and colours in the frames. Use them as-is; don't redraw them. Every sprite has a vector `.svg` and a `@2x.png` (transparent).

| Folder | What it holds | Use in |
| --- | --- | --- |
| `icons/` | `mineral-<stratum>.svg` (11), `ammonite-fossil.svg`, `trilobite-fossil.svg`, `frond-fossil.svg`, `pickaxe-whole.svg`, `pickaxe-snapping.svg`, `pickaxe-broken.svg` | DOM (HUD, lockups, chain, end screen) and fossils in the world |
| `sprites/strata/` | For each of the 11 strata (`surface`, `dirt`, `clay`, `stone`, `coal`, `copper`, `iron`, `silver`, `gold`, `diamond`, `uranium`): `<stratum>-rock` (the wall boulder specimen), `<stratum>-prop` (the stratum's prop), and the five finds `<stratum>-gravel` (Rubble), `-nugget` (Nugget), `-geode` (Pocket), `-vein` (Vein), `-lode` (Mother Lode) | Phaser world: wall art per stratum, props, the ore form shown for each band |
| `sprites/surface/` | `sky`, `horizon`, `rock`, `roots`, `shaft-lip`, `headframe` (whole) and its parts `rear-timbers`, `front-timbers`, `winch` | Opening, feed card, end-screen core sample top |
| `sprites/style-frame/` | The layered Iron shaft from the style frame: `background-wall`, `light`, boulders `left-crown`, `left-upper`, `left-ore-host`, `left-fossil-slab`, `left-geode-host`, `left-foot`, `right-crown`, `right-seam-host`, `right-ammonite-slab`, `right-middle`, `right-frond-slab`, `right-foot`, `rock-brushwork`; ore `kidney-ore`, `branching-seam`, `open-geode`; props `stalactites`, `water`, `scattered-stone-chips`; group exports `rock`, `ore`, `props` | The reference for how walls are built from boulders and how ore, fossils and props sit in them; reuse the boulder shapes for every stratum, recoloured with that stratum's tint/edge/light/shadow |
| `boards/` | Whole-board SVGs (layer names kept as `id`s) and 2× PNGs: `stratum-swatch-board`, `surface-art-master`, `style-frame` | Source for anything not cut out above |

Band → find mapping: Rubble = gravel, Nugget = nugget, Pocket = geode, Vein = vein, Mother Lode = lode.
`sprites.zip` is an extraction leftover; delete it.
