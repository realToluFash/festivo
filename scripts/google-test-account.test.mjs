import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { filesHolding, googleAccount, maskingStream, maskText, scrub } from './qa-env.mjs';

const SECRET = 'hunter2 Zq9"\\&!';

test('both values present', () => {
  const env = 'A=1\nGOOGLE_TEST_ACCOUNT_EMAIL=a@b.test\nGOOGLE_TEST_ACCOUNT_PASSWORD="x y"\n';
  expect(googleAccount(env)).toEqual({ email: 'a@b.test', password: 'x y' });
});

test('a missing or empty value names the variable, the runbook and no value', () => {
  const refused = () =>
    googleAccount('GOOGLE_TEST_ACCOUNT_EMAIL=a@b.test\nGOOGLE_TEST_ACCOUNT_PASSWORD=\n');
  expect(refused).toThrow(/GOOGLE_TEST_ACCOUNT_PASSWORD.*google-sign-in-credentials\.md/);
  expect(refused).not.toThrow(/a@b\.test/);
  expect(() => googleAccount('')).toThrow(/EMAIL and GOOGLE_TEST_ACCOUNT_PASSWORD/);
});

test('masks the value in its plain, encoded and escaped forms', () => {
  const encoded = encodeURIComponent(SECRET);
  const escaped = JSON.stringify(SECRET).slice(1, -1);
  expect(new Set([SECRET, encoded, escaped]).size).toBe(3);
  for (const form of [SECRET, encoded, escaped]) {
    expect(maskText(`before ${form} after`, SECRET)).toBe('before ******** after');
  }
});

test('masks a value split across stream chunks', () => {
  let out = '';
  const mask = maskingStream(SECRET, (t) => (out += t));
  for (const part of ['abc hunt', 'er2 Zq', '9"\\&! def']) mask.push(part);
  mask.end();
  expect(out).toBe('abc ******** def');
});

test('finds and scrubs the files that hold the value, listing only paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'google-'));
  writeFileSync(join(dir, 'maestro.log'), `Input text ${SECRET}\n`);
  writeFileSync(join(dir, 'clean.log'), 'nothing\n');
  expect(filesHolding([dir], SECRET)).toEqual([join(dir, 'maestro.log')]);
  scrub([dir], SECRET);
  expect(filesHolding([dir], SECRET)).toEqual([]);
  expect(readFileSync(join(dir, 'maestro.log'), 'utf8')).not.toContain(SECRET);
});
