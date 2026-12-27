import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import type { AreaKey } from '../events/EventsSample.ts';
import { areaPress } from './HeldDraft.ts';

const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');

describe('Add guest’s draft while the matched guest’s details are open (sc-202199)', () => {
  it('asks before every way out of Guests, the card’s Write to them included', () => {
    expect(screen).toContain("words.step === 'write') leave(onWrite);");
    expect(screen).toContain('leave(() => onConversation(');
    expect(screen).toContain('leave(() => onRemind(guest))');
    expect(screen).not.toMatch(/\bonWrite\(\)/u);
    expect(screen).not.toMatch(/onArea=\{onArea\}/u);
  });

  it('asks at every area but Guests itself, which goes nowhere while Guests is open', () => {
    const asked = (openArea: AreaKey, area: AreaKey) => {
      const onArea = vi.fn();
      const leave = vi.fn();
      areaPress(openArea, onArea, leave)(area);
      expect(onArea).toHaveBeenCalledTimes(leave.mock.calls.length === 0 ? 1 : 0);
      return leave.mock.calls.length === 1;
    };
    expect(asked('guests', 'guests')).toBe(false);
    expect(asked('guests', 'seating')).toBe(true);
    expect(asked('seating', 'guests')).toBe(true);
    expect(asked('seating', 'seating')).toBe(true);
    expect(screen).toContain('areaPress(openArea, onArea, leave)');
    expect(screen).toContain('renderSeat?.(guest, leave)');
  });

  it('draws the form beside the frame both ways round, so a turn keeps what was typed', () => {
    const overlays = screen.slice(
      screen.indexOf('const overlays = ('),
      screen.indexOf('const band ='),
    );
    expect(overlays).not.toMatch(/<AddGuest\b/u);
    expect(screen.match(/<\/EventFrame>\s*\{addForm\}/gu)).toHaveLength(2);
  });
});
