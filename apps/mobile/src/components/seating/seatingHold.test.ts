// @vitest-environment jsdom
import type { ColleagueRing, SeatingPlan } from '@soirely/api-client';
import { type ReactNode, act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { besideLeft, padFor, rowPlace } from '../../kit/seatingCaption.ts';
import { type ListRow, listRows } from '../../kit/seatingList.ts';
import { fitRoom } from '../../kit/seatingRoom.ts';
import { fingers, forgetGestures, movedBy } from './seatingGestureFakes.ts';
import type { RoomCaption } from './SeatingRoomSurface.tsx';

type Props = Record<string, unknown> & { children?: ReactNode };

const drawn = new Map<string, Props>();
const draw = (kind: string, props: Props) => {
  if (typeof props.testID === 'string') drawn.set(props.testID, props);

  return createElement(
    'div',
    { 'data-testid': props.testID, 'data-touch': props.pointerEvents, 'data-kind': kind },
    props.children,
  );
};
const host = (props: Props) => draw('view', props);
const pressable = (props: Props) => draw('pressable', props);

const native = vi.hoisted(() => ({ holds: false, reader: false, os: 'ios' }));

vi.mock('../../../modules/seating-plan-hold/index.ts', () => ({
  get SeatingPlanHoldView() {
    return native.holds ? ({ children }: Props) => createElement('section', null, children) : null;
  },
}));
vi.mock(
  'react-native-gesture-handler',
  async () => (await import('./seatingGestureFakes.ts')).gestureHandler,
);
vi.mock(
  'react-native-reanimated',
  async () => (await import('./seatingGestureFakes.ts')).reanimated,
);
vi.mock('react-native-worklets', async () => (await import('./seatingGestureFakes.ts')).worklets);
vi.mock('react-native', () => ({
  PixelRatio: { get: () => 2, roundToNearestPixel: Math.round },
  Platform: {
    get OS() {
      return native.os;
    },
  },
  Pressable: pressable,
  View: host,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  useWindowDimensions: () => ({ fontScale: 1, width: 1180, height: 820 }),
}));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  G: () => null,
  Line: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../Text.tsx', () => ({ Text: host }));
vi.mock('../screenReaderFocus.ts', () => ({ useScreenReaderOn: () => native.reader }));
vi.mock('./SeatingMarks.tsx', () => ({ SECTION_INK: {}, presenceInk: () => undefined }));
vi.mock('./SeatingSegments.tsx', () => ({ SEATING_SEGMENTS_MIN_HEIGHT: 56 }));
vi.mock('./proposedSeats.ts', () => ({ useProposedSeats: () => new Map() }));

const { SeatingRoomSurface } = await import('./SeatingRoomSurface.tsx');

const plan = { widthCm: 2400, lengthCm: 1800, sections: [], guests: [] } as unknown as SeatingPlan;
const onHold = vi.fn();
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;

const VIEW = { s: 0.2, ox: 0, oy: 0 };

const render = (
  caption: RoomCaption | null = null,
  view = VIEW,
  width = 800,
  rows: readonly ListRow[] = [],
  rings: Record<string, readonly ColleagueRing[]> = {},
) =>
  act(async () => {
    root.render(
      createElement(SeatingRoomSurface, {
        plan,
        rows,
        rings,
        view,
        width,
        height: 560,
        lit: [],
        chosen: null,
        overlaps: [],
        arranging: false,
        picking: false,
        grid: null,
        system: 'metric',
        touch: { onView: () => undefined } as never,
        footTops: [],
        caption,
        onHold,
      }),
    );
  });

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  onHold.mockClear();
  forgetGestures();
  native.holds = false;
  native.reader = false;
  native.os = 'ios';
  page = document.createElement('div');
  root = createRoot(page);
  await render();
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('what holds the page around the plan still (sc-203931)', () => {
  it.each(['up', 'cancel'] as const)('a finger on the plan, until its %s', async (end) => {
    await act(async () => fingers.down([10, 10]));
    expect(onHold).toHaveBeenLastCalledWith(true);
    await act(async () => fingers[end]());
    expect(onHold).toHaveBeenLastCalledWith(false);
  });

  it('the second of two fingers on the plan, once the first lifts', async () => {
    await act(async () => fingers.down([10, 10]));
    await act(async () => fingers.down([10, 10], [90, 10]));
    await act(async () => fingers.up([90, 10]));
    expect(onHold).toHaveBeenLastCalledWith(true);
    await act(async () => fingers.up());
    expect(onHold).toHaveBeenLastCalledWith(false);
  });

  it('the native hold around the plan, where the build has one (sc-205637)', async () => {
    const plansHeld = () => page.querySelectorAll('section > [data-testid="seating.roomSurface"]');
    expect(plansHeld()).toHaveLength(0);
    native.holds = true;
    await render();
    expect(plansHeld()).toHaveLength(1);
  });
});

describe('the room caption as it is drawn (sc-208108)', () => {
  const size = { w: 142, h: 18 };
  const caption: RoomCaption = {
    line: 'Main hall · 20 m × 15 m',
    said: 'Main hall',
    viewsEnd: 286,
    printStart: 313,
    size,
    row: size,
    bar: null,
  };
  const placed = () => {
    const { style } = drawn.get('seating.captionTouch') ?? {};

    return {
      lines: drawn.get('seating.roomCaption')?.numberOfLines,
      at: Object.assign({}, ...(style as object[])),
    };
  };

  it('on its own row, whole, where it does not fit beside Print', async () => {
    const view = { s: 0.19, ox: 300, oy: 102 };
    await render(caption, view, 412);
    const { left, top } = rowPlace(size, view, 412, null);

    expect(placed().at).toMatchObject({ left, top });
    expect(placed().lines).toBeUndefined();
  });

  it('on one line between the view switch and Print, where it fits', async () => {
    const view = { s: 0.3, ox: 350, oy: 76 };
    await render({ ...caption, viewsEnd: 285, printStart: 617, row: null }, view, 717);

    expect(placed().at).toMatchObject({ left: besideLeft(size, 350, 285, 617) });
    expect(placed().lines).toBe(1);
  });

  const rows = listRows({
    ...plan,
    tables: [
      {
        id: 'table-8',
        name: 'Table 8',
        shape: 'round',
        seats: 8,
        widthCm: 150,
        lengthCm: 150,
        endSeats: 0,
        rotation: 0,
        xCm: 200,
        yCm: 200,
        unusableSeats: [],
        wheelchairSpaces: [],
      },
    ],
    rows: [],
    singleSeats: [],
    features: [],
  } as unknown as SeatingPlan);
  const ring = { initials: 'AO', name: 'Ada', tone: 0, chair: null } as unknown as ColleagueRing;

  it.each([
    ['a plan dragged up', { s: 0.25, ox: 60, oy: 40 }],
    [
      'a long room as it opens',
      fitRoom({ w: 412, h: 354 }, { widthCm: 1000, lengthCm: 3000 }, padFor(size.h)),
    ],
  ])('over the table names and initials, and under what is tapped, in %s', async (_, view) => {
    await render(caption, view, 412, rows, { 'table-8': [ring] });
    const order = [...page.querySelectorAll('div')];
    const words = (text: string) => order.findLastIndex((one) => one.textContent === text);
    const at = order.findIndex((one) => one.dataset.testid === 'seating.roomCaption');
    const target = order.findIndex((one) => one.dataset.testid === 'seating.item.table-8');

    expect(rowPlace(size, view, 412, null).over).toBe(true);
    expect(words('AO')).toBeGreaterThan(-1);
    expect(words('Table 8')).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(words('AO'));
    expect(at).toBeGreaterThan(words('Table 8'));
    expect(target).toBeGreaterThan(at);
  });

  it.each([
    ['over the tables for TalkBack', 'android', true, true],
    ['under them on Android without it', 'android', false, false],
    ['under them for VoiceOver', 'ios', true, false],
  ])('%s, where its card covers one (sc-216425)', async (_, os, reader, over) => {
    native.os = os;
    native.reader = reader;
    await render(caption, { s: 0.25, ox: 60, oy: 40 }, 412, rows);
    const ids = [...page.querySelectorAll<HTMLElement>('div')].map((one) => one.dataset.testid);
    const at = ids.indexOf('seating.captionTouch');

    expect(ids.filter((id) => id === 'seating.captionTouch')).toHaveLength(1);
    expect(at > ids.indexOf('seating.item.table-8')).toBe(over);
  });

  const find = (id: string) => page.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const corner = () => movedBy(find('seating.roomCaption'))[0] as Record<string, number>;

  it('inside the box of the layer that moves it, which TalkBack’s box is cut to (sc-216425)', async () => {
    await render(caption, { s: 0.19, ox: 300.4, oy: 102.3 }, 412);

    expect(corner()).toMatchObject({ left: -300, right: 300, top: -102, bottom: 102 });
    expect(corner()).toMatchObject({ translateX: 300.4, translateY: 102.3 });
  });

  it('with the room while a finger pans it', async () => {
    await render(caption, { s: 0.25, ox: 60, oy: 40 }, 412, rows);
    await act(async () => fingers.down([200, 300]));
    await act(async () => fingers.move([240, 330]));
    await act(async () => fingers.move([260, 350]));
    const { left, top, translateX, translateY } = corner();
    const room = movedBy(find('seating.item.table-8'))[1]!;

    expect({ translateX, translateY }).not.toEqual({ translateX: 60, translateY: 40 });
    expect(room).toMatchObject({ translateX, translateY });
    expect({ left, top }).toEqual({ left: -60, top: -40 });
  });

  it.each([
    ['found by touch with a screen reader on', true, 'box-none'],
    ['passed through by touches without one', false, 'none'],
  ])('%s (sc-216425)', async (_, reader, touch) => {
    native.reader = reader;
    await render(caption);
    const layer = find('seating.roomCorner');

    expect(layer?.dataset.touch).toBe(touch);
    expect((layer?.firstElementChild as HTMLElement).dataset.touch).toBe(touch);
  });

  it('as a heading Android gives its own focus, not the plan around it (sc-216425)', async () => {
    await render(caption);

    expect(drawn.get('seating.roomCaption')).toMatchObject({
      accessible: true,
      accessibilityRole: 'header',
      accessibilityLabel: 'Main hall',
    });
  });

  it.each([
    ['keeps the hover of a finger on it with a screen reader on', true],
    ['is no stop for a keyboard without one', false],
  ])('in a box that %s (sc-216425)', async (_, reader) => {
    native.reader = reader;
    await render(caption);

    expect(find('seating.roomCaption')?.parentElement?.dataset).toMatchObject({
      testid: 'seating.captionTouch',
      kind: 'pressable',
    });
    expect(drawn.get('seating.captionTouch')).toMatchObject({
      accessible: false,
      focusable: reader,
      importantForAccessibility: 'no',
    });
  });

  it('over a floor that is no target for a screen reader (sc-216425)', async () => {
    await render(caption);

    expect(drawn.get('seating.floor')).toMatchObject({
      accessible: false,
      importantForAccessibility: 'no',
    });
  });
});
