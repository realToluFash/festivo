// @vitest-environment jsdom
import type { SeatingPlan } from '@soirely/api-client';
import { type ReactNode, act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ListRow, listRows } from '../../kit/seatingList.ts';
import { type RoomView, handlePoints } from '../../kit/seatingRoom.ts';
import {
  type Finger,
  fingers,
  forgetGestures,
  gestureStates,
  movedBy,
} from './seatingGestureFakes.ts';
import type { ShapeLook } from './SeatingShapes.tsx';

type Props = Record<string, unknown> & { children?: ReactNode };

const pressed = new Map<string, (event: unknown) => void>();
const drew = vi.hoisted(() => ({ items: [] as string[], words: 0, laid: [] as unknown[] }));
const host = ({ testID, onPress, style, children }: Props) => {
  if (children != null) drew.laid.push(Object.assign({}, ...[style].flat(3)));
  if (typeof testID === 'string' && typeof onPress === 'function')
    pressed.set(testID, onPress as (event: unknown) => void);

  return createElement('div', { 'data-testid': testID }, children);
};

vi.mock(
  'react-native-gesture-handler',
  async () => (await import('./seatingGestureFakes.ts')).gestureHandler,
);
vi.mock(
  'react-native-reanimated',
  async () => (await import('./seatingGestureFakes.ts')).reanimated,
);
vi.mock('react-native-worklets', async () => (await import('./seatingGestureFakes.ts')).worklets);
vi.mock('../../../modules/seating-plan-hold/index.ts', () => ({ SeatingPlanHoldView: null }));
vi.mock('react-native', () => ({
  PixelRatio: { get: () => 2, roundToNearestPixel: Math.round },
  Pressable: host,
  View: host,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  useWindowDimensions: () => ({ fontScale: 1, width: 1180, height: 820 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t }),
}));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../Text.tsx', () => ({
  Text: (props: Props) => {
    drew.words += 1;

    return host(props);
  },
}));
vi.mock('../screenReaderFocus.ts', () => ({ useScreenReaderOn: () => false }));
vi.mock('./SeatingMarks.tsx', () => ({ presenceInk: () => undefined }));
vi.mock('./SeatingSegments.tsx', () => ({ SEATING_SEGMENTS_MIN_HEIGHT: 56 }));
vi.mock('./proposedSeats.ts', () => ({ useProposedSeats: () => NONE_PROPOSED }));
vi.mock('./SeatingShapes.tsx', () => ({
  PILL_WIDTH: 20,
  PILL_HEIGHT: 20,
  hidden: {},
  placeShape: ({ item, look }: { item: ListRow['item']; look: ShapeLook }) => {
    drew.items.push(`${item.one.id}${look.faint === true ? ' faint' : ''}`);

    return null;
  },
}));

const NONE_PROPOSED = new Map();
const t = (key: string, values: Record<string, unknown> = {}) =>
  [key, ...Object.values(values)].join(' ');

const { SeatingRoomSurface } = await import('./SeatingRoomSurface.tsx');

const table = (change: Record<string, unknown>) => ({
  id: 't1',
  name: 'Long',
  shape: 'rectangular',
  seats: 6,
  endSeats: 0,
  widthCm: 180,
  lengthCm: 80,
  rotation: 0,
  xCm: 600,
  yCm: 600,
  unusableSeats: [],
  wheelchairSpaces: [],
  ...change,
});
const planOf = (tables: unknown[]) =>
  ({
    widthCm: 2400,
    lengthCm: 1800,
    sections: [],
    guests: [],
    tables,
    rows: [],
    singleSeats: [{ id: 's1', name: 'Seat', xCm: 2000, yCm: 1500, unusable: false }],
    features: [],
  }) as unknown as SeatingPlan;
const round = table({ id: 't2', name: 'Round', shape: 'round', lengthCm: 180, xCm: 1600 });
const PLAN = planOf([table({}), round]);

const VIEW: RoomView = { s: 0.5, ox: 0, oy: 0 };
const NONE: never[] = [];
const touch = {
  onTapItem: vi.fn(),
  onTapChair: vi.fn(),
  onTapFloor: vi.fn(),
  onView: vi.fn(),
  onMoved: vi.fn(),
  onResized: vi.fn(),
  onTurned: vi.fn(),
  onGone: vi.fn(),
};
const onHold = vi.fn();
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
let props: Parameters<typeof SeatingRoomSurface>[0];

const render = (change: Partial<typeof props> = {}) =>
  act(async () => {
    props = { ...props, ...change };
    root.render(createElement(SeatingRoomSurface, props));
  });
const withPlan = (plan: SeatingPlan) => render({ plan, rows: listRows(plan) });
const hand = (name: keyof typeof fingers, ...at: Finger[]) =>
  act(async () => (fingers[name] as (...on: Finger[]) => void)(...at));
const find = (id: string) => page.querySelector(`[data-testid="${id}"]`);
/** The middle of an item, in cm, by where it is tapped. */
const itemAt = (id: string) => {
  const at = movedBy(find(`seating.item.${id}`))[0] as Record<string, number>;

  return [at.translateX! + at.width! / 2, at.translateY! + at.height! / 2];
};
const anglesShown = () => {
  const layers = [...page.querySelectorAll('div')].flatMap(movedBy);

  return [...new Set(layers.flatMap(({ rotate }) => rotate ?? []))].sort();
};
const roomAt = () => {
  const { translateX, translateY, scaleX } = movedBy(find('seating.item.t1'))[1]!;

  return { s: scaleX, ox: translateX, oy: translateY };
};
const drawnSince = async (run: () => Promise<void>) => {
  drew.items.length = 0;
  drew.words = 0;
  await run();

  return { items: [...drew.items], words: drew.words };
};
/** Two fingers `apart` on a line at an angle, about a point. */
const pair = (x: number, y: number, apart: number, degrees: number): [Finger, Finger] => {
  const a = (degrees * Math.PI) / 180;
  const [dx, dy] = [(Math.cos(a) * apart) / 2, (Math.sin(a) * apart) / 2];

  return [
    [x - dx, y - dy],
    [x + dx, y + dy],
  ];
};

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  forgetGestures();
  page = document.createElement('div');
  root = createRoot(page);
  props = {
    plan: PLAN,
    rows: listRows(PLAN),
    view: VIEW,
    width: 1200,
    height: 900,
    lit: NONE,
    chosen: null,
    overlaps: NONE,
    arranging: true,
    picking: false,
    placing: false,
    grid: 10,
    system: 'metric',
    touch,
    footTops: NONE,
    onHold,
  };
  await render();
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('one finger in Arrange (sc-190526)', () => {
  it('moves the item on the grid with nothing drawn again, and saves it once, on the lift', async () => {
    await hand('down', [300, 300]);
    await hand('move', [320, 300]);
    expect(itemAt('t1')).toEqual([640, 600]);

    const again = await drawnSince(async () => {
      for (let x = 321; x <= 360; x += 1) await hand('move', [x, 310]);
    });
    expect(itemAt('t1')).toEqual([720, 620]);
    expect(itemAt('t2')).toEqual([1600, 600]);
    expect(again.items).toEqual([]);
    expect(touch.onMoved).not.toHaveBeenCalled();

    await hand('up');
    expect(touch.onMoved.mock.calls).toEqual([[props.rows[0], [720, 620]]]);
    expect(touch.onView).not.toHaveBeenCalled();
    expect(gestureStates).toEqual(['active', 'ended']);
  });

  it('shows where it was, faint, and says where it is, until the lift', async () => {
    const { items } = await drawnSince(async () => {
      await hand('down', [300, 300]);
      await hand('move', [320, 300]);
    });
    expect(items).toEqual(['ghost.t1 faint']);
    expect(find('seating.dragTip')?.textContent).toMatch(/^seating\.dragWhere .*6\.4.*6/u);

    await hand('up');
    expect(find('seating.dragTip')).toBeNull();
  });

  it('moves it to the cm with Snap to grid off', async () => {
    await render({ grid: null });
    await hand('down', [300, 300]);
    await hand('move', [311, 300]);

    expect(itemAt('t1')).toEqual([622, 600]);
  });

  it('puts it back when the plan does not take the move', async () => {
    await hand('down', [300, 300]);
    await hand('move', [340, 300]);
    await hand('up');

    expect(itemAt('t1')).toEqual([600, 600]);
  });

  it('keeps it under the finger while a colleague moves another, and follows theirs', async () => {
    await hand('down', [300, 300]);
    await hand('move', [340, 300]);
    await withPlan(planOf([{ ...round, xCm: 1900 }, table({})]));

    expect(itemAt('t1')).toEqual([680, 600]);
    expect(itemAt('t2')).toEqual([1900, 600]);
    await hand('move', [350, 300]);
    await hand('up');
    expect(touch.onMoved).toHaveBeenCalledWith(
      props.rows.find((row) => row.id === 't1'),
      [700, 600],
    );
  });

  it('saves nothing for one a colleague removes under the finger, and says so', async () => {
    await hand('down', [300, 300]);
    await hand('move', [340, 300]);
    await withPlan(planOf([round]));
    await hand('move', [350, 300]);
    await hand('up');

    expect(touch.onMoved).not.toHaveBeenCalled();
    expect(touch.onGone).toHaveBeenCalledOnce();
  });

  it('leaves a tap to what is under it', async () => {
    await hand('down', [300, 300]);
    await hand('move', [305, 303]);
    await hand('up');

    expect(gestureStates).toEqual(['failed']);
    expect(itemAt('t1')).toEqual([600, 600]);
    pressed.get('seating.item.t1')?.({});
    expect(touch.onTapItem).toHaveBeenCalledWith(props.rows[0]);
    pressed.get('seating.floor')?.({ nativeEvent: { locationX: 100, locationY: 50 } });
    expect(touch.onTapFloor).toHaveBeenCalledWith([200, 100]);
  });
});

describe('one finger on the room (sc-190526)', () => {
  it('moves the room with nothing drawn again, and settles once, on the lift', async () => {
    const again = await drawnSince(async () => {
      await hand('down', [60, 60]);
      for (let x = 61; x <= 100; x += 1) await hand('move', [x, 80]);
    });
    expect(roomAt()).toEqual({ s: 0.5, ox: 40, oy: 20 });
    expect(again).toEqual({ items: [], words: 0 });
    expect(touch.onView).not.toHaveBeenCalled();

    await hand('up');
    expect(touch.onView.mock.calls).toEqual([[{ s: 0.5, ox: 40, oy: 20 }]]);
  });

  it('leaves it on whole pixels', async () => {
    await hand('down', [60, 60]);
    await hand('move', [100.3, 80.2]);
    await hand('up');

    expect(touch.onView).toHaveBeenCalledWith({ s: 0.5, ox: 40.5, oy: 20 });
  });

  it('moves the room from an item too when the page only shows it', async () => {
    await render({ arranging: false });
    await hand('down', [300, 300]);
    await hand('move', [340, 300]);
    await hand('up');

    expect(touch.onMoved).not.toHaveBeenCalled();
    expect(touch.onView).toHaveBeenCalledWith({ s: 0.5, ox: 40, oy: 0 });
  });

  it('is not pulled back by the drawing of the drag before, when a second follows at once', async () => {
    await hand('down', [60, 60]);
    await hand('move', [100, 60]);
    await hand('up');
    await hand('down', [60, 60]);
    await hand('move', [90, 60]);
    await render({ view: { s: 0.5, ox: 40, oy: 0 } });

    expect(roomAt().ox).toBe(30);
  });
});

describe('two fingers (sc-190526)', () => {
  it('zoom about the point between them with nothing drawn again until they lift', async () => {
    await hand('down', [200, 200]);
    const again = await drawnSince(async () => {
      await hand('down', ...pair(400, 300, 100, 0));
      await hand('move', ...pair(400, 300, 150, 0));
    });
    const next = { s: 0.75, ox: -200, oy: -150 };
    expect(roomAt()).toEqual(next);
    expect(again).toEqual({ items: [], words: 0 });

    await hand('up', [200, 200]);
    expect(touch.onView).not.toHaveBeenCalled();
    await hand('up');
    expect(touch.onView.mock.calls).toEqual([[next]]);
  });

  it('turn the chosen table with them and settle it on the nearest 15°, the zoom as it was', async () => {
    await render({ chosen: 't1' });
    await hand('down', ...pair(300, 300, 200, 0));
    await hand('move', ...pair(300, 300, 210, 8));
    await hand('move', ...pair(300, 300, 210, 40));
    expect(roomAt()).toEqual(VIEW);
    await hand('up');

    expect(touch.onTurned.mock.calls).toEqual([[props.rows[0], 45]]);
    expect(touch.onView).not.toHaveBeenCalled();
  });

  it('leave the chosen table at the angle it had when the plan does not take the turn', async () => {
    await render({ chosen: 't1' });
    await hand('down', ...pair(300, 300, 200, 0));
    await hand('move', ...pair(300, 300, 200, 20));
    await hand('move', ...pair(300, 300, 200, 40));
    expect(anglesShown()).toEqual(['0deg', '40deg']);
    await hand('up');

    expect(touch.onTurned).toHaveBeenCalledTimes(1);
    expect(anglesShown()).toEqual(['0deg']);
  });

  it.each([
    ['a round table', 't2', true],
    ['nothing chosen', null, true],
    ['a plan only shown', 't1', false],
  ])('turn nothing with %s', async (_, chosen, arranging) => {
    await render({ chosen, arranging });
    await hand('down', ...pair(300, 300, 200, 0));
    await hand('move', ...pair(300, 300, 200, 40));
    await hand('up');

    expect(touch.onTurned).not.toHaveBeenCalled();
  });

  it('put an item one of them was moving back, and save no move', async () => {
    await hand('down', [300, 300]);
    await hand('move', [340, 300]);
    await hand('down', [340, 300], [500, 300]);
    expect(itemAt('t1')).toEqual([600, 600]);
    expect(find('seating.dragTip')).toBeNull();
    await hand('up');

    expect(touch.onMoved).not.toHaveBeenCalled();
  });

  it('take the plan as they move, or as one lifts, and a tap by both is not one on the floor', async () => {
    await hand('down', ...pair(400, 300, 100, 0));
    expect(gestureStates).toEqual([]);
    await hand('move', ...pair(400, 300, 101, 0));
    await hand('move', ...pair(400, 300, 102, 0));
    expect(gestureStates).toEqual(['active']);
    await hand('up');

    await hand('down', ...pair(400, 300, 100, 0));
    await hand('up', [350, 300]);
    await hand('up');
    expect(gestureStates).toEqual(['active', 'ended', 'active', 'ended']);
  });

  it('go on from where they are when one lifts and lands again', async () => {
    await hand('down', ...pair(400, 300, 100, 0));
    await hand('move', ...pair(400, 300, 150, 0));
    await hand('up', [325, 300]);
    await hand('down', ...pair(400, 300, 300, 0));
    expect(roomAt().s).toBe(0.75);
    await hand('move', ...pair(400, 300, 330, 0));

    expect(roomAt().s).toBeCloseTo(0.825);
  });
});

describe('until a step is answered (sc-190526)', () => {
  let answers: (() => void)[] = [];
  const answer = () => act(async () => answers.shift()!());
  const drag = async (from: Finger, to: Finger) => {
    await hand('down', from);
    await hand('move', to);
    await hand('up');
  };

  beforeEach(() => {
    answers = [];
    for (const step of [touch.onMoved, touch.onTurned, touch.onResized])
      step.mockImplementation(() => new Promise<void>((done) => answers.push(done)));
  });

  afterEach(() => {
    for (const step of [touch.onMoved, touch.onTurned, touch.onResized]) step.mockReset();
  });

  it('keeps an item where it was dropped, over any other change, then where the plan has it', async () => {
    await drag([300, 300], [340, 300]);
    expect(itemAt('t1')).toEqual([680, 600]);
    await withPlan(planOf([table({}), { ...round, name: 'Renamed' }]));
    expect(itemAt('t1')).toEqual([680, 600]);

    await withPlan(planOf([table({ xCm: 680 }), round]));
    await answer();
    expect(itemAt('t1')).toEqual([680, 600]);
  });

  it('puts it back when the step is refused', async () => {
    await drag([300, 300], [340, 300]);
    await answer();

    expect(itemAt('t1')).toEqual([600, 600]);
  });

  it('takes a second drag from where the first left it, and waits for both answers', async () => {
    await drag([300, 300], [340, 300]);
    await drag([340, 300], [340, 340]);
    expect(touch.onMoved.mock.calls.map(([, at]) => at)).toEqual([
      [680, 600],
      [680, 680],
    ]);

    await withPlan(planOf([table({ xCm: 680 }), round]));
    await answer();
    expect(itemAt('t1')).toEqual([680, 680]);
    await answer();
    expect(itemAt('t1')).toEqual([680, 600]);
  });

  it('keeps a turned table at the step it settled on', async () => {
    await render({ chosen: 't1' });
    await hand('down', ...pair(300, 300, 200, 0));
    await hand('move', ...pair(300, 300, 200, 20));
    await hand('move', ...pair(300, 300, 200, 40));
    await hand('up');
    expect(anglesShown()).toEqual(['0deg', '45deg']);

    await answer();
    expect(anglesShown()).toEqual(['0deg']);
  });

  it('keeps a resized table at its new size', async () => {
    const east = () => {
      const floor = { room: PLAN, items: props.rows.map((one) => one.item) };

      return handlePoints(props.rows[0]!.item, VIEW, floor)[3]!;
    };
    const wide = () => movedBy(find('seating.item.t1'))[0]!.width as number;
    await render({ chosen: 't1' });
    const { x, y } = east();
    const before = wide();
    await drag([x, y], [x + 20, y]);
    expect(wide()).toBe(before + 80);

    await answer();
    expect(wide()).toBe(before);
  });
});

it('gives the next item chosen layers of its own, never those about the last', async () => {
  const layersAt = (xCm: number) =>
    [...page.querySelectorAll('div')].filter((one) => movedBy(one)[0]?.translateX === xCm);
  await render({ chosen: 't1' });
  const aboutTheLast = layersAt(600);
  await render({ chosen: 't2' });

  expect(aboutTheLast.length).toBeGreaterThan(0);
  expect(layersAt(1600).filter((one) => aboutTheLast.includes(one))).toEqual([]);
});

it('draws nothing inside a view of no size, which iOS cuts to the outline it had before', async () => {
  drew.laid.length = 0;
  await render({ chosen: 't1' });
  const moving = [...page.querySelectorAll('div')].flatMap((one) => movedBy(one).slice(0, 1));
  const small = { width: 1, height: 1, transformOrigin: 'top left' };

  expect(drew.laid).toContainEqual(expect.objectContaining(small));
  expect(moving).toContainEqual(expect.objectContaining(small));
  expect([...drew.laid, ...moving]).not.toContainEqual(
    expect.objectContaining({ width: 0, height: 0 }),
  );
});

it('resizes the chosen table by its handle, on the grid, and saves it once', async () => {
  await render({ chosen: 't1' });
  const row = props.rows[0]!;
  const floor = { room: PLAN, items: props.rows.map((one) => one.item) };
  const east = handlePoints(row.item, VIEW, floor)[3]!;
  await hand('down', [east.x, east.y]);
  await hand('move', [east.x + 20, east.y]);
  expect(find('seating.dragTip')?.textContent).toContain('260');
  await hand('up');

  expect(touch.onResized.mock.calls).toEqual([[row, { widthCm: 260, lengthCm: 80 }]]);
  expect(gestureStates).toEqual(['active', 'ended']);
});

it.each([
  ['the only move', []],
  ['the last of several', [10]],
])(
  'saves the size a handle is let go at, when %s and the lift are not drawn between',
  async (_, before) => {
    await render({ chosen: 't1' });
    const row = props.rows[0]!;
    const floor = { room: PLAN, items: props.rows.map((one) => one.item) };
    const east = handlePoints(row.item, VIEW, floor)[3]!;
    await hand('down', [east.x, east.y]);
    for (const px of before) await hand('move', [east.x + px, east.y]);
    await act(async () => {
      fingers.move([east.x + 40, east.y]);
      fingers.up();
    });

    expect(touch.onResized.mock.calls).toEqual([[row, { widthCm: 340, lengthCm: 80 }]]);
  },
);

it('changes nothing when a handle is only tapped', async () => {
  await render({ chosen: 't1' });
  const floor = { room: PLAN, items: props.rows.map((one) => one.item) };
  const east = handlePoints(props.rows[0]!.item, VIEW, floor)[3]!;
  await hand('down', [east.x, east.y]);
  await hand('up');

  expect(touch.onResized).not.toHaveBeenCalled();
  expect(gestureStates).toEqual(['failed']);
});
