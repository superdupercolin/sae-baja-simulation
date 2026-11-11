// Background jobs: searches too long for one request (the whole-car optimizer, lib/carOptimizer), each in its own
// worker thread (server/car-optimize-worker.js). At most MAX_RUNNING run at once; the rest wait in order. A job is
// { id, kind, status: queued | running | done | failed | cancelled, request (what was asked, for the record), progress
// ({ evals, seconds, best }), result, error, at, startedAt, finishedAt }. Jobs are written to the database (server/db.js)
// when they start and finish, so a finished result outlives a restart; one running when the server stopped is failed.
// Cancelling stops the search and keeps the best car found so far as the result.
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';

export const MAX_RUNNING = 2, MAX_QUEUED = 8;
const KEEP = 50; // jobs kept in memory (older ones are read back from the database)
const interrupted = new WeakSet(); // stores whose jobs from before this start have been failed

// store: the profiles store (server/db.js), optional (jobs then last until a restart). events: server/live's emitter,
// whose 'shutdown' stops every worker.
export function createJobs(store = {}, events = null) {
  const jobs = new Map(), queue = [];
  // (a database already closed at shutdown is left alone: the next start fails what was running)
  const persist = (j) => { try { if (store.putJob) store.putJob({ id: j.id, kind: j.kind, status: j.status, request: j.request, result: j.result, error: j.error, at: j.at, finishedAt: j.finishedAt }); } catch { /* closed */ } };
  if (store.interruptJobs && !interrupted.has(store)) { interrupted.add(store); store.interruptJobs(); }
  const running = () => [...jobs.values()].filter((j) => j.status === 'running').length;
  const view = (j) => j && (({ worker, cancel, input, onDone, onProgress, ...rest }) => rest)(j);

  const end = (j, status, patch = {}) => {
    if (j.status !== 'running' && j.status !== 'queued') return;
    Object.assign(j, { status, finishedAt: Date.now(), ...patch });
    j.worker = null;
    if (j.onDone) { try { Object.assign(j, j.onDone(j) || {}); } catch (e) { j.error = `${j.error ? `${j.error} ` : ''}After the run: ${e.message}`; } }
    persist(j);
    for (const [k, x] of jobs) if (jobs.size > KEEP && x.status !== 'running' && x.status !== 'queued') jobs.delete(k);
    next();
  };
  const begin = (j) => {
    j.status = 'running'; j.startedAt = Date.now();
    const w = new Worker(new URL('./car-optimize-worker.js', import.meta.url), { workerData: { ...j.input, cancel: j.cancel } });
    j.worker = w;
    w.on('message', (m) => {
      if (m.progress) {
        j.progress = m.progress;
        if (j.onProgress) { try { j.onProgress(j, m.best || null); } catch (e) { console.error(e); } }
      } else if (m.result) end(j, j.cancelled ? 'cancelled' : 'done', { result: m.result, progress: { ...j.progress, done: true, evals: m.result.evals, seconds: m.result.seconds } });
      else if (m.error) end(j, 'failed', { error: m.error });
    });
    w.on('error', (e) => end(j, 'failed', { error: e.message }));
    w.on('exit', () => end(j, 'failed', { error: 'The search stopped without a result.' }));
    persist(j);
  };
  const next = () => { while (queue.length && running() < MAX_RUNNING) begin(queue.shift()); };
  if (events) events.once('shutdown', () => { for (const j of jobs.values()) if (j.worker) j.worker.terminate(); });

  return {
    // input goes to the worker (checked by the caller first); request is what to show of it; onDone(job) may return
    // fields to add once it finishes (e.g. a proposal); onProgress(job, best) hears each progress report (best: the
    // best car so far when the worker sends it). Throws when the queue is full.
    start: ({ kind, input, request, onDone, onProgress }) => {
      if (queue.length >= MAX_QUEUED) throw Object.assign(new Error(`${MAX_QUEUED} jobs are already waiting: cancel one (cancel_job) or wait.`), { status: 429, expose: true });
      const j = { id: randomUUID(), kind, status: 'queued', request, input, onDone, onProgress, at: Date.now(), progress: null, result: null, error: null, cancel: new SharedArrayBuffer(4) };
      jobs.set(j.id, j);
      queue.push(j);
      persist(j);
      next();
      return view(j);
    },
    get: (id) => view(jobs.get(id)) || (store.job ? store.job(id) : null),
    list: () => {
      const mine = [...jobs.values()].map(view);
      const kept = store.jobs ? store.jobs(20).filter((j) => !jobs.has(j.id)) : [];
      return [...mine, ...kept].sort((a, b) => b.at - a.at).slice(0, 20).map(({ result, ...rest }) => ({ ...rest, ...(result ? { improved: result.improved, score: result.score } : {}) }));
    },
    // Stops a job: a queued one at once, a running one at its next step (its best car so far becomes the result).
    // by: who stopped it ('agent' or 'user', on the user's screen).
    cancel: (id, by = 'agent') => {
      const j = jobs.get(id);
      if (!j) return null;
      if (j.status === 'queued' || j.status === 'running') j.cancelledBy = by;
      if (j.status === 'queued') { queue.splice(queue.indexOf(j), 1); end(j, 'cancelled', { error: 'Cancelled before it started.' }); }
      else if (j.status === 'running') { j.cancelled = true; Atomics.store(new Int32Array(j.cancel), 0, 1); }
      return view(j);
    },
    // Waits up to ms for a job to finish (or stop running), polling; resolves to the job.
    wait: async (id, ms) => {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        const j = jobs.get(id);
        if (!j || (j.status !== 'running' && j.status !== 'queued')) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      return view(jobs.get(id)) || (store.job ? store.job(id) : null);
    },
  };
}
