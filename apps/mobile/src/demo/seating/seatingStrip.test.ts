import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { NO_WIDTHS, stripShown, widthLaid } from './seatingStrip.ts';

describe('the strip above the tablet’s room (sc-204115)', () => {
  it('stays away while the views and Print fit side by side with the gap between them', () => {
    expect(stripShown(1.5, { views: 300, print: 92, room: 432 })).toBe(false);
  });

  it('comes in as soon as they do not fit, at the same text size', () => {
    expect(stripShown(1.5, { views: 300, print: 92, room: 431 })).toBe(true);
    expect(stripShown(1, { views: 300, print: 92, room: 431 })).toBe(true);
  });

  it('is always there from the accessibility text sizes', () => {
    expect(stripShown(1.7, NO_WIDTHS)).toBe(true);
    expect(stripShown(2, { views: 300, print: 92, room: 900 })).toBe(true);
  });

  it('waits for all three widths', () => {
    expect(stripShown(1.5, { views: 300, print: 0, room: 200 })).toBe(false);
  });

  it('keeps a width that only rounded differently, and takes a new one', () => {
    const laid = { views: 300, print: 92, room: 432 };

    expect(widthLaid(laid, 'views', 300.6)).toBe(laid);
    expect(widthLaid(laid, 'views', 340)).toEqual({ ...laid, views: 340 });
  });
});

describe('the way back to the strip (sc-204115)', () => {
  const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

  it('pins it at the top of the column that scrolls', () => {
    expect(read('SeatingTablet.tsx')).toMatch(
      /stickyHeaderIndices=\{controls === false \? \[\] : \[0\]\}[^>]*>\s*\{controls\}/,
    );
  });

  it('keeps its row inside the pinned part, whose own layout React Native replaces', () => {
    expect(read('SeatingTablet.tsx')).toMatch(
      /<View style=\{styles\.stripPinned\}>\s*<View style=\{styles\.strip\}/,
    );
  });

  it('holds the column only from the plan, by the fingers that began on it', () => {
    const room = read('SeatingRoom.tsx');

    expect(read('SeatingTablet.tsx')).not.toContain('onTouchStart');
    expect(room).toMatch(/onTouchStart=\{\(e\) => \{[^}]*\}\) => fingers\.add\(identifier\)\);/);
    expect(room).toContain('onHold?.(fingers.size > 0);');
    expect(room).toMatch(/onTouchEnd=\{lift\}\s+onTouchCancel=\{lift\}/);
  });

  it('lets Tables and List scroll inside that column on Android', () => {
    expect(read('SeatingViews.tsx').match(/nestedScrollEnabled/g)).toHaveLength(2);
  });
});
