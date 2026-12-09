// Expanded-mode game: start/resume → answer → strike reveal → descend → end screen → "already played".
// The server owns every rule and the clock; this file only shows what /api/* returns.
// Look: docs/DESIGN.md and docs/redesign/final-c1 (play screen, inline wrong answers, the fuse).
import * as Phaser from 'phaser';
import { navigateTo, showToast } from '@devvit/web/client';
import type {
  ActionResponse,
  AnswerResult,
  ChainLink,
  ClockResponse,
  ErrorResponse,
  FeedResponse,
  ResultResponse,
  RunResponse,
  StatsResponse,
} from '../shared/api';
import { BAND_RARITY, CLOCK_MS, type RarityBand } from '../shared/game';
import { LAYER_COUNT } from '../shared/puzzle';
import {
  COLD_START_THRESHOLD,
  mineral,
  PICKAXE_BONUS,
  PICKAXES,
} from '../shared/game';
import { BODY, DISPLAY, FOSSILS_SHOWN, K, World } from './world';
import { STRATA } from './strata';
import { CAVE_IN, DESCENT, MISS, PULL_BACK, REVEAL, SIGN, STRIKE, WRONG, rockfall } from './feel';
import { buzz, isMuted, play, setHum, setMuted } from './sound';

function el<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const e = document.getElementById(id);
  if (!(e instanceof type)) throw new Error(`#${id} missing`);
  return e;
}
const $ = (id: string) => el(id, HTMLElement);

const ui = {
  hud: $('hud'),
  levelBox: $('level-box'),
  level: $('level'),
  levelName: $('level-name'),
  pickaxes: $('pickaxes'),
  score: $('score'),
  mute: el('mute', HTMLButtonElement),
  veil: $('veil'),
  status: $('status'),
  statusText: $('status-text'),
  retry: el('retry', HTMLButtonElement),
  today: el('today', HTMLButtonElement),
  endToday: el('end-today', HTMLButtonElement),
  copyHint: $('copy-hint'),
  play: $('play'),
  stage: $('stage'),
  sign: $('sign'),
  plate: $('plate'),
  stratum: $('stratum'),
  clue: $('clue'),
  helper: $('helper'),
  edge: $('edge'),
  debris: $('debris'),
  cave: $('cave'),
  panel: $('panel'),
  popup: $('popup'),
  popupSlip: $('popup-slip'),
  popupTitle: $('popup-title'),
  popupLine: $('popup-line'),
  fuse: $('fuse'),
  burnt: $('burnt'),
  sparkTrack: $('spark-track'),
  clock: $('clock'),
  reveal: $('reveal'),
  revealBody: $('reveal-body'),
  tapeLayer: $('tape-layer'),
  tapeAnswer: $('tape-answer'),
  gauge: $('gauge'),
  revealBand: $('reveal-band'),
  revealRarity: $('reveal-rarity'),
  card: $('card'),
  find: el('find', HTMLImageElement),
  findName: $('find-name'),
  findTag: $('find-tag'),
  cardAnswer: $('card-answer'),
  cardBand: $('card-band'),
  cardRarity: $('card-rarity'),
  cardFlavour: $('card-flavour'),
  cardSum: $('card-sum'),
  cardPoints: $('card-points'),
  continue: el('continue', HTMLButtonElement),
  fly: $('fly'),
  form: el('answer-form', HTMLFormElement),
  field: $('field'),
  input: el('answer', HTMLInputElement),
  dig: el('dig', HTMLButtonElement),
  help: el('help', HTMLButtonElement),
  how: $('how'),
  howTitle: $('how-title'),
  howNote: $('how-note'),
  howStart: el('how-start', HTMLButtonElement),
  end: $('end'),
  logTag: $('log-tag'),
  logDate: $('log-date'),
  logTitle: $('log-title'),
  logMade: $('log-made'),
  logRows: el('log-rows', HTMLOListElement),
  logFinal: $('log-final'),
  logBonusLabel: $('log-bonus-label'),
  logBonusPoints: $('log-bonus-points'),
  logNext: $('log-next'),
  logTotal: $('log-total'),
  endStats: $('end-stats'),
  endNote: $('end-note'),
  share: el('share', HTMLTextAreaElement),
  copy: el('copy', HTMLButtonElement),
  comment: el('comment', HTMLButtonElement),
  commentNote: $('comment-note'),
  join: el('join', HTMLButtonElement),
  deeper: $('deeper'),
  graveRows: el('grave-rows', HTMLOListElement),
  flairBox: $('flair-box'),
  flair: el('flair', HTMLButtonElement),
  flairNote: $('flair-note'),
  fossils: $('fossils'),
  fossilList: $('fossil-list'),
  announce: $('announce'),
};

const world = new World();
// Aim the camera at the rock left showing: from the top edge down to the answer panel in play, the
// whole world after (the end screen lies over all of it).
world.gap = () => {
  const box = el('world', HTMLElement).getBoundingClientRect();
  if (ui.play.hidden) return [0, box.height];
  return [0, ui.stage.getBoundingClientRect().bottom - box.top];
};
// Phaser letters the rock in the bundled faces, so wait for them (or their failure) first.
void Promise.allSettled([
  document.fonts.load(`italic 20px ${DISPLAY}`),
  document.fonts.load(`400 14px ${BODY}`),
  document.fonts.load(`700 20px ${BODY}`),
]).then(() => {
  const box = $('world');
  // The canvas is K times its box and shown at 1/K, so rock and lettering are sharp on phones.
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'world',
    backgroundColor: '#1b1714',
    scale: {
      mode: Phaser.Scale.NONE,
      zoom: 1 / K,
      width: Math.round(box.clientWidth * K),
      height: Math.round(box.clientHeight * K),
    },
    scene: [world],
    // 90/120Hz phones would otherwise render up to twice the frames; World drops to 30 when idle.
    fps: { limit: 60 },
    // Everything is axis-aligned quads or alpha-edged textures: multisampling buys nothing visible.
    render: { antialiasGL: false },
  });
});
// The world only re-measures on its own resize; the panel changes height on its own too (the
// keyboard layouts, the first-run hints), which changes how much rock shows.
const panels = new ResizeObserver(() => world.relayout());
panels.observe(ui.stage);

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const paintMute = () => ui.mute.setAttribute('aria-pressed', String(isMuted()));
paintMute();
ui.mute.addEventListener('click', () => {
  setMuted(!isMuted());
  paintMute();
});

/** Paints an element (and its children) in a stratum's ore colour, via `--ore`. */
const setOre = (e: HTMLElement, layer: number) =>
  e.style.setProperty('--ore', STRATA[layer]?.ore ?? STRATA[0]!.ore);

const pad2 = (n: number) => String(n).padStart(2, '0');

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** POST /api/start's 410 on a past day's post: where today's dig is. */
    readonly todayUrl?: string
  ) {
    super(message);
  }
}

async function api<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown
): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err: Partial<ErrorResponse> | null = data;
    throw new ApiError(res.status, err?.error ?? 'Something went wrong', err?.todayUrl);
  }
  return data;
}

let run: {
  puzzleNumber: number;
  layer: number;
  clue: string;
  chain: ChainLink[];
} | null = null;
let busy = false;

/** Pickaxes shown whole, so the one that just broke can snap. */
let shownLives = PICKAXES;
let shownScore = 0;

/** The header: three pickaxes (broken from the right) and the score. */
function hud(lives: number, score: number) {
  ui.hud.hidden = false;
  ui.pickaxes.setAttribute('aria-label', `${lives} of ${PICKAXES} pickaxes left`);
  ui.pickaxes.replaceChildren(
    ...Array.from({ length: PICKAXES }, (_, i) => {
      const whole = i < lives;
      const img = document.createElement('img');
      img.alt = '';
      img.src = `icons/pickaxe-${whole ? 'whole' : 'broken'}.svg`;
      if (!whole) img.className = 'broken';
      // The one that just broke snaps into place.
      if (!whole && i >= lives && i < shownLives)
        img.animate(
          reducedMotion()
            ? [{ opacity: 0 }, { opacity: 0.45 }]
            : [
                { transform: 'rotate(-35deg) scale(1.3)', opacity: 1 },
                { transform: 'none', opacity: 0.45 },
              ],
          { duration: WRONG.bounce + WRONG.hit, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
        );
      return img;
    })
  );
  shownLives = lives;
  countTo(score);
  // The danger follows the server's lives, except while the reveal holds the screen.
  if (run && ui.reveal.hidden) setDanger(lives, run.layer);
}

/** The danger on screen ("pickaxes left:layer"), so it is only rebuilt when either changes. */
let danger = '';

/**
 * Danger as pickaxes break (SPEC §6.5, Final C1 frames 05–08c): `left` 3 is calm, 2 and 1 loop
 * rockfall, shake, haze and a guttering lamp (game.css `[data-danger]`), 0 is the cave-in. The rocks
 * are the layer's own sprites. Nothing here is announced: the pickaxe count already is.
 */
function setDanger(left: number, layer: number) {
  const key = `${left}:${layer}`;
  if (key === danger) return;
  danger = key;
  document.body.dataset.danger = String(left);
  const art = STRATA[layer]?.art ?? STRATA[1]!.art;
  // shortcut: laid out for the screen size when the stage starts; a resize mid-stage keeps the old
  // spread until the next one (the rocks are decoration).
  const { width, height } = ui.play.getBoundingClientRect();
  ui.debris.replaceChildren(
    ...(left === 0 || left === 1 || left === 2 ? rockfall(left, width, height) : []).map((f) => {
      const e = document.createElement(f.kind === 'rock' || f.kind === 'gravel' ? 'img' : 'span');
      if (e instanceof HTMLImageElement) {
        e.src = `world/${art}-${f.kind}.svg`;
        e.alt = '';
      }
      e.className = f.kind === 'gravel' ? 'rock' : f.kind;
      e.style.cssText = `left:${f.x}px;width:${f.size}px;height:${f.size}px;--y:${f.y}px;--r:${f.turn}deg;animation-delay:${f.delay}ms`;
      return e;
    })
  );
}

/** The run is over: no danger on the end screen. */
function clearDanger() {
  danger = '';
  delete document.body.dataset.danger;
  ui.debris.replaceChildren();
  ui.cave.hidden = true;
}

/** The score counts up into the header (or jumps there with reduced motion). */
function countTo(target: number) {
  const from = shownScore;
  shownScore = target;
  const unit = Object.assign(document.createElement('span'), { textContent: 'pts' });
  const show = (n: number) => ui.score.replaceChildren(`${n} `, unit);
  if (from === target || reducedMotion()) return show(target);
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 600);
    show(Math.round(from + (target - from) * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function showStatus(message: string, retry = false) {
  ui.status.hidden = message === '';
  ui.statusText.textContent = message;
  ui.retry.hidden = !retry;
}

// ---- The clock (SPEC §2). The server owns it: the client counts down from its deadline, corrected
// for the gap between the two clocks, and asks again when it reaches 0. ----

/** The running clock, or null while stopped. `skew`: server time minus this device's time. */
let clock: { deadline: number; skew: number } | null = null;
/** The /api/clock call in flight: an answer waits for it (the server takes one call at a time). */
let clockCall: Promise<void> | null = null;
/** No retry before this time after a failed /api/clock call. */
let clockRetryAt = 0;

const msLeft = () =>
  clock ? Math.max(0, Math.min(CLOCK_MS, clock.deadline - (Date.now() + clock.skew))) : CLOCK_MS;

function setClock(deadline: number | null, serverNow: number) {
  clock = deadline === null ? null : { deadline, skew: serverNow - Date.now() };
  paintFuse(true);
}

/** The fuse: the clock as 0:SS and a rope burning down to its end. `burn`: restart the rope. */
function paintFuse(burn: boolean) {
  const ms = msLeft();
  const secs = Math.ceil(ms / 1000);
  const label = `0:${pad2(secs)}`;
  if (ui.clock.textContent !== label) {
    ui.clock.textContent = label;
    ui.fuse.setAttribute('aria-label', `${secs} second${secs === 1 ? '' : 's'} left`);
  }
  ui.fuse.classList.toggle('running', clock !== null);
  ui.fuse.classList.toggle('low', clock !== null && secs <= 10);
  if (!burn) return;
  // The burnt end and the spark slide in from the right over the time left (transform only).
  const from = `translateX(${(ms / CLOCK_MS) * 100}%)`;
  for (const e of [ui.burnt, ui.sparkTrack]) {
    e.getAnimations().forEach((a) => a.cancel());
    e.style.transform = from;
    if (clock && ms > 0)
      e.animate([{ transform: from }, { transform: 'translateX(0%)' }], {
        duration: ms,
        easing: 'linear',
        fill: 'forwards',
      });
  }
}

setInterval(() => {
  if (!clock) return;
  paintFuse(false);
  if (msLeft() === 0 && !busy && !clockCall && Date.now() >= clockRetryAt) void startClock();
}, 250);

/** POST /api/clock: starts this clue's clock, picks up a running one, or takes the timeout. */
function startClock(): Promise<void> {
  if (!run || clockCall) return clockCall ?? Promise.resolve();
  const layer = run.layer;
  clockCall = (async () => {
    try {
      const r = await api<ClockResponse>('POST', 'clock', { layer });
      if (!run || run.layer !== layer) return;
      setClock(r.deadline, r.serverNow);
      if (r.timedOut) timeUp();
      hud(r.lives, r.score);
      if (r.status !== 'playing') {
        ui.input.disabled = true;
        ui.dig.disabled = true;
        await cavedIn();
        await end();
      }
    } catch (e) {
      // 409: a stale layer or another tab; reload the real state. Anything else: try again shortly.
      if (e instanceof ApiError && e.status === 409 && !busy) void start();
      else clockRetryAt = Date.now() + 2000;
    }
  })().finally(() => (clockCall = null));
  return clockCall;
}

// ---- How to play (SPEC §6.2) ----

/**
 * The field-book page over everything. `first`: the player's first run, before the opening and the
 * first clock begin; closing it marks it seen. Otherwise the ? opened it, and the clock (the
 * server's) keeps running while it is read.
 */
function showHow(first: boolean): Promise<void> {
  ui.howStart.textContent = first ? 'START DIGGING' : 'BACK TO THE DIG';
  ui.howNote.hidden = !clock;
  ui.how.hidden = false;
  ui.how.scrollTop = 0;
  // Nothing behind it takes focus or reaches a screen reader while it is up.
  ui.play.inert = ui.hud.inert = true;
  // The title takes focus so a screen reader starts at the top; the knob is one Tab away.
  ui.howTitle.focus();
  return new Promise((done) => {
    const close = () => {
      ui.how.hidden = true;
      ui.play.inert = ui.hud.inert = false;
      ui.how.removeEventListener('keydown', onKey);
      // Remembered on the server; if this fails the page simply shows once more next time.
      if (first) void api('POST', 'onboarded').catch(() => undefined);
      done();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    ui.how.addEventListener('keydown', onKey);
    ui.howStart.onclick = close;
  });
}

ui.help.addEventListener('click', () => {
  if (!ui.how.hidden) return;
  void showHow(false).then(() => {
    if (run && !ui.input.disabled) ui.input.focus();
    else ui.help.focus();
  });
});

async function start() {
  showStatus('Loading…');
  try {
    const r = await api<RunResponse>('POST', 'start');
    shownLives = r.lives;
    hud(r.lives, r.score);
    if (r.status !== 'playing' || r.clue === null) return await end();
    run = {
      puzzleNumber: r.puzzleNumber,
      layer: r.layer,
      clue: r.clue,
      chain: r.chain,
    };
    showStatus('');
    // A resumed clock shows its time left at once; /api/clock picks it up once the sign is up.
    setClock(r.deadline, r.serverNow);
    // First run: the rules come first; the opening, the sign and a new clock wait for the player
    // (SPEC §6.2). A clock already running (a resumed run) keeps going, and the page says so.
    const first = r.onboarding;
    if (first) await showHow(true);
    // A run with nothing cleared and nothing broken opens on the Surface (World.startIntro).
    showLayer(r.chain.length === 0 && r.lives === PICKAXES);
    // Focus leaves the closed page for the answer box, as the old Got it did.
    if (first) ui.input.focus();
    if (r.chain.length) void loadFossils();
  } catch (e) {
    // A past day's post this player never dug: nothing to retry, today's dig is the way on.
    if (e instanceof ApiError && e.todayUrl) return showToday(e.message, e.todayUrl);
    showStatus(
      e instanceof ApiError ? e.message : 'Couldn’t reach the server.',
      true
    );
  }
}

function showToday(message: string, url: string) {
  showStatus(message);
  ui.today.onclick = () => navigateTo(url);
  ui.today.hidden = false;
  ui.today.focus();
}

/** Other players' answers at the layers this player has cleared. Optional, so failures stay quiet. */
async function loadFossils(): Promise<StatsResponse | null> {
  try {
    const stats = await api<StatsResponse>('GET', 'stats');
    const { fossils } = stats;
    world.setFossils(fossils, run?.chain ?? []);
    ui.fossils.hidden = fossils.every((layer) => layer.length === 0);
    // The canvas is decoration for a screen reader; this list carries the same fossils, with percents.
    ui.fossilList.replaceChildren(
      ...fossils.flatMap((layer, i) =>
        layer.length
          ? [
              Object.assign(document.createElement('li'), {
                textContent: `Layer ${i + 1}, ${mineral(i + 1).name}: ${layer
                  .slice(0, FOSSILS_SHOWN)
                  .map((f) => `${f.answer} ${f.percent}%`)
                  .join(', ')}.`,
              }),
            ]
          : []
      )
    );
    return stats;
  } catch {
    // The fossils are decoration on top of play; the run goes on without them.
    return null;
  }
}


/** How far the sign hangs: chains, sign and shadow, lifted clear of the top edge. */
const signOff = () => ui.plate.getBoundingClientRect().bottom + 40;

/** The sign drops in on its chains (a fade with reduced motion). */
function dropSign() {
  ui.sign.getAnimations().forEach((a) => a.cancel());
  ui.sign.animate(
    reducedMotion()
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { transform: `translateY(${-signOff()}px)` },
          { transform: 'translateY(6px)', offset: 0.72 },
          { transform: 'translateY(-2px)', offset: 0.88 },
          { transform: 'none' },
        ],
    { duration: SIGN.drop, easing: 'cubic-bezier(0.33, 0, 0.2, 1)' }
  );
}

/** Shows the layer in `run`. `moved`: descend() has already taken the camera there. */
function showLayer(opening = false, moved = false) {
  if (!run) return;
  ui.play.hidden = false;
  setOre(ui.play, run.layer);
  setOre(ui.hud, run.layer);
  const name = mineral(run.layer).name;
  ui.level.textContent = pad2(run.layer);
  ui.levelName.textContent = name;
  ui.levelBox.setAttribute('role', 'img');
  ui.levelBox.setAttribute('aria-label', `Level ${run.layer} of ${LAYER_COUNT}, ${name}`);
  ui.plate.className = '';
  ui.stratum.textContent = `${pad2(run.layer)} · ${name} seam`;
  ui.clue.textContent = run.clue;
  ui.helper.hidden = run.layer === 1;
  ui.input.disabled = false;
  ui.dig.disabled = false;
  ui.reveal.hidden = true;
  setDanger(shownLives, run.layer);
  setHum(run.layer === LAYER_COUNT);
  for (const e of [ui.reveal, ui.sign, ui.stage, ui.veil, ui.panel]) e.getAnimations().forEach((a) => a.cancel());
  announce(`Level ${run.layer} of ${LAYER_COUNT}, ${name}. ${run.clue}`);
  // The opening descent comes down from the Surface; the sign waits above the shaft until it lands.
  if (opening) {
    ui.sign.style.visibility = 'hidden';
    world.onOpened = () => {
      world.onOpened = () => {};
      ui.sign.style.visibility = '';
      dropSign();
      void startClock();
    };
    world.dig(run.layer, true, true);
    return;
  }
  if (moved) dropSign();
  else world.dig(run.layer, true, false);
  void startClock();
}

/** Says something once to screen readers, through the one always-rendered live region. */
function announce(text: string) {
  ui.announce.textContent = text;
}

// ---- Inline feedback (SPEC §6.5): never a screen, never blocks typing, the clock keeps running. ----

const IGNORED: Record<string, string> = {
  empty: 'Type an answer first.',
  'too-long': 'Too long: 40 characters at most.',
  reused: 'Already used. Try another answer.',
};

let missTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * The kraft slip above the panel, 4.5s. A miss or a timeout also rings it red with the badge,
 * flashes the screen edges (1.6s) and shakes the red-bordered answer box (0.45s). A new one restarts
 * every animation.
 */
function slip(kind: 'miss' | 'neutral', title: string, line: string) {
  const reduce = reducedMotion();
  ui.popup.classList.toggle('neutral', kind === 'neutral');
  ui.popupTitle.textContent = title;
  ui.popupLine.textContent = line;
  ui.popup.getAnimations().forEach((a) => a.cancel());
  ui.popup.animate(
    reduce
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.07 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }]
      : [
          { opacity: 0, transform: 'translateY(12px)' },
          { opacity: 1, transform: 'none', offset: 0.07 },
          { opacity: 1, transform: 'none', offset: 0.88 },
          { opacity: 0, transform: 'none' },
        ],
    { duration: MISS.popup, easing: 'ease-out', fill: 'both' }
  );
  if (kind === 'neutral') return;
  ui.edge.getAnimations().forEach((a) => a.cancel());
  ui.edge.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], {
    duration: MISS.edge,
    easing: 'ease-out',
  });
  ui.field.classList.add('miss');
  clearTimeout(missTimer);
  missTimer = setTimeout(() => ui.field.classList.remove('miss'), MISS.popup);
  ui.field.getAnimations().forEach((a) => a.cancel());
  if (!reduce)
    ui.field.animate(
      [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: MISS.shake, easing: 'ease-out' }
    );
}

/** The clock ran out on this clue: a pickaxe broke and the fuse refills to 0:30. */
function timeUp() {
  slip('miss', 'Time’s up.', 'The clock ran out on this clue.');
  play('clink');
  buzz([12, 40, 12]);
}

/** "“giraffe”: those are ossicones, not horns." */
function missLine(r: AnswerResult) {
  const why = (r.reason ?? 'not valid here').replace(/[.!]+$/, '');
  // shortcut: lower-cases the reason's first letter, as the frames do; a reason that opens on a
  // proper noun would read wrong ("italy …"). Upgrade if the judge's reasons start doing that.
  const lower = /^[A-Z][a-z]/.test(why) ? why[0]!.toLowerCase() + why.slice(1) : why;
  return `“${r.answer}”: ${lower}.`;
}

// The card's one dry line.
const FLAVOUR: Record<RarityBand, string> = {
  Rubble: 'Common ground. Everyone dug here.',
  Nugget: 'A solid chunk most diggers walked past.',
  Pocket: 'A tidy pocket. Few dug here.',
  Vein: 'Almost nobody dug here.',
  'Mother Lode': 'Almost nobody dug here.',
};

/** Each band's find, as the strata's sprites name it: public/world/<stratum>-<find>.svg. */
const FIND: Record<RarityBand, string> = {
  Rubble: 'gravel',
  Nugget: 'nugget',
  Pocket: 'geode',
  Vein: 'vein',
  'Mother Lode': 'lode',
};

/** Band name as a CSS key: the band ink in game.css hangs off data-band. */
const bandKey = (band: RarityBand | null) =>
  band ? band.toLowerCase().replace(' ', '-') : 'core';

const BANDS = Object.keys(BAND_RARITY) as RarityBand[];

function span(className: string, band: RarityBand | null, vars: Record<string, string>) {
  const e = Object.assign(document.createElement('span'), { className });
  if (band) e.dataset.band = bandKey(band);
  for (const [k, v] of Object.entries(vars)) e.style.setProperty(k, v);
  return e;
}
// The gauge's five zones, 21 ticks and zone names (game.css places them from --i and --a).
ui.gauge.querySelector('.gauge-face')?.after(
  ...BANDS.map((b, i) => span('zone keep-motion', b, { '--i': String(i) })),
  ...Array.from({ length: 21 }, (_, i) => span(i % 2 ? 'tick short' : 'tick', null, { '--i': String(i) }))
);
ui.gauge.querySelector('.gauge-title')?.after(
  ...BANDS.map((b, i) => {
    const name = span('zone-name', b, { '--a': `${i * 36 - 72}deg` });
    name.textContent = b;
    return name;
  })
);

/** The reveal on screen: `finish` lands everything at once, `go` continues (finishing first). */
let showing: { playing: boolean; finish: () => void; go: () => void } | null = null;

/** Enter (or a tap on the reveal): the first lands it, the next one continues. */
function onward() {
  if (showing?.playing) showing.finish();
  else showing?.go();
}

ui.continue.addEventListener('click', () => showing?.go());
ui.reveal.addEventListener('click', (e) => {
  if (e.target !== ui.continue && showing?.playing) showing.finish();
});
// A tap on the reveal or Continue must not take focus (and the keyboard) from the answer box.
ui.reveal.addEventListener('pointerdown', (e) => {
  if (document.activeElement === ui.input) e.preventDefault();
});
// Enter with focus anywhere but the answer box (its form handles it) or Continue (which clicks).
document.addEventListener('keydown', (e) => {
  if (!showing || e.key !== 'Enter' || e.target === ui.input || e.target === ui.continue) return;
  e.preventDefault();
  onward();
});

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** "Scarce · 7.2% of diggers", or "Scarce · Estimated" while the band is estimated (SPEC §3.2). */
const rarityLine = (r: AnswerResult, band: RarityBand, tail: string) =>
  `${BAND_RARITY[band]} · ${r.percent === null || r.estimated ? 'Estimated' : `${r.percent}% ${tail}`}`;

/**
 * The correct-answer reveal (SPEC §6.4, Final C1 frames 11a–11d). The strike hits the rock; then the
 * panel slides down, the sign lifts away and the reveal runs its timeline (game.css #reveal, feel.ts
 * REVEAL): tape, gauge, needle, judder, band and chime, rarity, the field-book card, Continue, and the
 * points flying into the header score. Resolves when the player continues.
 */
function reveal(r: AnswerResult, layer: number): Promise<void> {
  // Every layer is banded (SPEC §3.2); a band-less strike would be a server bug, shown as Rubble.
  const band = r.band ?? 'Rubble';
  const key = bandKey(band);
  const reduce = reducedMotion();
  const points = (r.base ?? 0) + (r.bonus ?? 0);
  const name = mineral(layer).name;
  ui.reveal.dataset.band = key;
  setOre(ui.reveal, layer);
  // The rockfall, shake and lamp stop for the reveal and come back with the next clue (showLayer).
  setDanger(PICKAXES, layer);
  ui.tapeLayer.textContent = `${pad2(layer)} · ${name}`;
  ui.tapeAnswer.textContent = r.answer;
  ui.gauge.style.setProperty('--t', `${(BANDS.indexOf(band) - 2) * 36}deg`);
  for (const z of ui.gauge.querySelectorAll<HTMLElement>('.zone, .zone-name'))
    z.classList.toggle('hit', z.dataset.band === key);
  ui.revealBand.textContent = band;
  ui.revealRarity.textContent = rarityLine(r, band, 'of diggers found it');
  ui.find.src = `world/${STRATA[layer]!.art}-${FIND[band]}.svg`;
  ui.findName.textContent = `${name} ${FIND[band]}`;
  ui.findTag.textContent = `FIND ${pad2(layer)}`;
  ui.cardAnswer.textContent = r.answer;
  ui.cardBand.textContent = band;
  ui.cardRarity.textContent = rarityLine(r, band, 'of diggers');
  ui.cardFlavour.textContent = `${layer === LAYER_COUNT ? 'You hit the core. ' : ''}${FLAVOUR[band]}`;
  ui.cardSum.textContent = `${r.base ?? 0} + ${r.bonus ?? 0} ${band}`;
  ui.cardPoints.textContent = `+${points}`;
  const arrow = Object.assign(document.createElement('span'), { textContent: ' ↓' });
  arrow.setAttribute('aria-hidden', 'true');
  ui.continue.replaceChildren(...(r.ended ? ['See your dig'] : [`On to ${pad2(layer + 1)}`, arrow]));

  // The strike in the world: impact, sound, shake and the band's ore breaking out of the rock.
  // Layer 10 has a band like any layer, but reaching Uranium gets the Mother Lode ore.
  const word = ui.clue.getBoundingClientRect();
  world.strike(layer, layer === LAYER_COUNT ? 'Mother Lode' : band, {
    x: word.left + Math.min(word.width * 0.75, 150),
    y: word.top + word.height / 2,
  });
  setTimeout(() => {
    play('strike');
    buzz(band === 'Rubble' ? 15 : [20, 30, 40]);
  }, STRIKE.impact);

  let next = 0;
  let resolveGo = () => {};
  const s = {
    playing: true,
    finish() {
      timers.forEach(clearTimeout);
      for (const [, step] of steps.slice(next)) step(true);
      next = steps.length;
      for (const e of [ui.reveal, ui.panel, ui.sign, ui.fly])
        e.getAnimations({ subtree: true }).forEach((a) => a.finish());
      s.playing = false;
    },
    go() {
      if (s.playing) s.finish();
      showing = null;
      resolveGo();
    },
  };
  const fade = [{ opacity: 1 }, { opacity: 0 }];
  // [ms from the answer, step]; `now` is true when Enter lands the rest at once.
  const steps: [number, (now: boolean) => void][] = [
    [
      REVEAL.start,
      () => {
        ui.reveal.hidden = false;
        ui.revealBody.scrollTop = 0;
        announce(`${band}, ${BAND_RARITY[band]}, +${points} points, total ${r.total}`);
        const out = { duration: REVEAL.out, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards' } as const;
        ui.panel.animate(reduce ? fade : [{ transform: 'none' }, { transform: 'translateY(115%)' }], out);
        ui.sign.animate(
          reduce ? fade : [{ transform: 'none' }, { transform: `translateY(${-signOff()}px)` }],
          { ...out, duration: SIGN.lift }
        );
      },
    ],
    [
      REVEAL.start + REVEAL.judder,
      (now) => {
        if (reduce || now) return;
        $('world').animate(
          [[0, 0], [-6, 2], [5, -2], [-3, 1], [2, 0], [0, 0]].map(([x, y]) => ({
            transform: `translate(${x}px, ${y}px)`,
          })),
          { duration: REVEAL.judderMs, easing: 'ease-out' }
        );
      },
    ],
    // The same chime for every band, louder for rarer ones.
    [REVEAL.start + REVEAL.slam, () => play('chime', 0.3 + 0.1 * BANDS.indexOf(band))],
    [
      REVEAL.start + REVEAL.card + 300,
      (now) => {
        // Short screens: bring the card up above Continue. Its laid-out box, not scrollHeight, which
        // still counts the toss's transform.
        const b = ui.revealBody;
        const over = ui.card.offsetTop + ui.card.offsetHeight + 8 - b.clientHeight;
        if (over > 0) b.scrollTo({ top: over, behavior: reduce || now ? 'auto' : 'smooth' });
      },
    ],
    [REVEAL.start + REVEAL.fly, (now) => void (reduce || now || fly(points))],
    [REVEAL.start + REVEAL.score, () => hud(r.lives, r.total)],
    [REVEAL.start + REVEAL.done, () => (s.playing = false)],
  ];
  const timers = steps.map(([ms, step], i) =>
    setTimeout(() => {
      next = i + 1;
      step(false);
    }, ms)
  );
  showing = s;
  return new Promise<void>((resolve) => (resolveGo = resolve));
}

/** "+150" flies from the card's points tag into the header score. */
function fly(points: number) {
  const from = ui.cardPoints.getBoundingClientRect();
  const to = ui.score.getBoundingClientRect();
  const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
  const [dx, dy] = [to.left + to.width / 2 - x, to.top + to.height / 2 - y];
  ui.fly.textContent = `+${points}`;
  ui.fly.style.left = `${x}px`;
  ui.fly.style.top = `${y}px`;
  ui.fly.hidden = false;
  const at = (k: number, scale: number) =>
    `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px)) scale(${scale})`;
  ui.fly
    .animate(
      [
        { transform: at(0, 1), opacity: 0 },
        { transform: at(0.2, 0.94), opacity: 1, offset: 0.15 },
        { transform: at(1, 0.55), opacity: 1, offset: 0.75 },
        { transform: at(1.03, 0.4), opacity: 0 },
      ],
      { duration: REVEAL.flyMs, easing: 'ease-in', fill: 'both' }
    )
    .finished.then(
      () => (ui.fly.hidden = true),
      () => undefined
    );
}

/** Continue: the camera descends a layer while the reveal fades, and the panel comes back up as it
 *  lands (showLayer then drops the next sign in). Reduced motion: the camera cuts, the rest fades. */
async function descend(layer: number) {
  const reduce = reducedMotion();
  world.dig(layer);
  ui.reveal.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DESCENT / 3, fill: 'forwards' });
  await sleep(DESCENT - REVEAL.out);
  ui.panel.getAnimations().forEach((a) => a.cancel());
  ui.panel.animate(
    reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'translateY(115%)' }, { transform: 'none' }],
    { duration: REVEAL.out, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }
  );
  await sleep(REVEAL.out);
}

// Tapping Dig must not take focus from the input: on a phone that closes the keyboard, the
// layout jumps, and focus() reopens it a moment later. The click (and keyboard use) still submit.
ui.dig.addEventListener('pointerdown', (e) => {
  if (document.activeElement === ui.input) e.preventDefault();
});

ui.form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (showing) return onward();
  void submit();
});

async function submit() {
  if (!run || busy) return;
  busy = true;
  ui.form.setAttribute('aria-busy', 'true');
  const sent = ui.input.value;
  try {
    // The server takes one call at a time: let a clock call that is under way finish first.
    if (clockCall) await clockCall;
    if (!run) return;
    const r = await api<AnswerResult>('POST', 'answer', {
      answer: sent,
      layer: run.layer,
    });
    // The server has answered: Dig is live again (during a reveal it skips ahead).
    ui.form.removeAttribute('aria-busy');
    setClock(r.deadline, r.serverNow);
    // A used guess clears, unless the player has already started typing the next one.
    if ((r.outcome === 'valid' || r.outcome === 'invalid' || r.outcome === 'timeout') && ui.input.value === sent)
      ui.input.value = '';
    if (r.outcome === 'invalid') {
      slip('miss', 'Not quite.', missLine(r));
      // The word flies at the rock from under the sign and the pickaxe snaps when it hits.
      const plate = ui.plate.getBoundingClientRect();
      world.bounce(r.answer, { x: plate.left + plate.width * 0.6, y: plate.bottom });
      setTimeout(() => {
        play('clink');
        buzz([12, 40, 12]);
      }, WRONG.hit);
    } else if (r.outcome === 'timeout') timeUp();
    else if (r.outcome === 'ignored')
      slip('neutral', '', IGNORED[r.reason ?? ''] ?? 'Try another answer.');
    else if (r.outcome === 'unchecked')
      slip('neutral', '', r.reason ?? 'Couldn’t check that, try again');
    let struck = false;
    if (r.valid && r.canonical && r.base !== null) {
      struck = true;
      run.chain.push({
        layer: run.layer,
        clue: run.clue,
        answer: r.answer,
        canonical: r.canonical,
        band: r.band,
        estimated: r.estimated,
        points: r.base + (r.bonus ?? 0),
      });
      run.layer += 1;
    }
    // The pickaxes change when the word hits the rock; on a strike the score waits for the reveal.
    if (r.outcome === 'invalid') setTimeout(() => hud(r.lives, r.total), WRONG.hit);
    else if (!struck) hud(r.lives, r.total);
    // The run is over: no more answers. After a last strike the box keeps focus, so Enter continues.
    if (r.ended && !struck) {
      ui.input.disabled = true;
      ui.dig.disabled = true;
    }
    if (struck) {
      setOre(ui.play, run.layer - 1);
      await reveal(r, run.layer - 1);
      // After the reveal: new fossils redraw the world's specimen tags, which would sit over it.
      void loadFossils();
    }
    // The last pickaxe broke: the sign says so in the shaft before the end screen.
    if (r.ended && !struck) await cavedIn();
    if (r.ended) return await end();
    // Continue moves on; the next clue's clock starts once its sign is up.
    if (struck && r.nextClue) {
      run.clue = r.nextClue;
      play('descend');
      await descend(run.layer);
      showLayer(false, true);
    }
  } catch (e) {
    // 409: another tab or a stale layer; reload the real state.
    if (e instanceof ApiError && e.status === 409) return void (await start());
    slip('neutral', '', 'Couldn’t check that, try again');
  } finally {
    busy = false;
    ui.form.removeAttribute('aria-busy');
    if (!ui.play.hidden) ui.input.focus();
  }
}

/**
 * The cave-in (SPEC §6.5, Final C1 frames 08a–08c): large rocks fall and pile, the screen shakes hard,
 * the lamp sputters out and dust thickens to black under "CAVE-IN!" and "Get out, digger!" (game.css
 * #cave, `[data-danger='0']`); the last miss's popup reads through the first second. Input and Dig
 * are already disabled. Reduced motion: a fade to dark with the same lines at the same moments.
 */
async function cavedIn() {
  clock = null;
  paintFuse(true);
  setHum(false);
  setDanger(0, run?.layer ?? 1);
  ui.cave.hidden = false;
  announce('The shaft caved in.');
  // The rumble: the strike and the descent together, and another strike as the title lands.
  play('strike');
  play('descend');
  setTimeout(() => play('strike', 0.6), CAVE_IN.title);
  buzz([40, 60, 80]);
  // The world behind goes dark too, so nothing lights up when the play screen gives way to the end.
  ui.veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CAVE_IN.bury, easing: 'ease-in', fill: 'forwards' });
  await sleep(CAVE_IN.end);
}

async function end() {
  // Motion row 10: dark falls over 600ms, then the end screen comes up over the world as it lifts
  // (900ms, game.css). Started first: an opacity animation runs off the main thread, so it stays
  // smooth while the end screen is laid out below. Reduced motion: only the panel fades in.
  const dark = Number(getComputedStyle(ui.veil).opacity);
  ui.veil.getAnimations().forEach((a) => a.cancel());
  if (run !== null && !reducedMotion())
    ui.veil.animate([{ opacity: dark }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], {
      duration: PULL_BACK.zoom + PULL_BACK.lift,
    });
  run = null;
  clock = null;
  setHum(false);
  clearDanger();
  ui.play.hidden = true;
  // A past day's post: the foot's knob sends the player on to today's dig instead of sharing.
  const feed = api<FeedResponse>('GET', 'feed').catch(() => null);
  let r: ResultResponse;
  try {
    r = await api<ResultResponse>('GET', 'result');
  } catch {
    return showStatus('Couldn’t load your result.', true);
  }
  showStatus('');
  const cleared = r.chain.flatMap((l) => (l.cleared ? [l.cleared] : []));
  // The end screen lies over the header; keep it in step for the screen reader's sake.
  hud(r.lives, r.total);
  void loadFossils().then((stats) => paintGraveyard(stats, cleared.length));
  paintLog(r, cleared.length);
  ui.endStats.replaceChildren(
    ...[
      ['Best find', r.hero],
      ['Rare finds', r.rareFinds],
      ['Pickaxes left', r.lives],
      ['Streak', r.streak === 1 ? '1 day' : `${r.streak} days`],
    ].map(([label, value]) => {
      const div = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = String(label);
      dd.textContent = String(value);
      div.append(dt, dd);
      return div;
    })
  );
  paintActions(r);
  ui.endNote.hidden = !cleared.some((c) => c.estimated && c.band);
  ui.endNote.textContent = `Bands are estimated until ${COLD_START_THRESHOLD} diggers have answered a layer.`;
  ui.share.value = r.share;
  ui.copy.textContent = 'SHARE YOUR DIG';
  const todayUrl = (await feed)?.todayUrl;
  ui.endToday.hidden = !todayUrl;
  ui.copy.hidden = ui.copyHint.hidden = !!todayUrl;
  if (todayUrl) ui.endToday.onclick = () => navigateTo(todayUrl);
  ui.end.hidden = false;
  ui.end.scrollTop = 0;
  // Start a screen reader at the page's headline; Enter (below) shares from there.
  ui.logTitle.focus({ preventScroll: true });
  countdown();
}

/**
 * The shift log (frame 09): one row per layer with your answer, band and points; misses struck through
 * under their layer ("time ran out" for the clock); layers never reached shown faintly with their clue.
 */
function paintLog(r: ResultResponse, finds: number) {
  const depth = r.status === 'cleared' ? LAYER_COUNT : finds + 1;
  ui.logTag.textContent = `SHIFT LOG · #${r.puzzleNumber}`;
  ui.logDate.textContent = new Date(`${r.date}T00:00:00Z`)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
  ui.logTitle.textContent =
    r.status === 'cleared' ? 'You reached the bottom.' : 'The shaft caved in.';
  ui.logMade.textContent = `Made it to level ${pad2(depth)} · ${mineral(depth).name} with ${finds} ${finds === 1 ? 'find' : 'finds'}.`;
  ui.logRows.replaceChildren(
    ...r.chain.map((l) => {
      const li = document.createElement('li');
      const c = l.cleared;
      li.className = c ? 'cleared' : l.layer === depth ? 'caved' : 'unreached';
      const no = document.createElement('span');
      no.className = 'log-no';
      no.textContent = pad2(l.layer);
      const rock = document.createElement('img');
      rock.src = `world/${STRATA[l.layer]!.art}-rock.svg`;
      rock.alt = '';
      const what = document.createElement('span');
      what.className = 'log-what';
      const band = document.createElement('span');
      band.className = 'log-band';
      const points = document.createElement('span');
      points.className = 'log-points';
      if (c) {
        what.textContent = c.answer;
        band.textContent = c.band ?? '';
        band.dataset.band = bandKey(c.band);
        points.textContent = `+${c.points}`;
      } else {
        what.textContent = l.clue;
        if (l.layer === depth) band.textContent = 'caved in';
      }
      li.append(no, rock, what, band, points);
      if (l.missed.length) {
        const misses = document.createElement('ul');
        misses.className = 'log-misses';
        misses.append(
          ...l.missed.map((m) => {
            const miss = document.createElement('li');
            const word = document.createElement('s');
            word.textContent = m.answer || 'time ran out';
            miss.append(word);
            if (m.answer) {
              const why = document.createElement('span');
              why.textContent = m.reason.replace(/[.!]+$/, '');
              miss.append(' ', why);
            }
            return miss;
          })
        );
        li.append(misses);
      }
      return li;
    })
  );
  // The example final answer (SPEC §6.6), unless it is the one the player found.
  ui.logFinal.textContent =
    r.chain[LAYER_COUNT - 1]?.cleared?.canonical === r.finalAnswer
      ? ''
      : `One answer that worked at 10: “${r.finalAnswer}”.`;
  ui.logBonusLabel.textContent = `+${PICKAXE_BONUS} × ${r.lives} unbroken ${r.lives === 1 ? 'pickaxe' : 'pickaxes'}`;
  ui.logBonusPoints.textContent = `+${PICKAXE_BONUS * r.lives}`;
  ui.logTotal.textContent = `${r.total.toLocaleString('en-GB')} pts`;
}

let copyReset: ReturnType<typeof setTimeout> | undefined;
ui.copy.addEventListener('click', async () => {
  let said = 'Copied';
  try {
    await navigator.clipboard.writeText(ui.share.value);
  } catch {
    // Some webviews block the clipboard API; leave the text selected to copy by hand.
    ui.share.select();
    said = 'Select and copy the text';
  }
  // The button says it, where the thumb is; no toast for an effect already shown.
  ui.copy.textContent = said === 'Copied' ? 'COPIED' : 'SELECT AND COPY';
  announce(said);
  clearTimeout(copyReset);
  copyReset = setTimeout(() => (ui.copy.textContent = 'SHARE YOUR DIG'), 2500);
});
// Enter on the end screen shares, unless another button has focus (it takes its own Enter).
document.addEventListener('keydown', (e) => {
  if (ui.end.hidden || e.key !== 'Enter' || e.repeat) return;
  if (e.target instanceof HTMLButtonElement || ui.copy.hidden) return;
  e.preventDefault();
  ui.copy.click();
});

/**
 * The graveyard (SPEC §6.6) as a depth chart (frame 34): a row per mineral, Surface to Uranium, its
 * bar the share of today's finished runs that stopped there, and YOU on your own row. The counts and
 * the "deeper than" line are read out for screen readers.
 */
function paintGraveyard(stats: StatsResponse | null, mine: number) {
  ui.graveRows.replaceChildren();
  ui.deeper.textContent = '';
  if (!stats) return;
  const top = Math.max(1, ...stats.graveyard);
  ui.deeper.textContent =
    stats.deeperThan === null
      ? 'You are the first to finish today.'
      : `You dug deeper than ${stats.deeperThan}% of today’s other diggers.`;
  ui.graveRows.append(
    ...stats.graveyard.map((ended, m) => {
      const li = document.createElement('li');
      setOre(li, m);
      const name = document.createElement('span');
      name.textContent = mineral(m).name;
      const said = document.createElement('span');
      said.className = 'visually-hidden';
      said.textContent = `: ${ended} ended here, ${stats.reached[m]} reached it`;
      const track = document.createElement('span');
      track.className = 'track';
      const bar = document.createElement('i');
      bar.style.setProperty('--w', String(ended / top));
      track.append(bar);
      li.append(name, said, track);
      if (m === mine) {
        li.className = 'you';
        const you = document.createElement('b');
        you.textContent = 'YOU';
        track.append(you);
      }
      return li;
    })
  );
}

/** Join prompt, comment and flair: each an explicit press of its own (Devvit user-action rules). */
function paintActions(r: ResultResponse) {
  const who = r.username ? `u/${r.username}` : 'you';
  const sub = r.subreddit ? `r/${r.subreddit}` : 'the subreddit';
  const note = (b: HTMLButtonElement, text: string) => {
    b.disabled = true;
    b.textContent = text;
  };
  ui.comment.disabled = false;
  ui.comment.textContent = 'Discuss in comments';
  ui.commentNote.textContent = r.postUrl
    ? `Posts the text above as ${who}, a reply to the pinned comment. Your username shows.`
    : '';
  if (r.commented) note(ui.comment, 'Posted. Open comments');
  ui.comment.hidden = !r.postUrl;
  ui.comment.onclick = async () => {
    if (!r.postUrl) return;
    if (r.commented || ui.comment.dataset.posted) return navigateTo(r.postUrl);
    ui.comment.disabled = true;
    try {
      const done = await api<ActionResponse>('POST', 'comment');
      ui.comment.dataset.posted = '1';
      ui.comment.textContent = 'Posted. Open comments';
      showToast('Posted to the comments');
      announce('Posted to the comments');
      if (done.url) r.postUrl = done.url;
    } catch (e) {
      // Posting as the player can fail (or be unavailable); the comments are still one tap away.
      showToast(e instanceof ApiError ? e.message : 'Couldn’t post');
      navigateTo(r.postUrl);
      ui.comment.textContent = 'Open comments';
    } finally {
      ui.comment.disabled = false;
    }
  };

  // Frame 34: the join prompt is one box, "Come back to r/…", and a press joins (shown once, SPEC §6.6).
  ui.join.hidden = !r.joinPrompt;
  ui.join.textContent = `Come back to ${sub}`;
  ui.join.setAttribute('aria-label', `Come back to ${sub}: join it for a new puzzle every day`);
  ui.join.disabled = false;
  ui.join.onclick = async () => {
    ui.join.disabled = true;
    try {
      await api<ActionResponse>('POST', 'subscribe');
      showToast(`Joined ${sub}`);
      ui.join.textContent = `Joined ${sub}`;
      ui.join.removeAttribute('aria-label');
    } catch {
      showToast('Couldn’t join. Try from the subreddit page.');
      ui.join.disabled = false;
    }
  };

  ui.flairBox.hidden = !r.subreddit;
  ui.flair.textContent = `Show my streak as my ${sub} flair`;
  ui.flairNote.textContent = 'Replaces any flair you have there.';
  ui.flair.disabled = false;
  ui.flair.onclick = async () => {
    ui.flair.disabled = true;
    try {
      const done = await api<ActionResponse>('POST', 'flair');
      ui.flairNote.textContent = `Your flair now reads ${done.flair}.`;
      announce(ui.flairNote.textContent);
    } catch (e) {
      ui.flairNote.textContent =
        e instanceof ApiError ? e.message : 'Couldn’t set your flair.';
      ui.flair.disabled = false;
    }
  };
}

let timer: ReturnType<typeof setInterval> | undefined;
function countdown() {
  const tick = () => {
    const now = new Date();
    const next = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1
    );
    const secs = Math.max(0, Math.ceil((next - now.getTime()) / 1000));
    const pad = (n: number) => String(n).padStart(2, '0');
    const h = Math.floor(secs / 3600);
    const m = Math.floor(secs / 60) % 60;
    const time = document.createElement('b');
    time.textContent = `${pad(h)}:${pad(m)}:${pad(secs % 60)}`;
    ui.logNext.replaceChildren('A new shaft opens in ', time);
    // The digits tick every second; the timer's name changes once a minute, for screen readers.
    ui.logNext.setAttribute('aria-label', `A new shaft opens in ${h} hours ${m} minutes, at 00:00 UTC`);
  };
  clearInterval(timer);
  tick();
  timer = setInterval(tick, 1000);
}

ui.retry.addEventListener('click', () => void start());

// Keep #app inside the visible area so the mobile keyboard never covers the input.
const vv = window.visualViewport;
if (vv) {
  const fit = () => {
    document.documentElement.style.setProperty('--vh', `${vv.height}px`);
    window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', fit);
  // iOS can pan the visual viewport when the keyboard opens; keep the fixed layers in view.
  vv.addEventListener('scroll', fit);
  fit();
}

// Local preview only: `game.html?jump=6` (or `?jump=11` for the end screen) rewrites today's run
// first. The route 404s outside dev apps, and a Reddit post's webview URL never carries the param.
const jump = new URLSearchParams(window.location.search).get('jump');
void (
  jump
    ? api('POST', 'dev/jump', { to: Number(jump) }).catch(() => undefined)
    : Promise.resolve()
).then(start);
