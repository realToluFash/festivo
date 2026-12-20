import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import {
  layerSheetFoot,
  sheetDragCloses,
  sheetDragSpeed,
  sheetDragRises,
  sheetDragStarts,
  sheetKeysCover,
  sheetPadding,
  sheetStripHas,
  sheetTouchHolds,
  sheetWindows,
  tabletSheetScrim,
} from './sheet.ts';

const notched = { top: 59, bottom: 34, left: 0, right: 0 };
const sideways = { top: 0, bottom: 21, left: 59, right: 59 };
const keys = { keysUp: true, windowHeight: 800, keysTop: 509 };
const dragSpeedCases = readFileSync(
  new URL(
    '../../modules/sheet-drag-guard/android/src/test/resources/sheet-drag-speed.csv',
    import.meta.url,
  ),
  'utf8',
)
  .trim()
  .split(/\r?\n/u)
  .slice(1)
  .map((line) => {
    const [name, speed, ...positions] = line.split(',');
    const samples = positions.map((position) => {
      const [time, y] = position.split(':');
      return { t: Number(time), y: Number(y) };
    });
    return { name, speed: Number(speed), samples };
  });

describe('a sheet and the keys', () => {
  it('pads a phone sheet by as much of its window as the keys cover, an iPhone with no avoiding view to replay its layout animation (sc-138190)', () => {
    expect(sheetKeysCover(keys)).toBe(291);
  });

  it('pads nothing for keys that stop short of its window', () => {
    expect(sheetKeysCover({ ...keys, keysTop: 801 })).toBe(0);
  });

  it('has no cover while the keys are down', () => {
    expect(sheetKeysCover({ ...keys, keysUp: false })).toBeNull();
  });
});

describe('a phone sheet', () => {
  it('stays below the status bar', () => {
    expect(sheetPadding({ phone: true, keysCover: null, insets: notched }).scrimTop).toBe(59);
  });

  it('pads its content above the home indicator while the keys are down', () => {
    expect(sheetPadding({ phone: true, keysCover: null, insets: notched }).frameBottom).toBe(34);
  });

  it('pads its content above the keys with the keys up', () => {
    expect(sheetPadding({ phone: true, keysCover: 291, insets: notched }).frameBottom).toBe(291);
  });

  it('pads nothing at the foot when the avoiding view lifts it above the keys', () => {
    expect(sheetPadding({ phone: true, keysCover: 0, insets: notched }).frameBottom).toBe(0);
  });

  it('keeps clear of the side insets on its side', () => {
    expect(sheetPadding({ phone: true, keysCover: null, insets: sideways })).toMatchObject({
      scrimLeft: 59,
      scrimRight: 59,
    });
  });
});

describe('a tablet card', () => {
  it('sits 20 clear of the status bar and keeps the scrim padding at sides with smaller insets', () => {
    expect(sheetPadding({ phone: false, keysCover: null, insets: notched })).toEqual({
      scrimTop: 59 + tokens.spaceXxl,
      scrimLeft: tokens.spaceXxl,
      scrimRight: tokens.spaceXxl,
      scrimBottom: 34 + tokens.spaceXxl,
      frameBottom: 0,
    });
  });

  it('keeps its foot as far clear of the bottom bar with the keys down as its top is of the status bar (sc-112050)', () => {
    const taskbar = { top: 24, bottom: 48, left: 0, right: 0 };

    expect(sheetPadding({ phone: false, keysCover: null, insets: taskbar }).scrimBottom).toBe(
      48 + tokens.spaceXxl,
    );
  });

  it('keeps its foot the scrim padding above the keys', () => {
    expect(sheetPadding({ phone: false, keysCover: 291, insets: notched }).scrimBottom).toBe(
      291 + tokens.spaceXxl,
    );
  });
});

describe('a docked panel in landscape (sc-103134)', () => {
  it('pads its foot above the home indicator while the keys are down', () => {
    expect(
      sheetPadding({ phone: false, docks: true, keysCover: null, insets: sideways }).frameBottom,
    ).toBe(21);
  });

  it('pads its foot above the keys with the keys up, not only by its inset', () => {
    expect(
      sheetPadding({ phone: false, docks: true, keysCover: 291, insets: sideways }).frameBottom,
    ).toBe(291);
  });
});

describe('every tablet sheet (sc-112050)', () => {
  const taskbar = { top: 24, bottom: 48, left: 0, right: 0 };

  it('sits as far clear of the taskbar at its foot as of the status bar at its top', () => {
    const scrim = tabletSheetScrim({ keysUp: false, insets: taskbar });

    expect(scrim).toMatchObject({ paddingTop: 24 + 20, paddingBottom: 48 + 20 });
    expect(scrim.paddingBottom - taskbar.bottom).toBe(scrim.paddingTop - taskbar.top);
  });

  it('is the modal sheet’s scrim too, so a short sheet stays centred between the bars', () => {
    const scrim = tabletSheetScrim({ keysUp: false, insets: taskbar });
    const padding = sheetPadding({ phone: false, keysCover: null, insets: taskbar });

    expect([padding.scrimTop, padding.scrimLeft, padding.scrimRight, padding.scrimBottom]).toEqual([
      scrim.paddingTop,
      scrim.paddingLeft,
      scrim.paddingRight,
      scrim.paddingBottom,
    ]);
  });

  it('keeps 20 above the keys, whose padding already holds the bar’s strip', () => {
    expect(tabletSheetScrim({ keysUp: true, insets: taskbar }).paddingBottom).toBe(20);
  });

  it('keeps 20 at the foot of a screen with no bottom bar', () => {
    expect(tabletSheetScrim({ keysUp: false, insets: notched }).paddingBottom).toBe(34 + 20);
    expect(
      tabletSheetScrim({ keysUp: false, insets: { top: 0, bottom: 0, left: 0, right: 0 } })
        .paddingBottom,
    ).toBe(20);
  });
});

describe('one sheet window at a time', () => {
  it('lets the first sheet up at once', () => {
    expect(sheetWindows().waits('create')).toBe(false);
  });

  it('holds a sheet opened while the switcher’s window is still up, until it has gone', () => {
    const windows = sheetWindows();
    windows.raise('switcher');

    expect(windows.waits('create')).toBe(true);
    windows.lower('switcher');
    expect(windows.waits('create')).toBe(false);
  });

  it('never holds a sheet whose own window is up', () => {
    const windows = sheetWindows();
    windows.raise('create');
    windows.raise('switcher');

    expect(windows.waits('create')).toBe(false);
  });

  it('is clear at once with no window up', async () => {
    await expect(sheetWindows().cleared()).resolves.toBeUndefined();
  });

  it('is clear only once the last window up has gone (sc-72136)', async () => {
    const windows = sheetWindows();
    let clear = false;
    windows.raise('export');
    windows.raise('switcher');
    void windows.cleared().then(() => (clear = true));

    windows.lower('switcher');
    await Promise.resolve();
    expect(clear).toBe(false);
    windows.lower('export');
    await Promise.resolve();
    expect(clear).toBe(true);
  });

  it('tells its listeners only when a window comes or goes', () => {
    const windows = sheetWindows();
    let heard = 0;
    windows.subscribe(() => (heard += 1));

    windows.raise('switcher');
    windows.raise('switcher');
    windows.lower('switcher');
    windows.lower('switcher');

    expect(heard).toBe(2);
  });
});

describe('dragging a sheet down', () => {
  it('starts only in the strip at its top, and only down', () => {
    expect(sheetDragStarts({ from: 10, dx: 0, dy: 20 })).toBe(true);
    expect(sheetDragStarts({ from: 44, dx: 2, dy: 20 })).toBe(true);
    expect(sheetDragStarts({ from: 44, dx: 2, dy: -20 })).toBe(false);
    expect(sheetDragStarts({ from: 45, dx: 0, dy: 20 })).toBe(false);
    expect(sheetDragStarts({ from: -10, dx: 0, dy: 20 })).toBe(false);
    expect(sheetDragStarts({ from: 10, dx: 30, dy: 20 })).toBe(false);
    expect(sheetDragStarts({ from: 10, dx: 0, dy: 4 })).toBe(false);
  });

  it('holds a finger that lands in the strip, from the top edge to 44 pt below it', () => {
    expect(sheetStripHas(0)).toBe(true);
    expect(sheetStripHas(44)).toBe(true);
    expect(sheetStripHas(45)).toBe(false);
    expect(sheetStripHas(-1)).toBe(false);
  });

  it('holds no drag while the sheet is scrolled from its top, even from the strip', () => {
    expect(sheetTouchHolds({ from: 10, touches: 1, scrolled: true })).toBe(false);
  });

  it('holds a drag from the strip with the sheet at its top', () => {
    expect(sheetTouchHolds({ from: 10, touches: 1, scrolled: false })).toBe(true);
  });

  it('holds no drag outside the strip, scrolled or not', () => {
    expect(sheetTouchHolds({ from: 45, touches: 1, scrolled: false })).toBe(false);
    expect(sheetTouchHolds({ from: 45, touches: 1, scrolled: true })).toBe(false);
  });

  it('holds no drag for a second finger', () => {
    expect(sheetTouchHolds({ from: 10, touches: 2, scrolled: false })).toBe(false);
  });

  it('reads the speed over the last tenth of a second before the finger lifts', () => {
    const flick = [0, 20, 40, 60, 80].map((t) => ({ y: t, t }));
    expect(sheetDragSpeed(flick, { y: 100, t: 100 })).toBe(1);
    const slow = [
      { y: 0, t: 0 },
      { y: 90, t: 900 },
    ];
    expect(sheetDragSpeed(slow, { y: 100, t: 1000 })).toBe(0.1);
    const held = [
      { y: 0, t: 0 },
      { y: 60, t: 50 },
    ];
    expect(sheetDragSpeed(held, { y: 60, t: 1050 })).toBe(0);
    expect(sheetDragSpeed([], { y: 5, t: 0 })).toBe(0);
  });

  it.each(dragSpeedCases)('$name', ({ speed, samples }) => {
    const lift = samples.at(-1);
    if (!lift) throw new Error('A drag speed case needs a lift sample.');
    const vy = sheetDragSpeed(samples.slice(0, -1), lift);
    expect(vy).toBeCloseTo(speed, 3);
    expect(sheetDragCloses({ dy: 0, vy, height: 400, keysCover: null, held: false })).toBe(
      speed >= 1,
    );
  });

  it('closes at half the height or on a 1,000 pt/s flick, and springs back short of both', () => {
    const sheet = { height: 400, keysCover: null, held: false };
    expect(sheetDragCloses({ ...sheet, dy: 200, vy: 0 })).toBe(true);
    expect(sheetDragCloses({ ...sheet, dy: 100, vy: 1 })).toBe(true);
    expect(sheetDragCloses({ ...sheet, dy: 100, vy: 0.1 })).toBe(false);
  });

  it('never closes a held sheet', () => {
    expect(sheetDragCloses({ dy: 400, vy: 3, height: 400, keysCover: null, held: true })).toBe(
      false,
    );
  });

  it('takes half of what the keys leave showing, not of the card under them', () => {
    const sheet = { height: 550, keysCover: 300, vy: 0, held: false };
    expect(sheetDragCloses({ ...sheet, dy: 125 })).toBe(true);
    expect(sheetDragCloses({ ...sheet, dy: 124 })).toBe(false);
  });

  it('recognises a short flick with the keys up when intermediate moves are coalesced', () => {
    const start = { y: 20, t: 0 };
    const end = { y: 134, t: 80 };
    const dy = end.y - start.y;
    const sheet = { height: 550, keysCover: 300, held: false };

    expect(sheetDragStarts({ from: 20, dx: 0, dy })).toBe(true);
    expect(sheetDragCloses({ ...sheet, dy, vy: sheetDragSpeed([start], end) })).toBe(true);
    expect(sheetDragCloses({ ...sheet, dy, vy: sheetDragSpeed([start], { ...end, t: 800 }) })).toBe(
      false,
    );
  });
});

describe('the space under a layer sheet’s last control (sc-108769)', () => {
  it('is the larger of 34 and the bottom inset plus 16 on an Android phone', () => {
    expect(layerSheetFoot({ os: 'android', phone: true, bottomInset: 0 })).toBe(34);
    expect(layerSheetFoot({ os: 'android', phone: true, bottomInset: 18 })).toBe(34);
    expect(layerSheetFoot({ os: 'android', phone: true, bottomInset: 48 })).toBe(64);
  });

  it('is 34 on iOS and on a tablet', () => {
    expect(layerSheetFoot({ os: 'ios', phone: true, bottomInset: 48 })).toBe(34);
    expect(layerSheetFoot({ os: 'android', phone: false, bottomInset: 48 })).toBe(34);
  });
});

describe('a drag up from the strip (sc-138190)', () => {
  it('lets the content scroll once it moves more up than across', () => {
    expect(sheetDragRises({ dx: 0, dy: -20 })).toBe(true);
    expect(sheetDragRises({ dx: 4, dy: -9 })).toBe(true);
  });

  it('keeps the hold for a drag down, across or not yet moved', () => {
    expect(sheetDragRises({ dx: 0, dy: 20 })).toBe(false);
    expect(sheetDragRises({ dx: 30, dy: -20 })).toBe(false);
    expect(sheetDragRises({ dx: 0, dy: -4 })).toBe(false);
  });
});
