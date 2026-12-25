import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { PAD_UNDER_TOOLS } from './SeatingGeometry.ts';
import { VIEWS_HEIGHT } from './SeatingTokens.ts';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

describe('Floor plan, Tables and List on an Android tablet (sc-203089)', () => {
  it('leaves each view a 48 target inside the track', () => {
    expect(VIEWS_HEIGHT - 2 * tokens.spaceXxs).toBe(48);
    expect(read('SeatingParts.tsx')).toContain('{ minHeight: height - 8,');
  });

  it('sizes each view by its words, so Android never squeezes it to its glyph', () => {
    expect(read('SeatingTablet.tsx')).toMatch(
      /height=\{VIEWS_HEIGHT\}\s*glyphs=\{VIEW_GLYPHS\}\s*fit\s*testID="seating\.view"/,
    );
  });

  it('gives With space, Full and All on the List the same 48 targets', () => {
    expect(read('SeatingViews.tsx')).toMatch(
      /height=\{VIEWS_HEIGHT\}\s*fit\s*testID="seating\.listTab"/,
    );
  });

  it('fits the room under the switch, so its track covers no wall', () => {
    const wall = 3;

    expect(PAD_UNDER_TOOLS[0] - wall / 2).toBeGreaterThan(tokens.spaceXl + VIEWS_HEIGHT);
  });

  it('keeps the room’s name and labels clear of the switch’s whole height', () => {
    expect(read('SeatingRoom.tsx')).toContain('const VIEWS_BAND = tokens.spaceXl + VIEWS_HEIGHT;');
  });

  it('centres the room’s name on the switch it sits beside', () => {
    const room = read('SeatingRoom.tsx');

    expect(room).toContain(
      'const NAME_BESIDE_VIEWS = tokens.spaceXl + (VIEWS_HEIGHT - NAME_LINE) / 2 - tokens.spaceXxs;',
    );
    expect(room).toContain('top: NAME_BESIDE_VIEWS,');
  });
});
