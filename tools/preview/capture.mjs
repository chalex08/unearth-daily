// Plays Unearth #28 in the local preview and screenshots the states drawn in the Figma designs,
// so they can be compared side by side with docs/redesign/figma/frames/.
// Usage: npm run preview:local (in another terminal), then: node tools/preview/capture.mjs [phone|desktop|small|all]
// Output: docs/redesign/capture/<viewport>/<state>.png (git-ignored).
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PREVIEW_URL ?? 'http://127.0.0.1:5173';
const VIEWPORTS = {
  phone: { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true },
  desktop: { width: 1280, height: 800, deviceScaleFactor: 1 },
  small: { width: 320, height: 300, deviceScaleFactor: 2, hasTouch: true },
};
// The #28 run used for the designs: [layer, answer]. Wrong answers keep the layer.
const RUN = [
  [1, 'octopus'], [2, 'penguin'], [3, 'lion'], [4, 'hyena'], [4, 'hippo'], [5, 'zebra'],
  [6, 'giraffe'], [6, 'african buffalo'], [7, 'oribi'], [8, 'tsessebe'], [9, 'sable antelope'], [10, 'bontebok'],
];
const which = process.argv[2] ?? 'phone';
const targets = which === 'all' ? Object.keys(VIEWPORTS) : [which];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const name of targets) {
  const dir = `docs/redesign/capture/${name}`;
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: VIEWPORTS[name].width, height: VIEWPORTS[name].height }, ...VIEWPORTS[name] });
  const shot = async (page, state, opts = {}) => page.screenshot({ path: `${dir}/${state}.png`, ...opts });

  const feed = await ctx.newPage();
  await feed.setViewportSize({ width: VIEWPORTS[name].width, height: name === 'phone' ? 512 : VIEWPORTS[name].height });
  await feed.goto(`${BASE}/splash.html`); await feed.waitForTimeout(1500); await shot(feed, 'feed-card'); await feed.close();

  const p = await ctx.newPage();
  await p.request.post(`${BASE}/api/reset`);
  await p.goto(`${BASE}/game.html`);
  await p.waitForTimeout(250); await shot(p, 'opening-surface');
  await p.waitForTimeout(900); await shot(p, 'opening-descent');
  await p.waitForTimeout(1800); await shot(p, 'L01-hints');
  const ok = p.locator('#hints-ok'); if (await ok.isVisible().catch(() => false)) await ok.click();

  for (const [layer, answer] of RUN) {
    const L = String(layer).padStart(2, '0');
    await p.waitForTimeout(300); await shot(p, `L${L}-clue`);
    await p.fill('#answer', answer);
    if (layer === 1) await shot(p, 'L01-typing');
    const res = p.waitForResponse((r) => r.url().includes('/api/answer'));
    await p.click('#dig');
    const r = await (await res).json();
    const tag = `L${L}-${answer.replace(/\s+/g, '-')}`;
    await p.waitForTimeout(110); await shot(p, `${tag}-${r.outcome === 'invalid' ? 'wrong' : 'strike'}-impact`);
    if (r.outcome === 'invalid') { await p.waitForTimeout(500); await shot(p, `${tag}-wrong-settled`); continue; }
    const big = ['Vein', 'Mother Lode'].includes(r.band);
    await p.waitForTimeout(big ? 850 : 650); await shot(p, `${tag}-reveal-${r.band.replace(' ', '-')}`);
    if (r.ended) { await p.waitForTimeout(1200); await shot(p, `${tag}-reveal-hold`); break; }
    await p.waitForTimeout(big ? 2600 : 2200);
  }
  await p.waitForTimeout(5000); await shot(p, 'end-top');
  await shot(p, 'end-full', { fullPage: true });
  await ctx.close();
  console.log(`captured ${name} → ${dir}`);
}
await browser.close();
