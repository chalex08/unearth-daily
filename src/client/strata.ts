// The look of each stratum (docs/DESIGN.md, docs/redesign/figma/README.md): a flat tint, a darker
// edge line, boulder light and shadow, and the saturated ore colour
// used for flecks, HUD pips, band blocks and strike tints. The world recolours the exported Figma
// art with the palette (world.ts); the feed card shows each stratum's tint and rock.
// Index = mineral (0 = Surface), same as MINERALS. Hex, because Phaser and canvas both take it.

export type Stratum = {
  /** Flat watercolour tint of the rock. Muted on purpose: only ore is saturated. */
  tint: string;
  /** Darker contour along the top edge and the pattern marks. */
  edge: string;
  /** The ore: flecks in the rock, the HUD pip, the band block, the strike tint. */
  ore: string;
  /** Lit face of a wall boulder (docs/redesign/figma, strata board). */
  light: string;
  /** Shaded face and crevices of a wall boulder. */
  shadow: string;
  /** Stratum name and chiselled answers lettered on the rock. */
  letter: string;
  /** Sprite file prefix in public/world/ (`<art>-rock.svg`, `<art>-nugget.svg`, …), for the world. */
  art: string;
};


const BONE = '#efe6d2';

export const STRATA: readonly Stratum[] = [
  {
    tint: '#a8925f',
    edge: '#7a6a3f',
    ore: '#8fb05a',
    light: '#bcab84',
    shadow: '#473d28',
    letter: '#2a2216',
    art: 'surface',
  },
  {
    tint: '#5e4330',
    edge: '#3d2b1e',
    ore: '#c08a5c',
    light: '#836e60',
    shadow: '#271c14',
    letter: BONE,
    art: 'dirt',
  },
  {
    tint: '#87573a',
    edge: '#5e3b26',
    ore: '#e09a58',
    light: '#a37e67',
    shadow: '#392518',
    letter: BONE,
    art: 'clay',
  },
  {
    tint: '#5d5b57',
    edge: '#3f3e3b',
    ore: '#c4c0b6',
    light: '#82817e',
    shadow: '#272625',
    letter: BONE,
    art: 'stone',
  },
  {
    tint: '#222026',
    edge: '#121115',
    ore: '#a497ea',
    light: '#555358',
    shadow: '#0e0d10',
    letter: BONE,
    art: 'coal',
  },
  {
    tint: '#4f3a33',
    edge: '#33251f',
    ore: '#ec9a7c',
    light: '#776762',
    shadow: '#211815',
    letter: BONE,
    art: 'copper',
  },
  {
    tint: '#3a2e2c',
    edge: '#231b1a',
    ore: '#e07a5c',
    light: '#675e5d',
    shadow: '#181312',
    letter: BONE,
    art: 'iron',
  },
  {
    tint: '#3a3d42',
    edge: '#24262a',
    ore: '#e3e8ee',
    light: '#676a6d',
    shadow: '#181a1c',
    letter: BONE,
    art: 'silver',
  },
  {
    tint: '#3b352a',
    edge: '#25201a',
    ore: '#f0c64a',
    light: '#68635b',
    shadow: '#191612',
    letter: BONE,
    art: 'gold',
  },
  {
    tint: '#2b3036',
    edge: '#1a1d21',
    ore: '#cfe3ea',
    light: '#5c6064',
    shadow: '#121417',
    letter: BONE,
    art: 'diamond',
  },
  {
    tint: '#1f2b26',
    edge: '#111915',
    ore: '#3fd08f',
    light: '#535c58',
    shadow: '#0d1210',
    letter: BONE,
    art: 'uranium',
  },
];
