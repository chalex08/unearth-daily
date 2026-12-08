// Expanded-mode game: start/resume → answer → strike reveal → descend → end screen → "already played".
// The server owns every rule; this file only shows what /api/* returns. Look: docs/DESIGN.md.
import * as Phaser from 'phaser';
import { navigateTo, showToast } from '@devvit/web/client';
import type {
  ActionResponse,
  AnswerResult,
  ChainLink,
  ErrorResponse,
  NextResponse,
  ResultResponse,
  RunResponse,
  StatsResponse,
} from '../shared/api';
import { BAND_RARITY, type RarityBand } from '../shared/game';
import { LAYER_COUNT } from '../shared/puzzle';
import {
  ANSWER_MS,
  COLD_START_THRESHOLD,
  mineral,
  MINERALS,
  PICKAXES,
} from '../shared/game';
import { BODY, DISPLAY, FOSSILS_SHOWN, K, World } from './world';
import { STRATA } from './strata';
import { DESCENT, PULL_BACK, STRIKE, WRONG } from './feel';
import { buzz, isMuted, play, setHum, setMuted } from './sound';

function el<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const e = document.getElementById(id);
  if (!(e instanceof type)) throw new Error(`#${id} missing`);
  return e;
}
const $ = (id: string) => el(id, HTMLElement);

const ui = {
  hud: $('hud'),
  level: $('level'),
  pickaxes: $('pickaxes'),
  pips: el('pips', HTMLOListElement),
  score: $('score'),
  mute: el('mute', HTMLButtonElement),
  flash: $('flash'),
  veil: $('veil'),
  swing: el('swing', HTMLImageElement),
  status: $('status'),
  statusText: $('status-text'),
  retry: el('retry', HTMLButtonElement),
  play: $('play'),
  stage: $('stage'),
  panel: $('panel'),
  plate: $('plate'),
  stratum: $('stratum'),
  clue: $('clue'),
  fuse: $('fuse'),
  keep: el('keep', HTMLButtonElement),
  chainBox: $('chain-box'),
  chainToggle: el('chain-toggle', HTMLButtonElement),
  chainSummary: $('chain-summary'),
  chainDashes: $('chain-dashes'),
  chainOne: $('chain-one'),
  chain: el('chain', HTMLOListElement),
  strip: $('strip'),
  shareLine: $('share-line'),
  layer: $('layer'),
  helper: $('helper'),
  help: el('help', HTMLButtonElement),
  how: $('how'),
  howNote: $('how-note'),
  howTitle: $('how-title'),
  howStart: el('how-start', HTMLButtonElement),
  reveal: $('reveal'),
  revealIcon: el('reveal-icon', HTMLImageElement),
  revealBand: $('reveal-band'),
  revealAnswer: $('reveal-answer'),
  revealSub: $('reveal-sub'),
  revealFlavour: $('reveal-flavour'),
  form: el('answer-form', HTMLFormElement),
  input: el('answer', HTMLInputElement),
  dig: el('dig', HTMLButtonElement),
  result: $('result'),
  end: $('end'),
  core: el('core', HTMLOListElement),
  endTitle: $('end-title'),
  endTotal: $('end-total'),
  endStats: $('end-stats'),
  endChain: el('end-chain', HTMLOListElement),
  endNote: $('end-note'),
  finalAnswer: $('final-answer'),
  share: el('share', HTMLTextAreaElement),
  copy: el('copy', HTMLButtonElement),
  next: $('next'),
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
// Aim the camera at the rock left showing: the world window in play (an open chain drawer lies over
// it and changes nothing), above the end panel after. Wide screens put the HUD and the panel in a
// side column, so the whole canvas is rock.
const sideColumn = window.matchMedia('(min-width: 56rem)');
world.gap = () => {
  const box = el('world', HTMLElement).getBoundingClientRect();
  if (sideColumn.matches) return [0, box.height];
  if (!ui.play.hidden) {
    const stage = ui.stage.getBoundingClientRect();
    return [stage.top, stage.bottom];
  }
  // The end screen lies over the whole world, so it changes nothing here.
  return [ui.hud.hidden ? 0 : ui.hud.getBoundingClientRect().bottom, box.height];
};
// Phaser letters the rock in the bundled faces, so wait for them (or their failure) first.
void Promise.allSettled([
  document.fonts.load(`20px ${DISPLAY}`),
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
// The world only re-measures on its own resize; the panels change height on their own too (the
// keyboard and minimum layouts), which changes how much rock shows.
const panels = new ResizeObserver(() => world.relayout());
for (const panel of [ui.hud, ui.stage]) panels.observe(panel);

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const paintMute = () => ui.mute.setAttribute('aria-pressed', String(isMuted()));
paintMute();
ui.mute.addEventListener('click', () => {
  setMuted(!isMuted());
  paintMute();
});

/** The mineral's icon (public/icons, REFERENCES §7). */
const icon = (layer: number) =>
  `icons/${String(layer).padStart(2, '0')}-${(MINERALS[layer] ?? MINERALS[0]!).name.toLowerCase()}.svg`;

/** Paints an element (and its children) in a stratum's ore colour, via `--ore`, and its rock edge
 *  via `--edge` (the flat world at the 320×300 minimum). */
const setOre = (e: HTMLElement, layer: number) => {
  const stratum = STRATA[layer] ?? STRATA[0]!;
  e.style.setProperty('--ore', stratum.ore);
  e.style.setProperty('--edge', stratum.edge);
};

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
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
    throw new ApiError(res.status, err?.error ?? 'Something went wrong');
  }
  return data;
}

let run: {
  puzzleNumber: number;
  layer: number;
  /** Null while the next clue waits for Keep digging (SPEC §2). */
  clue: string | null;
  chain: ChainLink[];
} | null = null;
let busy = false;

/** The layer each broken pickaxe broke at, first break first (0: before this page load). A pickaxe
 *  broken on the layer in view shows snapping; older breaks show broken (frames 26, 27, 30). */
let brokenAt: number[] = [];
let shownScore = 0;

function hud(lives: number, score: number, cleared: number, here: number) {
  ui.hud.hidden = false;
  const before = brokenAt.length;
  while (brokenAt.length < PICKAXES - lives) brokenAt.push(here);
  ui.pickaxes.setAttribute(
    'aria-label',
    `${lives} of ${PICKAXES} pickaxes left`
  );
  // Pickaxes break from the right.
  ui.pickaxes.replaceChildren(
    ...Array.from({ length: PICKAXES }, (_, i) => {
      const at = brokenAt[PICKAXES - 1 - i];
      const img = document.createElement('img');
      img.className = 'pickaxe';
      img.alt = '';
      img.src = `icons/pickaxe-${at === undefined ? 'whole' : at === here ? 'snapping' : 'broken'}.svg`;
      // The one that just broke snaps (motion row 07, impact to 420ms).
      if (PICKAXES - 1 - i >= before)
        img.animate(
          reducedMotion()
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                { transform: 'rotate(-35deg) scale(1.3)', opacity: 0.4 },
                { transform: 'none', opacity: 1 },
              ],
          { duration: WRONG.bounce, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
        );
      return img;
    })
  );
  ui.pips.setAttribute(
    'aria-label',
    `${cleared} of ${LAYER_COUNT} layers cleared`
  );
  ui.pips.replaceChildren(
    ...Array.from({ length: LAYER_COUNT }, (_, i) => {
      const li = document.createElement('li');
      li.className = 'pip';
      if (i < cleared) {
        li.dataset.state = 'cleared';
        setOre(li, i + 1);
      } else if (i + 1 === here) li.dataset.state = 'current';
      return li;
    })
  );
  countTo(score);
}

/** The score counts up into the HUD (or jumps there with reduced motion). */
function countTo(target: number) {
  const from = shownScore;
  shownScore = target;
  const show = (n: number) => (ui.score.textContent = `${n} pts`);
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

/**
 * How to play (SPEC §6.2), over everything. `first`: the player's first run, before the opening and the
 * first clock begin; closing it marks it seen. Otherwise the ? button opened it, mid-dig, and the
 * clock (the server's) keeps running while it is read.
 */
function showHow(first: boolean): Promise<void> {
  setOre(ui.how, 1);
  ui.howStart.textContent = first ? 'Start digging' : 'Got it';
  ui.howNote.hidden = first || !clockOn;
  ui.how.hidden = false;
  // The title takes focus so a screen reader starts at the top; the button is one Tab away.
  ui.howTitle.focus();
  return new Promise((done) => {
    const close = () => {
      ui.how.hidden = true;
      ui.how.removeEventListener('keydown', onKey);
      // Remembered on the server; if this fails the screen simply shows once more next time.
      if (first) void api('POST', 'onboarded').catch(() => undefined);
      done();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    ui.how.addEventListener('keydown', onKey);
    ui.howStart.onclick = close;
  });
}

ui.help.addEventListener('click', () => {
  if (ui.how.hidden) void showHow(false).then(() => ui.help.focus());
});

async function start() {
  stopFuse();
  hideKeep();
  showStatus('Loading…');
  try {
    const r = await api<RunResponse>('POST', 'start');
    brokenAt = Array<number>(PICKAXES - r.lives).fill(0);
    hud(r.lives, r.score, r.chain.length, r.layer);
    if (r.status !== 'playing') return await end();
    run = {
      puzzleNumber: r.puzzleNumber,
      layer: r.layer,
      clue: r.clue,
      chain: r.chain,
    };
    showStatus('');
    // First run: the rules come first, and nothing starts until the player says so (SPEC §6.2).
    if (r.onboarding) await showHow(true);
    // A run with nothing cleared and nothing broken opens on the Surface (World.startIntro).
    const opening = r.chain.length === 0 && r.lives === PICKAXES;
    showLayer(opening);
    if (r.chain.length) void loadFossils();
    if (r.timedOut) {
      ui.result.className = 'wrong';
      ui.result.textContent = `Out of time while you were away. ${r.lives} pickaxe${r.lives === 1 ? '' : 's'} left.`;
      announce(ui.result.textContent);
    }
    if (r.clue === null) {
      // Cleared a layer and left before pressing Keep digging: the next clue is still withheld.
      void keepDigging('Keep digging', false);
    } else {
      // The clock runs from the moment the clue can be read: after the opening drop, if there is one.
      const clock = () => (r.waiting ? void release() : armFuse(r.msLeft ?? 0));
      if (opening) {
        const shown = world.onOpened;
        world.onOpened = () => {
          shown();
          clock();
        };
      } else clock();
    }
  } catch (e) {
    showStatus(
      e instanceof ApiError ? e.message : 'Couldn’t reach the server.',
      true
    );
  }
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

/** "+13 Nugget": a cleared layer's points and band, as the chain shows them. */
const linkPoints = (c: ChainLink) => `+${c.points}${c.band ? ` ${c.band}` : ''}`;

/** One ore dash for a cleared layer. */
function dash(layer: number) {
  const i = document.createElement('i');
  setOre(i, layer);
  return i;
}

/** The chain under the world: the newest link and a dash per layer (collapsed), or every link. */
function paintChain() {
  const links = run?.chain ?? [];
  const last = links.at(-1);
  ui.panel.dataset.chain =
    links.length === 0 ? 'none' : links.length === 1 ? 'one' : 'many';
  // Wide screens keep the chain open in the side column, even empty (desktop frames 01, 11).
  ui.chainBox.hidden = !sideColumn.matches && !last;
  ui.chainToggle.hidden = links.length < 2;
  ui.chainOne.hidden = links.length !== 1;
  if (!last) return;
  const chevron = Object.assign(document.createElement('span'), {
    textContent: '⌄',
  });
  chevron.setAttribute('aria-hidden', 'true');
  ui.chainSummary.replaceChildren(
    `${links.length} / ${LAYER_COUNT}  ·  ${last.answer}   ${linkPoints(last)}   `,
    chevron
  );
  ui.chainDashes.replaceChildren(...links.map((c) => dash(c.layer)));
  const line = (cls: string, text: string) =>
    Object.assign(document.createElement('span'), { className: cls, textContent: text });
  ui.chainOne.replaceChildren(
    line('one-clue', last.clue),
    line('one-answer', `${last.answer}  ${linkPoints(last)}`),
    dash(last.layer)
  );
  ui.chain.replaceChildren(
    ...links.map((c) => {
      const li = document.createElement('li');
      li.className = 'chain-row';
      setOre(li, c.layer);
      if (c.band) li.dataset.band = bandKey(c.band);
      const p = (cls: string, ...text: (string | Node)[]) => {
        const e = document.createElement('p');
        e.className = cls;
        e.append(...text);
        return e;
      };
      li.append(
        p('chain-row-clue', c.clue),
        p('chain-row-answer', c.answer, line('pts', ` +${c.points}`)),
        p('chain-row-points', linkPoints(c))
      );
      return li;
    })
  );
}

// Compact drawer metrics, as in game.css (#panel.drawer-compact): a row, the drawer's padding and
// rule, and the space from its foot to the foot of the panel.
const ROW = 42;
const DRAWER_EXTRA = 14;
const DRAWER_FOOT = 104;

/** Opens or closes the chain. Open, the compact rows show when they all fit with the world still at
 *  half the height (frame 06); otherwise the link cards scroll in the panel (frame 32). */
function openChain(open: boolean) {
  const n = run?.chain.length ?? 0;
  ui.chainToggle.setAttribute('aria-expanded', String(open));
  if (open) ui.chainToggle.setAttribute('aria-label', 'Hide your core sample');
  else ui.chainToggle.removeAttribute('aria-label');
  ui.chain.hidden = !open && !sideColumn.matches;
  ui.panel.classList.remove('drawer-compact', 'drawer-cards');
  if (!open) return;
  const top =
    ui.panel.getBoundingClientRect().bottom - DRAWER_FOOT - DRAWER_EXTRA - ROW * n;
  const shown = top - ui.stage.getBoundingClientRect().top;
  const height = window.visualViewport?.height ?? window.innerHeight;
  ui.panel.classList.add(shown >= height / 2 ? 'drawer-compact' : 'drawer-cards');
}

// Crossing the breakpoint switches between the side column's open chain and the phone's drawer.
sideColumn.addEventListener('change', () => {
  if (ui.play.hidden) return;
  paintChain();
  openChain(false);
});

ui.chainToggle.addEventListener('click', () =>
  openChain(ui.chainToggle.getAttribute('aria-expanded') !== 'true')
);
ui.chainBox.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || ui.chainToggle.getAttribute('aria-expanded') !== 'true') return;
  openChain(false);
  ui.chainToggle.focus();
});

// ---- the clue clock (SPEC §2, §6.3) ----
// The server owns the clock. This is only its picture: a fuse that burns down over the time the server
// says is left, and a call to /api/timeout when it reaches zero.

/** The fuse turns survey red for this long before the end. */
const FUSE_LOW_MS = 10_000;
const fuseBar = ui.fuse.querySelector('i')!;
/** The clue shown while the next one waits for Keep digging. */
const WAITING = 'Your next clue is ready when you are.';

let clockOn = false;
/** performance.now() at which the fuse reaches zero. */
let fuseEnd = 0;
let fuseAnim: Animation | null = null;
let fuseTimers: ReturnType<typeof setTimeout>[] = [];
let fuseStep: ReturnType<typeof setInterval> | undefined;
/** Milliseconds left when an answer went to the server for checking; null when not paused. */
let paused: number | null = null;

function clearFuse() {
  fuseAnim?.cancel();
  fuseAnim = null;
  fuseTimers.forEach(clearTimeout);
  fuseTimers = [];
  clearInterval(fuseStep);
}

function stopFuse() {
  clearFuse();
  clockOn = false;
  paused = null;
  ui.fuse.hidden = true;
  ui.fuse.classList.remove('low');
}

/** Burns the fuse down over `ms`, red for the last ten seconds, and asks the server for the pickaxe at zero. */
function armFuse(ms: number) {
  clearFuse();
  clockOn = true;
  paused = null;
  ui.fuse.hidden = false;
  fuseEnd = performance.now() + ms;
  ui.fuse.classList.toggle('low', ms <= FUSE_LOW_MS);
  if (reducedMotion()) {
    // Reduced motion: no sliding; the line steps down once a second.
    const paint = () =>
      (fuseBar.style.transform = `scaleX(${Math.max(0, (fuseEnd - performance.now()) / ANSWER_MS)})`);
    paint();
    fuseStep = setInterval(paint, 1000);
  } else {
    fuseAnim = fuseBar.animate(
      [{ transform: `scaleX(${Math.min(1, ms / ANSWER_MS)})` }, { transform: 'scaleX(0)' }],
      { duration: ms, easing: 'linear', fill: 'forwards' }
    );
  }
  if (ms > FUSE_LOW_MS)
    fuseTimers.push(
      setTimeout(() => {
        ui.fuse.classList.add('low');
        announce('Ten seconds left.');
      }, ms - FUSE_LOW_MS)
    );
  fuseTimers.push(setTimeout(() => void expire(), ms));
}

/** An answer is out for checking: the fuse holds still. The server's clock does not, so the fuse
 *  catches up with it when the answer comes back (resumeFuse). */
function pauseFuse() {
  if (!clockOn) return;
  paused = Math.max(0, fuseEnd - performance.now());
  fuseAnim?.pause();
  fuseTimers.forEach(clearTimeout);
  fuseTimers = [];
  clearInterval(fuseStep);
}

/** Carries on after a check, never showing more time than the server says is left. */
function resumeFuse(serverMs: number | null) {
  if (paused === null) return;
  const ms = serverMs === null ? paused : Math.min(paused, serverMs);
  armFuse(ms);
}

/** The fuse reached zero: the server decides whether a pickaxe breaks. */
async function expire() {
  if (!run || busy || !clockOn) return;
  busy = true;
  try {
    const r = await api<AnswerResult>('POST', 'timeout');
    // Early (our clock runs slightly ahead of the server's): it says how long is really left.
    if (r.outcome === 'timeout') await outOfTime(r);
    else armFuse(r.msLeft ?? 1000);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return void (await start());
    armFuse(2000);
  } finally {
    busy = false;
    if (!ui.play.hidden && !ui.input.disabled) ui.input.focus();
  }
}

/** A pickaxe broke for time (SPEC §6.5): it snaps, nothing flies, and the same clue starts again. */
async function outOfTime(r: AnswerResult) {
  if (!run) return;
  ui.form.removeAttribute('aria-busy');
  hud(r.lives, r.total, run.chain.length, run.layer);
  play('clink');
  buzz([12, 40, 12]);
  if (r.ended) {
    stopFuse();
    ui.input.disabled = true;
    ui.dig.disabled = true;
    await cavedIn();
    return await end();
  }
  ui.result.className = 'wrong';
  ui.result.textContent = resultLine(r);
  announce(ui.result.textContent);
  armFuse(r.msLeft ?? ANSWER_MS);
}

/** Starts the clue's clock without a descent: the first clue, once the opening has landed. */
async function release() {
  try {
    const next = await api<NextResponse>('POST', 'next');
    if (!run) return;
    run.clue = next.clue;
    armFuse(next.msLeft);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return void (await start());
    ui.result.className = 'shimmer';
    ui.result.textContent = 'Couldn’t start the clock, try again';
  }
}

// ---- Keep digging (SPEC §6.4): the form's place until the player moves on ----

function hideKeep() {
  ui.keep.hidden = true;
  ui.keep.removeAttribute('aria-busy');
  ui.panel.classList.remove('keeping');
}

/** Shows the button and resolves when it is pressed. */
function pressKeep(label: string) {
  ui.keep.textContent = label;
  ui.keep.disabled = false;
  ui.keep.hidden = false;
  ui.panel.classList.add('keeping');
  ui.keep.focus();
  return new Promise<void>((pressed) => {
    ui.keep.onclick = () => pressed();
  });
}

/**
 * Waits for Keep digging, then fetches the next clue (which starts its clock) and takes the camera
 * there. `descending` is false after a reload, when the camera is already on the layer.
 */
async function keepDigging(label: string, descending: boolean) {
  for (;;) {
    await pressKeep(label);
    ui.keep.disabled = true;
    ui.keep.setAttribute('aria-busy', 'true');
    try {
      const next = await api<NextResponse>('POST', 'next');
      if (!run) return;
      run.clue = next.clue;
      hideKeep();
      if (descending) {
        play('descend');
        await descend(run.layer);
        showLayer(false, true);
      } else showLayer();
      armFuse(next.msLeft);
      return;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) return void (await start());
      ui.result.className = 'shimmer';
      ui.result.textContent = 'Couldn’t reach the server, try again';
    }
  }
}

/** Shows the layer in `run`. `moved`: descend() has already taken the camera there. */
function showLayer(opening = false, moved = false) {
  if (!run) return;
  ui.play.hidden = false;
  setOre(ui.play, run.layer);
  const name = mineral(run.layer).name;
  ui.level.textContent = `${run.layer} / ${LAYER_COUNT}`;
  ui.level.setAttribute('aria-label', `Layer ${run.layer} of ${LAYER_COUNT}`);
  ui.plate.className = 'clue-plate';
  ui.stratum.textContent = `${run.layer} ${name}`;
  ui.clue.textContent = run.clue ?? WAITING;
  paintChain();
  openChain(false);
  ui.strip.hidden = true;
  ui.shareLine.hidden = true;
  ui.layer.textContent = `Layer ${run.layer} of ${LAYER_COUNT}, ${name}`;
  ui.layer.hidden = false;
  ui.helper.hidden = run.chain.length === 0;
  ui.input.disabled = run.clue === null;
  ui.dig.disabled = run.clue === null;
  ui.reveal.hidden = true;
  setHum(run.layer === LAYER_COUNT);
  // The opening descent comes down from the Surface; the plate waits in the shaft until it lands.
  for (const e of [ui.reveal, ui.plate, ui.stage, ui.veil]) e.getAnimations().forEach((a) => a.cancel());
  if (opening) {
    ui.plate.hidden = true;
    world.onOpened = () => {
      world.onOpened = () => {};
      ui.plate.hidden = false;
      ui.plate.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    };
  }
  // Reduced motion: the old plate faded out in descend(); the new one fades in over the rest.
  if (moved && reducedMotion())
    ui.plate.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DESCENT / 2 });
  if (!moved) world.dig(run.layer, true, opening);
  announce(`${ui.layer.textContent}. ${run.clue ?? WAITING}`);
}

/** Says something once to screen readers, through the one always-rendered live region. */
function announce(text: string) {
  ui.announce.textContent = text;
}

const IGNORED: Record<string, string> = {
  empty: 'Type an answer first.',
  'too-long': 'Too long: 40 characters at most.',
  reused: 'Already used',
};

// The lockup's dry line, as the approved frames set it (none for Rubble and Pocket).
const FLAVOUR: Record<RarityBand, string> = {
  Rubble: '',
  Nugget: 'A solid chunk most diggers walked past.',
  Pocket: '',
  Vein: 'Almost nobody dug here.',
  'Mother Lode': 'Almost nobody dug here.',
};

/** How long the "Caved in" plate holds before the end screen (SPEC §6.5). */
const CAVED_MS = 1500;

/** Band name as a CSS key: the band ink in game.css hangs off data-band. */
const bandKey = (band: RarityBand | null) =>
  band ? band.toLowerCase().replace(' ', '-') : 'core';

/** Timers of the reveal in progress. */
let revealTimers: ReturnType<typeof setTimeout>[] = [];
const later = (ms: number, fn: () => void) => revealTimers.push(setTimeout(fn, ms));

/** The ore-colour wash over the world (Vein, Mother Lode): 220ms up to 35%, softer with reduced motion. */
function wash(layer: number) {
  setOre(ui.flash, layer);
  const peak = reducedMotion() ? 0.14 : STRIKE.wash.peak;
  ui.flash.animate(
    [{ opacity: 0 }, { opacity: peak, offset: 0.3, easing: 'ease-out' }, { opacity: 0 }],
    { duration: STRIKE.wash.ms }
  );
}

/** The answer, letter by letter, so the chisel can cut it in (110–290ms); read as one word. */
function engrave(answer: string, reduce: boolean) {
  const said = Object.assign(document.createElement('span'), {
    className: 'visually-hidden',
    textContent: answer,
  });
  const cut = document.createElement('span');
  cut.setAttribute('aria-hidden', 'true');
  const letters = [...answer];
  const step = STRIKE.chisel / letters.length;
  cut.append(
    ...letters.map((ch, i) => {
      const span = Object.assign(document.createElement('span'), { textContent: ch });
      // Pressed faintly into the plate, then cut as the chisel passes.
      span.animate([{ opacity: 0.25 }, { opacity: 1 }], {
        delay: STRIKE.impact + i * step,
        duration: reduce ? STRIKE.chisel - i * step : step * 2,
        fill: 'backwards',
      });
      return span;
    })
  );
  ui.clue.replaceChildren(said, cut);
}

/**
 * Strike reveal (SPEC §6.4, motion rows 01–05): 0–110ms the pickaxe swings at the plate; at 110 it
 * hits (sound, shake, chips) and the answer is engraved to 290; from 200 the find breaks out of the
 * rock and the lockup lands when it is out; then the hold. Rarer bands linger longer. Reduced
 * motion keeps the timings and fades in place.
 */
async function reveal(r: AnswerResult, layer: number) {
  const band = r.band;
  const reduce = reducedMotion();
  // Layer 10 has a band like any layer, but reaching Uranium always gets the full Mother Lode treatment.
  const look = layer === LAYER_COUNT ? 'Mother Lode' : (band ?? 'Mother Lode');
  const points = (r.base ?? 0) + (r.bonus ?? 0);
  // The lockup above the plate, filled now and shown when the ore is out.
  ui.reveal.dataset.band = bandKey(band);
  ui.revealIcon.src = icon(layer);
  ui.revealBand.textContent = band ?? r.mineral ?? '';
  ui.revealAnswer.textContent = `“${r.answer}”`;
  ui.revealSub.textContent = `${band ? BAND_RARITY[band] : 'Final layer'}  +${points} pts`;
  const core = layer === LAYER_COUNT ? 'You hit the core. ' : '';
  ui.revealFlavour.textContent = `${core}${band ? FLAVOUR[band] : ''}`.trim();
  // The clue plate becomes the engraved answer plate.
  ui.plate.className = `clue-plate engraved${r.answer.length > 10 ? ' long' : ''}`;
  engrave(r.answer, reduce);
  // Under the world: base and bonus, then the share and the new total. No percent during cold
  // start, where the band comes from the puzzle's commonness label and a small-sample percent
  // would contradict it.
  const pct =
    r.percent === null || !band || r.estimated
      ? 'Estimated'
      : `${r.percent}% of players`;
  ui.chainBox.hidden = !sideColumn.matches;
  ui.layer.hidden = true;
  ui.helper.hidden = true;
  ui.strip.hidden = false;
  // The points, then a dash for each layer cleared before this one (frames 12 to 19).
  const dashes = document.createElement('span');
  dashes.className = 'dashes';
  dashes.setAttribute('aria-hidden', 'true');
  dashes.append(...(run?.chain ?? []).filter((c) => c.layer < layer).map((c) => dash(c.layer)));
  ui.strip.replaceChildren(
    `+${r.base} base   +${r.bonus ?? 0}${band ? ` ${band}` : ''}`,
    dashes
  );
  ui.shareLine.hidden = false;
  ui.shareLine.textContent = `${pct} · ${r.total} total`;
  announce(
    [
      ui.revealBand.textContent,
      ui.revealAnswer.textContent,
      ui.revealSub.textContent,
      ui.revealFlavour.textContent,
      ui.strip.textContent,
      ui.shareLine.textContent,
    ]
      .filter(Boolean)
      .join('. ')
  );

  // The pickaxe comes down from the upper right and bites into the word.
  const stage = ui.stage.getBoundingClientRect();
  const word = ui.clue.getBoundingClientRect();
  const hit = { x: word.left + Math.min(word.width * 0.75, 150), y: word.top + word.height / 2 };
  world.strike(layer, look, hit);
  if (!reduce) {
    const [x, y] = [hit.x - stage.left - 14, hit.y - stage.top - 72];
    const swing = 260;
    ui.swing.hidden = false;
    ui.swing
      .animate(
        // Easing per segment, so the head lands exactly at STRIKE.impact.
        [
          {
            transform: `translate(${x + 70}px, ${y - 130}px) rotate(-75deg)`,
            opacity: 1,
            easing: 'cubic-bezier(0.55, 0, 1, 0.45)',
          },
          {
            transform: `translate(${x}px, ${y}px) rotate(12deg)`,
            opacity: 1,
            offset: STRIKE.impact / swing,
            easing: 'ease-out',
          },
          { transform: `translate(${x + 6}px, ${y - 8}px) rotate(4deg)`, opacity: 0 },
        ],
        { duration: swing }
      )
      .finished.then(
        () => (ui.swing.hidden = true),
        () => undefined
      );
  }
  later(STRIKE.impact, () => {
    play('strike');
    buzz(look === 'Rubble' ? 15 : [20, 30, 40]);
    if (reduce) return;
    // The plates shake with the rock.
    const d = STRIKE.shakeBy[look] * window.innerWidth;
    ui.stage.animate(
      [0, -1, 1, -0.6, 0.6, 0].map((k, i) => ({
        transform: `translate(${k * d}px, ${(i % 2 ? 1 : -1) * k * d}px)`,
      })),
      { duration: STRIKE.shake }
    );
  });
  if (look === 'Mother Lode') later(STRIKE.ore, () => play('chime'));
  // The reveal stays up until the player presses Keep digging (SPEC §6.4): this resolves when the lockup lands.
  const landed = new Promise<void>((resolve) => later(STRIKE.ore + STRIKE.oreMs[look], () => {
    ui.reveal.hidden = false;
    ui.reveal.animate(
      reduce
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 200, easing: 'ease-out' }
    );
    // The Mother Lode name lands from twice its size.
    if (look === 'Mother Lode' && !reduce)
      ui.revealBand.animate(
        [{ transform: `scale(${STRIKE.landFrom})`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
      );
    if (look === 'Vein' || look === 'Mother Lode') wash(layer);
    resolve();
  }));
  await landed;
  revealTimers = [];
}

/** Motion row 08: the camera descends a layer while the lockup fades and the engraved plate rides up
 *  with the rock. Reduced motion: the camera cuts and the plate fades where it is. */
async function descend(layer: number) {
  const reduce = reducedMotion();
  world.dig(layer);
  const fade = [{ opacity: 1 }, { opacity: 0 }];
  ui.reveal.animate(fade, { duration: DESCENT / 3, fill: 'forwards' });
  await ui.plate
    .animate(reduce ? fade : [{ transform: 'none' }, { transform: `translateY(${-world.layerPx}px)` }], {
      duration: reduce ? DESCENT / 2 : DESCENT,
      easing: 'ease-in-out',
      fill: 'forwards',
    })
    .finished.catch(() => undefined);
}

// Tapping Dig must not take focus from the input: on a phone that closes the keyboard, the
// layout jumps, and focus() reopens it a moment later. The click (and keyboard use) still submit.
ui.dig.addEventListener('pointerdown', (e) => {
  if (document.activeElement === ui.input) e.preventDefault();
});

ui.form.addEventListener('submit', (e) => {
  e.preventDefault();
  void submit();
});

async function submit() {
  if (!run || busy || run.clue === null) return;
  busy = true;
  ui.form.setAttribute('aria-busy', 'true');
  ui.result.className = '';
  ui.result.textContent = 'Checking…';
  try {
    // The clock has to be running: if the opening's start was missed, it starts with the first answer.
    if (!clockOn) await release();
    if (!clockOn) return;
    // The fuse holds while the server checks; it catches up with the server's clock afterwards.
    pauseFuse();
    const r = await api<AnswerResult>('POST', 'answer', {
      answer: ui.input.value,
      layer: run.layer,
    });
    // The server has answered: the form is live again.
    ui.form.removeAttribute('aria-busy');
    // Too late to be judged (SPEC §2): a pickaxe broke for time, and the word stays in the box.
    if (r.outcome === 'timeout') return await outOfTime(r);
    if (r.valid) stopFuse();
    else resumeFuse(r.msLeft);
    ui.result.className =
      r.outcome === 'invalid'
        ? 'wrong'
        : r.outcome === 'unchecked'
          ? 'shimmer'
          : '';
    // A wrong word says why when it hits the rock (motion row 07); the red rule shows from the start.
    const line = resultLine(r);
    ui.result.textContent = r.outcome === 'invalid' ? '' : line;
    if (r.outcome === 'invalid') {
      // The word leaves from under the plate (motion row 07).
      const plate = ui.plate.getBoundingClientRect();
      world.bounce(r.answer, { x: plate.left + plate.width * 0.6, y: plate.bottom });
      setTimeout(() => {
        // A cave-in has already cleared the line: the plate says "Caved in" instead (frame 30).
        if (!ui.plate.classList.contains('caved')) ui.result.textContent = line;
        play('clink');
        buzz([12, 40, 12]);
      }, WRONG.hit);
    }
    if (r.outcome === 'valid' || r.outcome === 'invalid') ui.input.value = '';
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
    // The score, pips and pickaxes change when the pickaxe (or the word) hits the rock.
    const shown = [r.lives, r.total, run.chain.length, run.layer] as const;
    const lag = struck ? STRIKE.impact : r.outcome === 'invalid' ? WRONG.hit : 0;
    if (lag) setTimeout(() => hud(...shown), lag);
    else hud(...shown);
    if (r.ended) {
      // The run is over: no more answers.
      ui.input.disabled = true;
      ui.dig.disabled = true;
    }
    if (struck) {
      void loadFossils();
      setOre(ui.play, run.layer - 1);
      await reveal(r, run.layer - 1);
    }
    // The last pickaxe broke: the plate says so in the shaft (frame 30) before the end screen.
    if (r.ended && !struck) await cavedIn();
    if (r.ended) {
      // Layer 10 cleared: the rarity stays up until the player asks for the result.
      if (struck) {
        await pressKeep('See your dig');
        hideKeep();
      }
      return await end();
    }
    // Only a strike moves on, and only when the player says so: the next clue and its clock come with it.
    if (struck) await keepDigging('Keep digging', true);
  } catch (e) {
    resumeFuse(null);
    // 409: another tab or a stale layer; reload the real state.
    if (e instanceof ApiError && e.status === 409) return void (await start());
    ui.result.className = 'shimmer';
    ui.result.textContent = 'Couldn’t check that, try again';
  } finally {
    busy = false;
    ui.form.removeAttribute('aria-busy');
    if (!ui.play.hidden && ui.keep.hidden) ui.input.focus();
  }
}

/** Caved in: the plate keeps only "Caved in", input and Dig stay disabled, then the end screen. */
async function cavedIn() {
  ui.stratum.textContent = 'Caved in';
  ui.plate.classList.add('caved');
  ui.result.className = '';
  ui.result.textContent = '';
  announce('Caved in.');
  // Motion row 11: the lamp gutters while the plate holds, over the rock and the plates in the
  // shaft alike; reduced motion keeps the light.
  if (!reducedMotion()) {
    const dim = { duration: CAVED_MS, fill: 'forwards' } as const;
    ui.veil.animate([{ opacity: 0 }, { opacity: 0.6 }], dim);
    ui.stage.animate([{ opacity: 1 }, { opacity: 0.4 }], dim);
  }
  await new Promise((done) => setTimeout(done, CAVED_MS));
}

function resultLine(r: AnswerResult): string {
  switch (r.outcome) {
    case 'valid':
      return ''; // the reveal says it
    case 'invalid': {
      const why = (r.reason ?? 'not valid here').replace(/[.!]+$/, '');
      const left = `${r.lives} pickaxe${r.lives === 1 ? '' : 's'} left`;
      return `“${r.answer}”: ${why}. ${left}.`;
    }
    case 'ignored':
      return IGNORED[r.reason ?? ''] ?? 'Try another answer.';
    case 'unchecked':
      return r.reason ?? 'Couldn’t check that, try again';
    case 'timeout':
      return `Out of time. ${r.lives} pickaxe${r.lives === 1 ? '' : 's'} left.`;
  }
}

async function end() {
  stopFuse();
  hideKeep();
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
  setHum(false);
  ui.play.hidden = true;
  let r: ResultResponse;
  try {
    r = await api<ResultResponse>('GET', 'result');
  } catch {
    return showStatus('Couldn’t load your result.', true);
  }
  showStatus('');
  const cleared = r.chain.flatMap((l) => (l.cleared ? [l.cleared] : []));
  hud(r.lives, r.total, cleared.length, 0);
  ui.level.textContent = `${cleared.length} / ${LAYER_COUNT}`;
  ui.level.setAttribute('aria-label', `${cleared.length} of ${LAYER_COUNT} layers cleared`);
  void loadFossils().then((stats) => paintGraveyard(stats, cleared.length));
  setOre(ui.end, cleared.length);
  ui.end.hidden = false;
  ui.end.scrollTop = 0;
  ui.endTitle.textContent =
    r.status === 'cleared' ? `Struck ${r.hero}` : `Caved in at ${r.hero}`;
  ui.endTotal.textContent = `${r.total.toLocaleString('en-GB')} points`;
  ui.endStats.replaceChildren(
    ...[
      ['Rare finds', r.rareFinds],
      ['Pickaxes left', r.lives],
      ['Streak', r.streak],
    ].map(([label, value]) => {
      const div = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = String(label);
      dd.textContent = String(value);
      dd.className = 'num';
      div.append(dt, dd);
      return div;
    })
  );

  // The core sample (frame 33): each stratum's rock with a specimen tag, 00 Surface to 10, the band
  // ink on the tag's edge. Layers not reached keep an empty tag. Tags come in 60ms apart (game.css).
  const caved = r.chain.find((l) => !l.cleared)?.layer;
  ui.core.replaceChildren(
    ...[{ layer: 0, cleared: null }, ...r.chain].map((l) => {
      const li = document.createElement('li');
      const rock = document.createElement('img');
      rock.src = `world/${STRATA[l.layer]!.art}-${l.layer ? 'rock' : 'specimen'}.svg`;
      rock.alt = '';
      const tag = document.createElement('span');
      tag.className = 'tag keep-motion';
      tag.style.setProperty('--i', String(l.layer));
      const no = document.createElement('span');
      no.className = 'tag-no num';
      no.textContent = String(l.layer).padStart(2, '0');
      const name = document.createElement('span');
      const c = l.cleared;
      if (c?.band) tag.dataset.band = bandKey(c.band);
      if (l.layer === 0) name.textContent = MINERALS[0]!.name;
      else if (c) name.textContent = c.answer;
      else {
        li.className = 'unreached';
        name.textContent = l.layer === caved ? 'caved in here' : 'not reached';
      }
      tag.append(no, name);
      li.append(rock, tag);
      return li;
    })
  );

  // The full chain (frames 35, 36): a card per layer, its broken pickaxes under it.
  ui.endChain.replaceChildren(
    ...r.chain.map((l) => {
      const li = document.createElement('li');
      li.className = 'chain-row';
      setOre(li, l.layer);
      const clue = document.createElement('p');
      clue.className = 'chain-row-clue';
      clue.textContent = l.clue;
      li.append(clue);
      const c = l.cleared;
      const points = document.createElement('p');
      points.className = 'chain-row-points';
      if (c) {
        const answer = document.createElement('p');
        answer.className = 'chain-row-answer';
        answer.textContent = c.answer;
        points.textContent = linkPoints(c);
        points.dataset.band = bandKey(c.band);
        li.append(answer, points);
      } else {
        li.classList.add('unreached');
        points.textContent = l.layer === caved ? 'Caved in here' : 'Not reached';
        li.append(points);
      }
      for (const m of l.missed) {
        const miss = document.createElement('p');
        miss.className = 'miss';
        if (!m.answer) {
          // No word to strike through: the clock ran out (SPEC §6.6).
          miss.textContent = 'Broke a pickaxe: ran out of time';
          li.append(miss);
          continue;
        }
        const word = document.createElement('s');
        word.textContent = m.answer;
        miss.append('Broke a pickaxe: ', word);
        const why = document.createElement('p');
        why.className = 'miss-why';
        why.textContent = /[.!?]$/.test(m.reason) ? m.reason : `${m.reason}.`;
        li.append(miss, why);
      }
      return li;
    })
  );
  paintActions(r);
  ui.endNote.hidden = !cleared.some((c) => c.estimated && c.band);
  ui.endNote.textContent = `Bands are estimated until ${COLD_START_THRESHOLD} diggers have answered a layer.`;
  ui.finalAnswer.textContent = `One last answer that worked: “${r.finalAnswer}”.`;
  ui.share.value = r.share;
  countdown();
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
  ui.copy.textContent = said === 'Copied' ? 'Copied' : 'Press and hold to copy';
  announce(said);
  clearTimeout(copyReset);
  copyReset = setTimeout(() => (ui.copy.textContent = 'Copy result'), 2500);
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
    ui.next.textContent = `You’ve played today. Next puzzle in ${Math.floor(secs / 3600)}:${pad(Math.floor(secs / 60) % 60)}:${pad(secs % 60)}, at 00:00 UTC.`;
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
