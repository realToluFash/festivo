import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { heldAt } from './heldAt.ts';

describe('The check opens at its heading when the stream is short (sc-184034)', () => {
  it('opens at the end when nothing is held', () => {
    expect(heldAt({ content: 900, height: 200, held: null })).toBe('end');
  });

  it('opens at the held top when the block is taller than the view', () => {
    expect(heldAt({ content: 900, height: 200, held: 400 })).toBe(400);
  });

  it('opens at the end when the held block fits', () => {
    expect(heldAt({ content: 900, height: 600, held: 400 })).toBe(300);
  });

  it('opens at the end before the view has a height', () => {
    expect(heldAt({ content: 900, height: 0, held: 400 })).toBe('end');
  });

  it('holds the check in the tablet pane as well as on the phone', () => {
    const screen = readFileSync(
      join('src', 'demo', 'messages', 'MessagesScreen.tsx'),
      'utf8',
    ).replace(/\s+/gu, ' ');
    const pane = screen.slice(screen.indexOf('function PaneConversation('));
    const phone = screen.slice(
      screen.indexOf('function PhoneConversation('),
      screen.indexOf('function PaneConversation('),
    );
    expect(phone).toContain('useHeldStream(stream, toEnd');
    expect(phone).toContain(
      '<HoldTop.Provider value={checkOnPage || stopRefused ? heldPage.hold : held.hold}>',
    );
    expect(pane).toContain('useHeldStream(stream, toEnd');
    expect(pane).toContain('<HoldTop.Provider value={held.hold}>{parts.stream}</HoldTop.Provider>');
  });
});
