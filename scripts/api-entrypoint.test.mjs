import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const run = (...args) => {
  const bin = mkdtempSync(join(tmpdir(), 'api-entrypoint-'));
  const log = join(bin, 'calls');
  for (const name of ['php', 'docker-php-entrypoint']) {
    writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n`);
    chmodSync(join(bin, name), 0o755);
  }
  execFileSync('sh', ['services/api/bin/docker-entrypoint', ...args], {
    env: { PATH: `${bin}:${process.env.PATH}` },
    stdio: 'pipe',
  });
  return readFileSync(log, 'utf8').trim().split('\n');
};

const forgetGone = 'php /app/bin/console app:kitchen-copies:forget-gone --no-interaction';

describe('the API entrypoint', () => {
  it('takes the gone out of the kitchen copies before the server starts (sc-157623)', () => {
    for (const args of [
      ['frankenphp', 'run'],
      ['--config', 'x'],
    ]) {
      const calls = run(...args);
      expect(calls).toContain(forgetGone);
      expect(calls.indexOf(forgetGone)).toBeLessThan(
        calls.indexOf(`docker-php-entrypoint ${args.join(' ')}`),
      );
    }
  });

  it('passes another command straight through', () => {
    expect(run('php', 'bin/console', 'messenger:consume')).toEqual([
      'docker-php-entrypoint php bin/console messenger:consume',
    ]);
  });
});
