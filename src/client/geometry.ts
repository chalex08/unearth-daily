// The size of the world, as constants and pure functions so they can be tested without Phaser.

/** Height of one stratum, in world units: the style frame's shaft (docs/redesign/figma/assets/sprites/style-frame). */
export const STRATUM = 720;
/** Width of the world in units, the style frame's width; the camera scales it to the canvas width. */
export const WIDTH = 480;
/** Surface plus ten layers. */
export const STRATA_COUNT = 11;

/** Mixes two 0xRRGGBB colours. */
export function mix(a: number, b: number, k: number): number {
  const ch = (shift: number) =>
    Math.round(
      ((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * k
    );
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * A value measured on the phone frames (390 px wide world) and on the desktop frames (864 px), for a
 * world `vw` px wide: straight between the two, held at the ends.
 */
export function fit(phone: number, desktop: number, vw: number): number {
  const k = Math.min(1, Math.max(0, (vw - 390) / (864 - 390)));
  return phone + (desktop - phone) * k;
}
