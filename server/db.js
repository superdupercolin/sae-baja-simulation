// Profile storage: one SQLite file (node:sqlite, built into Node; no native module to build). Each profile is a row
// holding the profile as JSON text, with a version number that goes up on every change so two people editing the same
// profile can't silently overwrite each other (an update must name the version it started from).
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

// Schema migrations, in order; PRAGMA user_version records how many have run.
const MIGRATIONS = [
  `CREATE TABLE profiles (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL UNIQUE COLLATE NOCASE,
     profile TEXT NOT NULL CHECK (json_valid(profile)),
     version INTEGER NOT NULL DEFAULT 1,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   ) STRICT`,
  // who saved it ('' a person, 'agent' a proposal from the design study tools) and why
  `ALTER TABLE profiles ADD COLUMN note TEXT NOT NULL DEFAULT '';
   ALTER TABLE profiles ADD COLUMN author TEXT NOT NULL DEFAULT ''`,
  // the team's objectives: what a car should do, scored by lib/evaluate scoreMetrics
  `CREATE TABLE objectives (
     name TEXT PRIMARY KEY COLLATE NOCASE,
     objective TEXT NOT NULL CHECK (json_valid(objective)),
     note TEXT NOT NULL DEFAULT '',
     updated_at INTEGER NOT NULL
   ) STRICT`,
];

const entry = (row) => row && { id: row.id, name: row.name, at: row.updated_at, version: row.version, note: row.note, author: row.author, profile: JSON.parse(row.profile) };

// Opens (or creates) the database at `file` (':memory:' for tests). Returns the profile operations.
export function openProfiles(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  const done = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = done; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version = ${i + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  const q = {
    list: db.prepare('SELECT * FROM profiles ORDER BY updated_at DESC'),
    get: db.prepare('SELECT * FROM profiles WHERE id = ?'),
    names: db.prepare('SELECT name FROM profiles WHERE id != ?'),
    insert: db.prepare('INSERT INTO profiles (id, name, profile, version, created_at, updated_at, note, author) VALUES (?, ?, ?, 1, ?, ?, ?, ?)'),
    update: db.prepare('UPDATE profiles SET name = ?, profile = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?'),
    remove: db.prepare('DELETE FROM profiles WHERE id = ?'),
    objectives: db.prepare('SELECT * FROM objectives ORDER BY name'),
    objective: db.prepare('SELECT * FROM objectives WHERE name = ?'),
    putObjective: db.prepare('INSERT INTO objectives (name, objective, note, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET objective = excluded.objective, note = excluded.note, updated_at = excluded.updated_at'),
    removeObjective: db.prepare('DELETE FROM objectives WHERE name = ?'),
  };
  const objective = (r) => r && { name: r.name, objective: JSON.parse(r.objective), note: r.note, at: r.updated_at };
  return {
    list: () => q.list.all().map(entry),
    get: (id) => entry(q.get.get(id)),
    // Names already taken by other profiles (case-insensitive, as the table enforces).
    namesExcept: (id = '') => q.names.all(id).map((r) => r.name),
    // meta: { note, author } (both optional)
    create: (name, profile, { note = '', author = '' } = {}) => {
      const id = randomUUID(), now = Date.now();
      q.insert.run(id, name, JSON.stringify(profile), now, now, note, author);
      return entry(q.get.get(id));
    },
    // Returns the updated entry, null if there is no such profile, or { conflict: entry } if it changed since `version`.
    update: (id, version, name, profile) => {
      const r = q.update.run(name, JSON.stringify(profile), Date.now(), id, version);
      const now = entry(q.get.get(id));
      if (!now) return null;
      return r.changes ? now : { conflict: now };
    },
    remove: (id) => q.remove.run(id).changes > 0,
    // objectives, by name (case-insensitive): { name, objective, note, at }
    objectives: () => q.objectives.all().map(objective),
    objective: (name) => objective(q.objective.get(name)),
    putObjective: (name, value, note = '') => { q.putObjective.run(name, JSON.stringify(value), note, Date.now()); return objective(q.objective.get(name)); },
    removeObjective: (name) => q.removeObjective.run(name).changes > 0,
    close: () => db.close(),
  };
}
