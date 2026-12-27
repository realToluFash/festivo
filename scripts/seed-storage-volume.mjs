#!/usr/bin/env node
// A store started before the files were kept (sc-205453) holds its objects only in memory, and
// recreating it for the new setup would empty it. While that container still runs, this copies
// its buckets into the new storage-data volume, so the recreated store restores them.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PYTHON = '/opt/code/localstack/.venv/bin/python';

export function needsSeeding(container) {
  return (
    container?.State?.Running === true &&
    !(container.Mounts ?? []).some((mount) => mount.Destination === '/persist')
  );
}

export function bucketsOf(container) {
  const env = Object.fromEntries(
    (container.Config?.Env ?? []).map((line) => [
      line.split('=')[0],
      line.split('=').slice(1).join('='),
    ]),
  );
  return [env.BUCKET_PUBLIC, env.BUCKET_PRIVATE].filter(Boolean);
}

const run = (args, options = {}) => execFileSync('docker', args, { encoding: 'utf8', ...options });

export function seed() {
  const id = run(['compose', 'ps', '-q', 'storage']).trim().split('\n')[0];
  if (!id) return;
  const container = JSON.parse(run(['inspect', id]))[0];
  if (!needsSeeding(container)) return;

  const project = container.Config?.Labels?.['com.docker.compose.project'];
  if (!project) return;
  const volume = `${project}_storage-data`;
  const script = readFileSync(
    resolve(fileURLToPath(import.meta.url), '../../infra/storage/persist.py'),
  );

  run(
    [
      'exec',
      '-i',
      '-e',
      'PERSIST_DIR=/tmp/persist',
      '-e',
      `PERSIST_BUCKETS=${bucketsOf(container).join(' ')}`,
      id,
      PYTHON,
      '-',
      'save',
      '--strict',
    ],
    {
      input: script,
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  );
  run([
    'volume',
    'create',
    '--label',
    `com.docker.compose.project=${project}`,
    '--label',
    'com.docker.compose.volume=storage-data',
    volume,
  ]);
  const tar = spawnSync('docker', ['cp', `${id}:/tmp/persist/.`, '-'], { maxBuffer: 1 << 30 });
  if (tar.status !== 0) throw new Error(`docker cp failed: ${tar.stderr}`);
  run(
    [
      'run',
      '--rm',
      '-i',
      '-v',
      `${volume}:/persist`,
      '--entrypoint',
      'tar',
      container.Config.Image,
      '-x',
      '-C',
      '/persist',
    ],
    {
      input: tar.stdout,
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  );
  console.log(`storage: copied the running store's files into ${volume}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) seed();
