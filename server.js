// Express server for the Baja suspension design tool.
// Serves the single-file front end built into dist/ (run `npm run build` after editing src/).
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');

// API routes go under /api.
const api = express.Router();
api.get('/health', (req, res) => res.json({ ok: true }));
app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

// Front end
app.use(express.static(DIST));
app.get('/{*splat}', (req, res) => res.sendFile(path.join(DIST, 'index.html')));

app.listen(PORT, () => {
  console.log(`Baja suspension tool at http://localhost:${PORT}`);
});
