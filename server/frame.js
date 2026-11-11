// The frame solver service (frame/: OpenSees in its own container, `frame` in docker-compose.yml). FRAME_URL says where
// it is: http://frame:8080 inside compose, else http://127.0.0.1:3010 (docker compose up -d frame publishes it there).
// solveFrame(request) sends a frame and its load cases (frame/solver.py has the format) and returns
// { solver, cases: [{ id, displacements, reactions, members, checks }] }; src/engine/frame.js reads member results.
export const frameUrl = () => (process.env.FRAME_URL || 'http://127.0.0.1:3010').replace(/\/$/, '');

const NOT_RUNNING = 'The frame solver isn\'t running: start it with docker compose up -d frame.';

async function call(path, init, timeout) {
  let res;
  try {
    res = await fetch(`${frameUrl()}${path}`, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    throw Object.assign(new Error(e.name === 'TimeoutError' ? 'The frame solver didn\'t answer in time.' : NOT_RUNNING), { status: 503, expose: true });
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(body?.error || `The frame solver answered ${res.status}.`), { status: res.status === 422 || res.status === 400 ? 422 : 502, expose: true });
  return body;
}

// { ok, solver: { name, version }, workers }, or throws (status 503) when it isn't running
export const frameHealth = ({ timeout = 2000 } = {}) => call('/health', {}, timeout);

export function solveFrame(request, { timeout = 60_000 } = {}) {
  return call('/solve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) }, timeout);
}
