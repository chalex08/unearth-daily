// Plays Unearth #28 in the local preview and screenshots every state in the Figma frame index
// (docs/redesign/figma/README.md), each file named after its frame, so compare.mjs can set them
// side by side with docs/redesign/figma/frames/.
// Usage: npm run preview:local (in another terminal), then:
//   node tools/preview/capture.mjs [phone|desktop|small|gallery|all|c1|reveal|danger]
// Output: docs/redesign/capture/<phone|desktop|gallery>/<frame>.png (git-ignored).
// `c1`: the Final C1 play-screen states (docs/redesign/final-c1/frames 01–05, 10a, 10b) at 390×844,
// plus 320×640, 390×440 (keyboard open), 1440×900 and reduced motion, into docs/redesign/capture/c1/
// (PNG, for compare.mjs) and docs/screenshots/final-c1/ (JPEG, committed).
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

// ---- Final C1 play screen ----
const C1_FRAMES = 'docs/redesign/final-c1/frames';
const C1_SHOTS = 'docs/screenshots/final-c1';
const post = (p, path, data = {}) => p.request.post(`${BASE}/api/${path}`, { data });
/** Layers 1–5 of #40 as in the reference (Iron, 201 pts), hints dismissed. */
const toIron = async (p) => {
  await reset(p);
  for (const a of ['octopus', 'penguin', 'lion', 'hippo', 'zebra']) await answerViaApi(p, a);
  await post(p, 'onboarded');
};
/** Holds every call to `path` until the returned release() is called. */
const holdRoute = async (p, path) => {
  let open = false;
  const held = [];
  await p.route(`**/api/${path}`, (route) => (open ? route.fallback() : void held.push(route)));
  return async () => {
    open = true;
    for (const route of held) await route.fallback();
  };
};

async function playC1(browser) {
  fs.mkdirSync(`${OUT}/c1`, { recursive: true });
  fs.mkdirSync(C1_SHOTS, { recursive: true });
  const names = Object.fromEntries(fs.readdirSync(C1_FRAMES).map((f) => [f.split('-')[0], f]));
  const open = async (opts) => {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
    const shot = async (key, file = names[key]) => {
      await p.mouse.move(1, 1);
      await p.screenshot({ path: `${OUT}/c1/${file}` });
      await p.screenshot({ path: `${C1_SHOTS}/${file.replace('.png', '.jpg')}`, type: 'jpeg', quality: 82 });
    };
    return { ctx, p, shot };
  };
  const phone = VIEWPORTS.phone;

  // 01–05: the clock held back for 01, then typing, checking, a miss and two pickaxes.
  {
    const { ctx, p, shot } = await open(phone);
    await toIron(p);
    const clock = await holdRoute(p, 'clock');
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(3000);
    await shot('01');
    await clock(); await p.waitForTimeout(1600);
    await p.fill('#answer', 'giraffe'); await p.focus('#answer'); await p.waitForTimeout(300);
    await shot('02');
    const answer = await holdRoute(p, 'answer');
    await p.press('#answer', 'Enter'); await p.waitForTimeout(400);
    await shot('03');
    await answer(); await p.waitForTimeout(700);
    await shot('04');
    await p.waitForTimeout(5000);
    await shot('05');
    // A neutral line: the same slip, no ring, badge or glow.
    await p.fill('#answer', 'penguin'); await p.press('#answer', 'Enter'); await p.waitForTimeout(700);
    await shot(null, 'c1-neutral-already-used.png');
    await ctx.close();
  }
  // 10a, 10b: the clock under ten seconds, then running out (a pickaxe breaks, the fuse refills).
  {
    const { ctx, p, shot } = await open(phone);
    await toIron(p);
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(2500);
    await post(p, 'clock-at', { secs: 3.4 });
    await p.reload(); await p.waitForTimeout(2200);
    await shot('10a');
    await p.waitForTimeout(2600);
    await shot('10b');
    await ctx.close();
  }
  // Other sizes, the first-run hints and reduced motion, with a miss on screen.
  const others = [
    ['c1-320x640-miss.png', { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, hasTouch: true }],
    ['c1-390x440-keyboard-miss.png', { viewport: { width: 390, height: 440 }, deviceScaleFactor: 2, hasTouch: true }],
    ['c1-1440x900-miss.png', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
    ['c1-reduced-motion-miss.png', { ...phone, reducedMotion: 'reduce' }],
  ];
  for (const [file, opts] of others) {
    const { ctx, p, shot } = await open(opts);
    await toIron(p);
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(3000);
    await p.fill('#answer', 'giraffe'); await p.focus('#answer'); await p.press('#answer', 'Enter');
    await p.waitForTimeout(800);
    await shot(null, file);
    await ctx.close();
  }
  {
    const { ctx, p, shot } = await open(phone);
    await reset(p);
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(4500);
    await shot(null, 'c1-first-run-hints.png');
    await ctx.close();
  }
}

// ---- Final C1 reveal (frames 11a–11d, 12), every band at every stratum, and the edge cases ----
// The #40 path through the puzzle (canonical names), one answer per layer.
const PATH = ['octopus', 'penguin', 'lion', 'hippopotamus', 'zebra', 'african buffalo', 'oribi', 'tsessebe', 'sable antelope', 'bontebok'];
// A share inside each band (SPEC §3.2).
const SHARE = { Rubble: 40, Nugget: 20, Pocket: 8, Vein: 3, 'Mother Lode': 1 };
const LONG = 'southern cape mountain bontebok antelope'; // 40 characters

async function playReveal(browser) {
  fs.mkdirSync(`${OUT}/c1/reveal`, { recursive: true });
  fs.mkdirSync(C1_SHOTS, { recursive: true });
  const names = Object.fromEntries(fs.readdirSync(C1_FRAMES).map((f) => [f.split('-')[0], f]));
  const open = async (opts) => {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
    const shot = async (file, el) => {
      await p.mouse.move(1, 1);
      const target = el ? p.locator(el) : p;
      await target.screenshot({ path: `${OUT}/c1/${file}` });
      if (!file.startsWith('reveal/'))
        await target.screenshot({ path: `${C1_SHOTS}/${file.replace('.png', '.jpg')}`, type: 'jpeg', quality: 82 });
    };
    return { ctx, p, shot };
  };
  /** Today's run cleared to layer-1, the layer's answer forced to `pct` (null: estimated). */
  const at = async (p, layer, pct) => {
    await reset(p);
    for (const a of PATH.slice(0, layer - 1)) await answerViaApi(p, a);
    await post(p, 'onboarded');
    await post(p, 'share-at', { layer, canonical: PATH[layer - 1], pct });
    await p.goto(`${BASE}/game.html`);
    await p.waitForTimeout(layer === 1 ? 4200 : 2600);
  };
  /** Digs the layer's answer; `land` presses Enter once more so the reveal lands at once. */
  const strike = async (p, layer, land) => {
    await p.fill('#answer', PATH[layer - 1]);
    const res = p.waitForResponse((r) => r.url().includes('/api/answer'));
    await p.press('#answer', 'Enter');
    await res;
    if (land) { await p.waitForTimeout(250); await p.press('#answer', 'Enter'); await p.waitForTimeout(900); }
  };
  const phone = VIEWPORTS.phone;

  // 11a–11d, then Continue and frame 12, on Iron (the frames' run: Pocket at 7.2%).
  {
    const { ctx, p, shot } = await open(phone);
    await at(p, 6, 7.2);
    await strike(p, 6, false);
    // Gaps between the frames, ms (11a 360ms after the answer, 11b 1.25s, 11c 2.45s, 11d once landed).
    // Animations pause while a frame is shot: two 2× screenshots take longer than the gaps.
    for (const [key, gap] of [['11a', 360], ['11b', 890], ['11c', 1200], ['11d', 3000]]) {
      await p.waitForTimeout(gap);
      await p.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      await shot(names[key]);
      await p.evaluate(() => document.getAnimations().forEach((a) => a.playState === 'paused' && a.play()));
    }
    const focused = await p.evaluate(() => document.activeElement?.id);
    const clock = p.waitForRequest((r) => r.url().includes('/api/clock'));
    await p.press('#answer', 'Enter');
    await clock;
    await p.waitForTimeout(1700);
    await shot(names['12']);
    console.log(`focus during reveal: #${focused}; after Continue: #${await p.evaluate(() => document.activeElement?.id)}`);
    await ctx.close();
  }
  // Every band at every stratum, landed: the cards into one sheet, a full screen per band.
  {
    const { ctx, p, shot } = await open({ ...phone, deviceScaleFactor: 1 });
    for (let layer = 1; layer <= 10; layer++)
      for (const [band, pct] of Object.entries(SHARE)) {
        await at(p, layer, pct);
        await strike(p, layer, true);
        const got = await p.locator('#reveal-band').textContent();
        if (got !== band) console.warn(`layer ${layer}: wanted ${band}, got ${got}`);
        await shot(`reveal/card-${layer}-${band}.png`, '#card');
        // One full screen per band, each on a different stratum: Rubble on 2 … Mother Lode on 10.
        if (layer === Object.keys(SHARE).indexOf(band) * 2 + 2)
          await shot(`c1-reveal-${layer}-${band.toLowerCase().replace(' ', '-')}.png`);
      }
    await ctx.close();
  }
  // Estimated (cold start), a 40-character answer, the end of layer 10, other sizes, reduced motion.
  const cases = [
    ['c1-reveal-estimated.png', phone, 3, null],
    ['c1-reveal-long-answer.png', phone, 6, 7.2, LONG],
    ['c1-reveal-layer-10.png', phone, 10, 1],
    ['c1-reveal-320x640.png', { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, hasTouch: true }, 6, 7.2],
    ['c1-reveal-390x440-keyboard.png', { viewport: { width: 390, height: 440 }, deviceScaleFactor: 2, hasTouch: true }, 6, 7.2],
    ['c1-reveal-1440x900.png', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 6, 7.2],
    ['c1-reveal-reduced-motion.png', { ...phone, reducedMotion: 'reduce' }, 6, 7.2],
  ];
  for (const [file, opts, layer, pct, answer] of cases) {
    const { ctx, p, shot } = await open(opts);
    if (answer)
      await p.route('**/api/answer', async (route) => {
        const response = await route.fetch();
        route.fulfill({ response, json: { ...(await response.json()), answer } });
      });
    await at(p, layer, pct);
    await strike(p, layer, false);
    await p.waitForTimeout(3900);
    await shot(file);
    await ctx.close();
  }
  // The contact sheet: a row per stratum, a column per band.
  const sheet = await browser.newPage({ viewport: { width: 1800, height: 400 } });
  const img = (f) => `data:image/png;base64,${fs.readFileSync(`${OUT}/c1/reveal/${f}`).toString('base64')}`;
  await sheet.setContent(`<body style="margin:0;background:#0e0c0a;display:grid;grid-template-columns:repeat(5,auto);gap:12px;padding:12px;width:max-content">${
    Array.from({ length: 10 }, (_, i) => Object.keys(SHARE).map((b) => `<img src="${img(`card-${i + 1}-${b}.png`)}">`).join('')).join('')
  }</body>`);
  await sheet.locator('body').screenshot({ path: `${C1_SHOTS}/c1-reveal-every-band-every-stratum.jpg`, type: 'jpeg', quality: 80 });
  await sheet.close();
}

// ---- Final C1 danger and cave-in (frames 05–09): each stage at every stratum, a resumed run at one
// pickaxe, a timeout on the last pickaxe, other sizes and reduced motion ----
// Wrong at every layer of #40 (not animals), and never used on the path (a reused answer costs nothing).
const MISSES = ['teapot', 'bicycle', 'granite'];
async function playDanger(browser) {
  fs.mkdirSync(`${OUT}/c1/danger`, { recursive: true });
  fs.mkdirSync(C1_SHOTS, { recursive: true });
  const names = Object.fromEntries(fs.readdirSync(C1_FRAMES).map((f) => [f.split('-')[0], f]));
  const open = async (opts) => {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
    const shot = async (file) => {
      await p.mouse.move(1, 1);
      await p.screenshot({ path: `${OUT}/c1/${file}` });
      if (!file.startsWith('danger/'))
        await p.screenshot({ path: `${C1_SHOTS}/${file.replace('.png', '.jpg')}`, type: 'jpeg', quality: 82 });
    };
    return { ctx, p, shot };
  };
  /** Freezes every animation `ms` into its run (CSS loops included), so a frame is repeatable. */
  const freeze = (p, ms) => p.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), ms);
  const thaw = (p) => p.evaluate(() => document.getAnimations().forEach((a) => a.playState === 'paused' && a.play()));
  /** Today's run cleared to layer-1 with `misses` pickaxes broken, then (re)loaded. */
  const at = async (p, layer, misses) => {
    await reset(p);
    for (const a of PATH.slice(0, layer - 1)) await answerViaApi(p, a);
    for (const a of MISSES.slice(0, misses)) await answerViaApi(p, a);
    await post(p, 'onboarded');
    await p.goto(`${BASE}/game.html`);
    await p.waitForTimeout(layer === 1 && misses === 0 ? 4200 : 2600);
  };
  const phone = VIEWPORTS.phone;

  // 05–09 on Iron, missed in play as in the reference: giraffe, hyena, then cheetah (the reference's
  // lion is already used on this path).
  {
    const { ctx, p, shot } = await open(phone);
    await at(p, 6, 0);
    await dig(p, 'giraffe');
    await p.waitForTimeout(5200);
    await freeze(p, 5067 + 300);
    await shot(names['05']);
    await thaw(p);
    await dig(p, 'hyena');
    await p.waitForTimeout(1800);
    await shot(names['06']);
    // 07: the lamp guttering (40–45% into its 2.6s loop), the dust over the sign.
    await p.waitForTimeout(3500);
    await p.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = a.animationName === 'gutter' ? 1170 : 700; }));
    await shot(names['07']);
    await thaw(p);
    const said = [];
    await p.exposeFunction('said', (t) => said.push(t));
    await p.evaluate(() => new MutationObserver(() => window.said(document.getElementById('announce').textContent)).observe(document.getElementById('announce'), { childList: true, characterData: true, subtree: true }));
    await dig(p, 'cheetah');
    const t0 = Date.now();
    // Every cave-in animation starts with it, so freezing them all at one moment shows that moment
    // (the end screen still comes on its own timer, after the three shots).
    for (const [key, ms] of [['08a', 1000], ['08b', 2300], ['08c', 3300]]) {
      await freeze(p, ms);
      const disabled = await p.evaluate(() => [document.getElementById('answer').disabled, document.getElementById('dig').disabled]);
      await shot(names[key]);
      console.log(`${key} shot by ${Date.now() - t0}ms, input/DIG disabled: ${disabled}`);
    }
    await thaw(p);
    await p.waitForSelector('#end:not([hidden])');
    console.log(`end screen at ${Date.now() - t0}ms; announced: ${JSON.stringify(said)}`);
    await p.waitForTimeout(2500);
    await shot(names['09']);
    await ctx.close();
  }
  // Each stage at every stratum, the rocks being that stratum's sprites; a sheet per stage. Frozen
  // with a rock in the air (the 3rd at 2 pickaxes, the 1st at 1); the cave-in 1.4s in.
  {
    const { ctx, p, shot } = await open({ ...phone, deviceScaleFactor: 1 });
    for (let layer = 1; layer <= 10; layer++) {
      await at(p, layer, 1);
      await freeze(p, 5067 + 300);
      await shot(`danger/2-${layer}.png`);
      // A resumed run at one pickaxe shows its stage at once.
      await at(p, layer, 2);
      const got = await p.evaluate(() => [document.body.dataset.danger, [...new Set([...document.querySelectorAll('#debris img')].map((i) => i.getAttribute('src')))]]);
      console.log(`layer ${layer} resumed at 1: stage ${got[0]}, ${got[1].join(' ')}`);
      await freeze(p, 400 + 300);
      await shot(`danger/1-${layer}.png`);
      await thaw(p);
      await dig(p, MISSES[2]);
      await p.waitForTimeout(1400);
      await shot(`danger/0-${layer}.png`);
      await p.waitForSelector('#end:not([hidden])');
    }
    await ctx.close();
  }
  // A timeout on the last pickaxe caves in the same way.
  {
    const { ctx, p, shot } = await open(phone);
    await at(p, 4, 2);
    await post(p, 'clock-at', { secs: 1.5 });
    await p.reload();
    await p.waitForFunction(() => document.body.dataset.danger === '0', null, { timeout: 8000 });
    await p.waitForTimeout(2300);
    await shot('c1-cave-in-timeout.png');
    await ctx.close();
  }
  // Other sizes and reduced motion: one pickaxe, then the cave-in's title.
  for (const [name, opts] of [
    ['320x640', { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, hasTouch: true }],
    ['390x440-keyboard', { viewport: { width: 390, height: 440 }, deviceScaleFactor: 2, hasTouch: true }],
    ['1440x900', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
    ['reduced-motion', { ...phone, reducedMotion: 'reduce' }],
  ]) {
    const { ctx, p, shot } = await open(opts);
    await at(p, 6, 2);
    await freeze(p, 400 + 300);
    await shot(`c1-danger-${name}-one-pickaxe.png`);
    await thaw(p);
    await dig(p, 'cheetah');
    await p.waitForTimeout(2400);
    await shot(`c1-danger-${name}-cave-in.png`);
    await ctx.close();
  }
  // The contact sheet: a row per stage (2, 1, cave-in), a column per stratum.
  const sheet = await browser.newPage({ viewport: { width: 2000, height: 400 } });
  const img = (f) => `data:image/png;base64,${fs.readFileSync(`${OUT}/c1/danger/${f}`).toString('base64')}`;
  await sheet.setContent(`<body style="margin:0;background:#0e0c0a;display:grid;grid-template-columns:repeat(10,195px);gap:8px;padding:8px;width:max-content">${
    [2, 1, 0].map((s) => Array.from({ length: 10 }, (_, i) => `<img style="width:195px" src="${img(`${s}-${i + 1}.png`)}">`).join('')).join('')
  }</body>`);
  await sheet.locator('body').screenshot({ path: `${C1_SHOTS}/c1-danger-every-stage-every-stratum.jpg`, type: 'jpeg', quality: 80 });
  await sheet.close();
}

const which = process.argv[2] ?? 'phone';
if (which === 'danger') {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await playDanger(browser);
  await browser.close();
  console.log(`captured danger → ${OUT}/c1 and ${C1_SHOTS}`);
  process.exit(0);
}
if (which === 'reveal') {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await playReveal(browser);
  await browser.close();
  console.log(`captured reveal → ${OUT}/c1 and ${C1_SHOTS}`);
  process.exit(0);
}
if (which === 'c1') {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await playC1(browser);
  await browser.close();
  console.log(`captured c1 → ${OUT}/c1 and ${C1_SHOTS}`);
  process.exit(0);
}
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
