// Profile storage: one SQLite file (node:sqlite, built into Node; no native module to build). Each profile is a row
// holding the profile as JSON text, with a version number that goes up on every change so two people editing the same
// profile can't silently overwrite each other (an update must name the version it started from). It also keeps the
// team's objectives and the last car a page had on screen (server/live), so agents can use it with no page open.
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
  // the car on screen (one row): the last page to send it wins; with its Optimize settings and test inputs
  `CREATE TABLE current_car (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     profile TEXT NOT NULL CHECK (json_valid(profile)),
     opt TEXT CHECK (opt IS NULL OR json_valid(opt)),
     tests TEXT CHECK (tests IS NULL OR json_valid(tests)),
     updated_at INTEGER NOT NULL
   ) STRICT`,
  // background jobs (server/jobs.js: the whole-car optimizer): kept so a finished result outlives a restart
  `CREATE TABLE jobs (
     id TEXT PRIMARY KEY,
     kind TEXT NOT NULL,
     status TEXT NOT NULL,
     request TEXT NOT NULL CHECK (json_valid(request)),
     result TEXT CHECK (result IS NULL OR json_valid(result)),
     error TEXT,
     created_at INTEGER NOT NULL,
     finished_at INTEGER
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
    current: db.prepare('SELECT * FROM current_car WHERE id = 1'),
    job: db.prepare('SELECT * FROM jobs WHERE id = ?'),
    jobs: db.prepare('SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?'),
    putJob: db.prepare('INSERT INTO jobs (id, kind, status, request, result, error, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = excluded.status, result = excluded.result, error = excluded.error, finished_at = excluded.finished_at'),
    // jobs that were running when the server stopped never finish
    interrupted: db.prepare("UPDATE jobs SET status = 'failed', error = 'The server stopped before the job finished.', finished_at = ? WHERE status IN ('queued', 'running')"),
    pruneJobs: db.prepare('DELETE FROM jobs WHERE id NOT IN (SELECT id FROM jobs ORDER BY created_at DESC LIMIT 200)'),
    putCurrent: db.prepare('INSERT INTO current_car (id, profile, opt, tests, updated_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET profile = excluded.profile, opt = excluded.opt, tests = excluded.tests, updated_at = excluded.updated_at'),
  };
  const json = (t) => (t == null ? null : JSON.parse(t));
  const jobRow = (r) => r && { id: r.id, kind: r.kind, status: r.status, request: json(r.request), result: json(r.result), error: r.error, at: r.created_at, finishedAt: r.finished_at };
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
    // the car on screen, as the last page sent it (server/live checks it): { profile, opt, tests, at } or null
    current: () => { const r = q.current.get(); return r ? { profile: json(r.profile), opt: json(r.opt), tests: json(r.tests), at: r.updated_at } : null; },
    putCurrent: ({ profile, opt = null, tests = null, at = Date.now() }) => {
      q.putCurrent.run(JSON.stringify(profile), opt == null ? null : JSON.stringify(opt), tests == null ? null : JSON.stringify(tests), at);
    },
    // background jobs: { id, kind, status, request, result, error, at, finishedAt }; the newest 200 are kept
    job: (id) => jobRow(q.job.get(id)),
    jobs: (limit = 20) => q.jobs.all(limit).map(jobRow),
    putJob: (j) => {
      q.putJob.run(j.id, j.kind, j.status, JSON.stringify(j.request), j.result == null ? null : JSON.stringify(j.result), j.error ?? null, j.at, j.finishedAt ?? null);
      q.pruneJobs.run();
    },
    interruptJobs: () => q.interrupted.run(Date.now()).changes,
    close: () => db.close(),
  };
}
