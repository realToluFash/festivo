import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const text = read('WhoReached.tsx');
const row = read('ReachLineRow.tsx');
const reachLines = row.slice(
  row.indexOf('export function ReachLineRow'),
  row.indexOf('const styles'),
);
const textTags = (part: string) =>
  [...part.matchAll(/(?<![\w.])<Text\b[^>]*>/gu)].map(([tag]) => tag);

describe('who it reached is drawn in lines of whole points (sc-129828)', () => {
  it('draws every reach line, in both demo panels, from one ReachLineRow', () => {
    for (const panel of [text, read('AutomaticSent.tsx')]) {
      expect(panel).toMatch(
        /\{person\.lines\.map\(\(line\) => \(\s*<ReachLineRow key=\{line\.word\} line=\{line\}/u,
      );
    }
  });

  it("gives each reach line's Text wholeLines", () => {
    expect(
      textTags(reachLines),
      'At 14 × 1.4 a line is 19.6 pt, and Android on a tablet on its side clips the last word (qa4, #133921).',
    ).toEqual([
      expect.stringMatching(/\bwholeLines=\{1\.4\}/u),
      expect.stringMatching(/\bwholeLines=\{1\.4\}/u),
    ]);
  });

  it("lets a reach line's last Text take the rest of its row", () => {
    const tags = [...reachLines.matchAll(/(?<![\w.])<Text\b[\s\S]*?>/gu)].map(([tag]) => tag);

    expect(
      tags,
      'A Text exactly as wide as it measured drops its last word on an Android tablet on its side (qa2, #135707).',
    ).toEqual([
      expect.stringMatching(/line\.reason == null && styles\.roomy/u),
      expect.stringMatching(/styles\.roomy/u),
    ]);
    expect(row).toMatch(/roomy: \{ flexGrow: 1 \}/u);
  });

  it('sets no line height of its own in any style', () => {
    for (const file of [text, row]) {
      expect(file.slice(file.indexOf('const styles = StyleSheet.create('))).not.toMatch(
        /lineHeight/u,
      );
    }
  });
});
