import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const parts = readFileSync(join('src', 'demo', 'assistant', 'AssistantParts.tsx'), 'utf8');

describe('Assistant in the header grows with the text size (sc-3983, sc-147449)', () => {
  it('draws the pill at least 44 pt and as tall as its words, so its label is never clipped', () => {
    const button = parts.match(
      /export function AssistantButton\([\s\S]*?(<Pill\b[\s\S]*?\/>)/u,
    )?.[1];

    expect(button).toMatch(/height=\{tokens\.sizeHit\}\s*grows\b/u);
    expect(button).toMatch(
      /onPress: \(\) => assistant\.setOpen\(!assistant\.open\), testID: 'assistant\.button'/u,
    );
  });
});
