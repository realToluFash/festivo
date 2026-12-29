import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join('src', ...path), 'utf8');

describe("a tablet's message box rests where the product's does (sc-203546, qa2's #207573)", () => {
  it('leaves 22 under it both ways up, clearing the home bar once', () => {
    const screen = read('demo', 'messages', 'MessagesScreen.tsx');
    expect(screen).toContain('const PANE_FOOT = 22;');
    expect(screen).toContain('paddingBottom: landscape ? PANE_FOOT : insets.bottom + PANE_FOOT,');
  });

  it('matches the product, whose upright screen clears the bar and whose panel does on its side', () => {
    const product = read('components', 'messages', 'EventMessages.tsx');
    expect(product).toContain('const PANE_FOOT = 22;');
    expect(product).toMatch(/\bpane: \{[^}]*paddingBottom: PANE_FOOT \}/u);
    expect(read('components', 'bodyEdges.ts')).toContain(
      "kind === 'tabletPortrait' ? ['left', 'right', 'bottom'] : ['right']",
    );
    expect(read('components', 'listFrame.ts')).toContain(
      'marginBottom: Math.max(insets.bottom, tokens.spaceMd)',
    );
  });
});
