import type { EdgeInsets } from 'react-native-safe-area-context';
import { tokens } from '../theme/tokens.ts';
import { keysOver } from './keyboard.ts';

/** On an Android phone the card itself runs on under the keys; everywhere else the avoiding view lifts it. */
export function sheetUnderKeys(os: string, phone: boolean): boolean {
  return phone && os === 'android';
}

/** How far the keys reach up into the sheet's window: null while they are down, 0 where the avoiding view lifts it. */
export function sheetKeysCover({
  underKeys,
  keysUp,
  windowHeight,
  keysTop,
}: {
  underKeys: boolean;
  keysUp: boolean;
  windowHeight: number | null;
  keysTop: number | null;
}): number | null {
  if (!keysUp) return null;
  if (!underKeys || windowHeight == null) return 0;

  return keysOver({ y: 0, height: windowHeight }, keysTop);
}

export const SHEET_FOOT = 34;
export const NAV_BAR_CLEAR = 16;

/** The space under a layer sheet's last control: iOS keeps 34; on an Android phone it is never less, and clears the navigation bar by 16 (sc-7579, sc-108769). */
export function layerSheetFoot({
  os,
  phone,
  bottomInset,
}: {
  os: string;
  phone: boolean;
  bottomInset: number;
}): number {
  return phone && os === 'android' ? Math.max(SHEET_FOOT, bottomInset + NAV_BAR_CLEAR) : SHEET_FOOT;
}

export interface SheetPadding {
  scrimTop: number;
  scrimLeft: number;
  scrimRight: number;
  scrimBottom: number;
  frameBottom: number;
}

/** A phone's sheet is flush with the bottom and the side insets, a tablet's card clear of every edge (sc-8606). */
export function sheetPadding({
  phone,
  keysCover,
  insets,
}: {
  phone: boolean;
  /** How far the keys reach up into the sheet's window, or null while they are down. */
  keysCover: number | null;
  insets: EdgeInsets;
}): SheetPadding {
  if (phone) {
    return {
      scrimTop: insets.top,
      scrimLeft: insets.left,
      scrimRight: insets.right,
      scrimBottom: 0,
      // The card runs on under the keys, so a rounding of where they start shows card, never the screen behind (sc-9472).
      frameBottom: keysCover ?? insets.bottom,
    };
  }

  return {
    scrimTop: Math.max(tokens.spaceXxl, insets.top),
    scrimLeft: Math.max(tokens.spaceXxl, insets.left),
    scrimRight: Math.max(tokens.spaceXxl, insets.right),
    scrimBottom: tabletSheetFoot({ keysUp: keysCover != null, bottomInset: insets.bottom }),
    frameBottom: 0,
  };
}

/** A tablet sheet's foot keeps clear of the taskbar or the home indicator as its top keeps clear of the status bar; with the keys up the avoiding view's padding already holds that strip (sc-112050). */
export function tabletSheetFoot({
  keysUp,
  bottomInset,
}: {
  keysUp: boolean;
  bottomInset: number;
}): number {
  return (keysUp ? 0 : bottomInset) + tokens.spaceXxl;
}

/** A task screen's sheet on a tablet sits 20 clear of the system bars at its top and its foot (sc-112050). */
export function taskSheetScrim({ keysUp, insets }: { keysUp: boolean; insets: EdgeInsets }): {
  paddingTop: number;
  paddingBottom: number;
} {
  return {
    paddingTop: insets.top + tokens.spaceXxl,
    paddingBottom: tabletSheetFoot({ keysUp, bottomInset: insets.bottom }),
  };
}

/** Which sheets have their own window up, so a sheet opened as another leaves waits for that window to go (sc-23267). */
export interface SheetWindows {
  raise: (id: string) => void;
  lower: (id: string) => void;
  /** True while another sheet's window is up and this one's is not. */
  waits: (id: string) => boolean;
  /** Settles once no sheet's window is up, so what iOS presents next is not taken down with a window still going. */
  cleared: () => Promise<void>;
  subscribe: (heard: () => void) => () => void;
}

export function sheetWindows(): SheetWindows {
  const up = new Set<string>();
  const listeners = new Set<() => void>();
  const told = () => listeners.forEach((heard) => heard());

  return {
    raise: (id) => {
      if (up.has(id)) return;
      up.add(id);
      told();
    },
    lower: (id) => {
      if (up.delete(id)) told();
    },
    waits: (id) => !up.has(id) && up.size > 0,
    cleared: () =>
      new Promise((done) => {
        if (up.size === 0) {
          done();
          return;
        }
        const heard = () => {
          if (up.size > 0) return;
          listeners.delete(heard);
          done();
        };
        listeners.add(heard);
      }),
    subscribe: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
  };
}

/** The top of a phone sheet a drag that moves it starts in, Apple's minimum hit target (sc-27948). */
export const SHEET_DRAG_STRIP = 44;

/** Whether a finger that landed `from` below the sheet's top landed in its strip. */
export function sheetStripHas(from: number): boolean {
  return from >= 0 && from <= SHEET_DRAG_STRIP;
}

/** One finger landing in the strip holds the sheet's drag, unless the sheet is scrolled away from its top: it goes back to the top before it closes (sc-95217). */
export function sheetTouchHolds({
  from,
  touches,
  scrolled,
}: {
  from: number;
  touches: number;
  scrolled: boolean;
}): boolean {
  return touches === 1 && !scrolled && sheetStripHas(from);
}

/** A drag that lands in the strip and moves more down or up than across moves the sheet; `from` is where the finger landed, measured from the sheet's top. */
export function sheetDragStarts({
  from,
  dx,
  dy,
}: {
  from: number;
  dx: number;
  dy: number;
}): boolean {
  return sheetStripHas(from) && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx);
}

/** How fast the finger was moving down as it let go, in pt per ms, over its last tenth of a second. */
export function sheetDragSpeed(
  moves: readonly { y: number; t: number }[],
  letGo: { y: number; t: number },
): number {
  const first = [...moves, letGo].find((sample) => letGo.t - sample.t <= 100) ?? letGo;
  if (letGo.t === first.t) return 0;

  return (letGo.y - first.y) / (letGo.t - first.t);
}

/** Let go at half the height the keys leave showing, or still moving down at 1,000 pt a second (vy is pt per ms), it closes; a held sheet never does (sc-25667). */
export function sheetDragCloses({
  dy,
  vy,
  height,
  keysCover,
  held,
}: {
  dy: number;
  vy: number;
  height: number;
  /** How far the keys reach up into the sheet, or null while they are down. */
  keysCover: number | null;
  held: boolean;
}): boolean {
  return !held && (dy >= (height - (keysCover ?? 0)) / 2 || vy >= 1);
}
