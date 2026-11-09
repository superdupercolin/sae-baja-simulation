// Express server for the Baja suspension design tool.
// Development (default): Vite runs as middleware on the same port, with hot reload for the React app.
// Production (NODE_ENV=production): serves the Vite build in dist/ (run `npm run build` first).
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);

// API routes go under /api.
const api = express.Router();
api.get('/health', (req, res) => res.json({ ok: true }));
app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

// Front end
if (isProd) {
  const dist = path.join(root, 'dist');
  app.use(express.static(dist));
  app.get('/{*splat}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, appType: 'spa', server: { middlewareMode: true, hmr: { server } } });
  app.use(vite.middlewares);
}

server.listen(PORT, () => {
  console.log(`Baja suspension tool (${isProd ? 'production' : 'dev'}) at http://localhost:${PORT}`);
});
