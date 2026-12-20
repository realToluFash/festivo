import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const demo = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');

const styleOf = (source: string, name: string) => {
  const line = source.split('\n').find((row) => row.trimStart().startsWith(`${name}: {`));
  return line ?? '';
};

describe('the phone Messages list’s top (sc-141291)', () => {
  it('opens 14 pt under the event’s head, as the demo’s phone list does', () => {
    expect(styleOf(demo, 'phoneList')).toContain('paddingTop: 14');
    expect(styleOf(messages, 'phoneList')).toContain('paddingTop: 14');
  });

  it('is the scrolling list’s own padding, so it scrolls away with the title', () => {
    expect(messages).toMatch(
      /contentContainerStyle=\{\[\s*styles\.phoneList,[\s\S]{0,140}?\]\}[^<>]*>\s*(?:<HoldsAbove[^<>]*>)?\{listColumn\}/,
    );
  });

  it('leaves the tablet list’s padding as it was', () => {
    expect(styleOf(messages, 'listBody')).toContain('paddingTop: 22');
  });
});
