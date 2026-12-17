import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const parts = readFileSync(join('src', 'demo', 'assistant', 'AssistantParts.tsx'), 'utf8');
const frame = readFileSync(join('src', 'demo', 'events', 'EventFrame.tsx'), 'utf8');
const seatRoute = readFileSync(join('src', 'demo', 'assistant', 'SeatRoute.tsx'), 'utf8');
const pill = readFileSync(join('src', 'components', 'SettingsParts.tsx'), 'utf8');

describe('Assistant in the header grows with the text size (sc-3983, sc-147449)', () => {
  it('draws the pill at least 44 pt and as tall as its words, so its label is never clipped', () => {
    expect(parts).toMatch(
      /height=\{tokens\.sizeHit\}\s*grows\s*onPress=\{\(\) => assistant\.setOpen\(!assistant\.open\)\}\s*testID="assistant\.button"/u,
    );
  });

  it('on its own row draws the sides its label is fitted to, so Assistant steps down whole (qa3, #187389)', () => {
    expect(pill).toMatch(/chrome: 2 \* \(tokens\.spaceXxl \+ ring\)/u);
    expect(pill).toMatch(
      /pillFull: \{ alignSelf: 'stretch', paddingHorizontal: tokens\.spaceXxl \}/u,
    );
    expect(parts).toMatch(/full=\{ownRow\}/u);
    expect(frame).toMatch(
      /<AssistantButton assistant=\{assistant\} ownRow=\{assistantUnder\} \/>/u,
    );
  });

  it('draws Seating’s French states with Back, the title and the tab bar in French (qa3, #187391)', () => {
    expect(seatRoute).toMatch(/titleIn: start\.fr \? 'fr' : 'en'/u);
    expect(frame).toMatch(/label: frameWord\('overview'\)/u);
    expect(frame).toMatch(/\{shown\}/u);
  });
});
