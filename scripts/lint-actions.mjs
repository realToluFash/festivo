#!/usr/bin/env node
/*
 * Lints the GitHub Actions workflows, in Docker.
 *
 * Same reasoning as the PHP tooling: nobody should need actionlint installed,
 * and everyone should get the same version. It runs shellcheck over every
 * `run:` block, which is the part worth having — a CI script is shell nobody
 * reviews as carefully as the code it checks, and the first draft of this
 * repository's workflow had an `A && B || C` that is not if-then-else and would
 * have written two different values into the same output.
 *
 * Exits 0 with a message when there are no workflows yet, so this is safe to
 * wire into lint before one exists.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const VERSION = '1.7.7';
const IMAGE = `rhysd/actionlint:${VERSION}`;
const DIR = '.github/workflows';

export function isPinnedVersion(versionOutput) {
  return versionOutput?.split('\n')[0]?.trim() === VERSION;
}

export function ciMismatch(versionOutput, env) {
  if (!env.CI || isPinnedVersion(versionOutput)) return null;
  const found = versionOutput?.split('\n')[0]?.trim() || 'none';
  return `actionlint on PATH is ${found}, this script pins ${VERSION}. On CI the Docker fallback would pull from Docker Hub; align ACTIONLINT_VERSION in .github/workflows/pull-request.yml with VERSION in scripts/lint-actions.mjs.`;
}

function main() {
  if (!existsSync(DIR) || readdirSync(DIR).every((f) => !/\.ya?ml$/.test(f))) {
    console.log(`actionlint: no workflows in ${DIR} yet — nothing to check.`);
    return 0;
  }

  const local = spawnSync('actionlint', ['-version'], { encoding: 'utf8' });
  if (local.status === 0 && isPinnedVersion(local.stdout)) {
    return spawnSync('actionlint', [], { stdio: 'inherit' }).status ?? 1;
  }

  const mismatch = ciMismatch(local.status === 0 ? local.stdout : undefined, process.env);
  if (mismatch != null) {
    console.error(mismatch);
    return 1;
  }

  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
    console.error('Docker is not running, and actionlint runs in a container.');
    console.error('Start Docker and try again.');
    return 1;
  }

  const result = spawnSync(
    'docker',
    ['run', '--rm', '--volume', `${process.cwd()}:/repo`, '--workdir', '/repo', IMAGE],
    { stdio: 'inherit' },
  );
  return result.status ?? 1;
}

if (process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
