// Audits the built client (dist/client, run `npm run build` first) against the redesign's quality bars:
// console errors, text contrast, focus rings, reduced motion, typing during reveals, load weight and
// time on a throttled phone, and frame rate under a 4× CPU throttle.
// Usage: npm run preview:local (another terminal, serves /api), npm run build, then
//   node tools/preview/audit.mjs [errors|contrast|focus|motion|load|fps|all]
// Software GL (swiftshader) stands in for a GPU here, so frame rates are pessimistic.
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { PNG } from 'pngjs';

const API = process.env.PREVIEW_URL ?? 'http://127.0.0.1:5173';
const DIST = 'dist/client';
const PORT = 5199;
const BASE = `http://127.0.0.1:${PORT}`;
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.json': 'application/json',
};

// The built client, gzipped like the host would; /api goes to the local preview's mock.
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const up = http.request(
      API + req.url,
      {
        method: req.method,
        headers: {
          'content-type': req.headers['content-type'] ?? 'application/json',
        },
      },
      (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      }
    );
    return req.pipe(up);
  }
  const file = path.join(
    DIST,
    decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')
  );
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end();
  }
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  const body = fs.readFileSync(file);
  const squash = /\.(html|js|css|svg|wav)$/.test(file);
  res.writeHead(200, {
    'content-type': type,
    ...(squash ? { 'content-encoding': 'gzip' } : {}),
  });
  res.end(squash ? zlib.gzipSync(body) : body);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
};
const DESKTOP = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
};
const browser = await chromium.launch({
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
  ],
});
const reset = (p) => p.request.post(`${API}/api/reset`);
// Each layer's clock starts with /api/next (Keep digging); the API refuses an answer before it.
const apiAnswer = async (p, a) => {
  await p.request.post(`${API}/api/next`);
  return p.request.post(`${API}/api/answer`, { data: { answer: a } });
};
const SAFE = [
  'octopus',
  'penguin',
  'lion',
  'hippo',
  'zebra',
  'african buffalo',
  'oribi',
  'tsessebe',
  'sable antelope',
  'bontebok',
];
/** A page at the given layer, How to play skipped (unless `hints`), once the opening drop has landed. */
async function openAt(ctx, layer, { hints = false } = {}) {
  const p = await ctx.newPage();
  await reset(p);
  for (const a of SAFE.slice(0, layer - 1)) await apiAnswer(p, a);
  // Past layer 1 the page opens with that layer's clock running; layer 1's starts after the opening.
  if (layer > 1) await p.request.post(`${API}/api/next`);
  if (!hints) await p.request.post(`${API}/api/onboarded`);
  await p.goto(`${BASE}/game.html`);
  await p.waitForTimeout(3500);
  return p;
}
/** Answers; after a correct one presses Keep digging (unless `keep` is false, to stay on the reveal). */
const dig = async (p, answer, { keep = true } = {}) => {
  await p.fill('#answer', answer);
  const res = p.waitForResponse((r) => r.url().includes('/api/answer'));
  await p.click('#dig');
  const r = await (await res).json();
  if (keep && r.outcome === 'valid') {
    await p
      .waitForSelector('#keep:not([hidden])', { timeout: 8000 })
      .catch(() => {});
    await p.click('#keep').catch(() => {});
    await p.waitForTimeout(900);
  }
  return r;
};
const say = (...a) => console.log(...a);
const section = (t) => say(`\n== ${t} ==`);

/** Every console error, warning and failed request while a full phone and desktop run plays. */
async function errors() {
  section('Console errors');
  for (const [name, opts] of [
    ['phone', PHONE],
    ['desktop', DESKTOP],
  ]) {
    const ctx = await browser.newContext(opts);
    const log = [];
    const watch = (p) => {
      p.on(
        'console',
        (m) =>
          ['error', 'warning'].includes(m.type()) &&
          log.push(`${m.type()}: ${m.text()}`)
      );
      p.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
      p.on('requestfailed', (r) => log.push(`requestfailed: ${r.url()}`));
      p.on(
        'response',
        (r) => r.status() >= 400 && log.push(`HTTP ${r.status()}: ${r.url()}`)
      );
    };
    const feed = await ctx.newPage();
    watch(feed);
    await feed.goto(`${BASE}/splash.html`);
    await feed.waitForTimeout(1500);
    const p = await ctx.newPage();
    watch(p);
    await reset(p);
    await p.goto(`${BASE}/game.html`);
    await p.waitForTimeout(3000);
    await p.click('#how-start').catch(() => {});
    for (const a of [
      'octopus',
      'hyena',
      'penguin',
      'unchecked',
      'lion',
      'wolf',
      'hyena',
      'hippo',
    ]) {
      await dig(p, a);
      await p.waitForTimeout(3300);
    }
    for (const a of [
      'zebra',
      'african buffalo',
      'oribi',
      'tsessebe',
      'sable antelope',
      'bontebok',
    ]) {
      await apiAnswer(p, a);
    }
    await p.reload();
    await p.waitForTimeout(5000);
    say(
      `${name}: ${log.length ? '\n  ' + [...new Set(log)].join('\n  ') : 'no console errors, warnings or failed requests'}`
    );
    await ctx.close();
  }
}

/** Worst-case contrast of every text run against what is really behind it (text hidden, pixels sampled). */
async function contrast() {
  section('Text contrast (WCAG: 4.5:1, or 3:1 for large text)');
  const states = [
    ['phone How to play', PHONE, 1, { hints: true }],
    ['phone L5 clue', PHONE, 5, {}],
    ['phone L10 clue', PHONE, 10, {}],
    ['desktop L3 clue', DESKTOP, 3, {}],
  ];
  const lum = ([r, g, b]) =>
    [r, g, b]
      .map((v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  let worst = [];
  const check = async (label, p, scale) => {
    await p.mouse.move(1, 1); // no hover state in the sample
    const runs = await p.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const rgb = (css) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2], d[3] / 255];
      };
      const out = [];
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT
      );
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        const cs = getComputedStyle(el);
        if (
          cs.visibility === 'hidden' ||
          cs.display === 'none' ||
          +cs.opacity === 0 ||
          el.closest('[hidden]')
        )
          continue;
        let o = 1;
        for (let e = el; e; e = e.parentElement)
          o *= +getComputedStyle(e).opacity;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight)
          continue;
        // Only text a player can see: not clipped away (screen-reader only) and not under another layer.
        let clipped = false;
        for (let e = el; e; e = e.parentElement) {
          const c = getComputedStyle(e);
          if (
            (c.clip !== 'auto' && c.position === 'absolute') ||
            c.clipPath !== 'none' ||
            e.getBoundingClientRect().width <= 2
          )
            clipped = true;
        }
        const hit = document.elementFromPoint(
          Math.min(Math.max(r.x + r.width / 2, 0), innerWidth - 1),
          Math.min(Math.max(r.y + r.height / 2, 0), innerHeight - 1)
        );
        // A disabled control is exempt from the contrast rule (WCAG 1.4.3).
        if (
          clipped ||
          !hit ||
          !(el.contains(hit) || hit.contains(el)) ||
          el.closest('button:disabled, input:disabled')
        )
          continue;
        const [cr, cg, cb, ca] = rgb(cs.color);
        const size = parseFloat(cs.fontSize),
          bold = +cs.fontWeight >= 700;
        out.push({
          text: n.textContent.trim().slice(0, 28),
          x: r.x,
          y: r.y,
          w: r.width,
          h: r.height,
          color: [cr, cg, cb],
          alpha: ca * o,
          large: size >= 24 || (size >= 18.66 && bold),
          size,
        });
      }
      return out;
    });
    const hide = await p.addStyleTag({
      content:
        '*{color:transparent!important;text-shadow:none!important;-webkit-text-fill-color:transparent!important;caret-color:transparent!important}input::placeholder{color:transparent!important}',
    });
    const shot = PNG.sync.read(await p.screenshot());
    await hide.evaluate((e) => e.remove());
    for (const r of runs) {
      const lows = [];
      for (
        let y = Math.max(0, Math.floor(r.y * scale));
        y < Math.min(shot.height, Math.ceil((r.y + r.h) * scale));
        y += 2
      )
        for (
          let x = Math.max(0, Math.floor(r.x * scale));
          x < Math.min(shot.width, Math.ceil((r.x + r.w) * scale));
          x += 2
        ) {
          const i = (y * shot.width + x) * 4;
          const bg = [shot.data[i], shot.data[i + 1], shot.data[i + 2]];
          const fg = r.color.map((c, k) => c * r.alpha + bg[k] * (1 - r.alpha));
          lows.push(ratio(fg, bg));
        }
      if (!lows.length) continue;
      lows.sort((a, b) => a - b);
      const c = lows[Math.floor(lows.length * 0.05)]; // 5th percentile: ignores a few stray pixels
      const need = r.large ? 3 : 4.5;
      worst.push({ label, text: r.text, c, need, size: r.size });
    }
  };
  for (const [label, opts, layer, o] of states) {
    const ctx = await browser.newContext(opts);
    const p = await openAt(ctx, layer, o);
    await check(label, p, opts.deviceScaleFactor);
    await ctx.close();
  }
  // Reveal, feedback and end screens.
  const ctx = await browser.newContext(PHONE);
  let p = await openAt(ctx, 6, {});
  await dig(p, 'african buffalo', { keep: false });
  await p
    .waitForFunction(
      () => (() => { const r = document.getElementById('reveal'); return !r.hidden && r.getAnimations({ subtree: true }).length === 0; })(),
      null,
      { timeout: 5000 }
    )
    .catch(() => {}); // shown, and done fading in
  // The answer is engraved letter by letter (a fade each): wait for the last one.
  await p
    .waitForFunction(
      () => [...document.querySelectorAll('#clue span')].every((e) => e.getAnimations().length === 0),
      null,
      { timeout: 5000 }
    )
    .catch(() => {});
  await check('phone reveal (Pocket)', p, 2);
  await p.close();
  p = await openAt(ctx, 4, {});
  await dig(p, 'hyena');
  await p.waitForTimeout(900);
  await check('phone wrong answer', p, 2);
  await p.close();
  p = await ctx.newPage();
  await reset(p);
  for (const a of SAFE) await apiAnswer(p, a);
  await p.request.post(`${API}/api/onboarded`);
  await p.goto(`${BASE}/game.html`);
  await p.waitForTimeout(6000);
  await check('phone end screen', p, 2);
  await p.evaluate(() => document.getElementById('end')?.scrollTo(0, 1100));
  await p.waitForTimeout(300);
  await check('phone end screen (scrolled)', p, 2);
  await ctx.close();
  const feedCtx = await browser.newContext({
    ...PHONE,
    viewport: { width: 390, height: 512 },
  });
  const feed = await feedCtx.newPage();
  await feed.goto(`${BASE}/splash.html`);
  await feed.waitForTimeout(1500);
  await check('feed card', feed, 2);
  await feedCtx.close();
  const fails = worst.filter((w) => w.c < w.need);
  say(
    `${worst.length} text runs checked in ${new Set(worst.map((w) => w.label)).size} states; lowest ratio ${Math.min(...worst.map((w) => w.c)).toFixed(2)}:1`
  );
  say(
    fails.length
      ? `Below the bar:\n  ${fails
          .sort((a, b) => a.c - b.c)
          .map(
            (w) =>
              `${w.c.toFixed(2)}:1 (needs ${w.need}) "${w.text}" ${w.size}px, ${w.label}`
          )
          .join('\n  ')}`
      : 'Every text run passes.'
  );
}

/** Tab through each screen: every stop needs a visible ring (outline or box-shadow). */
async function focus() {
  section('Focus rings');
  const ctx = await browser.newContext(DESKTOP);
  const stops = [];
  const walk = async (label, p, max = 12) => {
    await p.mouse.move(1, 1);
    await p.evaluate(() => document.activeElement?.blur());
    const seen = new Set();
    for (let i = 0; i < max; i++) {
      await p.keyboard.press('Tab');
      const s = await p.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const cs = getComputedStyle(e);
        const ring =
          (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) ||
          (cs.boxShadow !== 'none' && /\d/.test(cs.boxShadow));
        return {
          id: e.id || e.className || e.tagName,
          ring,
          outline: `${cs.outlineWidth} ${cs.outlineStyle}`,
          shadow: cs.boxShadow.slice(0, 60),
          vis: e.matches(':focus-visible'),
        };
      });
      if (!s || seen.has(s.id)) break;
      seen.add(s.id);
      stops.push({ label, ...s });
    }
  };
  let p = await openAt(ctx, 1, { hints: true });
  await walk('How to play', p);
  await p.close();
  p = await openAt(ctx, 3, {});
  await p.fill('#answer', 'x');
  await dig(p, 'bogus');
  await p.waitForTimeout(800);
  await walk('L3 play', p);
  await p.close();
  p = await ctx.newPage();
  await reset(p);
  for (const a of SAFE) await apiAnswer(p, a);
  await p.request.post(`${API}/api/onboarded`);
  await p.goto(`${BASE}/game.html`);
  await p.waitForTimeout(6000);
  await walk('end screen', p, 14);
  await p.close();
  p = await ctx.newPage();
  await p.goto(`${BASE}/splash.html`);
  await p.waitForTimeout(1500);
  await walk('feed card', p);
  await p.close();
  const bad = stops.filter((s) => !s.ring);
  say(
    `${stops.length} tab stops on 4 screens; ${stops.length - bad.length} show a ring.`
  );
  if (bad.length)
    say(
      `No visible ring:\n  ${bad.map((s) => `${s.label}: #${s.id} (outline ${s.outline}, shadow ${s.shadow})`).join('\n  ')}`
    );
  for (const s of stops.slice(0, 3))
    say(`  e.g. ${s.label} #${s.id}: outline ${s.outline}, shadow ${s.shadow}`);
  await ctx.close();
}

/** Reduced motion on every sequence, and typing while any reveal plays. */
async function motion() {
  section('Reduced motion and typing');
  const props = new Set([
    'transform',
    'translate',
    'scale',
    'rotate',
    'offset-path',
  ]);
  for (const [label, rm] of [
    ['reduced motion', 'reduce'],
    ['normal motion', 'no-preference'],
  ]) {
    const ctx = await browser.newContext({ ...PHONE, reducedMotion: rm });
    const p = await openAt(ctx, 4, {});
    const moving = new Set();
    let typed = true,
      focusKept = true;
    let keepFocused = true;
    const sampleMoving = async () => {
      const sample = await p.evaluate(() =>
        document
          .getAnimations()
          // Under reduced motion the global rule makes every transition 0.01ms: a step, not an animation.
          .filter((an) => (an.effect?.getTiming?.().duration ?? 0) >= 50)
          .flatMap((an) =>
            (an.effect?.getKeyframes?.() ?? [])
              .flatMap((k) => Object.keys(k))
              .filter(
                (k) =>
                  !['offset', 'easing', 'composite', 'computedOffset'].includes(k)
              )
          )
      );
      sample.forEach((k) => props.has(k) && moving.add(k));
    };
    for (const a of ['hyena', 'hippo']) {
      await p.fill('#answer', a);
      const res = p.waitForResponse((r) => r.url().includes('/api/answer'));
      await p.click('#dig');
      await res;
      const valid = a === 'hippo';
      for (let t = 0; t < 14; t++) {
        await sampleMoving();
        if (!valid) {
          // After a wrong answer the form stays: typing is never blocked while the word flies.
          await p.keyboard.type('x');
          if (!(await p.inputValue('#answer')).includes('x')) typed = false;
          if (!(await p.evaluate(() => document.activeElement?.id === 'answer')))
            focusKept = false;
          await p.fill('#answer', '');
        }
        await p.waitForTimeout(200);
      }
      if (valid) {
        // A strike waits for Keep digging, which takes the form's place and focus.
        keepFocused = await p.evaluate(
          () =>
            !document.getElementById('keep').hidden &&
            document.activeElement?.id === 'keep'
        );
        await p.click('#keep');
        for (let t = 0; t < 8; t++) {
          await sampleMoving();
          await p.waitForTimeout(200);
        }
      }
      await p.waitForTimeout(1500);
    }
    say(
      `${label}: moving properties seen ${moving.size ? [...moving].join(', ') : 'none'}; typing after a wrong answer ${typed ? 'always worked' : 'was BLOCKED'} and kept focus ${focusKept ? 'throughout' : 'NOT throughout'}; Keep digging ${keepFocused ? 'took focus' : 'did NOT take focus'}`
    );
    await ctx.close();
  }
}

/** First load on a throttled phone: bytes by kind, requests, time until the clue plate shows. */
async function load() {
  section('First load (phone, Slow 4G: 1.6 Mbps down, 150ms RTT, 4× CPU)');
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  await reset(p);
  await p.request.post(`${API}/api/onboarded`);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const sizes = {};
  let n = 0;
  cdp.on('Network.loadingFinished', (e) => {
    sizes[e.requestId] = e.encodedDataLength;
  });
  const kinds = {};
  cdp.on('Network.responseReceived', (e) => {
    kinds[e.requestId] = [e.type, e.response.url];
    n++;
  });
  const t0 = Date.now();
  await p.goto(`${BASE}/game.html`, { waitUntil: 'commit' });
  await p.waitForSelector('#plate:not([hidden])', {
    state: 'visible',
    timeout: 60000,
  });
  const tPlate = Date.now() - t0;
  await p.waitForSelector('#answer:not([disabled])', { timeout: 60000 });
  const tType = Date.now() - t0;
  await p.waitForTimeout(2500);
  const nav = await p.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return {
      dcl: n.domContentLoadedEventEnd,
      load: n.loadEventEnd,
      fcp: fcp?.startTime,
    };
  });
  say(
    `first paint ${(nav.fcp / 1000).toFixed(1)}s, DOM ready ${(nav.dcl / 1000).toFixed(1)}s, load event ${(nav.load / 1000).toFixed(1)}s`
  );
  const byKind = {};
  let total = 0;
  for (const [id, bytes] of Object.entries(sizes)) {
    const k = kinds[id]?.[0] ?? '?';
    byKind[k] = (byKind[k] ?? 0) + bytes;
    total += bytes;
  }
  say(
    `clue plate visible after ${(tPlate / 1000).toFixed(1)}s, input ready after ${(tType / 1000).toFixed(1)}s`
  );
  say(
    `${n} requests, ${(total / 1024).toFixed(0)} KB over the wire: ${Object.entries(
      byKind
    )
      .map(([k, v]) => `${k} ${(v / 1024).toFixed(0)} KB`)
      .join(', ')}`
  );
  const art = Object.entries(sizes)
    .filter(([id]) =>
      /\/world\/|\/fossils\/|\/icons\//.test(kinds[id]?.[1] ?? '')
    )
    .reduce((s, [, v]) => s + v, 0);
  say(
    `of which art (world, fossil and icon SVGs): ${(art / 1024).toFixed(0)} KB`
  );
  await ctx.close();
}

/** Frames per second through a reveal, a descent and a wrong answer, at 1× and 4× CPU. */
async function fps() {
  section(
    'Frame rate through a strike and a descent (software GL: read the main-thread share, not the fps)'
  );
  for (const rate of [1, 4]) {
    const ctx = await browser.newContext(PHONE);
    const p = await openAt(ctx, 4, {});
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await p.evaluate(() => {
      window.__f = [];
      let last = performance.now();
      const tick = (t) => {
        window.__f.push(t - last);
        last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await cdp.send('Performance.enable');
    const metrics = async () =>
      Object.fromEntries(
        (await cdp.send('Performance.getMetrics')).metrics.map((m) => [
          m.name,
          m.value,
        ])
      );
    const m0 = await metrics();
    const w0 = Date.now();
    await dig(p, 'hyena');
    await p.waitForTimeout(1200);
    await dig(p, 'hippo');
    await p.waitForTimeout(3800);
    const m1 = await metrics();
    const wall = (Date.now() - w0) / 1000;
    const busy = (k) => ((m1[k] - m0[k]) / wall) * 100;
    const f = await p.evaluate(() => window.__f.slice(2));
    const sorted = [...f].sort((a, b) => a - b);
    const mean = f.reduce((a, b) => a + b, 0) / f.length;
    say(
      `${rate}× CPU: ${(1000 / mean).toFixed(0)} fps average over ${f.length} frames, p95 frame ${sorted[Math.floor(sorted.length * 0.95)].toFixed(0)}ms, worst ${sorted.at(-1).toFixed(0)}ms, ${f.filter((x) => x > 100).length} frames over 100ms; main thread busy ${busy('TaskDuration').toFixed(0)}% of the time (script ${busy('ScriptDuration').toFixed(0)}%, layout+style ${(busy('LayoutDuration') + busy('RecalcStyleDuration')).toFixed(0)}%)`
    );
    await ctx.close();
  }
}

const which = process.argv[2] ?? 'all';
const jobs = { errors, contrast, focus, motion, load, fps };
try {
  for (const [name, fn] of Object.entries(jobs))
    if (which === 'all' || which === name) await fn();
} finally {
  await browser.close();
  server.close();
}
