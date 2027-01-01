// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { device, scrollTo, settle } from '../laidOutForTests.tsx';
import { KEPT_GAP } from '../serviceNext/NextList.tsx';
import { SETTLE_MS } from '../serviceNext/settle.ts';
import { KitchenStationDemo } from './KitchenStationDemo.tsx';
import type { StateKey } from './stationStates.ts';

const on = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  larger: false,
  said: [] as string[],
  focus: [] as string[],
}));
const SCREENS = {
  phone: { width: 393, height: 852 },
  landscape: { width: 1194, height: 834 },
  portrait: { width: 834, height: 1194 },
} as const;
const LAYOUTS = ['phone', 'landscape', 'portrait'] as const;

vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  G: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => on.layout }));
vi.mock('../../components/Initials.tsx', () => ({ Initials: () => null }));
vi.mock('../../components/intoView.ts', () => ({ bringIntoView: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  useScreenReaderOn: () => false,
  moveFocusBack: (node: HTMLElement) =>
    on.focus.push(node.getAttribute('aria-label') ?? node.textContent ?? ''),
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => {
    on.said.push(words);

    return () => undefined;
  },
  moveThenSay: (words: string, move: () => void) => {
    on.said.push(words);
    move();
  },
  useReadOut: () => undefined,
}));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: () => null,
  useRise: () => 0,
}));
vi.mock('../DemoScreen.tsx', () => ({ goBack: () => undefined }));
vi.mock('../Welcome.tsx', () => ({ useCoverStatusBar: () => undefined }));
vi.mock('../pressedRow.tsx', async () => ({
  Pressable: (await import('../laidOutForTests.tsx')).Pressable,
}));
vi.mock('../WholeLine.tsx', async () => ({
  Wording: (await import('../laidOutForTests.tsx')).Text,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { Text, View } = await import('../laidOutForTests.tsx');

  return {
    AtFirstLine: View,
    Chevron: () => null,
    Mark: () => null,
    PillWords: Text,
    Words: Text,
    useMarkSize: (size: number) => size,
    useStacked: () => on.larger,
  };
});
vi.mock('../overviewStages/StageToast.tsx', () => ({ StageToast: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => {
  const { Pressable } = await import('../laidOutForTests.tsx');

  return {
    KitMark: () => null,
    LOOK: {},
    PillButton: Pressable,
    jewelled: () => ({}),
  };
});
vi.mock('../guestList/GuestListParts.tsx', async () => {
  const { Text } = await import('../laidOutForTests.tsx');

  return {
    AllergyChip: ({ word }: { word: string }) => <Text style={{ lineHeight: 24 }}>{word}</Text>,
  };
});
vi.mock('../guestPage/GuestPageParts.tsx', async () => {
  const { Pressable, Text, View } = await import('../laidOutForTests.tsx');

  return {
    NoticeCard: ({
      title,
      fix,
      testID,
    }: {
      title: string;
      fix?: { label: string; onPress: () => void; off?: boolean; testID: string };
      testID: string;
    }) => (
      <View testID={testID}>
        <Text>{title}</Text>
        {fix != null && (
          <Pressable
            style={{ height: 40 }}
            onPress={fix.onPress}
            disabled={fix.off === true}
            testID={fix.testID}
          >
            {fix.label}
          </Pressable>
        )}
      </View>
    ),
  };
});
vi.mock('../writeToGuests/WriteLayer.tsx', async () => {
  const { View, device: whole } = await import('../laidOutForTests.tsx');
  const Layer = ({
    head,
    children,
    testID,
  }: {
    head?: ReactNode;
    children: ReactNode;
    testID: string;
  }) => (
    <View testID={testID} style={{ position: 'absolute' }}>
      {head}
      {children}
    </View>
  );

  return { LayerBody: Layer, Over: Layer, useWholeWindow: () => whole };
});
vi.mock('../writeToGuests/WriteParts.tsx', async () => {
  const { Pressable } = await import('../laidOutForTests.tsx');

  return { BarPill: Pressable, LinkButton: Pressable };
});
vi.mock('../automaticMessages/AutomaticParts.tsx', () => ({ MoreFade: () => null }));

let host: HTMLElement;
let root: Root;
const rest = () => settle((told) => act(told));
const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const there = (id: string) => {
  const node = find(id);
  if (node == null) throw new Error(`${id} is not there`);

  return node;
};
const topOf = (id: string) => there(id).getBoundingClientRect().top;
const show = (state: StateKey, layout: (typeof LAYOUTS)[number] = 'phone') => {
  on.layout = layout;
  Object.assign(device, SCREENS[layout]);
  act(() => root.render(<KitchenStationDemo state={state} language="en" />));
  rest();
};
const wait = (ms: number) => {
  act(() => vi.advanceTimersByTime(ms));
  rest();
};
const point = (node: HTMLElement, kind: 'pointerdown' | 'pointerup') =>
  node.dispatchEvent(new MouseEvent(kind, { bubbles: true }));
const press = (id: string) => {
  const node = there(id);
  act(() => {
    point(node, 'pointerdown');
    point(node, 'pointerup');
    node.click();
  });
  rest();
};
const turn = () => press('station.demo.turn');
const card = (dish: string) => `station.dish.${dish}`;
const order = (within: HTMLElement) =>
  [...within.querySelectorAll<HTMLElement>('[data-testid]')]
    .map((node) => node.dataset.testid ?? '')
    .filter((id) => /^station\.(tray\.\d+|dish\.\w+|notSent)$/.test(id));

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-01T20:00:00Z'));
  on.larger = false;
  on.said = [];
  on.focus = [];
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('what stands where', () => {
  const TRAYS = ['station.tray.2', 'station.tray.10'];
  const DISHES = ['jollof', 'curry', 'plantain', 'suya', 'catfish', 'groundnut'].map(card);

  it.each(['phone', 'portrait'] as const)(
    'has the trays over the dishes in one list, %s',
    (layout) => {
      show('hot-kitchen', layout);

      expect(order(there('station.page'))).toEqual([...TRAYS, ...DISHES]);
    },
  );

  it('has the trays beside the dishes on an iPad on its side, each in a list of its own', () => {
    show('hot-kitchen', 'landscape');

    expect(order(there('station.here'))).toEqual(TRAYS);
    expect(order(there('station.left'))).toEqual(DISHES);
  });

  it('has the dishes two a row on an iPad upright', () => {
    show('hot-kitchen', 'portrait');

    expect(topOf(card('curry'))).toBe(topOf(card('jollof')));
    expect(topOf(card('plantain'))).toBeGreaterThan(topOf(card('jollof')));
  });
});

describe.each(LAYOUTS)('what is being worked on, %s', (layout) => {
  it('stays where it is as a tray arrives, which goes under the others', () => {
    show('tray-arrives', layout);
    const was = topOf('station.tray.2');
    turn();

    expect(topOf('station.tray.2')).toBe(was);
    expect(order(host).filter((id) => id.includes('tray'))).toEqual([
      'station.tray.2',
      'station.tray.10',
      'station.tray.5',
    ]);
  });

  it('keeps the plates in their places as the flagged one goes on and the instruction goes', () => {
    show('plate-marked', layout);
    const plate = () =>
      [...there('station.tray.2').querySelectorAll('span')]
        .find((node) => node.textContent === 'Seat 5 · Plain')
        ?.getBoundingClientRect().top;
    const was = plate();
    expect(find('station.dishFirst')).not.toBeNull();
    turn();

    expect(find('station.dishFirst')).toBeNull();
    expect(plate()).toBe(was);
  });

  it('takes no press on a dish a new tray moved, until half a second after', () => {
    show('tray-arrives', layout);
    const was = topOf(card('jollof'));
    turn();
    const moved = topOf(card('jollof')) !== was;
    expect(moved).toBe(layout !== 'landscape');
    press('station.mark.jollof.preparing');
    expect(find('station.eta.jollof') == null).toBe(moved);

    wait(SETTLE_MS);
    press('station.mark.jollof.preparing');
    expect(find('station.eta.jollof')).not.toBeNull();
  });

  it('keeps a dish in its place as its mark is turned down, and as Got it goes back to it', () => {
    const list = layout === 'landscape' ? 'station.left' : 'station.page';
    show('turned-down', layout);
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    wait(SETTLE_MS);
    const was = topOf(card('jollof'));
    turn();
    expect(find('station.notSent')).not.toBeNull();
    expect(topOf(card('jollof'))).toBe(was);

    wait(SETTLE_MS);
    press('station.update.jollof');
    expect(topOf('station.notSent')).toBeGreaterThan(there(list).getBoundingClientRect().top);
    press('station.gotIt');
    expect(find('station.notSent')).not.toBeNull();
    expect(on.focus.at(-1)).toMatch(/^Jollof rice is now Preparing/);
    wait(SETTLE_MS);
    press('station.gotIt');
    expect(find('station.notSent')).toBeNull();
    expect(topOf(card('jollof'))).toBe(was);
    expect(on.focus.at(-1)).toMatch(/^Jollof rice/);
  });

  it('does not come down as its card gets shorter at the end of the list', () => {
    show('undo', layout);
    press('station.mark.groundnut.preparing');
    press('station.eta.groundnut.5');
    const was = topOf(card('groundnut'));
    wait(SETTLE_MS);
    press('station.mark.groundnut.ready');

    expect(topOf(card('groundnut'))).toBe(was);
  });
});

it.each(LAYOUTS)(
  'leaves the tray in front alone as the connection goes and comes back, %s',
  (layout) => {
    show('tray-arrives', layout);
    turn();
    const was = topOf('station.tray.2');
    for (const word of ['Go offline', 'Back online']) {
      expect(there('station.demo.turn').textContent).toBe(word);
      turn();
      expect(topOf('station.tray.2')).toBe(was);
    }
  },
);

it('keeps the tray in front where it is rather than the dish last pressed, with both in view', () => {
  show('hot-kitchen', 'portrait');
  scrollTo(there('station.page'), 200);
  rest();
  press('station.mark.jollof.preparing');
  const [tray, dish] = [topOf('station.tray.2'), topOf(card('jollof'))];
  expect(dish).toBeLessThan(device.height);
  turn();

  expect(topOf('station.tray.2')).toBe(tray);
  expect(topOf(card('jollof'))).toBeGreaterThan(dish);
});

describe('as the connection comes back and a dish waits to be sent no longer', () => {
  it.each(['phone', 'portrait'] as const)('the next one stays where it is, %s', (layout) => {
    show('offline', layout);
    press('station.mark.curry.preparing');
    const was = topOf(card('curry'));
    turn();

    expect(topOf(card('curry'))).toBe(was);
  });

  it('the next one takes no press where the list has no room to keep it, at its top', () => {
    show('offline', 'landscape');
    press('station.mark.curry.preparing');
    const was = topOf(card('curry'));
    turn();
    expect(topOf(card('curry'))).toBeLessThan(was);
    press('station.runOut.curry');
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.curry');
    expect(find('station.question')).not.toBeNull();
  });
});

it('leaves the trays alone as Not sent opens and closes beside them', () => {
  show('turned-down', 'landscape');
  press('station.mark.jollof.preparing');
  press('station.eta.jollof.5');
  const was = topOf('station.tray.2');
  turn();
  expect(topOf('station.tray.2')).toBe(was);
  wait(SETTLE_MS);
  press('station.gotIt');

  expect(topOf('station.tray.2')).toBe(was);
});

describe('a dish that runs out elsewhere while its times are open', () => {
  it('takes the focus that was on them to its card', () => {
    show('runs-out-elsewhere');
    turn();

    expect(on.focus.at(-1)).toMatch(/^Fried plantain/);
  });

  it('leaves the focus where it is once another dish is worked on', () => {
    show('runs-out-elsewhere');
    press('station.mark.curry.preparing');
    turn();

    expect(find('station.note')).not.toBeNull();
    expect(on.focus).toEqual([]);
  });
});

describe('a dish at larger text, under the list’s edge', () => {
  const ETAS = ['5', '10', '15', 'none'].map((key) => `station.eta.plantain.${key}`);
  const hidden = (id: string) => there(id).closest('[data-pointers="none"]') != null;

  it('loses its choices one by one, and never shows one partly under its name', () => {
    on.larger = true;
    show('left-to-dish');
    const at = there('station.page');
    const name = there(`${card('plantain')}.name`);
    const seen = new Set<number>();
    for (let y = 0; y < 2400; y += 9) {
      scrollTo(at, y);
      rest();
      const shown = ETAS.filter((id) => !hidden(id));
      const edge = topOf('station.page') + KEPT_GAP;
      const foot =
        Math.max(edge, topOf(`${card('plantain')}.name`)) + name.getBoundingClientRect().height;
      if (topOf(card('plantain')) < edge)
        for (const id of shown) expect(topOf(id)).toBeGreaterThanOrEqual(foot);
      seen.add(shown.length);
    }

    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('a press', () => {
  it('that began before its mark was turned down does nothing, however long it is held', () => {
    show('turned-down');
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    wait(SETTLE_MS);
    const button = there('station.runOut.jollof');
    act(() => void point(button, 'pointerdown'));
    act(() => there('station.demo.turn').click());
    rest();
    wait(SETTLE_MS * 4);
    const update = there('station.update.jollof');
    act(() => {
      point(update, 'pointerup');
      update.click();
    });

    expect(on.focus).toEqual([]);
  });

  it('on Show update waits for half a second after the refusal', () => {
    show('turned-down');
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    turn();
    wait(SETTLE_MS - 1);
    press('station.update.jollof');
    expect(on.focus).toEqual([]);

    wait(1);
    press('station.update.jollof');
    expect(on.focus).toHaveLength(1);
  });

  it('on Run out takes half a second from the question, and Cancel none', () => {
    show('left-to-dish');
    press('station.runOut.curry');
    wait(SETTLE_MS - 1);
    press('station.question.runOut');
    expect(find('station.question')).not.toBeNull();

    press('station.question.cancel');
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.curry');
    press('station.question.cancel');
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.curry');
    wait(SETTLE_MS);
    press('station.question.runOut');
    wait(3000);
    expect(there(card('curry')).textContent).toContain('Run out · 20:21');
  });

  it('waits after Got it in the dishes’ list, and not over the trays beside it', () => {
    show('turned-down', 'landscape');
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    turn();
    wait(SETTLE_MS);
    press('station.gotIt');
    press('station.runOut.curry');
    expect(find('station.question')).toBeNull();

    press('station.list');
    expect(find('station.stations')).not.toBeNull();
  });

  it.each(LAYOUTS)('waits everywhere once the question is put away, %s', (layout) => {
    show('left-to-dish', layout);
    press('station.runOut.curry');
    press('station.question.cancel');
    press('station.list');
    press('station.runOut.jollof');
    expect(find('station.stations')).toBeNull();
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.jollof');
    expect(find('station.question')).not.toBeNull();
  });

  it('on Mark available again waits once the dish has run out elsewhere', () => {
    show('runs-out-elsewhere');
    turn();
    press('station.available.plantain');
    expect(there(card('plantain')).textContent).toContain('Run out · 20:21');

    wait(SETTLE_MS);
    press('station.available.plantain');
    expect(there(card('plantain')).textContent).toContain('5 to dish');
  });
});

it('says each tray that arrives once, and none of those there as it opens', () => {
  show('hot-kitchen');
  expect(on.said).toEqual([]);
  turn();
  wait(2000);

  expect(on.said.filter((words) => words.includes('Table 5'))).toHaveLength(1);
});
