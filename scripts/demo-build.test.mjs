import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Refused, asked, emptied, needsPackages, stop, withoutApi } from './demo-build.mjs';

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

  it('leaves the web client no API to reach', () => {
    const config = withoutApi({ apiBaseUrl: 'http://localhost:8080', environment: 'development' });
    expect(config).toMatchObject({ apiBaseUrl: 'http://localhost:9', environment: 'development' });
  });

  it('stops nothing when it started nothing', async () => {
    expect(await stop(at)).toBe(false);
  });
});
