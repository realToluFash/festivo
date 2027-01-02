import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const a = 'a'.repeat(40);
const b = 'b'.repeat(40);
const c = 'c'.repeat(40);

const newRecord = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'deploy-healthy-')), '.healthy-shas');
  const run = (...args) =>
    spawnSync('bash', ['deploy/healthy.sh', ...args], {
      env: { PATH: process.env.PATH, DEPLOY_HEALTHY_FILE: file },
      encoding: 'utf8',
    });
  const read = () => readFileSync(file, 'utf8');
  return { run, read };
};

describe('deploy/healthy.sh', () => {
  it('records the first healthy SHA with no previous', () => {
    const { run, read } = newRecord();
    expect(run('record', a).status).toBe(0);
    expect(read()).toBe(`current=${a}\n`);
  });

  it('moves current into previous on a different SHA, rollback included', () => {
    const { run, read } = newRecord();
    run('record', a);
    run('record', b);
    expect(read()).toBe(`current=${b}\nprevious=${a}\n`);
    run('record', a);
    expect(read()).toBe(`current=${a}\nprevious=${b}\n`);
  });

  it('keeps the previous distinct SHA when the same SHA is redeployed', () => {
    const { run, read } = newRecord();
    run('record', a);
    run('record', b);
    run('record', b);
    expect(read()).toBe(`current=${b}\nprevious=${a}\n`);
    run('record', c);
    expect(read()).toBe(`current=${c}\nprevious=${b}\n`);
  });

  it('rejects anything but a full SHA and leaves the record as it was', () => {
    const { run, read } = newRecord();
    run('record', a);
    expect(run('record', 'abc123').status).toBe(1);
    expect(read()).toBe(`current=${a}\n`);
  });
});

describe('deploy/deploy.sh', () => {
  it('records the SHA only after the last health-checked step', () => {
    const script = readFileSync('deploy/deploy.sh', 'utf8');
    const lastUp = script.lastIndexOf('up -d --wait --remove-orphans');
    const record = script.indexOf('healthy.sh" record "$sha"');
    expect(lastUp).toBeGreaterThan(-1);
    expect(record).toBeGreaterThan(lastUp);
  });
});
