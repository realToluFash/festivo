#!/usr/bin/env node
// `just assistant-eval <context>`: runs a context's evaluation set against Anthropic with the
// owner's test key (sc-3986, sc-5344). The key is read here, from its one file, and reaches the
// API container on standard input for that one command, never through the environment.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export const keyPath = (home = homedir()) => join(home, '.config', 'soirely', 'assistant-test.key');

export function contexts(
  source = readFileSync(join(root, 'services/api/src/Enum/AssistantContext.php'), 'utf8'),
) {
  return [...source.matchAll(/^\s*case \w+ = '([^']+)';/gm)].map((match) => match[1]);
}

/** The one line a run that must not go ahead prints, or null when it may. */
export function refusal({ env, context, key, path, known }) {
  if (env.CI) {
    return 'Evaluation runs never run in CI.';
  }

  if (!known.includes(context)) {
    return `No context named "${context}". The contexts are: ${known.join(', ')}.`;
  }

  if (key === null || key.trim() === '') {
    return `No assistant test key at ${path}, or it is empty.`;
  }

  return null;
}

/** The setting a run is for, from the caller's environment, handed to the one command it runs (sc-141594). */
export function settingFlags(env) {
  return ['ASSISTANT_MODEL', 'ASSISTANT_EFFORT']
    .filter((name) => (env[name] ?? '') !== '')
    .flatMap((name) => ['-e', `${name}=${env[name]}`]);
}

function main() {
  const context = process.argv[2] ?? '';
  const path = keyPath();
  const key = existsSync(path) ? readFileSync(path, 'utf8') : null;
  const refused = refusal({ env: process.env, context, key, path, known: contexts() });

  if (refused !== null) {
    console.error(refused);
    process.exit(1);
  }

  const commit = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).stdout.trim();
  const run = spawnSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      ...settingFlags(process.env),
      'api',
      'php',
      'bin/console',
      'app:assistant-eval',
      context,
      '--commit',
      commit,
      ...process.argv.slice(3),
    ],
    { cwd: root, input: key, stdio: ['pipe', 'inherit', 'inherit'] },
  );

  process.exit(run.status ?? 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
