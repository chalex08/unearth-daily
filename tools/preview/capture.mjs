// Plays Unearth #28 in the local preview and screenshots every state in the Figma frame index
// (docs/redesign/figma/README.md), each file named after its frame, so compare.mjs can set them
// side by side with docs/redesign/figma/frames/.
// Usage: npm run preview:local (in another terminal), then:
//   node tools/preview/capture.mjs [phone|desktop|small|gallery|all]
// Output: docs/redesign/capture/<phone|desktop|gallery>/<frame>.png (git-ignored).
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PREVIEW_URL ?? 'http://127.0.0.1:5173';
const FRAMES = 'docs/redesign/figma/frames';
const OUT = 'docs/redesign/capture';
const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  // 37, 38: the minimum size with the keyboard open. Frames live with the phone set.
  small: { viewport: { width: 320, height: 300 }, deviceScaleFactor: 2, hasTouch: true },
  // boards/components.png is 3728×1816 at 2×.
  gallery: { viewport: { width: 1864, height: 908 }, deviceScaleFactor: 2 },
};
// Band timings from the README motion table: ore ms, hold ms.
const ORE = { Rubble: 160, Nugget: 240, Pocket: 320, Vein: 420, 'Mother Lode': 560 };
// The #28 run used for the designs: [layer, answer, frame of its reveal or wrong state].
const RUN = [
  [1, 'octopus', '11'], [2, 'penguin', '12'], [3, 'lion', '13'], [4, 'hyena', '25'], [4, 'hippo', '14'],
  [5, 'zebra', null], [6, 'giraffe', '27'], [6, 'african buffalo', '15'], [7, 'oribi', '16'],
  [8, 'tsessebe', '17'], [9, 'sable antelope', '18'], [10, 'bontebok', '19'],
];

/** Frame number → file name, read from the handoff so names always match. */
const frameNames = (set) =>
  Object.fromEntries(fs.readdirSync(`${FRAMES}/${set}`).map((f) => [f.slice(0, 2), f]));

const reset = (p) => p.request.post(`${BASE}/api/reset`);
// Each layer's clock starts with /api/next (Keep digging); the API refuses an answer before it.
const answerViaApi = async (p, answer) => {
  await p.request.post(`${BASE}/api/next`);
  return p.request.post(`${BASE}/api/answer`, { data: { answer } });
};
// The chain drawer (06, 32): the summary row is its toggle.
const openDrawer = async (p) => {
  const t = p.locator('#chain-toggle');
  if (await t.isVisible().catch(() => false)) { await t.click(); await p.waitForTimeout(400); }
};
const closeDrawer = async (p) => {
  const t = p.locator('#chain-toggle[aria-expanded="true"]');
  if (await t.isVisible().catch(() => false)) { await t.click(); await p.waitForTimeout(400); }
};
// First run: the How to play screen covers the game until Start digging (SPEC §6.2). The Figma frames
// predate it (frames 01, 22 and 23 show the old in-world hints), so those differ by design.
const dismissHints = async (p) => {
  const ok = p.locator('#how-start');
  if (await ok.isVisible().catch(() => false)) await ok.click();
};
const dig = async (p, answer) => {
  await p.fill('#answer', answer);
  const res = p.waitForResponse((r) => r.url().includes('/api/answer'));
  await p.click('#dig');
  return (await res).json();
};

async function playMain(p, shot, set) {
  const phone = set === 'phone';
  await reset(p);
  await p.goto(`${BASE}/game.html`);
  await p.waitForTimeout(250); await dismissHints(p);
  await p.waitForTimeout(250); await shot('22');
  // 23: desktop's frame still shows the Surface; phone's is part way down the drop.
  const drop = phone ? 1050 : 150;
  await p.waitForTimeout(drop); await shot('23');
  await p.waitForTimeout(2600 - drop); await shot('01');
  await dismissHints(p);

  let lastLayer = 0;
  for (const [layer, answer, frame] of RUN) {
    const L = String(layer).padStart(2, '0');
    if (layer !== lastLayer) {
      await p.waitForTimeout(300);
      if (layer >= 2) {
        if (phone && layer === 6) { await openDrawer(p); await shot('06'); await closeDrawer(p); }
        else if (phone && layer === 9) { await shot('09'); await openDrawer(p); await shot('32'); await closeDrawer(p); }
        // 31: the same clue state once the core chamber's glow has come up.
        else if (layer === 10) { await shot('10'); await p.waitForTimeout(1800); await shot('31'); }
        else await shot(L);
      }
      lastLayer = layer;
    }
    if (layer === 4 && answer === 'hyena') {
      // 28, 29: neutral feedback at Coal, no pickaxe lost.
      await dig(p, 'penguin'); await p.waitForTimeout(300); await shot('28');
      // After the 560ms shimmer, so the settled line is compared.
      await dig(p, 'unchecked'); await p.waitForTimeout(700); await shot('29');
    }
    if (layer === 1) {
      // 24: the keyboard open. Playwright has none, so the viewport shrinks to what the frame leaves
      // above it (interactive-widget=resizes-content), and compare.mjs compares that top part.
      await p.fill('#answer', answer);
      await p.focus('#answer');
      if (phone) { await p.setViewportSize({ width: 390, height: 600 }); await p.waitForTimeout(400); }
      await shot('24');
      if (phone) { await p.setViewportSize(VIEWPORTS.phone.viewport); await p.waitForTimeout(400); }
    }
    const r = await dig(p, answer);
    if (r.outcome === 'invalid') {
      if (frame === '25') { await p.waitForTimeout(160); await shot('25'); await p.waitForTimeout(500); await shot('26'); }
      else { await p.waitForTimeout(660); await shot(frame); }
      continue;
    }
    // The lockup appears once the ore has formed: 200ms + the band's ore time.
    await p.waitForTimeout(200 + ORE[r.band] + 120);
    if (frame) await shot(frame);
    if (r.ended) { await p.click('#keep'); break; } // See your dig
    // The reveal stays until the player presses Keep digging; the descent then takes ~600ms. Layer 10's
    // clue frame (10) wants the specimen tags still up and the core chamber (rising 1.7s after the
    // descent starts) not yet there; screenshots are slow under software GL, more so at the phone's 2×.
    await p.click('#keep');
    await p.waitForTimeout(layer === 9 && phone ? 500 : 900);
  }
  await p.waitForTimeout(4000);
  if (!phone) return shot('33');
  // 33–36 are four panels of one scroll on phone, each drawn on its own in Figma: scroll #end so
  // the panel's first element sits where its frame puts it.
  const panels = [['33', null, 0], ['34', '#share-label', 25], ['35', '#chain-title', 25], ['36', '#end-chain li:nth-child(6)', 74]];
  for (const [f, sel, y] of panels) {
    await p.evaluate(([sel, y]) => {
      const end = document.getElementById('end');
      const to = sel ? end.scrollTop + document.querySelector(sel).getBoundingClientRect().top - y : 0;
      end.scrollTo(0, to);
    }, [sel, y]);
    await p.waitForTimeout(300); await shot(f);
  }
}

async function playCaveIn(p, shot) {
  // 30: L1–5 as in #28 (hyena breaks one at Coal), then giraffe and a last wrong answer at Iron.
  await reset(p);
  for (const [, a] of RUN.filter(([l]) => l <= 5)) await answerViaApi(p, a);
  await p.request.post(`${BASE}/api/next`); // the clock for the layer being shown
  await p.request.post(`${BASE}/api/onboarded`);
  await p.goto(`${BASE}/game.html`); await p.waitForTimeout(3500); await dismissHints(p);
  await dig(p, 'giraffe'); await p.waitForTimeout(700);
  // The in-play "Caved in" plate, after the wrong answer settles (420ms), before the end screen.
  await dig(p, 'wolf'); await p.waitForTimeout(450); await shot('30');
}

async function playSmall(p, shot) {
  for (const [frame, upTo] of [['37', 0], ['38', 8]]) {
    await reset(p);
    for (const [, a] of RUN.filter(([l]) => l <= upTo)) await answerViaApi(p, a);
    await p.request.post(`${BASE}/api/next`);
    await p.request.post(`${BASE}/api/onboarded`);
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(3500); await dismissHints(p);
    await p.focus('#answer'); await p.waitForTimeout(300); await shot(frame);
  }
}

async function feedCards(ctx, shot) {
  const feed = await ctx.newPage();
  await feed.setViewportSize({ width: 390, height: 512 });
  await feed.goto(`${BASE}/splash.html`); await feed.waitForTimeout(1500); await shot(feed, '20');
  await feed.route('**/api/feed', async (route) => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, closed: true } });
  });
  await feed.reload(); await feed.waitForTimeout(1500); await shot(feed, '21');
  await feed.close();
}

const which = process.argv[2] ?? 'phone';
const targets = which === 'all' ? Object.keys(VIEWPORTS) : [which];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const name of targets) {
  const set = name === 'desktop' ? 'desktop' : name === 'gallery' ? 'gallery' : 'phone';
  const dir = `${OUT}/${set}`;
  fs.mkdirSync(dir, { recursive: true });
  const names = set === 'gallery' ? { components: 'components.png' } : frameNames(set);
  const ctx = await browser.newContext(VIEWPORTS[name]);
  const shotOn = async (page, frame) => {
    if (!names[frame]) throw new Error(`no frame ${frame} in ${set}`);
    // Park the mouse off every control, so the frame never shows a hover state.
    await page.mouse.move(1, 1);
    return page.screenshot({ path: `${dir}/${names[frame]}` });
  };
  const p = await ctx.newPage();
  const shot = (frame) => shotOn(p, frame);
  if (name === 'gallery') {
    await p.goto(`${BASE}/gallery.html`); await p.waitForTimeout(1500); await shot('components');
  } else if (name === 'small') {
    await playSmall(p, shot);
  } else {
    if (name === 'phone') await feedCards(ctx, shotOn);
    await playMain(p, shot, set);
    await playCaveIn(p, shot);
  }
  await ctx.close();
  console.log(`captured ${name} → ${dir}`);
}
await browser.close();
