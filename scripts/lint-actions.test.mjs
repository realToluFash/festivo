import { describe, expect, it } from 'vitest';

import { isPinnedVersion, VERSION } from './lint-actions.mjs';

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
