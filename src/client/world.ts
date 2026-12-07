// The Phaser world: one continuous vertical cross-section of earth, Surface to Uranium, drawn from the
// exported Figma art (docs/redesign/figma/assets, copied to public/world/). Each stratum is the style
// frame's shaft (480 × 720 units) recoloured with that stratum's palette: boulder walls either side of a
// dark shaft, the stratum's rock specimen in each wall and a lamp pool on the floor. The Surface is the
// surface panorama with its headframe; Uranium ends in the core chamber. During play the clue and
// answers are DOM plates over the world (game.html); at the end of a run the whole core sample is
// embedded in the shaft. Specimen tags pin the player's first two answers to the upper walls, and the
// depth ruler on the right edge (a DOM element, #ruler) marks YOU.
//
// Scale: one world unit is a style-frame unit, and the camera scales the 480-unit width to the canvas.
// Things the frames place against the world window (rock specimens, finds, tags) are measured in CSS px
// on the phone (390 px) and desktop (864 px) frames and fitted between the two (geometry.ts `fit`).
//
// Performance: every SVG is rasterised once, at the canvas's own pixel size (no scaling blur, no SVG
// work per frame). A stratum's walls are two canvas strips made when the camera comes near it; the
// shaft between them is a stretched 1 × 64 gradient. Phaser renders at 30fps when nothing moves (60
// during camera moves and strikes), and the only particles are a capped handful of dust motes.
import * as Phaser from 'phaser';
import type { ChainLink, Fossil } from '../shared/api';
import { BANDS, MINERALS } from '../shared/game';
import { fit, mix, STRATA_COUNT, STRATUM as S, WIDTH as W } from './geometry';
import { STRATA } from './strata';
import { DESCENT, GLOW, OPENING, PULL_BACK, STRIKE, WRONG, type Look } from './feel';

export const DISPLAY = '"EB Garamond Variable", Georgia, serif';
export const BODY =
  '"Atkinson Hyperlegible Next", ui-sans-serif, system-ui, sans-serif';

/** Canvas pixels per CSS pixel. Capped at 2: sharp rock on phones without a 9x fill cost at DPR 3. */
export const K = Math.min(window.devicePixelRatio || 1, 2);

/** One link of the core sample: a clue, and the player's answer once cleared. */
export type CoreLink = { clue: string; answer: string | null };

/** Fossils listed per layer for screen readers (game.ts). */
export const FOSSILS_SHOWN = 4;

/** Strata this close to the current layer get their walls at once; the rest wait for idle prefetch. */
const EAGER = 1;
/** Strata further than this from the current layer are hidden. */
const NEAR = 2;
/** The walls keep within this many units of each side; the shaft between them is a flat gradient. */
const STRIP = 140;
const MAX_MOTES = 14;
const BONE = '#efe6d2';
const RED = '#be2320';
const TAG_INK = '#231b1a';
const PIN = 0xb29a73;
const URANIUM = 0x3fd08f;
/** The style frame is drawn in Iron: these are its boulder colours (body, ink edge, lit face, rim light). */
const IRON = { tint: '#3A2E2C', edge: '#231B1A', face: '#574039', rim: '#AC8B76' };
/** The frames show the boulders this much darker than the board's tint. */
const SHADE = 0.26;
/**
 * Each band's find in the shaft (README: Rubble = gravel … Mother Lode = lode), with its width and
 * centre in the world window, CSS px [phone, desktop], from frames 11–19. Vein sits in the walls (AT).
 */
const FIND = {
  Rubble: { file: 'gravel', w: [92, 201], y: [461, 632] },
  Nugget: { file: 'nugget', w: [62, 131], y: [470, 636] },
  Pocket: { file: 'geode', w: [160, 390], y: [468, 720] },
  'Mother Lode': { file: 'lode', w: [138, 258], y: [465, 703] },
} as const;
/** Board units of the surface panorama (surface-art-master): x from -2, 784 wide, rock bottom at 402. */
const PANO = { x: -2, top: -2, w: 784, bottom: 402 };

/** In-window positions and sizes, CSS px: [phone frame, desktop frame]. */
const AT = {
  /** The stratum-local y (units) at the middle of the world window; the desktop frames sit higher. */
  centre: [360, 299],
  rockX: [18, 55],
  rockRight: [25, 59],
  rockY: [394, 600],
  rockH: [65, 95],
  /** Where the pickaxe strikes and a wrong word lands. */
  findY: [466, 660],
  veinX: [66, 85],
  veinY: [463, 600],
  veinW: [92, 200],
  lodeVeinX: [30, 55],
  lodeVeinRight: [35, 84],
  lodeVeinY: [388, 390],
  lodeVeinY2: [436, 446],
  lodeVeinW: [60, 90],
  chamberY: [420, 690],
  chamberW: [140, 270],
  /** Where the Surface's rock meets Dirt while the opening waits (frame 22). */
  surfaceLine: [328, 440],
  /** The wall's inner edge, where a wrong word hits. */
  wall: [85, 185],
  fossil1: [43.5, 60.5, 85, 152],
  fossil1W: [37, 70],
  tag1: [57, 80, 90, 140],
  fossil2: [296, 119.5, 767, 252],
  fossil2H: [30, 60],
  tag2: [207, 133, 620, 193],
  pin: [11, 0],
} as const;
/** The core chamber rises this long after the descent to Uranium starts, over CHAMBER_MS (frames 10, 31). */
const CHAMBER_DELAY = 1700;
const CHAMBER_MS = 900;
/** Specimen tags appear from this layer on (frames 06–10; 02–05 show none). */
const TAGS_FROM = 6;

const Z = {
  back: -10,
  wall: 0,
  deco: 2,
  core: 5,
  text: 6,
  find: 8,
  fossil: 10,
  motes: 52,
  glow: 60,
  tag: 70,
};

const hex = (s: string) => Phaser.Display.Color.HexStringToColor(s).color;
const css6 = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Small string hash, so a word lands on the same wall on every device and every reload.
const hash = (s: string) =>
  [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

/** A rasterised SVG: its Phaser texture and its box in board units. */
type Art = { key: string; x: number; y: number; w: number; h: number };
/** Canvas px per board unit, or a target width or height in canvas px. */
type Box = { px?: number; w?: number; h?: number };
type Raster = { img: HTMLImageElement; x: number; y: number; w: number; h: number };
type Specimen = { layer: number; answer: string; percent: number | null };

type Seg = {
  label: Phaser.GameObjects.Text;
  clue: Phaser.GameObjects.Text;
  answer: Phaser.GameObjects.Text;
};

export class World extends Phaser.Scene {
  /** Each stratum's two wall strips and its shaft, once made; `null` while being made. */
  private walls: (Phaser.GameObjects.Image[] | null | undefined)[] = [];
  private surface: Phaser.GameObjects.GameObject[] = [];
  /** Per layer: its rock specimens, lamp pool and (Uranium) chamber. */
  private decos = new Map<number, Phaser.GameObjects.GameObject[]>();
  private tags: (
    | Phaser.GameObjects.Image
    | Phaser.GameObjects.Text
    | Phaser.GameObjects.Rectangle
  )[] = [];
  private chamber: Phaser.GameObjects.Image | null = null;
  private chamberOn = false;
  /** What the tags were last drawn for, so a layout that changes nothing keeps them. */
  private tagKey = '';
  /** The scale and window height the layer art was placed for. */
  private decoKey = '';
  private segs: Seg[] = [];
  private core!: Phaser.GameObjects.Graphics;
  private glow!: Phaser.GameObjects.Image;
  private motes: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private ruler = document.getElementById('ruler');
  private specimens: Specimen[] = [];
  private fossilData = '';
  private links: CoreLink[] = [];
  private layer = 1;
  private whole = false;
  private ready = false;
  private placed = false;
  private digs = 0;
  private camZ = 1;
  private camT = 0;
  private gapC = 0;
  /** CSS px per world unit at zoom 1, the world width and the world window height, in CSS px. */
  private u = 1;
  private vw = 390;
  private winH = 526;
  /** The scale the textures were rasterised for; a width change remakes them. */
  private builtFor = 0;
  private move: Phaser.Tweens.Tween | null = null;
  /** When the running camera move ends (scene clock), so a resize mid-move keeps its pace. */
  private moveEnd = 0;
  private intro: Phaser.Time.TimerEvent | null = null;
  /** True from the opening's start until its descent lands (the ruler waits for it). */
  private opening = false;
  private dropping = false;
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private painted = new Map<Phaser.GameObjects.Text, string>();
  private prefetching = false;
  private pulse: Phaser.Tweens.Tween | null = null;
  private fast = true;
  private gapKey = '';
  /** Transient strike and wrong-answer objects and timers, cleared when the next layer or answer comes. */
  private temp: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  /** Finds stay in the rock for the run. shortcut: not re-laid out if the width changes, fine for a phone run. */
  private marks: Phaser.GameObjects.GameObject[] = [];
  private busyUntil = 0;
  private texts = new Map<string, Promise<string>>();
  private arts = new Map<string, Promise<Art | null>>();
  /** Bumped by every rebuild, so an SVG that finishes late doesn't place stale objects. */
  private gen = 0;

  /** The rock left showing on screen, [top, bottom] in CSS px: between the HUD and the panel (game.ts). */
  gap = (): [number, number] => [0, (this.scale.height / K) * 0.6];
  /** Called once the camera is at the first layer: at once, or when the opening descent lands. */
  onOpened = () => {};

  constructor() {
    super('World');
  }

  create() {
    this.makeTextures();
    this.core = this.add.graphics().setDepth(Z.core);
    const text = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      this.add
        .text(0, 0, '', style)
        .setOrigin(0.5, 0)
        .setDepth(Z.text)
        .setVisible(false);
    for (let j = 1; j < STRATA_COUNT; j++)
      this.segs[j] = {
        label: text({ fontFamily: DISPLAY, fontStyle: 'italic', color: STRATA[j]!.ore }),
        clue: text({ fontFamily: BODY, color: BONE, align: 'center' }),
        answer: text({ fontFamily: DISPLAY, color: BONE, align: 'center' }),
      };
    this.makeGlow();
    // Phaser also fires this from its own window resize listener, so a keyboard opening mid-descent
    // lands here: a running move retargets from where it is instead of snapping to its end.
    this.scale.on('resize', () => this.layout(this.animating()));
    // The canvas is K times the size of its box; keep it matched to the box. Debounced: a mobile
    // keyboard animates the box height for ~300ms, and reallocating the canvas every frame of that
    // would stutter. Meanwhile the old canvas is just clipped or short by a few px.
    new ResizeObserver(() => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        const box = this.game.canvas.parentElement;
        if (box && box.clientWidth > 0 && box.clientHeight > 0)
          this.scale.resize(
            Math.round(box.clientWidth * K),
            Math.round(box.clientHeight * K)
          );
      }, 100);
    }).observe(this.game.canvas.parentElement ?? document.body);
    this.ready = true;
    this.layout(false);
    if (this.digs > 0) this.startIntro();
  }

  /** How far the rock moves on screen for one layer of descent, in CSS px. */
  get layerPx() {
    return S * this.u;
  }

  /** Moves the camera to `layer` (1 to 10). */
  dig(layer: number, animate = true, opening = false) {
    this.clearTemp();
    this.layer = layer;
    this.whole = false;
    this.intro?.remove();
    this.intro = null;
    // The first placement (a fresh load, or a resumed run) cuts to the layer instead of sliding
    // there. Counted even before the scene exists, since /api/start can answer before Phaser starts.
    const first = this.digs++ === 0;
    if (first) this.opening = opening;
    else this.onOpened();
    if (!this.ready) return;
    this.layout(animate && !first);
    if (first) this.startIntro();
  }

  /**
   * A fresh run (game.ts says which) opens in daylight on the Surface, then the camera sinks into
   * layer 1. Resumed runs and reduced motion go straight to the layer. While the opening waits,
   * layout() keeps the camera on the Surface, so a resize doesn't cut it short.
   */
  private startIntro() {
    if (!this.opening || reducedMotion()) {
      this.opening = false;
      this.showRuler();
      return this.onOpened();
    }
    this.opening = false;
    this.dropping = true;
    this.intro = this.time.delayedCall(OPENING.surface, () => {
      this.intro = null;
      this.layout(true, OPENING.drop);
      this.time.delayedCall(OPENING.drop, () => {
        this.dropping = false;
        this.showRuler();
        this.onOpened();
      });
    });
    this.layout(false);
  }

  /** The panels changed height (a wrapped line, the reveal): re-aim only if the rock showing changed. */
  relayout() {
    if (this.ready && this.gap().join() !== this.gapKey)
      this.layout(this.animating());
  }

  private animating() {
    return Boolean(this.move?.isPlaying());
  }

  /** End of run: pull back to show the whole core sample (SPEC §6.6). `links` is all ten. */
  pullBack(links: CoreLink[]) {
    this.clearTemp();
    this.links = links;
    this.layer = Math.max(1, links.filter((l) => l.answer).length);
    this.whole = true;
    this.intro?.remove();
    this.intro = null;
    if (this.ready) this.layout(true, PULL_BACK.zoom);
  }

  /**
   * Other players' answers at cleared layers (GET /api/stats), and the player's chain: the specimen
   * tags carry the player's own first two answers with their share, read from the fossils.
   */
  setFossils(fossils: Fossil[][], chain: ChainLink[]) {
    const specimens = chain.slice(0, 2).map((c) => ({
      layer: c.layer,
      answer: c.answer,
      percent: fossils[c.layer - 1]?.find((f) => f.answer === c.canonical)?.percent ?? null,
    }));
    const data = JSON.stringify(specimens);
    if (data === this.fossilData) return;
    this.fossilData = data;
    this.specimens = specimens;
    if (this.ready) this.drawTags();
  }

  // ---- art: the exported SVGs, rasterised once at the canvas's pixel size ----

  private svgText(path: string) {
    let p = this.texts.get(path);
    if (!p) {
      p = fetch(path).then((r) => {
        if (!r.ok) throw new Error(`${path}: ${r.status}`);
        return r.text();
      });
      this.texts.set(path, p);
    }
    return p;
  }

  /**
   * Rasterises an SVG with colours swapped first: at `box.px` canvas pixels per board unit, or to
   * `box.w` (or `box.h`) canvas pixels.
   */
  private async raster(
    path: string,
    box: Box,
    swap: readonly (readonly [string, string])[] = []
  ): Promise<Raster> {
    let svg = await this.svgText(path);
    for (const [a, b] of swap) svg = svg.replaceAll(a, b);
    const m = /width="([\d.]+)" height="([\d.]+)" viewBox="([-\d.]+) ([-\d.]+)/.exec(svg);
    if (!m) throw new Error(`${path}: no size`);
    const [w, h, x, y] = m.slice(1).map(Number) as [number, number, number, number];
    const px = box.px ?? (box.w ? box.w / w : (box.h ?? h) / h);
    const size = `width="${Math.ceil(w * px)}" height="${Math.ceil(h * px)}" viewBox="${x} ${y}`;
    const url = URL.createObjectURL(
      new Blob([svg.replace(m[0], size)], { type: 'image/svg+xml' })
    );
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    return { img, x, y, w, h };
  }

  /** An SVG from public/ as a texture, sized as `raster` says. Null if it can't load. */
  private art(path: string, box: Box) {
    const key = `${path}@${JSON.stringify(box)}`;
    let p = this.arts.get(key);
    if (!p) {
      p = this.raster(path, box).then(
        ({ img, x, y, w, h }) => {
          if (!this.textures.exists(key)) this.textures.addImage(key, img);
          return { key, x, y, w, h };
        },
        (e: unknown) => {
          // The art is decoration: a missing file leaves the shaft plain and play goes on.
          console.warn('world art', e);
          return null;
        }
      );
      this.arts.set(key, p);
    }
    return p;
  }

  /** Places `a` centred at (x, y), `w` units wide (height from its aspect), or `h` units tall. */
  private sprite(a: Art, x: number, y: number, size: { w?: number; h?: number }) {
    const w = size.w ?? ((size.h ?? a.h) * a.w) / a.h;
    return this.add.image(x, y, a.key).setDisplaySize(w, (w * a.h) / a.w);
  }

  /** Small textures drawn in code: the glow, rock chips, dust. `k` px per CSS px. */
  private canvas(key: string, w: number, h: number, draw: DrawFn, k = K) {
    const tex = this.textures.createCanvas(key, w * k, h * k);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.scale(k, k);
    draw(ctx, w, h);
    tex.refresh();
  }

  private makeTextures() {
    this.canvas(
      'glow',
      256,
      256,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      1
    );
    // A rock chip for debris: a rough white polygon, tinted per use.
    this.canvas('chip', 6, 6, (ctx) => {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(0.5, 2);
      ctx.lineTo(3, 0);
      ctx.lineTo(5.5, 3);
      ctx.lineTo(3.5, 6);
      ctx.lineTo(1, 5);
      ctx.closePath();
      ctx.fill();
    });
    this.canvas('mote', 6, 6, (ctx) => {
      ctx.fillStyle = BONE;
      ctx.beginPath();
      ctx.arc(3, 3, 2.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private makeGlow() {
    // The Uranium glow behind the core chamber: additive, pulsing 50–85% over 1,800ms (feel.ts GLOW).
    this.glow = this.add
      .image(0, 0, 'glow')
      .setTint(URANIUM)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(Z.deco)
      .setVisible(false);
    this.pulse = this.tweens.add({
      targets: this.glow,
      alpha: { from: GLOW.from, to: GLOW.to },
      duration: GLOW.ms,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
    });
    // Reduced motion: a steady glow and no dust. Followed live, if the setting changes mid-run.
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      if (query.matches) {
        this.pulse?.pause();
        this.glow.setAlpha(GLOW.still);
        this.motes?.stop(true);
      } else {
        this.pulse?.resume();
        this.motes?.start();
      }
    };
    query.addEventListener('change', apply);
    apply();
  }

  /** Dust motes in the lamp light, sized for the current scale. */
  private makeMotes() {
    this.motes?.destroy();
    const c = this.css(1);
    this.motes = this.add
      .particles(0, 0, 'mote', {
        lifespan: 4500,
        frequency: 380,
        maxAliveParticles: MAX_MOTES,
        speed: { min: 2 * c, max: 9 * c },
        angle: { min: 200, max: 340 },
        scale: { start: 0.7 / (K * this.u), end: 0.2 / (K * this.u) },
        alpha: { start: 0.5, end: 0 },
        x: { min: -150 * c, max: 150 * c },
        y: { min: -110 * c, max: 110 * c },
      })
      .setDepth(Z.motes);
    if (reducedMotion()) this.motes.stop(true);
  }

  /** Canvas px per board unit for art drawn at `k` world units per board unit. */
  private px(k = 1) {
    return k * this.u * K;
  }

  /** CSS px to world units. */
  private css(n: number) {
    return n / this.u;
  }

  /** A [phone, desktop] measurement at this world's width. */
  private at(v: readonly [number, number]) {
    return fit(v[0], v[1], this.vw);
  }

  /** The world y of a point `y` CSS px down the world window while the camera rests on `layer`. */
  private wy(layer: number, y: number) {
    return layer * S + this.at(AT.centre) + (y - this.winH / 2) / this.u;
  }

  // ---- strata ----

  /** Makes stratum `i`'s walls the first time the camera comes near it (or idle prefetch reaches it). */
  private ensure(i: number) {
    if (i < 0 || i >= STRATA_COUNT || this.walls[i] !== undefined) return;
    if (i === 0) return void this.makeSurface();
    this.walls[i] = null;
    const gen = this.gen;
    const s = STRATA[i]!;
    const px = this.px();
    const dk = (c: string) => css6(mix(hex(c), 0, SHADE));
    const face = css6(mix(hex(s.tint), hex(s.ore), 0.18));
    const boulders = [
      [IRON.tint, dk(s.tint)],
      [IRON.edge, dk(s.edge)],
      [IRON.face, dk(face)],
      [IRON.rim, dk(IRON.rim)],
    ] as const;
    void Promise.all([
      // Only the rock behind the boulders takes the edge colour; the shaft gradient stays as exported.
      this.raster('world/background-wall.svg', { px }, [[`fill="${IRON.edge}"`, `fill="${s.edge}"`]]),
      this.raster('world/rock.svg', { px }, boulders),
      this.raster('world/rock-brushwork.svg', { px }, boulders),
    ])
      .then((layers) => {
        if (gen !== this.gen) return;
        const strip = (side: number) => {
          const key = `wall-${i}-${side}@${px.toFixed(3)}`;
          const x0 = side ? W - STRIP : 0;
          if (!this.textures.exists(key)) {
            const tex = this.textures.createCanvas(key, Math.ceil(STRIP * px), Math.ceil(S * px));
            const ctx = tex?.getContext();
            // The style frame's world starts at board (32, 176).
            for (const l of layers)
              ctx?.drawImage(l.img, (l.x - 32 - x0) * px, (l.y - 176) * px);
            tex?.refresh();
          }
          return this.add
            .image(x0, i * S, key)
            .setOrigin(0)
            .setDisplaySize(STRIP, S)
            .setDepth(Z.wall);
        };
        this.walls[i] = [
          this.add
            .image(STRIP, i * S, this.shaftTexture())
            .setOrigin(0)
            .setDisplaySize(W - STRIP * 2, S)
            .setDepth(Z.back),
          strip(0),
          strip(1),
        ];
        this.placeWalls();
      })
      .catch((e: unknown) => {
        console.warn('world walls', e);
        if (gen === this.gen) this.walls[i] = undefined;
      });
  }

  /** The style frame's shaft gradient (background-wall), the same in every stratum. */
  private shaftTexture() {
    const key = 'shaft';
    if (!this.textures.exists(key))
      this.canvas(
        key,
        1,
        64,
        (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#110e0d');
          g.addColorStop(0.65, '#171211');
          g.addColorStop(1, '#231b1a');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        },
        1
      );
    return key;
  }

  /** The Surface: sky, horizon, rock, roots, shaft lip and headframe, the panorama across the width. */
  private makeSurface() {
    this.walls[0] = null;
    const gen = this.gen;
    const k = W / PANO.w;
    const px = this.px(k);
    const files = ['sky', 'horizon', 'rock', 'roots', 'shaft-lip', 'headframe'];
    void Promise.all(files.map((f) => this.art(`world/surface-${f}.svg`, { px }))).then(
      (arts) => {
        if (gen !== this.gen) return;
        // Daylight above the panorama's sky, in the frames' flat sky colour.
        const top = S - (PANO.bottom - PANO.top) * k;
        this.surface = [
          this.add.rectangle(0, 0, W, top + 1, 0xead1ad).setOrigin(0).setDepth(Z.back),
          ...arts.flatMap((a) =>
            a
              ? [
                  this.add
                    .image((a.x - PANO.x) * k, S - (PANO.bottom - a.y) * k, a.key)
                    .setOrigin(0)
                    .setDisplaySize(a.w * k, a.h * k)
                    .setDepth(Z.wall),
                ]
              : []
          ),
        ];
        this.walls[0] = [];
      }
    );
  }

  /** Shows only the strata near the camera (all of them when pulled back). */
  private placeWalls() {
    this.walls.forEach((w, i) => {
      const near = this.whole || Math.abs(i - this.layer) <= NEAR;
      w?.forEach((o) => o.setVisible(near));
    });
  }

  /** Makes the strata not yet near, one at a time while the camera is still. */
  private prefetch() {
    if (this.move?.isPlaying() || this.intro) {
      this.time.delayedCall(400, () => this.prefetch());
      return;
    }
    const missing = [...Array(STRATA_COUNT).keys()]
      .filter((i) => this.walls[i] === undefined)
      .sort((a, b) => Math.abs(a - this.layer) - Math.abs(b - this.layer) || b - a);
    if (missing.length === 0) {
      this.prefetching = false;
      return;
    }
    this.ensure(missing[0]!);
    this.time.delayedCall(250, () => this.prefetch());
  }

  /** Drops every texture-backed object so the next layout remakes them at the new scale. */
  private rebuild() {
    this.gen++;
    this.walls.forEach((w) => w?.forEach((o) => o.destroy()));
    this.walls = [];
    this.surface.forEach((o) => o.destroy());
    this.surface = [];
    this.decos.forEach((d) => d.forEach((o) => o.destroy()));
    this.decos.clear();
    this.chamber = null;
    this.tagKey = '';
    this.makeMotes();
  }

  // ---- the layer in view: rock specimens, lamp pool, core chamber, specimen tags ----

  private decorate(layer: number) {
    if (this.decos.has(layer) || layer < 1 || layer >= STRATA_COUNT) return;
    const objs: Phaser.GameObjects.GameObject[] = [];
    this.decos.set(layer, objs);
    const gen = this.gen;
    const s = STRATA[layer]!;
    void Promise.all([
      this.art(`world/${s.art}-rock.svg`, { h: this.at(AT.rockH) * K }),
      this.art('world/light.svg', { px: this.px() }),
      layer === STRATA_COUNT - 1
        ? this.art('world/uranium-prop.svg', { w: this.at(AT.chamberW) * K })
        : null,
    ]).then(([rock, lamp, prop]) => {
      if (gen !== this.gen || this.decos.get(layer) !== objs) return;
      // The lamp pool keeps its place in the style frame, so the desktop window (taller in units)
      // ends above it, as the desktop frames show.
      if (lamp)
        objs.push(
          this.add
            .image(lamp.x - 32, layer * S + lamp.y - 176, lamp.key)
            .setOrigin(0)
            .setDisplaySize(lamp.w, lamp.h)
            .setDepth(Z.deco)
        );
      if (rock) {
        const h = this.css(this.at(AT.rockH));
        const y = this.wy(layer, this.at(AT.rockY));
        objs.push(
          this.sprite(rock, this.css(this.at(AT.rockX)), y, { h }).setDepth(Z.deco),
          this.sprite(rock, this.css(this.vw - this.at(AT.rockRight)), y, { h }).setDepth(
            Z.deco
          )
        );
      }
      if (prop) {
        const y = this.wy(layer, this.at(AT.chamberY));
        this.chamber = this.sprite(prop, W / 2, y, {
          w: this.css(this.at(AT.chamberW)),
        }).setDepth(Z.find);
        objs.push(this.chamber);
        this.glow
          .setPosition(W / 2, y)
          .setDisplaySize(this.css(this.at(AT.chamberW) * 1.35), this.css(this.at(AT.chamberW)));
        this.chamberOn = false;
        this.showChamber();
      }
    });
    // Only this layer and the one the camera is leaving keep theirs.
    for (const [n, d] of this.decos)
      if (Math.abs(n - layer) > 1) {
        d.forEach((o) => o.destroy());
        this.decos.delete(n);
      }
  }

  /** The core chamber's plates and glow come up over 1,800ms once the camera rests on Uranium. */
  private showChamber() {
    const show = this.layer === STRATA_COUNT - 1 && !this.whole;
    if (!this.chamber || show === this.chamberOn) {
      if (!show) this.glow.setVisible(false);
      return;
    }
    this.chamberOn = show;
    this.tweens.killTweensOf(this.chamber);
    this.glow.setVisible(false);
    if (!show) return void this.chamber.setAlpha(0);
    // Frame 10 is the arrival (no chamber yet); frame 31, 1.8s on, has the plates up and glowing and
    // the specimen tags gone. So the chamber rises once the camera has landed.
    this.chamber.setAlpha(0);
    this.tweens.add({
      targets: this.chamber,
      alpha: 1,
      delay: CHAMBER_DELAY,
      duration: CHAMBER_MS,
      ease: 'Cubic.easeIn',
      onComplete: () => this.glow.setVisible(this.chamberOn),
    });
  }

  /** The player's first two answers as specimen tags pinned to fossils in the upper walls. */
  private drawTags() {
    const layer = this.layer;
    const key = [layer, this.whole, this.decoKey, this.fossilData].join('|');
    if (key === this.tagKey) return;
    this.tagKey = key;
    this.tags.forEach((o) => o.destroy());
    this.tags = [];
    if (this.whole || layer < TAGS_FROM) return;
    const gen = this.gen;
    const shown = this.specimens.slice(0, 2);
    const files = ['ammonite', 'trilobite'];
    void Promise.all(
      shown.map((_, i) =>
        this.art(
          `fossils/${files[i]}.svg`,
          i ? { h: this.at(AT.fossil2H) * K } : { w: this.at(AT.fossil1W) * K }
        )
      )
    ).then((arts) => {
      if (gen !== this.gen || layer !== this.layer || this.whole) return;
      shown.forEach((sp, i) => {
        const f = i ? AT.fossil2 : AT.fossil1;
        const t = i ? AT.tag2 : AT.tag1;
        const a = arts[i];
        if (a) {
          const pos = [this.css(this.at([f[0], f[2]])), this.wy(layer, this.at([f[1], f[3]]))] as const;
          this.tags.push(
            this.sprite(
              a,
              ...pos,
              i ? { h: this.css(this.at(AT.fossil2H)) } : { w: this.css(this.at(AT.fossil1W)) }
            ).setDepth(Z.fossil)
          );
        }
        const tx = this.at([t[0], t[2]]);
        const ty = this.at([t[1], t[3]]);
        const pin = this.at(AT.pin);
        if (pin > 0.5)
          this.tags.push(
            this.add
              .rectangle(this.css(i ? tx + 70 : tx - 3), this.wy(layer, ty - pin), this.css(1), this.css(pin), PIN)
              .setOrigin(0)
              .setDepth(Z.tag)
          );
        this.tags.push(
          ...this.tag(
            String(sp.layer).padStart(2, '0'),
            sp.percent === null ? sp.answer : `${sp.answer} · ${sp.percent}%`,
            tx,
            this.wy(layer, ty)
          )
        );
      });
      // On Uranium the tags give way to the rising core chamber (frame 31).
      if (layer === STRATA_COUNT - 1)
        this.tweens.add({
          targets: this.tags,
          alpha: 0,
          delay: CHAMBER_DELAY,
          duration: CHAMBER_MS,
          ease: 'Cubic.easeIn',
        });
    });
  }

  /** Once the layer is answered (the lockup, a wrong word) the tags step aside until the next layer:
   *  frames 15, 27 and 30 show none where 06 does. */
  private hideTags() {
    this.tags.forEach((o) => o.setVisible(false));
  }

  /** A specimen tag (kit .specimen-tag): bone card, layer number in survey red, answer and share. */
  private tag(no: string, text: string, xCss: number, y: number) {
    const res = K * this.u;
    const x = this.css(xCss);
    const pad = this.css(6);
    const num = this.add
      .text(x + pad, y + this.css(3), no, {
        fontFamily: BODY,
        fontStyle: 'bold',
        fontSize: `${this.css(13)}px`,
        color: RED,
        resolution: res,
      })
      .setDepth(Z.tag + 1);
    const line = this.add
      .text(x + pad, y + this.css(20), text, {
        fontFamily: BODY,
        fontSize: `${this.css(14)}px`,
        color: TAG_INK,
        resolution: res,
      })
      .setDepth(Z.tag + 1);
    const plate = this.add
      .rectangle(x, y, Math.max(this.css(126), line.width + pad * 2), this.css(40), 0xefe6d2)
      .setOrigin(0)
      .setDepth(Z.tag);
    return [plate, num, line];
  }

  private showRuler() {
    if (!this.ruler) return;
    this.ruler.hidden = this.whole || this.opening || this.dropping || this.intro !== null;
    this.ruler.style.setProperty('--you', String(this.layer - 1));
    this.ruler.style.setProperty('--ore', STRATA[this.layer]?.ore ?? BONE);
  }

  // ---- layout: size, state, camera ----

  private layout(animate: boolean, duration = Math.max(0, this.moveEnd - this.time.now) || DESCENT) {
    this.vw = this.scale.width / K;
    const vh = this.scale.height / K;
    this.cameras.resize(this.scale.width, this.scale.height);
    const [top, bottom] = this.gap();
    this.winH = bottom - top;
    this.gapC = (top + bottom) / 2;
    this.gapKey = [top, bottom].join();
    this.u = this.vw / W;
    if (this.u !== this.builtFor) {
      // shortcut: a width change remakes every texture at the new scale; widths only change on desktop resizes.
      this.builtFor = this.u;
      this.rebuild();
    }
    const decoKey = `${this.u}|${this.winH}`;
    if (decoKey !== this.decoKey) {
      this.decoKey = decoKey;
      this.decos.forEach((d) => d.forEach((o) => o.destroy()));
      this.decos.clear();
      this.chamber = null;
      this.chamberOn = false;
    }

    for (let i = 0; i < STRATA_COUNT; i++)
      if (this.whole || Math.abs(i - this.layer) <= EAGER) this.ensure(i);
    // While the opening waits on the Surface, layer 1 is still dressed below it.
    if (!this.whole) this.decorate(this.layer);
    this.placeWalls();
    this.drawTags();
    this.drawCore();
    this.showRuler();
    if (!this.prefetching) {
      this.prefetching = true;
      this.time.delayedCall(700, () => this.prefetch());
    }
    if (!this.whole) this.showChamber();
    else this.glow.setVisible(false);

    // Pulled back: the whole column fits the rock left showing. Waiting to open a fresh run: the
    // Surface. Otherwise the current stratum fills the world window as the frames frame it.
    const total = STRATA_COUNT * S;
    const zoom = this.whole ? Math.min(this.u, ((bottom - top) * 0.92) / total) : this.u;
    const target = this.whole
      ? total / 2
      : this.intro
        ? S + (this.winH / 2 - this.at(AT.surfaceLine)) / this.u
        : this.layer * S + this.at(AT.centre);
    this.moveCamera(zoom, target, vh, animate, duration);
    this.motes
      ?.setPosition(W / 2, this.layer * S + S / 2)
      .setVisible(!this.whole);
  }

  /** Sets a text's content and style, re-rendering only what changed. */
  private paint(
    t: Phaser.GameObjects.Text,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle
  ) {
    if (t.text !== text) t.setText(text);
    const key = JSON.stringify(style);
    if (this.painted.get(t) === key) return;
    this.painted.set(t, key);
    t.style.setStyle(style, true);
  }

  /** One tween moves zoom and centre together, so a pull-back never shows past the column mid-way. */
  private moveCamera(z: number, target: number, vh: number, animate: boolean, duration = DESCENT) {
    this.move?.stop();
    const cam = this.cameras.main;
    const apply = (zz: number, tt: number) => {
      this.camZ = zz;
      this.camT = tt;
      cam.setZoom(K * zz);
      cam.centerOn(W / 2, tt + (vh / 2 - this.gapC) / zz);
    };
    const [z0, t0] = [this.camZ, this.camT];
    if (!animate || !this.placed || reducedMotion()) {
      this.placed = true;
      return apply(z, target);
    }
    this.moveEnd = this.time.now + duration;
    this.move = this.tweens.addCounter({
      from: 0,
      to: 1,
      duration,
      ease: 'Sine.easeInOut',
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        apply(z0 + (z - z0) * k, t0 + (target - t0) * k);
      },
    });
  }

  /** The whole core sample in the shaft at the end of a run: a segment per layer. During play the DOM
   *  clue and answer plates carry it, so nothing is lettered on the rock. */
  private drawCore() {
    const g = this.core.clear();
    for (let j = 1; j < STRATA_COUNT; j++) {
      const seg = this.segs[j];
      if (!seg) continue;
      const link = this.links[j - 1];
      const state = !this.whole ? 'none' : link?.answer ? 'cleared' : link ? 'unreached' : 'none';
      for (const t of [seg.label, seg.clue, seg.answer]) t.setVisible(state !== 'none');
      if (state === 'none') continue;

      const st = STRATA[j]!;
      const cw = 240;
      const x = (W - cw) / 2;
      const h = S * 0.8;
      const y = j * S + S * 0.1;
      const tw = cw - 40;
      if (state === 'cleared') {
        g.fillStyle(mix(hex(st.tint), 0x000000, 0.5), 1).fillRect(x, y, cw, h);
        g.fillStyle(hex(st.ore), 1).fillRect(x, y, 12, h);
      } else {
        g.lineStyle(5, 0xefe6d2, 0.3).strokeRect(x, y, cw, h);
      }
      this.paint(seg.label, `${j}  ${MINERALS[j]!.name}`, { fontSize: '56px' });
      this.paint(seg.clue, link?.clue ?? '', {
        fontSize: '46px',
        color: state === 'unreached' ? '#b8ae98' : BONE,
        wordWrap: { width: tw },
      });
      this.paint(seg.answer, state === 'cleared' ? (link?.answer ?? '') : '', {
        fontSize: '84px',
        wordWrap: { width: tw },
      });
      const parts = [seg.label, seg.clue, ...(seg.answer.text ? [seg.answer] : [])];
      const gapPx = 26;
      const stack = parts.reduce((n, t) => n + t.height + gapPx, -gapPx);
      const f = Math.min(1, (h - 60) / stack, tw / Math.max(...parts.map((t) => t.width)));
      let cy = y + (h - stack * f) / 2;
      for (const t of parts) {
        t.setScale(f).setPosition(W / 2 + 6, cy);
        cy += (t.height + gapPx) * f;
      }
    }
  }

  override update() {
    if (!this.ready) return;
    // Half the frames (and GPU energy) while nothing moves: most of a run is spent typing.
    const fast = this.animating() || this.intro !== null || this.time.now < this.busyUntil;
    if (fast !== this.fast) {
      this.fast = fast;
      this.game.loop.setFPSLimit(fast ? 60 : 30);
    }
  }

  // ---- feel: strike and wrong answer (timings in feel.ts, written up in DESIGN §13) ----

  private after(ms: number, fn: () => void) {
    this.timers.push(this.time.delayedCall(ms, fn));
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T) {
    this.temp.push(o);
    return o;
  }

  private clearTemp() {
    this.timers.forEach((t) => t.remove());
    this.timers = [];
    for (const o of this.temp) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.temp = [];
  }

  /** Fades `o` from 0 to `to` and does nothing else: the reduced-motion version of every pop and slide. */
  private fadeIn(o: Phaser.GameObjects.Components.AlphaSingle, to: number, ms: number) {
    o.setAlpha(0);
    this.tweens.add({ targets: o, alpha: to, duration: ms });
  }

  /** A point in CSS px on the canvas, as a point in the world under the camera now. */
  private toWorld(x: number, y: number) {
    const box = this.game.canvas.getBoundingClientRect();
    return this.cameras.main.getWorldPoint((x - box.left) * K, (y - box.top) * K);
  }

  /**
   * A correct answer at `layer` (motion rows 01–05). 0–110ms the lamp flares while the pickaxe (a DOM
   * sprite over the plate, game.ts) swings in; at 110 the rock shakes and chips fly from where it hits
   * (`hit`, CSS px); from 200 the band's find breaks out of the rock. The camera descends when game.ts
   * calls dig() after STRIKE.hold. Reduced motion: no flare, shake or chips; the find fades in place.
   */
  strike(layer: number, look: Look, hit: { x: number; y: number }) {
    if (!this.ready) return;
    this.clearTemp();
    const reduce = reducedMotion();
    const st = STRATA[layer]!;
    const ore = hex(st.ore);
    const rank = BANDS.indexOf(look);
    this.busyUntil = this.time.now + STRIKE.hold[look];
    this.hideTags();
    // The chamber steps aside for the find (frame 19).
    if (this.chamber) {
      this.tweens.killTweensOf(this.chamber);
      this.tweens.add({ targets: this.chamber, alpha: 0, duration: 150 });
      this.chamberOn = false;
      this.glow.setVisible(false);
    }
    this.after(STRIKE.ore, () => this.showOre(layer, look, reduce));
    if (reduce) return;

    const c = this.css(1);
    // The lamp pool flares as the pickaxe comes down, and settles after the hit.
    const flare = this.keep(
      this.add
        .image(W / 2, this.wy(layer, this.at(AT.findY)), 'glow')
        .setTint(0xffd9a0)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(W * 1.3, 200 * c)
        .setDepth(Z.glow)
        .setAlpha(0)
    );
    this.tweens.chain({
      targets: flare,
      tweens: [
        { alpha: 0.45, duration: STRIKE.impact, ease: 'Quad.easeIn' },
        { alpha: 0, duration: STRIKE.chisel, ease: 'Quad.easeOut' },
      ],
    });

    this.after(STRIKE.impact, () => {
      this.cameras.main.shake(STRIKE.shake, STRIKE.shakeBy[look]);
      const { x, y } = this.toWorld(hit.x, hit.y);
      const spark = this.keep(
        this.add
          .image(x, y, 'glow')
          .setTint(0xfff2cf)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(40 * c, 40 * c)
          .setDepth(Z.tag)
      );
      this.tweens.add({
        targets: spark,
        alpha: { from: 1, to: 0 },
        scale: spark.scale * 3,
        duration: 170,
      });
      // Rock chips and dust in the stratum's colours, with ore among them once there is any:
      // 10 on Rubble up to 30 on Mother Lode, falling through the engraving (110–290ms).
      const chips = this.keep(
        this.add
          .particles(x, y, 'chip', {
            emitting: false,
            lifespan: STRIKE.chisel + 120,
            speed: { min: 90 * c, max: 240 * c },
            angle: { min: 200, max: 340 },
            gravityY: 700 * c,
            rotate: { min: 0, max: 360 },
            scale: { start: 1.3 / (K * this.u), end: 0.4 / (K * this.u) },
            alpha: { start: 1, end: 0 },
            tint: [mix(hex(st.tint), 0xffffff, 0.25), hex(st.edge), ...(rank ? [ore, ore] : [])],
          })
          .setDepth(Z.tag)
      );
      const [few, many] = STRIKE.chips;
      chips.explode(few + ((many - few) * rank) / (BANDS.length - 1));
    });
  }

  /** The band's find, in this stratum's version: gravel, a nugget, a geode pair, veins in the walls, the lode. */
  private showOre(layer: number, look: Look, reduce: boolean) {
    const st = STRATA[layer]!;
    const ore = hex(st.ore);
    const ms = STRIKE.oreMs[look];
    const gen = this.gen;
    const place = (path: string, cssW: number, spots: [number, number][]) =>
      void this.art(path, { w: cssW * K }).then((a) => {
        if (!a || gen !== this.gen) return;
        for (const [x, yy] of spots) {
          if (look !== 'Rubble' && look !== 'Nugget') {
            const glint = this.add
              .image(x, yy, 'glow')
              .setTint(ore)
              .setBlendMode(Phaser.BlendModes.ADD)
              .setDisplaySize(this.css(cssW) * 1.25, this.css(cssW) * 0.7)
              .setDepth(Z.find - 1);
            this.marks.push(glint);
            this.fadeIn(glint, 0.3, ms);
          }
          const find = this.sprite(a, x, yy, { w: this.css(cssW) }).setDepth(Z.find);
          this.marks.push(find);
          this.fadeIn(find, 1, ms);
          // Breaking out of the rock: it pushes up out of the floor or wall to full size.
          if (!reduce)
            this.tweens.add({
              targets: find,
              scale: { from: find.scale * 0.6, to: find.scale },
              y: { from: yy + this.css(10), to: yy },
              duration: ms,
              ease: 'Back.easeOut',
            });
        }
      });
    if (look === 'Vein') {
      // Vein shows in both walls rather than in the shaft (frame 16).
      const vy = this.wy(layer, this.at(AT.veinY));
      const vx = this.at(AT.veinX);
      place(`world/${st.art}-vein.svg`, this.at(AT.veinW), [
        [this.css(vx), vy],
        [this.css(this.vw - vx), vy],
      ]);
    } else {
      const f = FIND[look];
      place(`world/${st.art}-${f.file}.svg`, this.at(f.w), [[W / 2, this.wy(layer, this.at(f.y))]]);
    }
    if (look === 'Mother Lode') {
      // The lode lights the walls: a vein in each, at different heights (frame 19).
      place(`world/${st.art}-vein.svg`, this.at(AT.lodeVeinW), [
        [this.css(this.at(AT.lodeVeinX)), this.wy(layer, this.at(AT.lodeVeinY))],
        [this.css(this.vw - this.at(AT.lodeVeinRight)), this.wy(layer, this.at(AT.lodeVeinY2))],
      ]);
    }
  }

  /** A wrong answer: the word flies from `from` (CSS px, under the plate) at the wall, clinks, tumbles
   *  off it, and the rock cracks. Reduced motion: it fades in at the wall and out again. */
  bounce(word: string, from: { x: number; y: number }) {
    if (!this.ready) return;
    this.clearTemp();
    const reduce = reducedMotion();
    const c = this.css(1);
    const start = this.toWorld(from.x, from.y);
    const cy = start.y + 45 * c;
    // Which wall it hits varies with the word, so repeated misses don't all land in one place.
    const side = Math.abs(hash(word)) % 2 ? 1 : -1;
    const edge = this.css(this.at(AT.wall));
    const wallX = side > 0 ? W - edge : edge;
    this.hideTags();
    this.busyUntil = this.time.now + WRONG.hit + WRONG.bounce + 60;
    const text = this.keep(
      this.add
        .text(start.x, start.y + 16 * c, word, {
          resolution: K * this.u,
          fontFamily: DISPLAY,
          fontStyle: 'italic',
          fontSize: `${24 * c}px`,
          color: BONE,
          wordWrap: { width: W - edge * 2 - 40 * c },
        })
        .setOrigin(0.5)
        .setShadow(0, 2 * c, '#000000', 3 * c, false, true)
        .setDepth(Z.tag)
    );
    if (reduce) {
      text.setPosition(wallX, cy);
      this.fadeIn(text, 1, WRONG.hit);
    } else {
      this.tweens.add({
        targets: text,
        x: wallX,
        y: cy,
        rotation: -side * 0.35,
        duration: WRONG.hit,
        ease: 'Cubic.easeIn',
      });
    }
    this.after(WRONG.hit, () => {
      // The crack fans out into the wall.
      const crack = this.keep(this.add.graphics().setDepth(Z.find + 1));
      let seed = Math.abs(hash(word)) || 1;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const rays = Array.from({ length: 4 }, () => {
        const ang = (rnd() - 0.5) * 2.2 + (side > 0 ? 0 : Math.PI);
        let [x, y] = [wallX + side * 6 * c, cy + (rnd() - 0.5) * 16 * c];
        const pts: [number, number][] = [[x, y]];
        for (let k = 0; k < 3; k++) {
          x += Math.cos(ang + (rnd() - 0.5) * 0.9) * (12 + rnd() * 10) * c;
          y += Math.sin(ang + (rnd() - 0.5) * 0.9) * (12 + rnd() * 10) * c;
          pts.push([x, y]);
        }
        return pts;
      });
      for (const [w, colour, a] of [
        [3, 0x000000, 0.85],
        [1, 0xefe6d2, 0.45],
      ] as const) {
        crack.lineStyle(w * c, colour, a);
        for (const pts of rays) {
          crack.beginPath().moveTo(...pts[0]!);
          pts.slice(1).forEach(([px, py]) => crack.lineTo(px, py));
          crack.strokePath();
        }
      }
      // The crack shows at impact and fades with the word (frames 25, 26).
      this.fadeIn(crack, 1, 60);
      this.tweens.add({ targets: crack, alpha: 0, delay: 60, duration: WRONG.bounce - 60 });
      this.tweens.add({
        targets: text,
        alpha: 0,
        duration: WRONG.bounce,
        ease: 'Quad.easeOut',
        ...(reduce
          ? {}
          : { x: wallX - side * 12 * c, y: cy + 70 * c, rotation: -side * 2.6 }),
      });
    });
  }
}

type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
