// Local preview of the game client outside Reddit: `npm run preview:local`, then open
// http://127.0.0.1:5173/game.html (feed card: /splash.html; POST /api/reset to restart the run).
// Not part of the Devvit build.
import { defineConfig } from 'vite';
import path from 'node:path';
import { mock } from './mock';

const root = path.resolve(import.meta.dirname, '../..');
export default defineConfig({
  root: path.join(root, 'src/client'),
  publicDir: path.join(root, 'public'),
  resolve: { alias: { '@devvit/web/client': path.join(root, 'tools/preview/devvit-client.ts') } },
  server: { port: 5173, host: '127.0.0.1', fs: { allow: [root] } },
  plugins: [{ name: 'unearth-preview-api', configureServer: (s) => void s.middlewares.use(mock) }],
});
