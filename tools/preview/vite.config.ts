// Local preview of the game client outside Reddit: `npm run preview:local`, then open
// http://127.0.0.1:5173/game.html (feed card: /splash.html; component kit: /gallery.html;
// POST /api/reset to restart the run).
// Not part of the Devvit build.
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { mock } from './mock';

const root = path.resolve(import.meta.dirname, '../..');
const gallery = path.join(root, 'tools/preview').replaceAll(path.sep, '/');
const icons = path.join(root, 'docs/redesign/figma/assets/icons').replaceAll(path.sep, '/');
export default defineConfig({
  root: path.join(root, 'src/client'),
  publicDir: path.join(root, 'public'),
  resolve: { alias: { '@devvit/web/client': path.join(root, 'tools/preview/devvit-client.ts') } },
  server: { port: 5173, host: '127.0.0.1', fs: { allow: [root] } },
  plugins: [
    { name: 'unearth-preview-api', configureServer: (s) => void s.middlewares.use(mock) },
    {
      // The component gallery lives in tools/preview, outside src/client, so the Devvit build never sees it.
      name: 'unearth-kit-gallery',
      configureServer: (s) =>
        void s.middlewares.use(async (req, res, next) => {
          if (req.url === '/kit-gallery.css') req.url = `/@fs/${gallery}/kit-gallery.css`;
          // The gallery's mineral tiles are the Figma exports themselves, label and all.
          if (req.url?.startsWith('/figma-icons/')) req.url = `/@fs/${icons}/${req.url.slice(13)}`;
          if (req.url !== '/gallery.html') return next();
          const html = fs.readFileSync(path.join(gallery, 'gallery.html'), 'utf8');
          res.setHeader('Content-Type', 'text/html');
          res.end(await s.transformIndexHtml('/gallery.html', html));
        }),
    },
  ],
});
