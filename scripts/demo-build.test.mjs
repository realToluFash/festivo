import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  Refused,
  asked,
  emptied,
  needsPackages,
  standIn,
  stop,
  withoutApi,
} from './demo-build.mjs';

describe('demo-build', () => {
  let at;
  beforeEach(() => {
    at = mkdtempSync(join(tmpdir(), 'demo-build-test-'));
  });
  afterEach(() => rmSync(at, { recursive: true, force: true }));

  const put = (path, text = '') => {
    mkdirSync(dirname(join(at, path)), { recursive: true });
    writeFileSync(join(at, path), text);
  };

  it('tells main, a pull request and a commit apart', () => {
    expect(asked('main')).toEqual({ kind: 'main' });
    expect(asked('#8807')).toEqual({ kind: 'pull', number: 8807 });
    expect(asked('b58baae9ad')).toEqual({ kind: 'commit', sha: 'b58baae9ad' });
    expect(() => asked('--output=x')).toThrow(Refused);
    expect(() => asked(undefined)).toThrow(Refused);
  });

  it('empties the last build but keeps every packages folder', () => {
    put('apps/web/src/Old.tsx');
    put('apps/web/node_modules/a/index.js');
    put('node_modules/b/index.js');
    put('.serve/app.log');
    emptied(at);
    expect(
      ['apps/web/src', 'apps/web/node_modules/a/index.js'].map((p) => existsSync(join(at, p))),
    ).toEqual([false, true]);
    expect(existsSync(join(at, 'node_modules/b/index.js'))).toBe(true);
    expect(existsSync(join(at, '.serve/app.log'))).toBe(true);
  });

  it('installs again only when the lock file differs from the installed one', () => {
    put('package-lock.json', '{}');
    expect(needsPackages(at)).toBe(true);
    put('node_modules/.demo-lock', 'another');
    expect(needsPackages(at)).toBe(true);
    put('node_modules/.demo-lock', createHash('sha256').update('{}').digest('hex'));
    expect(needsPackages(at)).toBe(false);
  });

  it('answers every request as nobody signed in', async () => {
    const server = standIn().listen(0, '127.0.0.1');
    await new Promise((done) => server.once('listening', done));
    const url = `http://127.0.0.1:${server.address().port}/api/auth/refresh`;
    const refused = await fetch(url, { method: 'POST', body: '{}' });
    const asked = await fetch(url, { method: 'OPTIONS' });
    server.close();
    expect([refused.status, asked.status]).toEqual([401, 204]);
    expect(await refused.json()).toMatchObject({ status: 401 });
  });

  it('ends only when asked by the token it was started with', async () => {
    let ended = 0;
    const server = standIn('secret', () => (ended += 1)).listen(0, '127.0.0.1');
    await new Promise((done) => server.once('listening', done));
    const at = `http://127.0.0.1:${server.address().port}`;
    const wrong = await fetch(`${at}/guess`, { method: 'DELETE' });
    const looked = await fetch(`${at}/secret`);
    expect([wrong.status, looked.status, ended]).toEqual([401, 200, 0]);
    await fetch(`${at}/secret`, { method: 'DELETE' });
    server.close();
    expect(ended).toBe(1);
  });

  it('leaves the web client no API to reach', () => {
    const config = withoutApi({ apiBaseUrl: 'http://localhost:8080', environment: 'development' });
    expect(config).toMatchObject({
      apiBaseUrl: 'http://localhost:8482',
      environment: 'development',
    });
  });

  it('stops nothing when it started nothing', async () => {
    expect(await stop(at)).toBe(false);
  });
});
