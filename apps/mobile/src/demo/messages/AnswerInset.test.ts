import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const product = readFileSync(
  join('src', 'components', 'messages', 'PersonConversation.tsx'),
  'utf8',
);
const scroll = readFileSync(
  join('src', 'components', 'messages', 'ConversationScroll.tsx'),
  'utf8',
);

describe("on a phone a guest's answer box lines up with the bubbles (sc-3976, #192604)", () => {
  it('gives the guest conversation foot the stream’s inset, as the product’s page does', () => {
    expect(screen).toMatch(/streamBody: \{[^}]*paddingHorizontal: tokens\.spaceXxl/u);
    expect(screen).toMatch(/open\.kind === 'guest' && styles\.footInStream/u);
    expect(screen).toMatch(/footInStream: \{ paddingHorizontal: tokens\.spaceXxl \}/u);
    expect(product).toMatch(/phone && \{\s+paddingHorizontal: CONVERSATION_SIDE,/u);
    expect(scroll).toContain('export const CONVERSATION_SIDE = tokens.spaceXxl;');
  });
});
