// Express server for the Baja suspension design tool.
// Development (default): Vite runs as middleware on the same port, with hot reload for the React app.
// Production (NODE_ENV=production or --production, which `npm start` passes): serves the Vite build in dist/ (run `npm run build` first).
// The team's profiles are kept in SQLite at $DATA_DIR/baja.db (default ./data; /data in the Docker image).
// Agents connect to /mcp (server/mcp.js) for the design study tools.
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './server/api.js';
import { openProfiles } from './server/db.js';
import { mcpRouter } from './server/mcp.js';
import { asLive } from './server/live.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
// This machine only, unless HOST says otherwise (the Docker image sets 0.0.0.0; compose publishes it on 127.0.0.1).
const HOST = process.env.HOST || '127.0.0.1';
// A flag rather than NODE_ENV=production in the npm script, which Windows shells can't run. Set before express() so
// Express sees production too (no stack traces in error pages).
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';
const isProd = process.env.NODE_ENV === 'production';
const dataDir = path.resolve(root, process.env.DATA_DIR || 'data');
fs.mkdirSync(dataDir, { recursive: true });
const store = openProfiles(path.join(dataDir, 'baja.db'));
// profile change events and the car on screen, shared by /api and /mcp
const live = asLive(store);

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);

app.use('/api', apiRouter(live));
// design study tools for agents (MCP, Streamable HTTP): see server/mcp.js and .mcp.json
app.use('/mcp', mcpRouter(live));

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

server.listen(PORT, HOST, () => {
  console.log(`Baja suspension tool (${isProd ? 'production' : 'dev'}) at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}, data in ${dataDir}`);
});
// Docker stops the container with SIGTERM: finish requests and close the database cleanly.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.once(sig, () => {
    const stop = () => { store.close(); process.exit(0); };
    live.events.emit('shutdown'); // ends the event streams
    server.close(stop);
    server.closeIdleConnections();
    // sockets that never go idle (the dev server's HMR websocket isn't an HTTP connection) get 3 s
    setTimeout(stop, 3000).unref();
  });
}
