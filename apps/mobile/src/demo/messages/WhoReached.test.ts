import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const text = readFileSync(join(__dirname, 'WhoReached.tsx'), 'utf8');
const textTags = (part: string) =>
  [...part.matchAll(/(?<![\w.])<Text\b[^>]*>/gu)].map(([tag]) => tag);

describe('who it reached is drawn in lines of whole points (sc-129828)', () => {
  it("gives each reach line's Text wholeLines", () => {
    const reachLines = /\{person\.lines\.map\(([\s\S]*?)\n {10}\)\)\}/u.exec(text)?.[1] ?? '';

    expect(
      textTags(reachLines),
      'At 14 × 1.4 a line is 19.6 pt, and Android on a tablet on its side clips the last word (qa4, #133921).',
    ).toEqual([
      expect.stringMatching(/\bwholeLines=\{1\.4\}/u),
      expect.stringMatching(/\bwholeLines=\{1\.4\}/u),
    ]);
  });

  it('sets no line height of its own in any style', () => {
    const styles = text.slice(text.indexOf('const styles = StyleSheet.create('));

    expect(styles).not.toMatch(/lineHeight/u);
  });
});
