#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const STAGES = ['demo', 'implementation'];
export const HEADINGS = ['Scope', 'Decide', 'Changed since the last round', 'Settled', 'Not shown'];
/** A demo is reviewed by running it, so its README also says where to find each state. */
export const DEMO_HEADING = 'Open it';
export const SCALE = 2;

const USAGE = `node scripts/ux-review.mjs sc-<n> --stage demo|implementation --readme <file>
     [--story <file>] [--boards <folder>] [--captures <folder>]

Builds the next review round under <workspace>/soirely-ux-reviews/sc-<n>/ and prints its path.
  --readme    what the reviewer reads first, with the headings ${HEADINGS.join(', ')},
              and ${DEMO_HEADING} for the implementation stage
  --story     the story as it stands (sq ux states sc-<n> --again --body <folder>)
  --boards    a folder of *.dc.html boards and whatever they load; each frame becomes a PNG
  --captures  a folder of PNGs of the working demo, or of states a board cannot show at rest`;

const IMAGE = /\.(png|jpe?g|webp)$/i;
const CHROMES = [
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const CHROME_START_MS = 20_000;
const BOARD_WIDTH = 4400;
const CHROME_END_MS = 3_000;
const COMMAND_MS = 60_000;

export class Refused extends Error {}

export function missingHeadings(readme, stage) {
  const found = [...readme.matchAll(/^#{1,3}\s+(.+?)\s*$/gm)].map((match) =>
    match[1].toLowerCase(),
  );
  const owed = stage === 'implementation' ? [...HEADINGS, DEMO_HEADING] : HEADINGS;
  return owed.filter((heading) => !found.includes(heading.toLowerCase()));
}

export function slug(text) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/×/g, 'x')
    .toLowerCase()
    .replace(/(\d) x (\d)/g, '$1x$2')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

export function rounds(storyFolder) {
  if (!existsSync(storyFolder)) return [];
  return readdirSync(storyFolder)
    .map((name) => /^R(\d+)$/.exec(name)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);
}

export function filesIn(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .sort();
}

const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Each file against the last round's, so a claim that a screen did not change can be checked. */
export function compared(files, previous) {
  if (!previous) return { files: files.map((file) => ({ ...file, since: 'new' })), removed: [] };
  const before = new Map(previous.files.map((file) => [file.path, file.sha256]));
  const now = new Set(files.map((file) => file.path));
  return {
    files: files.map((file) => ({
      ...file,
      since: !before.has(file.path)
        ? 'new'
        : before.get(file.path) === file.sha256
          ? 'same'
          : 'changed',
    })),
    removed: [...before.keys()].filter((path) => !now.has(path)),
  };
}

export function chrome() {
  for (const candidate of [process.env.CHROME, ...CHROMES].filter(Boolean)) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore', timeout: 10_000 });
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Refused('no Chrome here: install Google Chrome, or name one in CHROME');
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function within(ms, promise, refusal) {
  let timer;
  const late = new Promise((_, fail) => {
    timer = setTimeout(() => fail(new Refused(refusal)), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function opened(profile, child) {
  const file = join(profile, 'DevToolsActivePort');
  const until = Date.now() + CHROME_START_MS;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`Chrome ended with ${child.exitCode}`);
    const [port, path] = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [];
    if (port && path) return `ws://127.0.0.1:${port}${path}`;
    await wait(50);
  }
  throw new Error('Chrome did not open its debugging port');
}

async function connect(url) {
  const socket = new WebSocket(url);
  const waiting = new Map();
  const listeners = new Set();
  let next = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((listener) => listener(message));
    const { done, fail, timer } = waiting.get(message.id);
    waiting.delete(message.id);
    clearTimeout(timer);
    if (message.error) fail(new Error(message.error.message));
    else done(message.result);
  };
  socket.onclose = () => {
    for (const { fail, timer } of waiting.values()) {
      clearTimeout(timer);
      fail(new Error('Chrome closed the connection'));
    }
    waiting.clear();
  };
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = () => fail(new Error('Chrome refused the connection'));
  });
  return {
    send: (method, params = {}, sessionId) =>
      new Promise((done, fail) => {
        const id = ++next;
        const timer = setTimeout(() => {
          waiting.delete(id);
          fail(new Error(`${method} did not answer in ${COMMAND_MS / 1000} s`));
        }, COMMAND_MS);
        waiting.set(id, { done, fail, timer });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      }),
    once: (method, sessionId) =>
      new Promise((done) => {
        const listener = (message) => {
          if (message.method !== method || message.sessionId !== sessionId) return;
          listeners.delete(listener);
          done();
        };
        listeners.add(listener);
      }),
    close: () => socket.close(),
  };
}

const FRAMES = `(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const labelled = [...document.querySelectorAll('[data-screen-label]')]
    .filter((frame) => !frame.parentElement.closest('[data-screen-label]'));
  const whole = document.querySelector('x-dc > div, body > div');
  const named = labelled.length || !whole ? labelled : [whole];
  const missing = [...document.fonts].filter((font) => font.status === 'error');
  return {
    broken: [...document.images].filter((image) => !image.naturalWidth).length,
    fonts: [...new Set(missing.map((font) => font.family))],
    instrumentSans: [...document.fonts].some(
      (font) => /Instrument Sans/.test(font.family) && font.status === 'loaded'),
    frames: named
      .map((frame) => {
        const box = frame.getBoundingClientRect();
        return {
          label: frame.dataset.screenLabel ?? 'Whole board',
          caption: ((labelled.length && frame.previousElementSibling?.innerText) || '').trim().replace(/\\s*\\n\\s*/g, ' | '),
          x: box.x + scrollX, y: box.y + scrollY, width: box.width, height: box.height,
        };
      }),
  };
})()`;

/** A desktop board is as wide as its window, so it is opened at the width it was drawn for. */
export function previewWidth(board) {
  return Number(/"\$preview"\s*:\s*\{[^}]*"width"\s*:\s*(\d+)/.exec(board)?.[1] ?? BOARD_WIDTH);
}

async function captureBoard(browser, board, folder, say) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const name = basename(board, '.dc.html');
  try {
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: previewWidth(readFileSync(board, 'utf8')),
      height: 1400,
      deviceScaleFactor: SCALE,
      mobile: false,
    });
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    const loaded = browser.once('Page.loadEventFired', sessionId);
    const { errorText } = await send('Page.navigate', { url: pathToFileURL(board).href });
    if (errorText) throw new Refused(`${basename(board)} did not open: ${errorText}`);
    await within(COMMAND_MS, loaded, `${basename(board)} did not finish loading`);
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: FRAMES,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(`${basename(board)}: ${exceptionDetails.text}`);
    const { frames, broken, fonts, instrumentSans } = result.value;
    const warnings = [];
    if (!frames.length) warnings.push(`${name}: there is nothing on it to show`);
    if (broken) warnings.push(`${name}: ${broken} images did not load`);
    if (fonts.length || !instrumentSans)
      warnings.push(`${name}: ${fonts.join(', ') || 'Instrument Sans'} did not load`);
    mkdirSync(folder, { recursive: true });
    const shots = [];
    for (const [index, frame] of frames.entries()) {
      if (!frame.width || !frame.height) {
        warnings.push(`${name}: "${frame.label}" is hidden at rest, so it has no image`);
        continue;
      }
      const file = join(
        folder,
        `${String(index + 1).padStart(2, '0')}-${slug(frame.label) || 'frame'}.png`,
      );
      const { data } = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        optimizeForSpeed: true,
        clip: { x: frame.x, y: frame.y, width: frame.width, height: frame.height, scale: 1 },
      });
      writeFileSync(file, Buffer.from(data, 'base64'));
      shots.push({
        file,
        board: basename(board),
        label: frame.label,
        caption: frame.caption,
        width: Math.round(frame.width),
        height: Math.round(frame.height),
      });
    }
    say(`${name}: ${shots.length} of ${frames.length} frames`);
    return { shots, warnings };
  } finally {
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

/** Chrome's helpers outlive it for a moment and still write to the profile. */
async function cleared(pid, profile) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  for (let left = 20; ; left -= 1) {
    try {
      return rmSync(profile, { recursive: true, force: true });
    } catch (error) {
      if (!left) throw error;
      await wait(100);
    }
  }
}

export async function capture(boards, screens, say = () => {}) {
  const profile = mkdtempSync(join(tmpdir(), 'ux-review-chrome-'));
  const child = spawn(
    chrome(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore', detached: true },
  );
  const ended = new Promise((done) => child.once('exit', done));
  try {
    const browser = await connect(await opened(profile, child));
    const found = [];
    for (const board of boards)
      found.push(
        await captureBoard(browser, board, join(screens, basename(board, '.dc.html')), say),
      );
    await browser.send('Browser.close').catch(() => {});
    browser.close();
    return {
      shots: found.flatMap((each) => each.shots),
      warnings: found.flatMap((each) => each.warnings),
    };
  } finally {
    await Promise.race([ended, wait(CHROME_END_MS)]);
    await cleared(child.pid, profile);
  }
}

export function reviewsRoot() {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: dirname(fileURLToPath(import.meta.url)),
    encoding: 'utf8',
  }).trim();
  return join(dirname(dirname(common)), 'soirely-ux-reviews');
}

/** What the demo reviewer needs from this machine, as one file for the story: the README, the
 * story and the newest boards sent. The captures stay here, since it makes its own. */
export function packed(home, story, round) {
  const drawn = rounds(home)
    .reverse()
    .find((number) => existsSync(join(home, `R${number}`, 'screens')));
  const wanted = [
    ...['README.md', 'story.md', 'manifest.json'].map((name) => join(round, name)),
    ...(drawn ? [join(`R${drawn}`, 'manifest.json'), join(`R${drawn}`, 'screens')] : []),
  ].filter((path) => existsSync(join(home, path)));
  const file = join(home, `${story}-${round}.tgz`);
  execFileSync('tar', ['-czf', file, '-C', home, ...new Set(wanted)]);
  return file;
}

function folderOf(option, path) {
  if (!existsSync(path) || !statSync(path).isDirectory())
    throw new Refused(`--${option} ${path} is not a folder`);
  return resolve(path);
}

export async function build({ story, stage, readme, storyFile, boards, captures, root, say }) {
  if (!/^sc-\d+$/.test(story ?? '')) throw new Refused('name the story first: sc-<n>');
  if (!STAGES.includes(stage)) throw new Refused(`--stage is ${STAGES.join(' or ')}`);
  if (!readme) throw new Refused('--readme is what the reviewer reads first');
  const text = readFileSync(readme, 'utf8');
  const missing = missingHeadings(text, stage);
  if (missing.length) throw new Refused(`${readme} has no heading ${missing.join(', ')}`);
  if (!boards && !captures) throw new Refused('nothing to review: give --boards or --captures');
  if (stage === 'implementation' && !captures)
    throw new Refused('--stage implementation reviews the working demo: give its --captures');
  const from = boards && folderOf('boards', boards);
  const names = from ? readdirSync(from).filter((name) => name.endsWith('.dc.html')) : [];
  if (from && !names.length) throw new Refused(`no *.dc.html board in ${from}`);
  for (const name of names) {
    const board = readFileSync(join(from, name), 'utf8');
    if (/<sc-(if|for)\b|\{\{/.test(board) && !existsSync(join(from, 'support.js')))
      throw new Refused(`${name} is drawn by support.js: put the artifact's copy beside it`);
  }
  const shown = captures && folderOf('captures', captures);
  const demo = shown ? filesIn(shown).filter((name) => IMAGE.test(name)) : [];
  if (shown && !demo.length) throw new Refused(`no image in ${shown}`);

  const home = join(root, story);
  const last = rounds(home).at(-1) ?? 0;
  const round = `R${last + 1}`;
  mkdirSync(home, { recursive: true });
  const work = mkdtempSync(join(home, `.${round}-`));
  try {
    writeFileSync(join(work, 'README.md'), text);
    if (storyFile) copyFileSync(storyFile, join(work, 'story.md'));
    for (const name of demo) {
      mkdirSync(dirname(join(work, 'demo', name)), { recursive: true });
      copyFileSync(join(shown, name), join(work, 'demo', name));
    }
    let taken = { shots: [], warnings: [] };
    if (from) {
      cpSync(from, join(work, 'boards'), { recursive: true });
      taken = await capture(
        names.map((name) => join(work, 'boards', name)),
        join(work, 'screens'),
        say,
      );
    }
    const about = new Map(
      taken.shots.map(({ file, ...shot }) => [relative(work, file), { ...shot, scale: SCALE }]),
    );
    const previous = last
      ? JSON.parse(readFileSync(join(home, `R${last}`, 'manifest.json'), 'utf8'))
      : null;
    const { files, removed } = compared(
      filesIn(work).map((path) => ({
        path,
        sha256: digest(join(work, path)),
        ...about.get(path),
      })),
      previous,
    );
    writeFileSync(
      join(work, 'manifest.json'),
      `${JSON.stringify(
        {
          story,
          round,
          stage,
          machine: hostname(),
          made: new Date().toISOString(),
          since: previous?.round ?? null,
          warnings: taken.warnings,
          removed,
          files,
        },
        null,
        2,
      )}\n`,
    );
    renameSync(work, join(home, round));
    return {
      folder: join(home, round),
      round,
      files,
      removed,
      warnings: taken.warnings,
      pack: stage === 'implementation' ? packed(home, story, round) : null,
    };
  } catch (error) {
    rmSync(work, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      stage: { type: 'string' },
      readme: { type: 'string' },
      story: { type: 'string' },
      boards: { type: 'string' },
      captures: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help || !positionals.length) return console.log(USAGE);
  const [story] = positionals;
  const { folder, round, files, warnings, pack } = await build({
    ...values,
    story,
    storyFile: values.story,
    root: reviewsRoot(),
    say: (line) => console.log(line),
  });
  const images = files.filter((file) => IMAGE.test(file.path) && !file.path.startsWith('boards/'));
  const changed = images.filter((file) => file.since !== 'same').length;
  console.log(`${images.length} images, ${changed} new or changed`);
  warnings.forEach((warning) => console.log(`warning: ${warning}`));
  const sent = pack
    ? [
        `sq ux comment ${story} --to demo --files ${pack} --text "Review ${round}: PR #<number> at <commit>"`,
        `sq ux move ${story} "Demo Review"`,
      ]
    : [
        `sq ux comment ${story} --to uxr --text "Review ${round} for ${values.stage}: ${folder} on ${hostname()}"`,
        `sq ux move ${story} "Design Review"`,
      ];
  console.log([folder, '', 'Next:', ...sent.map((line) => `  ${line}`)].join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Refused ? `error: ${error.message}` : error);
    process.exitCode = 1;
  });
}
