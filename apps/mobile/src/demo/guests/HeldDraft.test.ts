import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');

describe('Add guest’s draft while the matched guest’s details are open (sc-202199)', () => {
  it('asks before every way out of Guests, the card’s Write to them included', () => {
    expect(screen).toContain("words.step === 'write') leave(onWrite);");
    expect(screen).toContain('leave(() => onConversation(');
    expect(screen).toContain('leave(() => onRemind(guest))');
    expect(screen).not.toMatch(/\bonWrite\(\)/u);
    expect(screen).not.toMatch(/onArea=\{onArea\}/u);
  });

  it('does not ask when Guests itself is pressed, which goes nowhere', () => {
    expect(screen).toMatch(/area === 'guests' \? onArea\(area\) : leave\(/u);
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
