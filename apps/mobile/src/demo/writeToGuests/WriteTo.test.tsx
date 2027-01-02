// @vitest-environment jsdom
import {
  act,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { longestWordAt } from '../../kit/longestWord.ts';
import { SpeechProvider } from './WriteSpeech.tsx';
import { ToPicker } from './WriteTo.tsx';
import { type Flow, FRESH, reduce, startFlow } from './writeFlow.ts';
import type { Person, To } from './writeRules.ts';
import { type StateKey, STARTS } from './writeStates.ts';
import { LANGUAGES, STORY_WORDS } from './writeWords.ts';

interface ScrollProps {
  children?: ReactNode;
  ref?: Ref<unknown>;
  testID: string;
  onLayout: (event: { nativeEvent: { layout: { y: number; height: number } } }) => void;
  onContentSizeChange: (width: number, height: number) => void;
  onScroll: (event: {
    nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number } };
  }) => void;
  onTouchStart: () => void;
  onScrollBeginDrag: () => void;
}

const window = vi.hoisted(() => ({
  size: { width: 834, height: 1194, fontScale: 3.1 },
  layout: 'portrait',
  scrolls: {} as Record<string, ScrollProps>,
  scrolledTo: [] as number[],
  toEnd: 0,
  stacked: true,
  holds: 0,
  keysUp: false,
  heard: [] as string[],
  form: { top: 0, high: 0, fieldTop: 0 },
}));

const { Drawn, Scroller } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    ref?: Ref<HTMLDivElement>;
    onPress?: () => void;
    testID?: string;
    style?: unknown;
  }
  function Drawn({ children, ref, onPress, testID, style }: DrawnProps) {
    return (
      <div ref={ref} data-testid={testID} data-laid={JSON.stringify(style)} onClick={onPress}>
        {children}
      </div>
    );
  }
  function Scroller({ ref, ...props }: ScrollProps) {
    useLayoutEffect(() => {
      window.scrolls[props.testID] = props;
    });
    useImperativeHandle(ref, () => ({
      scrollToEnd: () => {
        window.toEnd += 1;
      },
      scrollTo: ({ y }: { y: number }) => window.scrolledTo.push(y),
      measureInWindow: (told: (x: number, y: number, wide: number, high: number) => void) =>
        told(0, 100, 380, 400),
    }));

    return <div data-testid={props.testID}>{props.children}</div>;
  }

  return { Drawn, Scroller };
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  Animated: {
    Value: class {
      setValue() {}
    },
    View: Drawn,
  },
  Dimensions: { get: () => window.size },
  Keyboard: { isVisible: () => window.keysUp, addListener: () => ({ remove: () => undefined }) },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'ios' },
  Pressable: Drawn,
  ScrollView: Scroller,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: Drawn,
  useWindowDimensions: () => window.size,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => window.heard.push(words),
  useReadOut: () => undefined,
}));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return {
    SETTLED_MS: 0,
    ScreenScroll: createContext(null),
    useBodyScreenScroll: () => ({
      answeringNow: () => false,
      resized: new Set(),
      scrolled: new Set(),
    }),
    useWindowOrigin: () => 0,
  };
});
vi.mock('../../components/focusedFieldInSight.ts', () => ({
  useFocusedFieldInSight: () => ({
    hold: () => {
      window.holds += 1;
    },
    resized: () => undefined,
    scrolled: () => undefined,
    touched: () => undefined,
    dragged: () => undefined,
  }),
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => false,
  useWindowKeysCover: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: window.layout, tell: () => undefined }),
  useShellLayout: () => window.layout,
}));
vi.mock('../../components/messages/ToPanels.tsx', () => ({
  DeleteAsk: () => null,
  NameBody: (props: {
    name: string;
    wrong: string | null;
    fieldRef: Ref<HTMLInputElement>;
    onName: (name: string) => void;
    onSave: () => void;
    onCancel: () => void;
    errorAttempt: unknown;
  }) => (
    <>
      <input
        ref={props.fieldRef}
        data-testid="name"
        value={props.name}
        onChange={(event) => props.onName(event.target.value)}
      />
      <p data-testid="wrong" data-attempt={String(props.errorAttempt)}>
        {props.wrong}
      </p>
      <button data-testid="save" onClick={props.onSave} />
      <button data-testid="cancel" onClick={props.onCancel} />
    </>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  FieldBox: Drawn,
  KitMark: () => null,
  LOOK: {},
}));
vi.mock('../guestList/GuestListParts.tsx', () => ({ ReplyMark: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Chevron: () => <i data-testid="chevron" />,
  Dots: () => null,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => window.stacked,
  useTextScale: () => window.size.fontScale,
}));
vi.mock('./WriteChoose.tsx', () => ({
  ChooseGuests: ({ chosen }: { chosen: readonly string[] }) => (
    <p data-testid="ticked">{chosen.join()}</p>
  ),
}));
vi.mock('./WriteParts.tsx', () => ({
  BarPill: Drawn,
  Between: () => null,
  Card: Drawn,
  ErrorLine: ({ words, testID }: { words: string; testID?: string }) => (
    <p data-testid={testID}>{words}</p>
  ),
  HelpLine: () => null,
  LinkButton: Drawn,
  SheetBar: () => null,
  WideButton: Drawn,
}));

const BODY = 'demo.write.audience.body';
const SAVE_THIS = 'demo.write.audience.save';
const SEE_WHO = 'demo.write.audience.seeWho';
const RUTH: Person = {
  id: 'ruth',
  name: 'Ruth Example',
  standing: 'coming',
  group: null,
  email: 'ruth@example.com',
  emailStopped: false,
  mobile: false,
  whatsApp: false,
  greetAs: null,
  language: 'en',
  companions: 0,
  walkIn: false,
};

let host: HTMLElement;
let root: Root;
let openNames = 0;

function Picker({
  to = { kind: 'filter', conditions: [{ type: 'coming' }] },
  at = 0,
}: {
  to?: To;
  at?: number;
}) {
  const [flow, move] = useReducer(
    reduce,
    startFlow({
      people: [RUTH, { ...RUTH, id: 'other' }],
      added: [],
      saved: [],
      written: { ...FRESH, to },
    }),
  );

  return (
    <SpeechProvider language="en">
      <ToPicker
        flow={flow}
        act={move}
        at={{ x: at, y: 0, width: 100, height: 40 }}
        choosing={null}
      />
    </SpeechProvider>
  );
}

const find = <T extends HTMLElement>(testID: string) =>
  host.querySelector<T>(`[data-testid="${testID}"]`);
const press = (testID: string) => act(() => find(testID)?.click());
const draw = () => act(() => root.render(<Picker key="picker" />));
const inList = (testID: string) => find(testID)?.closest(`[data-testid="${BODY}"]`) != null;
const body = () => window.scrolls[BODY] as ScrollProps;
const laidOut = (room: number, content: number) =>
  act(() => {
    body().onContentSizeChange(380, content);
    body().onLayout({ nativeEvent: { layout: { y: 0, height: room } } });
  });
const scrolledBy = (y: number) =>
  act(() => {
    body().onTouchStart();
    body().onScroll({ nativeEvent: { contentOffset: { y }, layoutMeasurement: { height: 600 } } });
  });
const type = (words: string) =>
  act(() => {
    const field = find<HTMLInputElement>('name');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field?.dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(HTMLElement.prototype, {
    measureInWindow(
      this: HTMLElement,
      told: (x: number, y: number, wide: number, high: number) => void,
    ) {
      const { top, high, fieldTop } = window.form;
      if (this.dataset.testid === 'name') told(0, fieldTop, 380, 60);
      else if (this.querySelector('[data-testid="name"]') != null) told(0, top, 380, high);
      else told(0, 0, 380, openNames);
    },
  });
  window.size = { width: 834, height: 1194, fontScale: 3.1 };
  window.layout = 'portrait';
  window.keysUp = false;
  openNames = 0;
  window.holds = 0;
  window.stacked = true;
  window.form = { top: 0, high: 0, fieldTop: 0 };
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  draw();
  laidOut(600, 900);
  window.scrolledTo.length = 0;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('naming an audience at the largest text', () => {
  it('ends the list with the form, and Cancel puts the foot and the list back', () => {
    expect(inList(SAVE_THIS)).toBe(false);
    scrolledBy(120);
    press(SAVE_THIS);
    expect(inList('name')).toBe(true);
    laidOut(700, 1400);
    act(() =>
      body().onScroll({
        nativeEvent: { contentOffset: { y: 700 }, layoutMeasurement: { height: 600 } },
      }),
    );
    expect(window.scrolledTo).toEqual([]);

    press('cancel');
    laidOut(600, 900);

    expect(find('name')).toBeNull();
    expect(inList(SAVE_THIS)).toBe(false);
    expect(window.scrolledTo.at(-1)).toBe(120);
  });

  it('keeps the form where it is, with its message, as a name is refused', () => {
    press(SAVE_THIS);
    press('save');

    expect(inList('name')).toBe(true);
    expect(find('wrong')?.textContent).not.toBe('');
    expect(window.scrolledTo).toEqual([]);
  });

  it('rests a refused field at the top, at each press, where the form is too tall to show whole', () => {
    press(SAVE_THIS);
    act(() =>
      body().onScroll({
        nativeEvent: { contentOffset: { y: 700 }, layoutMeasurement: { height: 600 } },
      }),
    );
    window.form = { top: 0, high: 500, fieldTop: 80 };
    press('save');
    expect([window.scrolledTo.at(-1), window.holds]).toEqual([668, 1]);

    press('save');
    expect([window.scrolledTo.length, window.holds]).toEqual([2, 2]);
  });

  it('leaves the refused field there as its message makes the list longer', () => {
    press(SAVE_THIS);
    laidOut(600, 1400);
    window.form = { top: 0, high: 500, fieldTop: 80 };
    const before = window.toEnd;
    press('save');
    laidOut(600, 1600);

    expect(before).toBeGreaterThan(0);
    expect(window.toEnd).toBe(before);
  });

  it('moves nothing as a name is refused where the field, its message and both buttons show', () => {
    press(SAVE_THIS);
    window.form = { top: 100, high: 380, fieldTop: 180 };
    press('save');

    expect([window.scrolledTo.length, window.holds]).toEqual([0, 0]);
  });

  it('keeps a name half typed through a turn, with both buttons in the list', () => {
    press(SAVE_THIS);
    type('Family fr');
    window.size = { width: 1194, height: 834, fontScale: 3.1 };
    window.layout = 'landscape';
    draw();
    laidOut(300, 1400);

    expect(find<HTMLInputElement>('name')?.value).toBe('Family fr');
    expect(inList('save')).toBe(true);
    expect(inList('cancel')).toBe(true);
  });
});

it.each([
  ['stays where a drag left it until something is typed', true, 1],
  [
    'holds nothing for a drag made with the keys down, so they bring the field as they rise',
    false,
    0,
  ],
])('%s', (_, keysUp, holds) => {
  window.keysUp = keysUp;
  draw();
  scrolledBy(40);
  expect(window.holds).toBe(0);
  act(() => body().onScrollBeginDrag());

  expect(window.holds).toBe(holds);
});

describe('naming an audience at ordinary text', () => {
  it('has each refusal of the same name read out, and scrolls nothing', () => {
    window.stacked = false;
    draw();
    press(SAVE_THIS);
    const heard = [1, 2].map(() => {
      press('save');

      return find('wrong')?.dataset.attempt;
    });

    expect(inList('name')).toBe(false);
    expect(new Set(heard).size).toBe(2);
    expect(window.scrolledTo).toEqual([]);
  });
});

it('keeps the line of Filter guests out of the row its chevron narrows', () => {
  act(() => root.render(<Picker key="all" to={{ kind: 'preset', preset: 'all' }} />));
  const filter = find('demo.write.audience.filter');
  const row = filter?.querySelector('[data-testid="chevron"]')?.parentElement;

  expect(row?.textContent).toBe('Filter guests…');
  expect(filter?.textContent).toBe('Filter guests…By reply, group, invitation or contact details');
});

it('keeps the longest word of a reply whole, with its count under it where the two do not fit', () => {
  window.stacked = false;
  window.size = { width: 375, height: 667, fontScale: 23 / 17 };
  act(() => root.render(<Picker key="all" to={{ kind: 'preset', preset: 'all' }} />));
  const room = `"minWidth":${longestWordAt(23, 'Not coming')}`;
  const words = [...(find('demo.write.audience.notComing')?.querySelectorAll('div') ?? [])].find(
    (one) => one.textContent === 'Not coming' && one.dataset['laid']?.includes(room),
  );

  expect(words?.parentElement?.dataset['laid']).toContain('"flexWrap":"wrap"');
});

describe('See who with few names', () => {
  it('leaves the foot as the turn decided it, open and shut', () => {
    press(SEE_WHO);
    openNames = 70;
    window.size = { width: 1194, height: 834, fontScale: 3.1 };
    window.layout = 'landscape';
    draw();
    laidOut(331, 900);
    const open = inList(SAVE_THIS);
    press(SEE_WHO);
    laidOut(410, 900);

    expect(open).toBe(true);
    expect(inList(SAVE_THIS)).toBe(open);
  });
});

describe('Change, for a message to one guest', () => {
  const opened = (to: To) => {
    act(() => root.render(<Picker key={JSON.stringify(to)} to={to} />));

    return find('ticked')?.textContent ?? null;
  };

  it('opens at the guests to tick, with that guest ticked', () => {
    expect(opened({ kind: 'chosen', ids: ['other'] })).toBe('other');
  });

  it('opens at the audiences for two guests, and for a filter that matches one', () => {
    expect(opened({ kind: 'chosen', ids: ['ruth', 'other'] })).toBeNull();
    expect(opened({ kind: 'preset', preset: 'coming' })).toBeNull();
  });
});

describe('guests whose party still owes a meal choice (sc-216614)', () => {
  const OPTION = 'demo.write.condition.kind.mealPending';
  const CHIP = 'demo.write.condition.mealPending';
  const MATCHES = 'demo.write.matches';
  const REFUSED = 'demo.write.matches.refused';
  const SAVED_ROW = 'demo.write.audience.saved.meal-bride';
  const words = STORY_WORDS.en;

  function Opened({ state, language }: { state: StateKey; language: (typeof LANGUAGES)[number] }) {
    const [{ flow: first, opensAt = null }] = useState(() => STARTS[state]());
    const [flow, move] = useReducer(reduce, first satisfies Flow);

    return (
      <SpeechProvider language={language}>
        <ToPicker
          flow={flow}
          act={move}
          at={{ x: 0, y: 0, width: 100, height: 40 }}
          choosing={null}
          opensAt={opensAt}
        />
      </SpeechProvider>
    );
  }
  const show = (state: StateKey, language: (typeof LANGUAGES)[number] = 'en') =>
    act(() => root.render(<Opened key={`${state}.${language}`} {...{ state, language }} />));
  const text = (testID: string) => find(testID)?.textContent ?? null;

  beforeEach(() => {
    window.stacked = false;
    window.heard.length = 0;
  });

  it('adds one chip, from an option that is its label alone, before Is in group', () => {
    show('meal-option');
    const kinds = [...(find('demo.write.condition.kinds')?.children ?? [])].map((one) =>
      one.getAttribute('data-testid')?.split('.').at(-1),
    );

    expect(kinds.slice(4, 7)).toEqual(['notSure', 'mealPending', 'inGroup']);
    expect(text(OPTION)).toBe(words.mealPending);
    press(OPTION);

    expect(text(CHIP)).toBe(words.mealPending);
    expect(text(MATCHES)).toBe('7 guests');
    press('demo.write.condition.add');
    expect(find(OPTION)).toBeNull();
  });

  it('says who matches, and with a group only those in it', () => {
    show('meal-see-who');
    expect(text('demo.write.audience.who')).toContain('Kwame Mensah');
    show('meal-group');
    expect(text(MATCHES)).toBe('2 guests');
    expect(text('demo.write.audience.who')).toBe('Ifeoma NwosuLaila Rahman');
  });

  it('says Nobody matches, with no See who, and may still be saved', () => {
    show('meal-nobody');

    expect(text(MATCHES)).toBe('Nobody matches');
    expect(find(SEE_WHO)).toBeNull();
    press(SAVE_THIS);
    expect(find('name')).not.toBeNull();
  });

  it('names both conditions of a saved audience', () => {
    show('meal-saved');

    expect(text(SAVED_ROW)).toContain(`${words.mealPending} · `);
  });

  it('is not offered, nor an audience that asks it, with Messaging access alone', () => {
    show('meal-no-access');

    expect(find('demo.write.condition.kind.notSure')).not.toBeNull();
    expect(find(OPTION)).toBeNull();
    expect(find(SAVED_ROW)).toBeNull();
    expect(find('demo.write.audience.saved.evening')).not.toBeNull();
  });

  it('refuses in place of the count once access is lost, and saves nothing, until the chip goes', () => {
    show('meal-lost');

    expect([text(MATCHES), find(SEE_WHO)]).toEqual([null, null]);
    expect(text(REFUSED)).toBe(words.mealRefused);
    press(SAVE_THIS);
    expect(find('name')).toBeNull();
    expect(window.heard).toEqual([words.mealRefused]);

    press(CHIP);
    expect(find(REFUSED)).toBeNull();
    expect(text(MATCHES)).toMatch(/^\d+ guests$/u);
    press('demo.write.condition.add');
    expect(find(OPTION)).toBeNull();
  });

  it.each(LANGUAGES)('has its chip and its refusal in %s', (language) => {
    show('meal-lost', language);

    expect(text(CHIP)).toBe(STORY_WORDS[language].mealPending);
    expect(text(REFUSED)).toBe(STORY_WORDS[language].mealRefused);
  });
});
