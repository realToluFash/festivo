#!/usr/bin/env node
// `just up` and `just psql` on a stack that uses the machine's shared services (sc-158892): `up`
// brings them and the stack's database up first, `psql` names the stack's own database. A stack
// of its own, a developer's laptop, is left as it was.
import { spawnSync } from 'node:child_process';
import { ensureShared, stackPsql } from './qa-env.mjs';

const [command = 'up'] = process.argv.slice(2);
try {
  if (command === 'up') {
    ensureShared(process.cwd());
  } else if (command === 'psql') {
    const args = stackPsql(process.cwd()).filter((arg) => arg !== '-T');
    process.exit(spawnSync('docker', args, { stdio: 'inherit' }).status ?? 1);
  } else {
    throw new Error(`unknown command ${command}: up, psql`);
  }
} catch (error) {
  process.stderr.write(`\n✗ ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
