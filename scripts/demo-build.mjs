#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = `node scripts/demo-build.mjs serve main | <pull request> | <commit>
node scripts/demo-build.mjs status | stop

Serves the app's and the web's design demos from one exact commit, in .demo-build/ beside
the checkout, which stays where it is. Neither can reach a real API: each is given a stand-in
that says nobody is signed in.`;

export const PORTS = { app: 8481, web: 5473, standIn: 8482 };
const KEPT = new Set(['node_modules', '.serve']);
const START_MS = 90_000;
const BUNDLE_MS = 300_000;
const STOP_MS = 10_000;
const GRACE_MS = 3_000;
const STAND_IN = `http://127.0.0.1:${PORTS.standIn}`;

export class Refused extends Error {}

export function asked(text) {
  if (text === 'main') return { kind: 'main' };
  const pull = /^#?(\d{1,6})$/.exec(text ?? '');
  if (pull) return { kind: 'pull', number: Number(pull[1]) };
  if (/^[0-9a-f]{7,40}$/.test(text ?? '')) return { kind: 'commit', sha: text };
  throw new Refused('serve what? main, a pull request number or a commit');
}

/** Empties the last build but keeps its packages, which are the slow part. */
export function emptied(folder) {
  if (!existsSync(folder)) return;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (KEPT.has(entry.name)) continue;
    if (!entry.isDirectory()) {
      rmSync(path);
      continue;
    }
    emptied(path);
    if (!readdirSync(path).length) rmdirSync(path);
  }
}

const lockOf = (build) =>
  createHash('sha256')
    .update(readFileSync(join(build, 'package-lock.json')))
    .digest('hex');

export function needsPackages(build) {
  const stamp = join(build, 'node_modules', '.demo-lock');
  return !existsSync(stamp) || readFileSync(stamp, 'utf8') !== lockOf(build);
}

export function withoutApi(config) {
  return {
    ...config,
    apiBaseUrl: `http://localhost:${PORTS.standIn}`,
    mercureUrl: '',
    google: null,
    apple: null,
  };
}

/** The app opens no screen, a demo included, until something answers who is signed in. */
export function standIn(token, end) {
  return createServer((request, answer) => {
    request.resume();
    if (token && request.url === `/${token}`) {
      answer.writeHead(200).end();
      if (request.method === 'DELETE') end();
      return undefined;
    }
    answer.setHeader('Access-Control-Allow-Origin', request.headers.origin ?? '*');
    answer.setHeader('Access-Control-Allow-Credentials', 'true');
    answer.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    answer.setHeader(
      'Access-Control-Allow-Headers',
      request.headers['access-control-request-headers'] ?? '*',
    );
    if (request.method === 'OPTIONS') return answer.writeHead(204).end();
    answer.writeHead(401, { 'Content-Type': 'application/problem+json' });
    return answer.end(
      JSON.stringify({ title: 'Unauthorized', status: 401, detail: 'The demo has no API.' }),
    );
  });
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function answers(url, ms, what, log) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const answer = await fetch(url, { signal: AbortSignal.timeout(2_000) }).catch(() => null);
    if (answer && (answer.ok || answer.status === 401)) return answer;
    await wait(500);
  }
  throw new Refused(`${what} did not start; the end of ${log}:\n${tail(log)}`);
}

const tail = (log) => readFileSync(log, 'utf8').trim().split('\n').slice(-15).join('\n');

function stateOf(build) {
  const file = join(build, '.serve', 'state.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

const ask = (state, method) =>
  fetch(`${STAND_IN}/${state.token}`, { method, signal: AbortSignal.timeout(2_000) })
    .then((answer) => answer.ok)
    .catch(() => false);

/** Over its port and not by a signal: Codex runs each command in a sandbox of its own, and one
 * sandbox may not signal another's processes. */
export async function stop(build) {
  const state = stateOf(build);
  if (!state) return false;
  const running = await ask(state, 'DELETE');
  for (const until = Date.now() + STOP_MS; running && (await ask(state, 'GET')); await wait(100))
    if (Date.now() > until) throw new Refused(`the build served since ${state.since} did not stop`);
  rmSync(join(build, '.serve', 'state.json'));
  return running;
}

async function free(port) {
  const taken = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(1_000) })
    .then(() => true)
    .catch((error) => error.name === 'TimeoutError');
  if (taken) throw new Refused(`something this script did not start is on port ${port}`);
}

const logOf = (build, name) => join(build, '.serve', `${name}.log`);

function started(build, name, folder, [command, ...args], more) {
  const out = openSync(logOf(build, name), 'w');
  const child = spawn(command, args, {
    cwd: join(build, folder),
    stdio: ['ignore', out, out],
    ...more,
  });
  closeSync(out);
  return child;
}

/** Runs detached, and owns both servers: they share its process group and end with it. */
function keep(build, token) {
  const bin = (name) => join(build, 'node_modules', '.bin', name);
  process.on('SIGTERM', () => {});
  const end = () => {
    process.kill(-process.pid, 'SIGTERM');
    setTimeout(() => process.kill(-process.pid, 'SIGKILL'), GRACE_MS);
  };
  started(build, 'web', 'apps/web', [
    bin('vite'),
    '--host',
    '127.0.0.1',
    '--port',
    String(PORTS.web),
    '--strictPort',
  ]);
  started(
    build,
    'app',
    'apps/mobile',
    [bin('expo'), 'start', '--go', '--localhost', '--port', String(PORTS.app)],
    {
      env: {
        ...process.env,
        CI: '1',
        EXPO_NO_TELEMETRY: '1',
        EXPO_PUBLIC_ENVIRONMENT: 'qa',
        EXPO_PUBLIC_API_URL: STAND_IN,
      },
    },
  );
  standIn(token, end).listen(PORTS.standIn, '127.0.0.1');
}

export async function serve(root, text) {
  const what = asked(text);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const build = join(root, '.demo-build');
  await stop(build);
  await Promise.all(Object.values(PORTS).map(free));
  git('fetch', '--quiet', 'origin', what.kind === 'pull' ? `pull/${what.number}/head` : 'main');
  const sha = git(
    'rev-parse',
    '--verify',
    `${{ main: 'origin/main', pull: 'FETCH_HEAD', commit: what.sha }[what.kind]}^{commit}`,
  );
  mkdirSync(join(build, '.serve'), { recursive: true });
  emptied(build);
  const archive = join(build, '.serve', 'build.tar');
  git('archive', '--output', archive, sha);
  execFileSync('tar', ['-xf', archive, '-C', build]);
  rmSync(archive);
  if (needsPackages(build)) {
    console.log('Installing the packages this commit asks for…');
    const cache = process.env.SQ_RUN_DIR && {
      npm_config_cache: join(process.env.SQ_RUN_DIR, 'npm'),
    };
    execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], {
      cwd: build,
      stdio: 'inherit',
      env: { ...process.env, ...cache },
    });
    writeFileSync(join(build, 'node_modules', '.demo-lock'), lockOf(build));
  }
  const config = join(build, 'apps/web/public/config.json');
  writeFileSync(config, JSON.stringify(withoutApi(JSON.parse(readFileSync(config, 'utf8')))));

  const state = { sha, asked: text, token: randomUUID(), since: new Date().toISOString() };
  writeFileSync(join(build, '.serve', 'state.json'), JSON.stringify(state));
  started(
    build,
    'stand-in',
    '.',
    [process.execPath, fileURLToPath(import.meta.url), 'keep', build, state.token],
    { detached: true },
  ).unref();
  await answers(`${STAND_IN}/`, START_MS, 'the stand-in', logOf(build, 'stand-in'));
  await Promise.all([
    answers(`http://127.0.0.1:${PORTS.web}/`, START_MS, 'the web demo', logOf(build, 'web')),
    answers(`http://127.0.0.1:${PORTS.app}/status`, START_MS, 'the app demo', logOf(build, 'app')),
  ]);
  console.log('Bundling the app, so the simulator does not wait for it…');
  const manifest = await fetch(`http://127.0.0.1:${PORTS.app}/`, {
    headers: { 'expo-platform': 'ios', accept: 'application/expo+json,application/json' },
  }).then((answer) => answer.json());
  const bundle = await fetch(manifest.launchAsset.url, { signal: AbortSignal.timeout(BUNDLE_MS) });
  if (!bundle.ok)
    throw new Refused(`the app does not bundle:\n${(await bundle.text()).slice(0, 800)}`);
  await bundle.arrayBuffer();
  return state;
}

const shown = (state) => `Serving ${state.sha} (${state.asked}) since ${state.since}
  web  http://localhost:${PORTS.web}/demo
  app  exp://127.0.0.1:${PORTS.app}/--/demo

On a booted simulator: xcrun simctl openurl <udid> "exp://127.0.0.1:${PORTS.app}/--/demo/<route>"`;

async function main([command, text, token]) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const build = join(root, '.demo-build');
  if (command === 'serve') {
    try {
      return console.log(shown(await serve(root, text)));
    } catch (error) {
      await stop(build);
      throw error;
    }
  }
  if (command === 'stop')
    return console.log((await stop(build)) ? 'Stopped.' : 'Nothing was being served.');
  if (command === 'status') {
    const state = stateOf(build);
    return console.log(
      state && (await ask(state, 'GET')) ? shown(state) : 'Nothing is being served.',
    );
  }
  if (command === 'keep') return keep(text, token);
  console.log(USAGE);
  process.exitCode = command === undefined || command === '--help' ? 0 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Refused ? `error: ${error.message}` : error);
    process.exitCode = 1;
  });
}
