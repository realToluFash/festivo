import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { NO_WIDTHS, stripShown, widthLaid } from '../../kit/seatingStrip.ts';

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

describe('the room takes its strip from the widths it lays out (sc-204115)', () => {
  const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');
  const body = (name: string) => {
    const start = tablet.indexOf(`\nfunction ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return tablet.slice(start, tablet.indexOf('\n}\n', start));
  };

  it('moves the tools out on the strip’s answer, not on the text size alone', () => {
    expect(body('useStrip')).toContain('shown: stripShown(fontScale, widths)');
    expect(body('RoomArea')).toContain('const out = strip.shown;');
    expect(body('RoomArea')).not.toContain('atAccessibilitySizes');
  });

  it('hands both rooms the same strip', () => {
    const rooms = tablet.match(/<RoomArea\b[\s\S]*?\/>/g) ?? [];

    expect(tablet.match(/= useStrip\(\)/g)).toHaveLength(1);
    expect(rooms).toHaveLength(2);
    for (const room of rooms) expect(room).toContain('strip={strip}');
  });

  it('keeps each width under its own name', () => {
    for (const [report, part] of [
      ['onViews', 'views'],
      ['onPrint', 'print'],
      ['onRoom', 'room'],
    ])
      expect(body('useStrip')).toContain(
        `${report}: (width: number) => setWidths((now) => widthLaid(now, '${part}', width))`,
      );
  });

  it('reports the views and Print while they lie over the plan', () => {
    expect(body('RoomOverlays')).toMatch(
      /onLayout=\{\(e\) => onViews\(e\.nativeEvent\.layout\)\}>\s*<ViewSwitch /,
    );
    expect(body('RoomOverlays')).toMatch(
      /onLayout=\{\(e\) => onPrint\(e\.nativeEvent\.layout\)\}>\s*<PrintButton /,
    );
    expect(body('RoomArea')).toMatch(/onViews=\{\([^)]*\) => \{[^}]*strip\.onViews\(width\);/);
    expect(body('RoomArea')).toMatch(/onPrint=\{\([^)]*\) => \{[^}]*strip\.onPrint\(width\);/);
  });

  it('reports the views and Print while they sit in the strip', () => {
    expect(body('RoomOutside')).toMatch(
      /onLayout=\{\(e\) => strip\.onViews\(e\.nativeEvent\.layout\.width\)\}>\s*<ViewSwitch /,
    );
    expect(body('RoomOutside')).toMatch(
      /onLayout=\{\(e\) => strip\.onPrint\(e\.nativeEvent\.layout\.width\)\}>\s*<PrintButton /,
    );
  });

  it('reports the room’s own width with the tools in it and out of it', () => {
    expect(body('RoomArea').match(/strip\.onRoom\(e\.nativeEvent\.layout\.width\)/g)).toHaveLength(
      2,
    );
  });
});
