#!/usr/bin/env node
// The just recipes on a stack using the machine's shared services (sc-158892). `lock` closes the
// databases the stack just made to other stacks; `down-hard` keeps only its old Postgres volume.
// A stack of its own, a developer's laptop, is left as it was.
import { spawnSync } from 'node:child_process';
import { downHardShared, ensureShared, lockShared, stackPsql } from './qa-env.mjs';

const [command = 'up'] = process.argv.slice(2);
try {
  if (command === 'up') {
    ensureShared(process.cwd());
  } else if (command === 'psql') {
    const args = stackPsql(process.cwd()).filter((arg) => arg !== '-T');
    process.exit(spawnSync('docker', args, { stdio: 'inherit' }).status ?? 1);
  } else if (command === 'lock') {
    lockShared(process.cwd());
  } else if (command === 'down-hard') {
    if (!downHardShared(process.cwd())) {
      process.exit(
        spawnSync('docker', ['compose', 'down', '-v'], { stdio: 'inherit' }).status ?? 1,
      );
    }
  } else {
    throw new Error(`unknown command ${command}: up, psql, lock, down-hard`);
  }
} catch (error) {
  process.stderr.write(`\n✗ ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
