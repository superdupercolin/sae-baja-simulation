#!/usr/bin/env node
// The merge gate, run on this machine: every test on exactly what a pull request would put on main, then a "local"
// check recorded on the commit, which is the one check the main ruleset requires. GitHub Actions runs the same
// tests again after the merge (.github/workflows/test.yml), Windows included, as a backstop nobody waits for.
//
//   git push                      the pre-push hook (.githooks/pre-push) verifies each commit pushed
//   npm run verify                verify HEAD and record it (a commit pushed with --no-verify, or made on GitHub)
//   npm run verify -- <commit>    verify another commit
//   npm run verify -- --no-record verify only
//
// What is tested is a tree, never the working files: the commit merged with the remote's main (what the pull
// request would merge; the commit alone when it already holds main, or conflicts with it), exported to a temporary
// folder. There: lint, the unit tests, the end-to-end tests on a free port, and when Docker is running, the Docker image
// built and answering /api/health and the frame solver's image (frame/) passing test/frame*.test.js. A tree that passed
// is remembered (.git/verified-trees), so pushing it again, or a commit with the same content, runs nothing.
//
// The check can only be recorded once GitHub has the commit, which is after the hook returns: the hook leaves a
// short-lived process behind that waits for the push to land (.git/verify.log says what it did).
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CONTEXT = 'local';
const ZERO = /^0+$/;
const say = (s) => process.stderr.write(`verify: ${s}\n`);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };
const seconds = (t0) => `${Math.round((Date.now() - t0) / 1000)} s`;

// child processes work in the exported folder: they must not inherit the hook's view of this repository
const childEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), ...extra });

// One command (through the shell: npm and npx are .cmd files on Windows), output kept for the failure report.
function run(command, { cwd, env = {}, minutes = 10 }) {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd, env: childEnv(env), shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { out += `\n(stopped after ${minutes} minutes)\n`; child.kill(); }, minutes * 60_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, out: `${out}\n${e.message}` }); });
  });
}

// A named step: one line when it passes, the end of its output when it doesn't.
async function step(name, work) {
  const t0 = Date.now();
  const r = await work();
  if (r.ok) { say(`${name} passed (${seconds(t0)})`); return true; }
  say(`${name} FAILED (${seconds(t0)})`);
  process.stderr.write(`${r.out.trimEnd().split('\n').slice(-60).join('\n')}\n`);
  return false;
}

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// What a pull request for this commit would put on main: the commit merged with the remote's main.
function treeFor(sha, remote) {
  const head = git('rev-parse', `${sha}^{tree}`);
  const main = (tryGit('symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`) || `${remote}/main`).replace(`${remote}/`, '');
  spawnSync('git', ['fetch', '-q', remote, main], { stdio: 'ignore', timeout: 30_000 });   // offline: main as last fetched
  const base = tryGit('rev-parse', '-q', '--verify', `refs/remotes/${remote}/${main}`);
  if (!base || spawnSync('git', ['merge-base', '--is-ancestor', base, sha]).status === 0) return { tree: head, what: base ? `up to date with ${remote}/${main}` : 'on its own' };
  const merged = spawnSync('git', ['merge-tree', '--write-tree', sha, base], { encoding: 'utf8' });
  if (merged.status === 0) return { tree: merged.stdout.trim().split('\n')[0], what: `merged with ${remote}/${main}` };
  return { tree: head, what: `on its own: it conflicts with ${remote}/${main}, or this git can't merge without a checkout` };
}

const commonDir = () => path.resolve(git('rev-parse', '--git-common-dir'));
const cacheFile = () => path.join(commonDir(), 'verified-trees');
function remembered(tree) {
  try { return fs.readFileSync(cacheFile(), 'utf8').split('\n').map((l) => l.split('\t')).find((l) => l[0] === tree) || null; } catch { return null; }
}

// node_modules for the exported tree: this checkout's when it is installed from the same lockfile, else a copy
// installed once per lockfile in the temporary folder.
async function dependencies(tree, dir) {
  const lock = git('rev-parse', `${tree}:package-lock.json`);
  const root = git('rev-parse', '--show-toplevel');
  let from = path.join(root, 'node_modules');
  if (!fs.existsSync(from) || tryGit('hash-object', path.join(root, 'package-lock.json')) !== lock) {
    const deps = path.join(os.tmpdir(), 'baja-verify-deps', lock);
    from = path.join(deps, 'node_modules');
    if (!fs.existsSync(path.join(deps, 'installed'))) {
      fs.mkdirSync(deps, { recursive: true });
      for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(dir, f), path.join(deps, f));
      if (!await step('npm ci (this lockfile is not the one installed here)', () => run('npm ci', { cwd: deps }))) return false;
      fs.writeFileSync(path.join(deps, 'installed'), '');
    }
  }
  fs.symlinkSync(fs.realpathSync(from), path.join(dir, 'node_modules'), 'junction');
  return true;
}

// The image builds and its server answers, as the workflow's docker job checks. null: Docker isn't running here.
async function dockerImage(dir, tree) {
  if (spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 20_000 }).status !== 0) return null;
  const name = `baja-verify-${tree.slice(0, 12)}-${process.pid}`;
  const port = await freePort();
  try {
    return await step('Docker image', async () => {
      const built = await run(`docker build -q -t ${name} .`, { cwd: dir });
      if (!built.ok) return built;
      const started = await run(`docker run -d --name ${name} -p 127.0.0.1:${port}:3000 ${name}`, { cwd: dir, minutes: 2 });
      if (!started.ok) return started;
      for (let i = 0; i < 30; i++) {
        try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return { ok: true }; } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 1000));
      }
      return { ok: false, out: `no answer from /api/health in 30 s\n${(await run(`docker logs ${name}`, { cwd: dir, minutes: 1 })).out}` };
    });
  } finally {
    spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
    spawnSync('docker', ['rmi', '-f', name], { stdio: 'ignore' });
  }
}

// The frame solver's image (frame/) builds, and test/frame.test.js passes against it: its answers match the hand-worked
// cases. null: Docker isn't running here.
async function frameSolver(dir, tree) {
  if (spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 20_000 }).status !== 0) return null;
  const name = `baja-verify-frame-${tree.slice(0, 12)}-${process.pid}`;
  const port = await freePort();
  try {
    return await step('frame solver', async () => {
      const built = await run(`docker build -q -t ${name} frame`, { cwd: dir });
      if (!built.ok) return built;
      const started = await run(`docker run -d --name ${name} -p 127.0.0.1:${port}:8080 ${name}`, { cwd: dir, minutes: 2 });
      if (!started.ok) return started;
      const url = `http://127.0.0.1:${port}`;
      let up = false;
      for (let i = 0; i < 60 && !up; i++) {
        try { up = (await fetch(`${url}/health`)).ok; } catch { /* not up yet */ }
        if (!up) await new Promise((r) => setTimeout(r, 1000));
      }
      if (!up) return { ok: false, out: `no answer from /health in 60 s\n${(await run(`docker logs ${name}`, { cwd: dir, minutes: 1 })).out}` };
      return run('node --test test/frame.test.js test/frame-car.test.js test/frame-compare.test.js', { cwd: dir, env: { FRAME_URL: url, FRAME_REQUIRED: '1' } });
    });
  } finally {
    spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
    spawnSync('docker', ['rmi', '-f', name], { stdio: 'ignore' });
  }
}

// Every test on one tree. Returns what was checked, in words for the check's description, or null if any failed.
async function verifyTree(tree) {
  const known = remembered(tree);
  if (known) { say(`already passed (${known[2]}), nothing to run`); return known[1]; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baja-verify-'));
  const tidy = () => fs.rmSync(dir, { recursive: true, force: true });
  process.once('exit', tidy);
  try {
    const archive = spawnSync('git', ['archive', '--format=tar', tree], { maxBuffer: 2 ** 31 - 1 });
    if (archive.status !== 0 || spawnSync('tar', ['-x', '-f', '-', '-C', dir], { input: archive.stdout }).status !== 0) { say('could not export the tree'); return null; }
    if (!await dependencies(tree, dir)) return null;
    // the images build while the tests run; the two test suites take turns (both use every core)
    const images = (async () => { const app = await dockerImage(dir, tree); return [app, app === null ? null : await frameSolver(dir, tree)]; })();
    // the end-to-end tests on three browsers at once and one retry, as the suite on GitHub retries: a test that fails
    // only once is listed as flaky and the push goes ahead; one that fails twice stops it
    const tests = (async () => await step('lint', () => run('npm run lint --silent', { cwd: dir }))
      && await step('unit tests', () => run('npm test --silent', { cwd: dir }))
      && await step('end-to-end tests', async () => run('npx playwright test --reporter=line --workers=3 --retries=1', { cwd: dir, env: { E2E_PORT: String(await freePort()) }, minutes: 15 })))();
    const [[imageOk, frameOk], testsOk] = await Promise.all([images, tests]);
    if (imageOk === null) say('Docker is not running: the images were not built nor the frame solver tested (the run on main after the merge does both)');
    if (!testsOk || imageOk === false || frameOk === false) return null;
    const what = imageOk ? 'lint, unit, end-to-end, Docker image and frame solver' : 'lint, unit and end-to-end (Docker not running)';
    fs.appendFileSync(cacheFile(), `${tree}\t${what}\t${new Date().toLocaleString('sv').slice(0, 16)}\n`);
    return what;
  } finally {
    tidy();
  }
}

// One commit: its tree, the tests, and the description its check will carry. null if it failed.
async function verifyCommit(sha, remote, label) {
  const { tree, what } = treeFor(sha, remote);
  say(`${sha.slice(0, 8)}${label ? ` (${label})` : ''}, ${what}`);
  const passed = await verifyTree(tree);
  return passed && `${passed} pass, ${what.split(':')[0]}`.slice(0, 140);
}

// ---- the check on GitHub ----
const slugOf = (url) => (/github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(url || '') || [])[1] || null;
const gh = (args) => new Promise((resolve) => execFile('gh', args, { encoding: 'utf8' }, (err, out, errOut) => resolve({ ok: !err, out: `${out}${errOut}` })));
const onGitHub = async (slug, sha) => (await gh(['api', `repos/${slug}/commits/${sha}`, '--silent'])).ok;
const post = (slug, sha, description) => gh(['api', `repos/${slug}/statuses/${sha}`, '-f', 'state=success', '-f', `context=${CONTEXT}`, '-f', `description=${description}`, '--silent']);

// Left behind by the hook: wait for the push to land (three minutes at most), then record the check.
async function recordLater([slug, sha, description, logFile]) {
  const log = (s) => fs.appendFileSync(logFile, `${new Date().toISOString()} ${sha.slice(0, 8)} ${s}\n`);
  for (let i = 0; i < 60; i++) {
    if (await onGitHub(slug, sha)) {
      const r = await post(slug, sha, description);
      log(r.ok ? `recorded "${CONTEXT}": ${description}` : `could not record "${CONTEXT}": ${r.out.trim()}`);
      return;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  log('never reached GitHub (push failed?), nothing recorded. npm run verify records it once it is there');
}

async function prePush([remote, url]) {
  const lines = fs.readFileSync(0, 'utf8').split('\n').map((l) => l.trim().split(/\s+/)).filter((l) => l.length === 4);
  // branches only: a deleted ref has nothing to test, and a tag isn't a pull request
  const pushed = new Map(lines.filter(([ref, sha]) => !ZERO.test(sha) && ref.startsWith('refs/heads/')).map(([ref, sha]) => [sha, ref.replace('refs/heads/', '')]));
  const slug = slugOf(url);
  const self = fileURLToPath(import.meta.url);
  for (const [sha, branch] of pushed) {
    const description = await verifyCommit(sha, remote, branch);
    if (!description) { say('push stopped. Fix it and push again (git push --no-verify pushes anyway, but that commit can\'t merge into main)'); process.exit(1); }
    if (!slug) { say(`${remote} isn't on GitHub: no check to record`); continue; }
    spawn(process.execPath, [self, '--record', slug, sha, description, path.join(commonDir(), 'verify.log')], { detached: true, stdio: 'ignore', env: childEnv() }).unref();
    say(`the "${CONTEXT}" check is recorded on GitHub once the push lands`);
  }
}

async function manual(args) {
  const record = !args.includes('--no-record');
  const commit = args.find((a) => !a.startsWith('--')) || 'HEAD';
  const sha = tryGit('rev-parse', '-q', '--verify', `${commit}^{commit}`);
  if (!sha) { say(`${commit} is not a commit`); process.exit(2); }
  const description = await verifyCommit(sha, 'origin', commit === 'HEAD' ? tryGit('rev-parse', '--abbrev-ref', 'HEAD') : '');
  if (!description) process.exit(1);
  if (!record) return;
  const slug = slugOf(tryGit('remote', 'get-url', 'origin'));
  if (!slug) { say('origin isn\'t on GitHub: no check to record'); return; }
  if (!await onGitHub(slug, sha)) { say('GitHub doesn\'t have this commit yet (or gh isn\'t signed in): push it, and the hook records the check'); return; }
  const r = await post(slug, sha, description);
  say(r.ok ? `recorded the "${CONTEXT}" check on GitHub` : `could not record the "${CONTEXT}" check: ${r.out.trim()}`);
  if (!r.ok) process.exit(1);
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === '--record') await recordLater(rest);
else if (mode === '--pre-push') await prePush(rest);
else await manual(process.argv.slice(2));
