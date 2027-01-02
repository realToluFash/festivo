import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join('src', ...path), 'utf8');

describe("a phone message with no box clears the home bar (sc-203546, qa2's #221337)", () => {
  it('keeps the bar clear under the stream when nothing stands at the foot', () => {
    const screen = read('demo', 'messages', 'MessagesScreen.tsx');
    const phone = screen.slice(
      screen.indexOf('function PhoneConversation('),
      screen.indexOf('function PaneConversation('),
    );
    expect(phone).toContain(
      '{parts.foot == null && !keysUp && <View style={{ height: insets.bottom }} />}',
    );
  });

  it('matches the product, which pads the page by the bar where no box does', () => {
    expect(read('components', 'messages', 'EventMessages.tsx')).toContain(
      'paddingBottom: keysUp || footRoom > 0 ? 0 : insets.bottom',
    );
  });
});

describe("a phone's Who it reached keeps clear of a bar or a camera at either side (sc-224596, lead's #224635)", () => {
  it('insets the page by the sides, outside its own padding', () => {
    expect(read('demo', 'messages', 'MessagesScreen.tsx')).toMatch(
      /m\.open\.kind === 'reached' \? \(\s+<View\s+style=\{\[styles\.fill, \{ paddingTop: insets\.top \}, sideInsets\('phone', insets\)\]\}\s*>\s+<View style=\{\[styles\.fill, styles\.phoneReached\]\}>/u,
    );
  });
});
