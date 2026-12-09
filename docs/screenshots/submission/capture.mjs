// Devpost submission screenshots. Run from the repo root with `npm run preview:local` up:
//   node docs/screenshots/submission/capture.mjs [name ...]   (no names: all; `gallery` only rebuilds the gallery)
// Reuses the hooks of tools/preview/capture.mjs and mock.ts; changes no game code.
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PREVIEW_URL ?? 'http://127.0.0.1:5173';
const OUT = 'docs/screenshots/submission';
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true };
// An inline post in the desktop feed is about 700 px wide and 512 tall.
const FEED_DESK = { viewport: { width: 720, height: 512 }, deviceScaleFactor: 2 };
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PATH = ['octopus', 'penguin', 'lion', 'hippopotamus', 'zebra', 'african buffalo', 'oribi', 'tsessebe', 'sable antelope', 'bontebok'];
const MISSES = ['teapot', 'bicycle', 'granite'];

export const CAPTIONS = {
  '01-feed': ['The daily dig', 'The feed card shows today’s first clue and a Play button'],
  '02-play-start': ['Layer one', 'The first clue hangs on the sign; three pickaxes, full fuse'],
  '03-typing': ['Thirty seconds', 'Type an answer while the fuse burns down'],
  '04-reveal-common': ['A strike', 'Correct: the gauge settles and the find is logged'],
  '05-reveal-rare': ['Mother Lode', 'A rare answer: the gauge swings to Mother Lode'],
  '06-wrong': ['Not quite', 'A wrong answer breaks a pickaxe and explains why'],
  '07-danger-2': ['Two pickaxes left', 'Small rocks and haze start falling from the roof'],
  '08-danger-1': ['One pickaxe left', 'Bigger rocks fall and the lamp gutters low'],
  '09-clock-low': ['Under ten seconds', 'The clock turns red as the fuse runs out'],
  '10-cave-in': ['Cave-in', 'Lose the last pickaxe and the shaft caves in'],
  '11-end': ['The shift log', 'The end screen logs every layer, find and total'],
  '12-end-community': ['After the dig', 'See where others stopped, share your result, join the comments'],
  '13-deep': ['Uranium', 'Layer ten glows deep in the shaft'],
  '14-desktop': ['On desktop', 'On desktop the shaft stays a tall column, centred'],
  '15-feed-desktop': ['In the feed', 'The same feed card in the desktop Reddit feed'],
};

const post = (p, path, data = {}) => p.request.post(`${BASE}/api/${path}`, { data });
const answerViaApi = async (p, answer) => { await post(p, 'next'); return post(p, 'answer', { answer }); };
const freeze = (p, ms) => p.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), ms);
/** Freezes only the danger layer: every rock and speck `f` into its own drop, the lamp mid-gutter. */
const midFall = (p, f) => p.evaluate((f) => document.getAnimations().forEach((a) => {
  const el = a.effect?.target; if (!el?.closest?.('#danger')) return;
  const t = a.effect.getTiming(); a.pause();
  a.currentTime = a.animationName === 'gutter' ? 0.45 * t.duration : t.delay + f * t.duration;
}), f);
const settle = (p) => p.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
});
const dig = async (p, answer) => {
  await p.fill('#answer', answer);
  const res = p.waitForResponse((r) => r.url().includes('/api/answer'));
  await p.press('#answer', 'Enter');
  return (await res).json();
};
/** Run cleared to layer-1 with `misses` pickaxes broken, onboarded, then loaded. */
const at = async (p, layer, misses = 0, pct) => {
  await post(p, 'reset');
  for (const a of PATH.slice(0, layer - 1)) await answerViaApi(p, a);
  for (const a of MISSES.slice(0, misses)) await answerViaApi(p, a);
  await post(p, 'onboarded');
  if (pct !== undefined) await post(p, 'share-at', { layer, canonical: PATH[layer - 1], pct });
  await p.goto(`${BASE}/game.html`);
  await p.waitForTimeout(layer === 1 && misses === 0 ? 4200 : 2800);
};
const holdRoute = async (p, path) => {
  let open = false; const held = [];
  await p.route(`**/api/${path}`, (route) => (open ? route.fallback() : void held.push(route)));
  return async () => { open = true; for (const r of held) await r.fallback(); };
};

const SHOTS = {
  async feed(p) { await p.goto(`${BASE}/splash.html`); await p.waitForTimeout(1800); },
  async 'feed-desktop'(p) { await p.goto(`${BASE}/splash.html`); await p.waitForTimeout(1800); },
  async 'play-start'(p) {
    await post(p, 'reset'); await post(p, 'onboarded');
    await holdRoute(p, 'clock'); // the fuse stays full
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(4500);
  },
  async typing(p) {
    await at(p, 1);
    await p.waitForTimeout(6000);
    await p.fill('#answer', 'octop'); await p.focus('#answer'); await p.waitForTimeout(300);
  },
  async 'reveal-common'(p) { await at(p, 4, 0, 14); await dig(p, PATH[3]); await p.waitForTimeout(3900); },
  async 'reveal-rare'(p) { await at(p, 7, 0, 1); await dig(p, PATH[6]); await p.waitForTimeout(3900); },
  async wrong(p) { await at(p, 6); await dig(p, 'giraffe'); await p.waitForTimeout(800); },
  async 'danger-2'(p) { await at(p, 6, 1); await p.waitForTimeout(2600); await midFall(p, 0.08); },
  async 'danger-1'(p) {
    await at(p, 6, 2); await p.waitForTimeout(3000);
    await midFall(p, 0.1);
  },
  async 'clock-low'(p) {
    await at(p, 6); await post(p, 'clock-at', { secs: 9.5 }); await p.reload(); await p.waitForTimeout(2600);
    await p.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
  },
  async 'cave-in'(p) { await at(p, 6, 2); await dig(p, 'cheetah'); await freeze(p, 2300); },
  async end(p) {
    await post(p, 'reset');
    for (const [i, a] of PATH.slice(0, 9).entries()) { if (i === 3) await answerViaApi(p, 'hyena'); await answerViaApi(p, a); }
    await post(p, 'onboarded');
    await p.goto(`${BASE}/game.html`); await p.waitForTimeout(2800);
    await dig(p, PATH[9]); await p.waitForTimeout(4000);
    if (await p.locator('#keep').isVisible().catch(() => false)) await p.click('#keep'); else await p.press('#answer', 'Enter');
    await p.waitForSelector('#end:not([hidden])', { timeout: 15000 }); await p.waitForTimeout(4000);
  },
  async 'end-community'(p) {
    await SHOTS.end(p);
    await p.evaluate(() => { const end = document.getElementById('end'); end.scrollTo(0, end.scrollTop + document.getElementById('share-label').getBoundingClientRect().top - 40); });
    await p.waitForTimeout(500);
  },
  async deep(p) { await at(p, 10); await p.waitForTimeout(2500); },
  async desktop(p) { await at(p, 6); await p.fill('#answer', 'giraffe'); await p.focus('#answer'); await p.waitForTimeout(300); },
};
const ORDER = ['feed', 'play-start', 'typing', 'reveal-common', 'reveal-rare', 'wrong', 'danger-2', 'danger-1', 'clock-low', 'cave-in', 'end', 'end-community', 'deep', 'desktop', 'feed-desktop'];

const want = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
fs.mkdirSync(`${OUT}/gallery`, { recursive: true });
if (!want.includes('gallery')) {
  for (const [i, name] of ORDER.entries()) {
    if (want.length && !want.includes(name)) continue;
    const ctx = await browser.newContext(name === 'feed-desktop' ? FEED_DESK : name === 'desktop' ? DESK : PHONE);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await SHOTS[name](p);
    await settle(p);
    await p.mouse.move(1, 1);
    const file = `${OUT}/${String(i + 1).padStart(2, '0')}-${name}.png`;
    await p.screenshot({ path: file });
    console.log(file, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok');
    await ctx.close();
  }
}

// 3:2 gallery: 1500×1000, #0e0c0a, the shot at full height (desktop: fitted right), caption left.
const font = (f) => `data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/${f}`).toString('base64')}`;
const css = `@font-face{font-family:IS;font-style:italic;src:url(${font('instrument-serif/files/instrument-serif-latin-400-italic.woff2')})}
@font-face{font-family:SG;font-weight:400;src:url(${font('schibsted-grotesk/files/schibsted-grotesk-latin-400-normal.woff2')})}
@font-face{font-family:SG;font-weight:700;src:url(${font('schibsted-grotesk/files/schibsted-grotesk-latin-700-normal.woff2')})}
*{margin:0;box-sizing:border-box}body{width:1500px;height:1000px;background:#0e0c0a;position:relative;overflow:hidden;color:#efe4d0}
.cap{position:absolute;left:64px;top:0;bottom:0;width:380px;display:flex;flex-direction:column;justify-content:center;gap:20px}
.num{font:700 15px/1 SG;letter-spacing:.18em;color:#c9a96a;text-transform:uppercase}
h1{font:italic 400 64px/1.02 IS;letter-spacing:-.01em}p{font:400 24px/1.4 SG;color:#c8bba6;max-width:22ch}
img{position:absolute;top:0;height:1000px;left:50%;transform:translateX(-50%);box-shadow:0 0 0 1px #2a231e}
img.wide{height:auto;width:960px;top:50%;left:auto;right:56px;transform:translateY(-50%);border-radius:6px}`;
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
for (const [i, name] of ORDER.entries()) {
  const key = `${String(i + 1).padStart(2, '0')}-${name}`;
  const raw = `${OUT}/${key}.png`;
  if (!fs.existsSync(raw)) continue;
  const [h, line] = CAPTIONS[key];
  await page.setContent(`<style>${css}</style><div class="cap"><span class="num">Unearth · ${String(i + 1).padStart(2, '0')}</span><h1>${h}</h1><p>${line}</p></div><img class="${name.includes('desktop') ? 'wide' : ''}" src="data:image/png;base64,${fs.readFileSync(raw).toString('base64')}">`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}/gallery/${key}.png` });
}
await browser.close();
