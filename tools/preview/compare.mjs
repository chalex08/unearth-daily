// Sets each captured state beside its Figma frame with a pixel diff: design | capture | diff.
// Usage: node tools/preview/capture.mjs all, then: node tools/preview/compare.mjs
// Output: docs/redesign/capture/compare/<set>/<frame>.png (git-ignored), and a mismatch % per frame.
import fs from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const CAP = 'docs/redesign/capture';
const PAIRS = [
  ['phone', 'docs/redesign/figma/frames/phone'],
  ['desktop', 'docs/redesign/figma/frames/desktop'],
  ['gallery', 'docs/redesign/figma/boards'],
  ['c1', 'docs/redesign/final-c1/frames'],
];
const GAP = 16;

/** Copies the top-left w×h of a PNG (frames and captures can differ by a few px). */
const crop = (src, w, h) => {
  const out = new PNG({ width: w, height: h });
  PNG.bitblt(src, out, 0, 0, w, h, 0, 0);
  return out;
};

for (const [set, designDir] of PAIRS) {
  const capDir = `${CAP}/${set}`;
  if (!fs.existsSync(capDir)) continue;
  const outDir = `${CAP}/compare/${set}`;
  fs.mkdirSync(outDir, { recursive: true });
  for (const file of fs.readdirSync(capDir).filter((f) => f.endsWith('.png')).sort()) {
    if (!fs.existsSync(`${designDir}/${file}`)) { console.log(`${set}/${file}: no design frame`); continue; }
    const design = PNG.sync.read(fs.readFileSync(`${designDir}/${file}`));
    const capture = PNG.sync.read(fs.readFileSync(`${capDir}/${file}`));
    const w = Math.min(design.width, capture.width);
    const h = Math.min(design.height, capture.height);
    const a = crop(design, w, h);
    const b = crop(capture, w, h);
    const diff = new PNG({ width: w, height: h });
    const bad = pixelmatch(a.data, b.data, diff.data, w, h, { threshold: 0.1 });
    const sheet = new PNG({ width: w * 3 + GAP * 2, height: h });
    sheet.data.fill(255);
    [a, b, diff].forEach((img, i) => PNG.bitblt(img, sheet, 0, 0, w, h, i * (w + GAP), 0));
    fs.writeFileSync(`${outDir}/${file}`, PNG.sync.write(sheet));
    const size = design.width === capture.width && design.height === capture.height ? '' : ` (design ${design.width}×${design.height}, capture ${capture.width}×${capture.height})`;
    console.log(`${set}/${file}: ${((bad * 100) / (w * h)).toFixed(1)}% differs${size}`);
  }
}
