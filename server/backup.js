// A consistent copy of the profiles database while the server runs (SQLite VACUUM INTO, safe with WAL).
// Usage: node server/backup.js [file]   (default $DATA_DIR/backups/baja-<time>.db)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
const out = path.resolve(process.argv[2] || path.join(dataDir, 'backups', `baja-${new Date().toISOString().replace(/[:.]/g, '-')}.db`));
fs.mkdirSync(path.dirname(out), { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'baja.db'), { readOnly: true });
db.prepare('VACUUM INTO ?').run(out);
db.close();
console.log(`Backed up to ${out}`);
