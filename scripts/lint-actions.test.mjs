import { describe, expect, it } from 'vitest';

import { ciMismatch, isPinnedVersion, VERSION } from './lint-actions.mjs';

describe('an actionlint already on PATH', () => {
  it('is used when it is the pinned version', () => {
    expect(isPinnedVersion(`${VERSION}\ninstalled by downloading from release page\n`)).toBe(true);
  });

  it.each([
    ['another version', '1.7.6\ninstalled by downloading from release page\n'],
    ['a version that only starts the same', `${VERSION}1\n`],
    ['no output', ''],
    ['no process', undefined],
  ])('is not used with %s', (_name, output) => {
    expect(isPinnedVersion(output)).toBe(false);
  });
});

describe('on CI', () => {
  it('fails loudly naming both versions when PATH has another version', () => {
    const message = ciMismatch('1.7.8\n', { CI: 'true' });
    expect(message).toContain('1.7.8');
    expect(message).toContain(VERSION);
  });

  it('fails when actionlint is missing from PATH', () => {
    expect(ciMismatch(undefined, { CI: 'true' })).toContain('none');
  });

  it('goes on with the pinned version', () => {
    expect(ciMismatch(`${VERSION}\n`, { CI: 'true' })).toBeNull();
  });

  it('leaves a laptop on the Docker fallback', () => {
    expect(ciMismatch('1.7.8\n', {})).toBeNull();
  });
});
