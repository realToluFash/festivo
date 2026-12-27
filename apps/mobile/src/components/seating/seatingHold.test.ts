// @vitest-environment jsdom
import type { ColleagueRing, SeatingPlan } from '@soirely/api-client';
import { type ReactNode, act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { besideLeft, padFor, rowPlace } from '../../kit/seatingCaption.ts';
import type { Fingers } from '../../kit/seatingHold.ts';
import { type ListRow, listRows } from '../../kit/seatingList.ts';
import { fitRoom } from '../../kit/seatingRoom.ts';
import type { RoomCaption } from './SeatingRoomSurface.tsx';

type Props = Record<string, unknown> & { children?: ReactNode };

const drawn = new Map<string, Props>();
const host = (props: Props) => {
  if (typeof props.testID === 'string') drawn.set(props.testID, props);

  return createElement('div', { 'data-testid': props.testID }, props.children);
};

const native = vi.hoisted(() => ({ holds: false }));

vi.mock('../../../modules/seating-plan-hold/index.ts', () => ({
  get SeatingPlanHoldView() {
    return native.holds ? ({ children }: Props) => createElement('section', null, children) : null;
  },
}));
vi.mock('react-native', () => ({
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'ios' },
  Pressable: host,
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
vi.mock('./SeatingMarks.tsx', () => ({ SECTION_INK: {}, presenceInk: () => undefined }));
vi.mock('./SeatingSegments.tsx', () => ({ SEATING_SEGMENTS_MIN_HEIGHT: 56 }));
vi.mock('./proposedSeats.ts', () => ({ useProposedSeats: () => new Map() }));

const { SeatingRoomSurface } = await import('./SeatingRoomSurface.tsx');

const plan = { widthCm: 2400, lengthCm: 1800, sections: [], guests: [] } as unknown as SeatingPlan;
const onHold = vi.fn();
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;

const finger = (...ids: number[]) => ids.map((identifier) => ({ identifier }));
const touch = (name: 'onTouchStart' | 'onTouchEnd' | 'onTouchCancel', nativeEvent: Fingers) =>
  act(async () => {
    (drawn.get('seating.roomSurface')?.[name] as (e: unknown) => void)({ nativeEvent });
  });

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
        snap: (cm: number) => cm,
        system: 'metric',
        touch: {} as never,
        footTops: [],
        caption,
        onHold,
      }),
    );
  });

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  onHold.mockClear();
  native.holds = false;
  page = document.createElement('div');
  root = createRoot(page);
  await render();
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('what holds the page around the plan still (sc-203931)', () => {
  it.each(['onTouchEnd', 'onTouchCancel'] as const)(
    'a finger on the plan, until its %s',
    async (up) => {
      await touch('onTouchStart', { touches: finger(1), changedTouches: finger(1) });
      expect(onHold).toHaveBeenLastCalledWith(true);
      await touch(up, { touches: [], changedTouches: finger(1) });
      expect(onHold).toHaveBeenLastCalledWith(false);
    },
  );

  it('the second of two fingers on the plan, once the first lifts', async () => {
    await touch('onTouchStart', { touches: finger(1), changedTouches: finger(1) });
    await touch('onTouchStart', { touches: finger(1, 2), changedTouches: finger(2) });
    await touch('onTouchEnd', { touches: finger(2), changedTouches: finger(1) });
    expect(onHold).toHaveBeenLastCalledWith(true);
    await touch('onTouchEnd', { touches: [], changedTouches: finger(2) });
    expect(onHold).toHaveBeenLastCalledWith(false);
  });

  it('not a finger resting on the side panel when the plan’s own lifts', async () => {
    await touch('onTouchStart', { touches: finger(1, 2), changedTouches: finger(2) });
    expect(onHold).toHaveBeenLastCalledWith(true);
    await touch('onTouchEnd', { touches: finger(1), changedTouches: finger(2) });
    expect(onHold).toHaveBeenLastCalledWith(false);
  });

  it('not one that came down on the panel in the same event', async () => {
    await touch('onTouchStart', {
      touches: finger(1, 2),
      changedTouches: finger(1, 2),
      targetTouches: finger(2),
    });
    expect(onHold).toHaveBeenLastCalledWith(true);
    await touch('onTouchEnd', { touches: finger(1), changedTouches: finger(2) });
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
    const props = drawn.get('seating.roomCaption');

    return { lines: props?.numberOfLines, at: Object.assign({}, ...(props?.style as object[])) };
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
});
