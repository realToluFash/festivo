import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();

// Docker's json-file shape with the labels our x-logging sets: attrs sits before time.
const line = (text, days) =>
  `${JSON.stringify({ log: `${text}\n`, stream: 'stdout', attrs: { a: 'b' }, time: daysAgo(days) })}\n`;

const sweep = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'log-sweep-'));
  mkdirSync(join(dir, 'abc'));
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(dir, 'abc', name), content);
  const out = execFileSync('bash', ['deploy/log-sweep/sweep.sh'], {
    env: { PATH: process.env.PATH, LOG_DIR: dir, SWEEP_ONCE: 'true' },
    encoding: 'utf8',
  });
  return { out, read: (name) => readFileSync(join(dir, 'abc', name), 'utf8') };
};

describe('the log sweep (sc-154706)', () => {
  it('removes lines older than 30 days from a rotated file and keeps the rest whole', () => {
    const kept = line('new one', 2) + line('new two', 0);
    const { read } = sweep({ 'abc-json.log.2': line('old one', 45) + line('old two', 31) + kept });
    expect(read('abc-json.log.2')).toBe(kept);
  });

  it('never touches the live file, which Docker writes at its own offset', () => {
    const content = line('old', 45) + line('new', 1);
    const { out, read } = sweep({ 'abc-json.log': content });
    expect(read('abc-json.log')).toBe(content);
    expect(out).toBe('');
  });

  it('leaves a file with nothing old untouched', () => {
    const content = line('a', 3) + line('b', 1);
    const { out, read } = sweep({ 'abc-json.log.1': content });
    expect(read('abc-json.log.1')).toBe(content);
    expect(out).toBe('');
  });

  it('keeps a line it cannot read, and everything after it', () => {
    const rest = 'not json\n' + line('later', 50);
    const { read } = sweep({ 'abc-json.log.1': line('old', 40) + rest });
    expect(read('abc-json.log.1')).toBe(rest);
  });

  it('empties a file whose lines are all old', () => {
    const { read } = sweep({ 'abc-json.log.3': line('a', 60) + line('b', 40) });
    expect(read('abc-json.log.3')).toBe('');
  });
});
