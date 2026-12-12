#!/usr/bin/env node
// A stack bind-mounts the checkout, so a composer.lock that gained a package while vendor/ did
// not boots every PHP service into "Class not found" under restart: unless-stopped.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_DIR = 'services/api';

function versions(packages) {
  return new Map(packages.map((entry) => [entry.name, entry.version]));
}

export function stalePackages(root) {
  const lockPath = join(root, API_DIR, 'composer.lock');
  if (!existsSync(lockPath)) return [];
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const wanted = versions([...lock.packages, ...(lock['packages-dev'] ?? [])]);
  const installedPath = join(root, API_DIR, 'vendor/composer/installed.json');
  const installed = existsSync(installedPath)
    ? versions(JSON.parse(readFileSync(installedPath, 'utf8')).packages ?? [])
    : new Map();
  return [...wanted].filter(([name, version]) => installed.get(name) !== version).map(([n]) => n);
}

export function ensurePhpPackages(root) {
  const stale = stalePackages(root);
  if (stale.length === 0) return false;
  console.log(`PHP packages out of step with composer.lock (${stale.join(', ')}): installing`);
  const result = spawnSync('node', ['scripts/php-tool.mjs', 'composer', 'install'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) ensurePhpPackages(process.cwd());
