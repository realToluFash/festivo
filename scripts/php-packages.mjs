#!/usr/bin/env node
// A stack bind-mounts the checkout, so a composer.lock that gained a package while vendor/ did
// not boots every PHP service into "Class not found" under restart: unless-stopped.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { clearApiCache, stalePackages } from './qa-env.mjs';

export function ensurePhpPackages(root) {
  const stale = stalePackages(root);
  if (stale.length === 0) return false;
  console.log(`PHP packages out of step with composer.lock (${stale.join(', ')}): installing`);
  const result = spawnSync('node', ['scripts/php-tool.mjs', 'composer', 'install'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  // A worker restarting while composer ran compiled a container against the old vendor.
  clearApiCache(root);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) ensurePhpPackages(process.cwd());
