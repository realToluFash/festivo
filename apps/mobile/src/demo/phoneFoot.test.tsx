// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { Pressable as PlainPressable } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WINDOW_OVER } from '../components/viewsOut.ts';
import { FootScroll, PhoneFoot, TabFade, useTouchesGoOn } from './phoneFoot.tsx';
import { Pressable, usePressedRow, useWholeRow } from './pressedRow.tsx';

interface Drawn {
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
  testID?: string;
  style?: unknown;
  contentContainerStyle?: unknown;
  pointerEvents?: string;
  onPress?: () => void;
  onFocus?: (event: object) => void;
  onScroll?: (event: object) => void;
  onStartShouldSetResponderCapture?: (event: object) => boolean;
}

const KEYS_GO_MS = 400;
const phone = vi.hoisted(() => ({
  reader: false,
  origin: 0,
  /** Where a view stands in the window, by its name, with the page at its top. */
  at: {} as Record<string, readonly [top: number, tall: number]>,
  y: 0,
  pressed: [] as string[],
  os: 'ios',
  /** Android's keys: whether they are up, what hears them rise, and the field they were put away for. */
  keys: false,
  rises: new Set<() => void>(),
  away: [] as unknown[],
  typing: null as unknown,
  drawn: {} as Record<string, Record<string, unknown>>,
  takes: new WeakMap<Element, (event: object) => boolean>(),
  presses: new WeakMap<Element, (event: object) => void>(),
}));

vi.mock('react-native', async () => {
  const { useImperativeHandle, useRef } = await import('react');
  const flat = (style: unknown): object =>
    Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as object) ?? {});
  const keep = (name: string, props: Drawn) => {
    phone.drawn[name] = {
      ...props,
      style: flat(props.style),
      content: flat(props.contentContainerStyle),
    };
  };
  const goes = (y: number) => {
    phone.y = y;
  };
  const Box = ({ children, ref, testID, ...props }: Drawn) => {
    keep(testID ?? 'inside', props);

    return (
      <div
        ref={(node) => {
          const { onPress, onStartShouldSetResponderCapture: takes } = props;
          if (node != null && takes != null) phone.takes.set(node, takes);
          if (node != null && onPress != null) phone.presses.set(node, onPress);
          if (typeof ref === 'function') ref(node);
          else if (ref != null) ref.current = node;
        }}
        data-name={testID}
        tabIndex={props.onPress == null ? undefined : 0}
        onFocus={props.onFocus}
      >
        {children}
      </div>
    );
  };
  const ScrollView = ({ ref, ...props }: Drawn & { ref?: Ref<object> }) => {
    const self = useRef<HTMLElement>(null);
    useImperativeHandle(ref, () =>
      Object.assign(self.current ?? {}, {
        scrollTo: ({ y }: { y: number }) => {
          goes(y);
          props.onScroll?.({ nativeEvent: { contentOffset: { y } } });
        },
      }),
    );

    return <Box {...props} ref={self} />;
  };

  return {
    Keyboard: {
      isVisible: () => phone.keys,
      addListener: (_name: string, heard: () => void) => {
        phone.rises.add(heard);

        return { remove: () => phone.rises.delete(heard) };
      },
    },
    Platform: {
      get OS() {
        return phone.os;
      },
    },
    Pressable: Box,
    ScrollView,
    StyleSheet: { create: (styles: unknown) => styles },
    TextInput: { State: { currentlyFocusedInput: () => phone.typing } },
    View: Box,
  };
});
vi.mock('../components/keyboardWatch.ts', () => ({
  putKeysDownThen: (then: () => void, _settledMs: number, field: unknown) => {
    phone.keys = false;
    phone.away.push(field);
    const down = setTimeout(then, KEYS_GO_MS);

    return () => clearTimeout(down);
  },
}));
vi.mock('../components/Screen.tsx', () => ({ useWindowOrigin: () => phone.origin }));
vi.mock('../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => phone.reader }));

const PAGE_AT = 100;
const FADE_AT = 700;
const TALL = 112;

let host: HTMLElement;
let root: Root;

const named = (name: string) => {
  const found = host.querySelector<HTMLElement>(`[data-name="${name}"]`);
  if (found == null) throw new Error(`${name} is not drawn.`);

  return found;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(phone, { reader: false, origin: 0, y: 0, pressed: [], drawn: {} });
  Object.assign(phone, { os: 'ios', keys: false, away: [], typing: null });
  phone.rises.clear();
  phone.at = { fade: [FADE_AT, TALL], page: [PAGE_AT, FADE_AT + TALL - PAGE_AT] };
  Object.assign(HTMLElement.prototype, {
    measureInWindow(this: HTMLElement, measured: (...at: number[]) => void) {
      const name = this.dataset.name ?? '';
      const [top, tall] = phone.at[name] ?? [0, 0];
      measured(0, name === 'fade' || name === 'page' ? top : top - phone.y, 375, tall);
    },
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Row({ name }: { name: string }) {
  return <Pressable onPress={() => phone.pressed.push(name)} testID={name} />;
}

function Labelled() {
  const label = useRef<HTMLElement>(null);

  return (
    <Pressable
      label={label as never}
      onPress={() => phone.pressed.push('labelled')}
      testID="labelled"
    >
      <span data-name="label" ref={label} />
    </Pressable>
  );
}

function AppsOwn() {
  return (
    <PlainPressable ref={usePressedRow()} onPress={() => phone.pressed.push('own')} testID="own" />
  );
}

const draw = (
  children: ReactNode,
  tall: number | null = TALL,
  covered = 0,
  tapGoesOn?: () => boolean,
  whole = false,
) =>
  act(() =>
    root.render(
      <PhoneFoot tall={tall}>
        <FootScroll
          foot={130}
          covered={() => covered}
          {...(tapGoesOn != null && { tapGoesOn })}
          whole={whole}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: 4, gap: 12 }}
          testID="page"
        >
          {children}
        </FootScroll>
        <TabFade testID="fade" />
      </PhoneFoot>,
    ),
  );

/** A finger put down and lifted: whoever takes it on the way in keeps it from what is under it. */
const tap = (name: string, pageY: number) => {
  phone.pressed = [];
  const target = named(name);
  const out: Element[] = [];
  for (let one: Element | null = target; one != null; one = one.parentElement) out.push(one);
  const taken = [...out]
    .reverse()
    .some((currentTarget) =>
      phone.takes.get(currentTarget)?.({ nativeEvent: { pageY }, target, currentTarget }),
    );
  if (!taken)
    phone.presses.get(out.find((one) => phone.presses.has(one)) ?? target)?.({
      nativeEvent: { pageY },
    });

  return phone.pressed;
};
const stands = (name: string, top: number, tall: number) => {
  phone.at[name] = [top, tall];
};

describe('a touch at the foot of a phone’s page (sc-190505)', () => {
  it('answers nothing in the page while a press before it is still taking the page somewhere', () => {
    let going = true;
    draw(<Row name="row" />, TALL, 0, () => going);
    stands('row', 100, 60);
    expect(tap('row', 120)).toEqual([]);
    going = false;
    expect(tap('row', 120)).toEqual(['row']);
  });

  it('opens a row to the fade’s drawn edge, and nothing from there down', () => {
    draw([<Row key="over" name="over" />, <Row key="under" name="under" />]);
    stands('over', FADE_AT - 66, 66);
    stands('under', FADE_AT, 66);

    expect(tap('over', FADE_AT - 0.5)).toEqual(['over']);
    expect([tap('under', FADE_AT), tap('under', FADE_AT + TALL - 1)]).toEqual([[], []]);
  });

  it('opens a row that crosses it from over the edge alone', () => {
    draw(<Row name="row" />);
    stands('row', FADE_AT - 50, 66);

    expect([tap('row', FADE_AT - 1), tap('row', FADE_AT)]).toEqual([['row'], []]);
  });

  it.each([
    ['taller', 66, 43, 44],
    ['shorter', 30, 29, 30],
    ['44 tall', 44, 43, 44],
    ['taller, by a hair of its layout,', 66, 43, 43.998],
    ['shorter, by a hair of its layout,', 30, 29, 29.998],
  ])('opens a %s row crossing it once enough shows', (_which, tall, little, enough) => {
    draw(<Row name="row" />);
    stands('row', FADE_AT - little, tall);
    expect([tap('row', FADE_AT - 1), tap('row', FADE_AT - little)]).toEqual([[], []]);
    stands('row', FADE_AT - enough, tall);

    expect(tap('row', FADE_AT - 1)).toEqual(['row']);
  });

  it.each([
    ['over the edge', -9],
    ['as far into the fade as they are read', 14],
  ])('opens a row from the whole of its words, where they end %s (COPY-11)', (_where, past) => {
    const end = FADE_AT + past;
    draw(<Labelled />);
    stands('labelled', end - 32, 44);
    stands('label', end - 20, 20);

    expect([tap('labelled', end - 19), tap('labelled', end - 1)]).toEqual([
      ['labelled'],
      ['labelled'],
    ]);
    expect(tap('labelled', Math.max(end, FADE_AT))).toEqual([]);
  });

  it('opens no row whose words are lost in the fade, from over the edge or under it', () => {
    draw(<Labelled />);
    stands('labelled', FADE_AT - 17, 44);
    stands('label', FADE_AT - 5, 20);

    expect([tap('labelled', FADE_AT - 1), tap('labelled', FADE_AT + 10)]).toEqual([[], []]);
  });

  it('presses no row by its words on a page that takes only whole rows', () => {
    draw(<Labelled />, TALL, 0, undefined, true);
    stands('labelled', FADE_AT - 41, 44);
    stands('label', FADE_AT - 29, 20);

    expect(tap('labelled', FADE_AT - 20)).toEqual([]);
  });

  it('presses nothing the fade cuts on a page that takes only whole rows, but for a screen reader', () => {
    draw(<Row name="row" />, TALL, 0, undefined, true);
    stands('row', FADE_AT - 60, 66);
    expect(tap('row', FADE_AT - 59)).toEqual([]);
    phone.reader = true;
    draw(<Row name="row" />, TALL, 0, undefined, true);
    expect(tap('row', FADE_AT - 59)).toEqual(['row']);
    phone.reader = false;
    draw(<Row name="row" />, TALL, 0, undefined, true);
    stands('row', FADE_AT - 66, 66);

    expect(tap('row', FADE_AT - 1)).toEqual(['row']);
  });

  it('finds the edge where it is as the finger comes down, drawn again or not', () => {
    draw(<Row name="row" />);
    stands('row', FADE_AT - 43, 66);
    expect(tap('row', FADE_AT - 1)).toEqual([]);
    stands('fade', FADE_AT + 1, TALL);
    expect(tap('row', FADE_AT - 1)).toEqual(['row']);
    stands('fade', FADE_AT - 40, TALL + 40);

    expect(tap('row', FADE_AT - 41)).toEqual([]);
  });

  it('is the same on Android, whose touches count from under the status bar', () => {
    phone.origin = -24;
    draw(<Row name="row" />);
    stands('row', FADE_AT - 66, 66);

    expect([tap('row', FADE_AT + 23), tap('row', FADE_AT + 24)]).toEqual([['row'], []]);
  });

  it('counts a button of the app’s own as a row', () => {
    draw(<AppsOwn />);
    stands('own', FADE_AT - 43, 66);
    expect(tap('own', FADE_AT - 1)).toEqual([]);
    stands('own', FADE_AT - 44, 66);

    expect(tap('own', FADE_AT - 1)).toEqual(['own']);
  });

  it('leaves a menu over the page alone, though it was opened from a row in it', () => {
    draw(
      <div data-name="menu">
        <Row name="line" />
      </div>,
    );
    stands('line', FADE_AT + 10, 48);
    expect(tap('line', FADE_AT + 20)).toEqual([]);
    Object.defineProperty(named('menu'), 'tagName', { value: WINDOW_OVER });

    expect(tap('line', FADE_AT + 20)).toEqual(['line']);
  });

  it.each([
    ['on an iPad', null],
    ['while the page ends over a prompt', 0],
  ])('takes nothing where there is no fade: %s', (_where, tall) => {
    draw(<Row name="row" />, tall);
    stands('row', FADE_AT + 40, 66);
    expect(tap('row', FADE_AT + 50)).toEqual(['row']);

    expect(host.querySelector('[data-name="fade"]')).toBeNull();
  });
});

describe('a screen reader at the foot of a phone’s page (sc-190505)', () => {
  it('presses a row wherever it is', () => {
    phone.reader = true;
    draw(<Row name="row" />);
    stands('row', FADE_AT + 20, 66);

    expect(tap('row', FADE_AT + 53)).toEqual(['row']);
  });

  it('has the page end over the fade, with as much room as ever under its last row', () => {
    const ends = () => {
      const { style, content } = phone.drawn.page as Record<string, Record<string, number>>;

      return [style?.marginBottom, content?.paddingBottom];
    };
    draw(<Row name="row" />);
    expect(ends()).toEqual([0, 130]);
    phone.reader = true;
    draw(<Row name="row" />);
    expect(ends()).toEqual([TALL, 130 - TALL]);
    draw(<Row name="row" />, null);

    expect(ends()).toEqual([undefined, 130]);
  });
});

describe('a keyboard’s focus at the foot of a phone’s page (sc-190505)', () => {
  function Whole() {
    return (
      <div ref={useWholeRow() as never} data-name="whole">
        <Row name="action" />
      </div>
    );
  }
  const goesTo = (name: string) => {
    act(() => named(name).focus());
    act(() => vi.advanceTimersByTime(400));

    return phone.y;
  };

  it('brings a row that crosses the fade over it, and opens nothing', () => {
    draw(<Row name="row" />);
    stands('row', FADE_AT - 20, 66);

    expect(goesTo('row')).toBe(66 - 20 + 8);
    expect([document.activeElement, phone.pressed]).toEqual([named('row'), []]);
  });

  it('leaves the page where the row is in sight', () => {
    draw(<Row name="row" />);
    stands('row', FADE_AT - 80, 66);

    expect(goesTo('row')).toBe(0);
  });

  it.each([
    ['with it, where they fit', 180, 120 + 8],
    ['no further than itself, where they do not', 900, 24 + 8],
  ])('brings the words around what is in focus %s', (_how, tall, by) => {
    draw(<Whole />);
    stands('whole', FADE_AT - 60, tall);
    stands('action', FADE_AT - 20, 44);

    expect(goesTo('action')).toBe(by);
  });

  it.each([
    ['', 0, 50 - 8],
    [', under a line that stays there', 30, 50 - 30 - 8],
  ])('keeps the first words of a row taller than the page in sight%s', (_where, covered, by) => {
    draw(<Row name="row" />, TALL, covered);
    stands('row', PAGE_AT + 50, 900);

    expect(goesTo('row')).toBe(by);
  });

  it('goes on from where the page already is', () => {
    draw([<Row key="one" name="one" />, <Row key="two" name="two" />]);
    stands('one', FADE_AT - 20, 66);
    stands('two', FADE_AT + 46, 66);

    expect([goesTo('one'), goesTo('two')]).toEqual([54, 54 + 66]);
  });

  it.each([
    ['an iPad', null],
    ['a page that ends over a prompt', 0],
  ])('moves nothing on %s', (_where, tall) => {
    draw(<Row name="row" />, tall);
    stands('row', FADE_AT + 20, 66);

    expect(goesTo('row')).toBe(0);
  });
});

describe('a text field under the fade (sc-190505)', () => {
  const field = () => {
    draw(<Row name="field" />);
    stands('field', FADE_AT + 10, 48);
    Object.defineProperty(named('field'), 'tagName', { value: 'RN:TextInput' });
  };

  it('gives back the focus iOS gives it for a tap the page took', () => {
    field();
    tap('field', FADE_AT + 20);
    act(() => named('field').focus());

    expect(document.activeElement).not.toBe(named('field'));
  });

  it('keeps a focus no tap gave it, and leaves the page to the keyboard’s own rules', () => {
    field();
    act(() => named('field').focus());
    act(() => vi.advanceTimersByTime(400));

    expect([document.activeElement, phone.y]).toEqual([named('field'), 0]);
  });
});

describe('Tab on from a field on Android (sc-204075, EL-10)', () => {
  const page = (tall: number | null = TALL) => {
    phone.os = 'android';
    draw([<Row key="field" name="field" />, <Row key="row" name="row" />], tall);
    Object.assign(phone.at, { field: [PAGE_AT, 48], row: [FADE_AT - 20, 66] });
    Object.defineProperty(named('field'), 'tagName', { value: 'RN:AndroidTextInput' });
  };
  const goesTo = (name: string) => act(() => named(name).focus());
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const rise = () => {
    phone.keys = true;
    act(() => phone.rises.forEach((heard) => heard()));
  };

  it('puts the keys away, and brings what has focus over the fade once they are down', () => {
    page();
    goesTo('field');
    rise();
    expect(phone.away).toEqual([]);

    goesTo('row');
    expect([phone.away, phone.keys]).toEqual([[named('field')], false]);
    wait(KEYS_GO_MS - 1);
    expect(phone.y).toBe(0);
    wait(1);
    expect(phone.y).toBe(66 - 20 + 8);
  });

  it('puts away keys that rise once focus has gone on', () => {
    page();
    goesTo('field');
    goesTo('row');
    wait(400);
    rise();

    expect(phone.away).toEqual([named('field')]);
  });

  it('puts them away on an iPad-sized tablet too', () => {
    page(null);
    goesTo('field');
    rise();
    goesTo('row');

    expect(phone.away).toEqual([named('field')]);
  });

  it.each([
    ['another field raised them', () => (phone.typing = {})],
    ['a screen reader is on', () => (phone.reader = true)],
  ])('leaves them where %s', (_why, set) => {
    set();
    page();
    goesTo('field');
    goesTo('row');
    rise();

    expect(phone.away).toEqual([]);
  });

  it('leaves them on iOS, which draws them over the page’s own room', () => {
    page();
    phone.os = 'ios';
    goesTo('field');
    phone.keys = true;
    goesTo('row');

    expect(phone.away).toEqual([]);
  });
});

it('keeps the page’s own room and gaps around its rows, and draws its fade as tall as asked', () => {
  draw(<Row name="row" />, 160);

  expect(phone.drawn.page).toMatchObject({ content: { paddingBottom: 130 } });
  expect(phone.drawn.inside?.style).toEqual({ paddingTop: 4, gap: 12 });
  expect(phone.drawn.fade).toMatchObject({ pointerEvents: 'none', style: { height: 160 } });
});

it.each([
  ['a phone’s page', TALL, true],
  ['a page that ends over a prompt', 0, false],
  ['an iPad’s', null, false],
])('lets a touch between the tabs go on to %s: %s', (_page, tall, goesOn) => {
  const said: boolean[] = [];
  function Tabs() {
    said.push(useTouchesGoOn());

    return null;
  }
  act(() =>
    root.render(
      <PhoneFoot tall={tall}>
        <Tabs />
      </PhoneFoot>,
    ),
  );

  expect(said).toEqual([goesOn]);
});

it('hands what a page holds the button itself, to put a screen reader back on', () => {
  const held = { current: null };
  const told: unknown[] = [];
  draw([
    <Pressable key="held" ref={held} testID="held" />,
    <Pressable key="told" ref={(view) => void told.push(view)} testID="told" />,
  ]);

  expect([held.current, told.at(-1)]).toEqual([named('held'), named('told')]);
});
