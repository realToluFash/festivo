import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PAD_UNDER_TOOLS } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const tablet = read('SeatingTablet.tsx');
const segments = read('SeatingSegments.tsx');
const room = read('SeatingRoomSurface.tsx');
const trackHeight = tokens.sizeHitPhonePrimary + 2 * tokens.spaceXxs;

describe('The tablet Seating view switch (sc-203089)', () => {
  it('fits the Floor plan, Tables and List targets to their labels', () => {
    expect(tablet).toMatch(/onPick=\{pickView\}\s+fit\s+testID="seating\.view"/u);
    expect(segments).toContain('segmentFit: { minWidth: SEGMENT_MIN_SIZE }');
  });

  it('leaves each view a 48 dp target inside the padded track', () => {
    expect(segments).toContain('const SEGMENT_MIN_SIZE = tokens.sizeHitPhonePrimary;');
    expect(segments).toContain('const TRACK_PADDING = tokens.spaceXxs;');
    expect(segments).toContain(
      'export const SEATING_SEGMENTS_MIN_HEIGHT = SEGMENT_MIN_SIZE + 2 * TRACK_PADDING;',
    );
    expect(segments).toContain('padding: TRACK_PADDING,');
    expect(segments).toContain('minHeight: SEGMENT_MIN_SIZE,');
    expect(trackHeight - 2 * tokens.spaceXxs).toBe(48);
  });

  it('leaves the room’s top wall clear of the track', () => {
    const wall = Number(room.match(/const WALL = (\d+(?:\.\d+)?);/u)?.[1]);

    expect(room).toContain('strokeWidth={WALL}');
    expect(PAD_UNDER_TOOLS[0] - wall / 2).toBeGreaterThan(tokens.spaceXl + trackHeight);
  });

  it('reserves the whole track height above the room labels', () => {
    expect(room).toContain('const VIEWS_BAND = tokens.spaceXl + SEATING_SEGMENTS_MIN_HEIGHT;');
    expect(room).toContain('w: viewsEnd + tokens.spaceXs, h: VIEWS_BAND');
  });

  it('centres the room’s name beside the track using its height', () => {
    expect(room).toMatch(
      /const NAME_BESIDE_VIEWS =\s+tokens\.spaceXl \+ \(SEATING_SEGMENTS_MIN_HEIGHT - NAME_LINE\) \/ 2 - tokens\.spaceXxs;/u,
    );
    expect(room).toContain('top: NAME_BESIDE_VIEWS,');
  });

  it('finds the plan again at each touch, as the column may have scrolled since (sc-203931)', () => {
    expect(room).toMatch(
      /onStartShouldSetResponderCapture=\{\(e\) => \{\s+measure\(\);\s+return gestures\.panHandlers\.onStartShouldSetResponderCapture/u,
    );
  });

  it('lets Tables and List scroll inside a column that scrolls (sc-203931)', () => {
    for (const file of ['SeatingTables.tsx', 'SeatingTabletList.tsx'])
      expect(read(file)).toContain('nestedScrollEnabled');
  });
});
