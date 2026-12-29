import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const parts = readFileSync(join('src', 'demo', 'assistant', 'AssistantParts.tsx'), 'utf8');

describe('From 135% text the composer scrolls under the conversation (sc-3983 #178163)', () => {
  it('pins the composer only below the header’s threshold', () => {
    expect(parts).toMatch(/\{!large && \(\s*<View\s*style=\{styles\.foot\}[\s\S]*?\{composer\}/u);
  });

  it('puts the composer at the conversation’s foot, after the offers and before the demo’s box', () => {
    expect(parts).toMatch(
      /\{large && offering && \([\s\S]*?\{large && \(\s*<View ref=\{composerAt\}[^>]*>\s*\{composer\}[\s\S]*?<RunDemo/u,
    );
  });

  it('ends a new turn at the sheet’s foot rather than scrolling to the composer', () => {
    expect(parts).toMatch(/if \(large && bringUp\(talkEnd\.current\)\) return;/u);
  });

  it('brings the field into sight above the keys', () => {
    expect(parts).toMatch(/if \(large && keysUp\.current\) bringUp\(composerAt\.current\);/u);
    expect(parts).toMatch(/onContentSizeChange=\{\(\) => toComposer\(\)\}/u);
  });
});
