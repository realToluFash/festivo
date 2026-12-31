// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useImperativeHandle, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SeatingPadGuests } from './SeatingPadGuests.tsx';
import { SeatingRoomPhone } from './SeatingRoomPhone.tsx';
import type { Item } from './seatingRoomItems.ts';
import { guestId, NEEDS_LEAD } from './seatingRoomSample.ts';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { sizesIn, speechIn } from './seatingRoomWords.ts';
import type { GuestDrag } from './useGuestDrag.ts';
import { useSearchAnswer } from './useSearchAnswer.ts';
import { useSeatingDesk } from './useSeatingDesk.ts';
import { useSeatingPad } from './useSeatingPad.ts';

const heard = vi.hoisted(() => ({
  typed: null as string | null,
  moved: [] as { words: string; move: () => void }[],
  place: null as string | null,
  blank: 0,
}));
const laid = vi.hoisted(() => ({
  /** By what a view holds, as a selector from it. */
  tops: new Map<string, readonly [top: number, tall: number]>(),
  keysTop: null as number | null,
  sent: [] as number[],
}));

vi.mock('react-native', () => {
  interface Props {
    children?: ReactNode;
    ref?: Ref<unknown>;
    testID?: string;
    style?: unknown;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityRole?: string;
    accessibilityState?: { checked?: boolean };
    onStartShouldSetResponderCapture?: () => boolean;
  }
  const View = ({ children, ref, testID, onStartShouldSetResponderCapture }: Props) => {
    const box = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => ({
      measureInWindow: (then: (...rect: number[]) => void) => {
        const id = [...laid.tops.keys()].find(
          (key) => box.current?.querySelector(`:scope > ${key}`) != null,
        );
        const [top, tall] = laid.tops.get(id ?? 'frame') ?? [0, 0];
        then(0, top, 0, tall);
      },
    }));

    return (
      <div
        ref={box}
        data-testid={testID}
        onClickCapture={(event) => {
          if (onStartShouldSetResponderCapture?.() === true) event.stopPropagation();
        }}
      >
        {children}
      </div>
    );
  };
  const Pressable = ({ children, style, onPress, disabled, testID, ...rest }: Props) => {
    const drawn = [typeof style === 'function' ? style({ pressed: false }) : style].flat();
    const { width = 0, height = 0 } = Object.assign({}, ...drawn.filter(Boolean)) as {
      width?: number;
      height?: number;
    };

    return (
      <button
        data-testid={testID}
        data-size={`${width} ${height}`}
        disabled={disabled}
        role={rest.accessibilityRole}
        aria-checked={rest.accessibilityState?.checked}
        onClick={onPress}
      >
        {children}
      </button>
    );
  };
  const FlatList = ({
    data,
    renderItem,
    ListHeaderComponent,
    stickyHeaderIndices,
    testID,
    ref,
    onLayout,
    onScroll,
  }: {
    testID?: string;
    ref?: Ref<unknown>;
    onLayout?: (event: object) => void;
    onScroll?: (event: object) => void;
    data: readonly unknown[];
    renderItem: (one: { item: unknown; index: number }) => ReactNode;
    ListHeaderComponent?: ReactNode;
    stickyHeaderIndices?: readonly number[];
  }) => {
    useImperativeHandle(ref, () => ({
      scrollToOffset: ({ offset: y }: { offset: number }) => {
        laid.sent.push(y);
        onScroll?.({ nativeEvent: { contentOffset: { x: 0, y } } });
      },
    }));

    return (
      <div
        data-testid={testID}
        data-sticks={stickyHeaderIndices?.join()}
        onClick={({ target, currentTarget }) => {
          if (target === currentTarget) heard.blank += 1;
        }}
        onDoubleClick={() => onLayout?.({ nativeEvent: { layout: { height: 620 } } })}
      >
        {ListHeaderComponent}
        {data.map((item, index) => (
          <section key={index}>{renderItem({ item, index })}</section>
        ))}
      </div>
    );
  };

  return {
    Animated: { View },
    FlatList,
    Platform: { OS: 'ios', select: ({ ios }: { ios?: unknown }) => ios },
    Pressable,
    RefreshControl: () => null,
    ScrollView: View,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
    Switch: () => null,
    View,
    useWindowDimensions: () => ({ width: 375 }),
  };
});
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('react-native-reanimated', () => ({ default: {} }));
vi.mock('./useGuestDrag.ts', () => ({ useGrip: () => null, useHeldRow: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string | null) => {
    heard.typed = words;
  },
  moveThenSay: (words: string, move: () => void) => {
    heard.moved.push({ words, move });

    return () => undefined;
  },
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (on: HTMLElement | null) => {
    heard.place = on?.textContent || (on?.dataset.testid ?? null);
  },
}));
vi.mock('../../components/Screen.tsx', async () => ({
  ScreenScroll: (await import('react')).createContext(null),
  SETTLED_MS: 0,
  bothRefs: () => null,
}));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeyboardTopAhead: () => laid.keysTop,
  putKeysAway: () => undefined,
}));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({ SeatIcon: () => null }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../BandPlace.tsx', () => ({
  BandFirst: () => null,
  useBandPlace: () => null,
  useKeptAsBandGoes: () => undefined,
}));
vi.mock('../HintedField.tsx', () => ({
  HintedField: ({
    ref,
    value,
    onChangeText,
    testID,
  }: {
    ref: Ref<HTMLInputElement>;
    value: string;
    onChangeText: (typed: string) => void;
    testID: string;
  }) => (
    <input
      ref={ref}
      value={value}
      data-testid={testID}
      onChange={(event) => onChangeText(event.target.value)}
    />
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: () => null,
  jewelled: () => ({}),
}));
vi.mock('../events/EventFrame.tsx', () => ({ useFrameWord: () => (key: string) => key }));
vi.mock('../guestList/GuestListParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../layerHooks.ts', () => ({
  useArrival: () => null,
  usePullToClose: () => ({}),
  useRise: () => 0,
  useLayerScroll: () => ({
    offset: { current: 0 },
    handlers: {},
    laidOut: () => undefined,
    resized: () => undefined,
  }),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => {
  const Words = ({
    children,
    ref,
    testID,
  }: {
    children: ReactNode;
    ref?: Ref<HTMLSpanElement>;
    testID?: string;
  }) => (
    <span ref={ref} data-testid={testID}>
      {children}
    </span>
  );

  return {
    AtFirstLine: ({ children }: { children: ReactNode }) => children,
    Mark: () => null,
    PillWords: Words,
    Words,
    useMarkSize: (size: number) => size,
    useStacked: () => false,
    useTextScale: () => 1,
  };
});
vi.mock('./SeatingPadDrawing.tsx', () => ({ hidden: {} }));
vi.mock('./SeatingPadPanel.tsx', () => ({
  PadPanel: ({ head, children }: { head: ReactNode; children: ReactNode }) => (
    <>
      {head}
      {children}
    </>
  ),
  PanelHead: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('./SeatingPadWords.tsx', () => {
  const Words = ({ children }: { children: ReactNode }) => <span data-pad>{children}</span>;

  return { PadFacts: Words, PadWords: Words, usePadGrown: () => false };
});
vi.mock('./SeatingRoomBar.tsx', () => ({ useResultRoom: () => 0 }));
vi.mock('./SeatingRoomFrame.tsx', () => ({ useOverTabs: () => 0 }));
vi.mock('./SeatingRoomNoPlan.tsx', () => ({ NoPlanCard: () => null }));
vi.mock('./SeatingRoomPicture.tsx', () => ({ RoomPicture: () => null }));
vi.mock('./SeatingRoomPlaces.tsx', () => ({
  AddTableRow: () => null,
  NoTables: () => null,
  PlaceRow: () => null,
  TabEmpty: () => null,
}));
vi.mock('./SeatingRoomTop.tsx', () => ({
  Loading: () => null,
  Summary: () => null,
  Title: () => null,
}));

function Phone({ state }: { state: 'plan' | 'view' }) {
  const { start, floor, act: press } = useSeatingDesk(state, 'en');

  return (
    <SeatingRoomPhone
      start={start}
      floor={floor}
      act={press}
      sizes={sizesIn(speechIn('en'), floor.system)}
      stays={false}
      passes={null}
      named
      onNamed={() => undefined}
      onRoom={() => undefined}
      titleRef={{ current: null }}
      onOpened={() => undefined}
      onNeedsAway={() => undefined}
    />
  );
}

function Pad({
  state,
  keys = 0,
}: {
  state: 'plan' | 'view' | 'nobody-coming-keyboard';
  keys?: number;
}) {
  const {
    start,
    pad,
    act: press,
  } = useSeatingPad(state === 'plan' ? 'room' : state, speechIn('en'));

  return pad.floor.tray ? (
    <SeatingPadGuests
      pad={pad}
      plan={pad.floor.plan!}
      here={[]}
      act={press}
      drag={{} as GuestDrag}
      carriedId={null}
      upright={false}
      keys={keys}
      opensAtEnd={false}
      searches={start.start.typing === 'search'}
      covered={false}
      style={null}
    />
  ) : (
    <button data-testid="tray" onClick={() => press({ act: 'tray', open: true })} />
  );
}

const DEVICES = [
  [
    'a phone',
    Phone,
    {
      tray: 'demo.seatingRoom.tray',
      unsure: 'demo.seatingRoom.unsure',
      guest: 'demo.seatingRoom.party',
    },
  ],
  [
    'an iPad',
    Pad,
    { tray: 'tray', unsure: 'demo.seatingPad.unsure', guest: 'demo.seatingPad.guest' },
  ],
] as const;
const INCLUDE = 'demo.seatingRoom.include';
const NOBODY = 'demo.seatingRoom.nobody';
const SEARCH = 'demo.seatingRoom.search';
const CLEAR = 'demo.seatingRoom.search.clear';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(heard, { typed: null, moved: [], place: null, blank: 0 });
  laid.tops.clear();
  Object.assign(laid, { keysTop: null, sent: [] });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = (id: string) => {
  const one = at(id);
  if (one == null) throw new Error(`${id} is not there to press.`);
  act(() => one.click());
};
const types = (words: string) => {
  const field = at(SEARCH);
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    set?.call(field, words);
    field?.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe.each(DEVICES)('Nobody who is coming matches, on %s (sc-190524)', (_, Device, ids) => {
  const opens = (state: 'plan' | 'view' = 'plan') => {
    act(() =>
      root.render(
        <SpeechProvider language="en">
          <Device state={state} />
        </SpeechProvider>,
      ),
    );
    press(ids.tray);
  };
  const row = `${ids.guest}.${guestId(NEEDS_LEAD)}`;
  const isOn = () => at(ids.unsure)?.getAttribute('aria-checked') === 'true';
  const rows = () => host.querySelectorAll(`[data-testid^="${ids.guest}."]`).length;
  const picked = () => at('demo.seatingRoom.needs') != null;

  it('offers those who were left out, and finds them with the tray’s own switch', () => {
    opens();
    types('Williams');
    expect(at(NOBODY)?.textContent).toBe('Nobody who is coming matches this search.');
    expect(at(INCLUDE)?.textContent).toBe('Include Not sure yet and No reply');
    expect(heard.typed).toBe(
      'Seated · 0. Not seated yet · 0. Nobody who is coming matches this search.',
    );

    press(INCLUDE);
    expect(isOn()).toBe(true);
    expect(at(row)?.textContent).toContain('Not sure yet');
    expect(at(NOBODY)).toBeNull();
  });

  it('keeps the switch on while the words are edited, and has no action with nobody left out', () => {
    opens();
    types('Williams');
    press(INCLUDE);
    types('William');
    expect([isOn(), rows(), at(INCLUDE)]).toEqual([true, 1, null]);

    types('Xavier');
    expect(at(NOBODY)?.textContent).toBe('Nobody matches this search.');
    expect([isOn(), at(INCLUDE)]).toEqual([true, null]);
  });

  it('finds a guest who has not replied, and says so', () => {
    opens();
    types('Nadia');
    press(INCLUDE);

    expect(at(`${ids.guest}.${guestId('Nadia Haddad')}`)?.textContent).toContain('No reply');
  });

  it('uses up the rest of a quick tap, and answers the next one', () => {
    opens();
    types('Williams');
    press(INCLUDE);
    vi.advanceTimersByTime(80);
    press(row);
    expect(picked()).toBe(false);

    vi.advanceTimersByTime(600);
    press(row);
    expect(picked()).toBe(true);
  });

  it('says the new totals once, and takes a reader to the first heading with somebody under it', () => {
    opens();
    types('Williams');
    press(INCLUDE);
    expect(heard.moved.map(({ words }) => words)).toEqual(['Seated · 0. Not seated yet · 2']);
    expect(heard.typed).toBeNull();
    heard.moved[0]?.move();
    expect(heard.place?.replaceAll('\u00a0', ' ')).toBe('Not seated yet · 2');

    types('William');
    types('Williams');
    expect(heard.moved).toHaveLength(1);
    expect(heard.typed).toBe('Seated · 0. Not seated yet · 2');
  });

  it('takes a reader back to the search when the switch finds nobody either', () => {
    opens();
    types('Xavier');
    press(INCLUDE);
    heard.moved[0]?.move();

    expect(heard.place).toBe('demo.seatingRoom.search');
  });

  it('leaves a reader on the switch when it is pressed itself', () => {
    opens();
    types('Williams');
    press(INCLUDE);
    press(ids.unsure);
    expect(at(INCLUDE)).not.toBeNull();
    press(ids.unsure);

    expect(heard.moved).toHaveLength(1);
    expect(heard.typed).toBe('Seated · 0. Not seated yet · 2');
  });

  it('brings the whole tray back as the search is cleared', () => {
    opens();
    const whole = rows();
    press(ids.unsure);
    const listed = rows();
    press(ids.unsure);
    types('Williams');
    press(INCLUDE);
    expect(at(CLEAR)?.dataset.size).toBe('44 44');
    press(CLEAR);

    expect([at(CLEAR), at(NOBODY), isOn()]).toEqual([null, null, true]);
    expect(listed).toBeGreaterThan(whole);
    expect(rows()).toBe(listed);
  });

  it('includes them for a member who can only view, and offers no pick', () => {
    opens('view');
    types('Williams');
    press(INCLUDE);

    expect(at(row)?.textContent).toContain('Not sure yet');
    expect([at(row)?.hasAttribute('disabled'), at(row)?.getAttribute('role')]).toEqual([
      true,
      null,
    ]);
  });
});

describe('what is said once those left out are included (sc-190524)', () => {
  const totals = (seated: number, waiting: number): Item[] => [
    { kind: 'result', key: 'seated', side: 'seated', count: seated, last: false },
    { kind: 'result', key: 'waiting', side: 'waiting', count: waiting, last: true },
  ];
  function Answer({ items, unsure }: { items: readonly Item[]; unsure: boolean }) {
    const { include } = useSearchAnswer(
      { search: 'Williams', unsure, groups: [] },
      items,
      () => undefined,
    );

    return <button data-testid={INCLUDE} onClick={include} />;
  }
  const shows = (items: readonly Item[], unsure = true) =>
    root.render(
      <SpeechProvider language="en">
        <Answer items={items} unsure={unsure} />
      </SpeechProvider>,
    );

  it('holds back only the totals said for the press, and reads any that come after', () => {
    act(() => shows(totals(0, 0), false));
    act(() => {
      at(INCLUDE)?.click();
      shows(totals(0, 2));
    });
    expect(heard.moved.map(({ words }) => words)).toEqual(['Seated · 0. Not seated yet · 2']);
    expect(heard.typed).toBeNull();

    act(() => shows(totals(1, 0)));
    expect(heard.typed).toBe('Seated · 1. Not seated yet · 0');

    act(() => shows(totals(0, 2)));
    expect(heard.typed).toBe('Seated · 0. Not seated yet · 2');
    expect(heard.moved).toHaveLength(1);
  });
});

describe('the blank under what an iPad’s list found (sc-190524)', () => {
  const LIST = 'demo.seatingPad.guests.list';

  it('takes no more of a quick tap, which would put the keyboard away, and answers the next', () => {
    act(() =>
      root.render(
        <SpeechProvider language="en">
          <Pad state="plan" />
        </SpeechProvider>,
      ),
    );
    press('tray');
    types('Williams');
    press(INCLUDE);
    vi.advanceTimersByTime(80);
    press(LIST);
    expect(heard.blank).toBe(0);

    vi.advanceTimersByTime(600);
    press(LIST);
    expect(heard.blank).toBe(1);
  });
});

describe('an iPad’s list on its side with the keyboard up (sc-190524)', () => {
  const LIST = 'demo.seatingPad.guests.list';
  const LIST_TOP = 218;
  const KEYS = 440;
  const row = `demo.seatingPad.guest.${guestId(NEEDS_LEAD)}`;
  const COMING = 'Zainab Bello';
  const AT_ONCE = `demo.seatingPad.guest.${guestId(COMING)}`;
  const draws = (state: 'plan' | 'nobody-coming-keyboard', keys = KEYS) => {
    laid.keysTop = LIST_TOP + 620 - keys;
    act(() =>
      root.render(
        <SpeechProvider language="en">
          <Pad state={state} keys={keys} />
        </SpeechProvider>,
      ),
    );
  };
  const settles = () => act(() => vi.advanceTimersByTime(100));
  /** Where all of it stands once the list is `down` its rows. */
  const stands = (down: number) =>
    laid.tops
      .set(`[data-testid="${LIST}"]`, [LIST_TOP, 620])
      .set('[data-testid="demo.seatingPad.unsure"]', [LIST_TOP - down, 56])
      .set(`div > [data-testid="${NOBODY}"]`, [LIST_TOP - down + 138, 155])
      .set(`div > div > div > [data-testid="${row}"]`, [LIST_TOP - down + 138, 61]);

  const lays = () =>
    act(() => {
      at(LIST)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

  it('is sent to where nobody’s row, then whoever Include found, stands over the keys', () => {
    draws('plan');
    press('tray');
    stands(0);
    lays();
    types('Williams');
    settles();
    expect(laid.sent).toEqual([101]);
    expect(at(LIST)?.dataset.sticks).toBe('0');

    stands(101);
    press(INCLUDE);
    expect(at(row)).not.toBeNull();
    settles();
    expect(laid.sent).toEqual([101, 56]);
    expect(at(LIST)?.dataset.sticks).toBeUndefined();
  });

  it('is sent to whoever a name finds at once, with the switch off', () => {
    draws('plan');
    press('tray');
    stands(0).set(`div > div > div > [data-testid="${AT_ONCE}"]`, [LIST_TOP + 138, 61]);
    lays();
    types(COMING);
    expect(at(AT_ONCE)).not.toBeNull();
    expect(at('demo.seatingPad.unsure')?.getAttribute('aria-checked')).toBe('false');
    settles();

    expect(laid.sent).toEqual([56]);
  });

  it.each([
    ['the line that says how many more', 415, 44],
    ['the heading that counts them', 480, 127],
  ])('rests at %s where the keys leave room from there', (_, keys, rest) => {
    draws('plan', keys);
    press('tray');
    press('demo.seatingPad.unsure');
    laid.tops
      .set(`[data-testid="${LIST}"]`, [LIST_TOP, 620])
      .set('[data-testid="demo.seatingPad.unsure"]', [LIST_TOP, 86])
      .set('[data-pad]', [LIST_TOP + 44, 42])
      .set('span:not([data-pad])', [LIST_TOP + 127, 41])
      .set(`div > div > div > [data-testid="${row}"]`, [LIST_TOP + 168, 61]);
    lays();
    types('Williams');
    settles();

    expect(laid.sent).toEqual([rest]);
  });

  it('opens on that search with the keyboard in it, from the demo’s own state', () => {
    draws('nobody-coming-keyboard');
    act(() => vi.advanceTimersByTime(1000));

    expect(at(INCLUDE)).not.toBeNull();
    expect(document.activeElement).toBe(at(SEARCH));
  });
});

describe('the switch under a phone’s bar (sc-190524)', () => {
  const UNSURE = 'demo.seatingRoom.unsure';
  const pressedAt = (top: number) => {
    laid.tops.set('frame', [68, 599]).set(`[data-testid="${UNSURE}"]`, [top, 52]);
    press(UNSURE);

    return at(UNSURE)?.getAttribute('aria-checked');
  };

  it('takes no press while any of its row is covered, and does once the row is whole', () => {
    act(() =>
      root.render(
        <SpeechProvider language="en">
          <Phone state="plan" />
        </SpeechProvider>,
      ),
    );
    press('demo.seatingRoom.tray');

    expect(pressedAt(68 - 44)).toBe('false');
    expect(pressedAt(68 - 20)).toBe('false');
    expect(pressedAt(68 - 2)).toBe('false');
    expect(pressedAt(68)).toBe('true');
    expect(pressedAt(200)).toBe('false');
  });
});
