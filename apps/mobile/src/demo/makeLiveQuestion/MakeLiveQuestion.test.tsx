// @vitest-environment jsdom
import {
  type ReactNode,
  type Ref,
  act,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAKING_MS } from '../events/MakeLive.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { MakeLiveQuestion } from './MakeLiveQuestion.tsx';
import { CLOSED, type Outcome } from './makeLiveQuestionRules.ts';
import { CONFIRM_LINE } from './makeLiveQuestionWords.ts';
import { useMakeLiveQuestion } from './useMakeLiveQuestion.ts';

type Fires = (event?: unknown) => void;
interface Given {
  testID?: string;
  children?: ReactNode;
  ref?: Ref<unknown>;
  accessibilityLabel?: string;
  accessibilityViewIsModal?: boolean;
  disabled?: boolean;
  visible?: boolean;
  onAccessibilityEscape: Fires;
  onContentSizeChange: (width: number, height: number) => void;
  onFocus: Fires;
  onLayout: Fires;
  onPress: Fires;
  onPressIn: Fires;
  onPressOut: Fires;
  onRequestClose: Fires;
  onScroll: Fires;
  onScrollBeginDrag: Fires;
  onScrollEndDrag: Fires;
  onTouchEnd: Fires;
  pointerEvents?: string;
}

const drawn = vi.hoisted(() => ({
  given: new Map<string, unknown>(),
  focused: [] as string[],
  focusBack: [] as unknown[],
  said: [] as string[],
  down: 640,
  offset: 0,
  room: 0,
  content: 0,
  reading: false,
  held: null as string | null,
  escapes: null as object | null,
  windows: 0,
}));

vi.mock('react-native', async () => {
  const { createElement } = await import('react');
  function Part({ ref, testID: id, children, ...rest }: Given) {
    useLayoutEffect(() => {
      if (id != null) drawn.given.set(id, rest);
    });
    useImperativeHandle(ref, () => ({ id }), [id]);

    return createElement('div', { 'data-testid': id }, children);
  }
  function ScrollView({ ref, testID, children, ...rest }: Given) {
    const latest = useRef<Partial<Given>>(rest);
    useLayoutEffect(() => {
      latest.current = rest;
      drawn.given.set(testID ?? '', rest);
    });
    useImperativeHandle(ref, () => {
      const scrollTo = ({ y }: { y: number }) => {
        drawn.offset = Math.max(0, Math.min(y, drawn.content - drawn.room));
        latest.current.onScroll?.({ nativeEvent: { contentOffset: { y: drawn.offset } } });
      };

      return { scrollTo, scrollToEnd: () => scrollTo({ y: Infinity }) };
    }, []);

    return createElement('div', { 'data-testid': testID }, children);
  }

  return {
    Animated: {
      Value: class {
        setValue = () => undefined;
      },
    },
    Modal: (props: Given) => {
      drawn.given.set('window', props);
      useEffect(() => {
        if (props.visible === true) drawn.windows += 1;
      }, [props.visible]);

      return props.visible === true
        ? createElement('section', { 'data-testid': 'window' }, props.children)
        : null;
    },
    Platform: { OS: 'android' },
    Pressable: Part,
    ScrollView,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Part,
    useWindowDimensions: () => ({ width: 360, height: 640, fontScale: 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24 }) }));
vi.mock('../../../modules/escape-as-back/index.ts', () => ({
  get EscapeAsBackView() {
    return drawn.escapes;
  },
}));
vi.mock('../../components/EscapeAsBack.tsx', () => ({ EscapeAsBack: () => null }));
vi.mock('../../components/ReadOut.tsx', () => {
  const useSays = (words: string | null | undefined) =>
    useEffect(() => {
      if (words != null) drawn.said.push(words);
    }, [words]);

  return { useReadOut: useSays, useSendingWords: useSays };
});
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 500 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveKeys: () => undefined,
  moveKeysBack: () => undefined,
  moveScreenReaderFocus: ({ id }: { id: string }) =>
    drawn.focused.push((drawn.given.get(id) as Given).accessibilityLabel ?? id),
  screenReaderHolds: (view: { id: string } | null) =>
    Promise.resolve(view != null && view.id === drawn.held),
  useScreenReaderOn: () => drawn.reading,
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../../components/Sheet.tsx', () => ({
  SilentWindowName: () => null,
  useFocusBack: (open: boolean, opener: { current: unknown }) => {
    const was = useRef(open);
    useEffect(() => {
      if (was.current && !open) drawn.focusBack.push(opener.current);
      was.current = open;
    }, [open, opener]);
  },
  useWindowTurn: (shown: boolean) => ({ shown, gone: () => undefined }),
}));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/Text.tsx', () => ({ Text: ({ children }: Given) => children }));
vi.mock('../../components/Title.tsx', () => ({
  useDrawnWidths: () => ({ ready: true, widest: () => 100, measure: null }),
  useMeasuredAt: () => ({ widths: [100], measure: null }),
}));
vi.mock('../../layout/orientations.ts', () => ({ TURNS_WITH_THE_APP: [] }));
vi.mock('../../openSheets.ts', () => ({ useOpenSheet: () => undefined }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../updateRequired.ts', () => ({ useModalOpen: (open: boolean) => open }));
vi.mock('../automaticMessages/AutomaticParts.tsx', () => ({ MoreFade: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  jewelled: () => ({}),
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const words = ({ children }: Given) => children;

  return {
    AtFirstLine: words,
    Grown: (await import('react')).createContext(1),
    Words: ({ testID, children, ...rest }: Given) => {
      if (testID != null) drawn.given.set(testID, rest);

      return testID == null ? children : <p data-testid={testID}>{children}</p>;
    },
    useMarkSize: (size: number) => size,
    useStacked: () => true,
  };
});
vi.mock('../WholeLine.tsx', () => ({ WholeLine: ({ children }: Given) => children }));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  StayingBar: () => null,
  useWholeWindow: () => ({ width: 360, height: drawn.down }),
}));

const SETTLED = 500;
const ROOM = 584;
const TALL = 686;
const PLACE = 'demo.makeLive.place';
const TITLE = 'demo.makeLive.title';
const BODY = 'demo.makeLive.body';
const CONFIRM = 'demo.makeLive.confirm';
const KEEP = 'demo.makeLive.keep';
const CLOSE = 'demo.makeLive.close';
const FAILED = 'demo.makeLive.failed';
const opener = { current: { called: 'Make live' } } as never;

let root: Root;
let host: HTMLElement;
let open: () => void;
let asked: number;
let answers: Outcome[];

function Page({ name, language }: { name: string; language: Language }) {
  const live = useMakeLiveQuestion(CLOSED, () => {
    asked += 1;

    return answers.shift() ?? 'made';
  });
  useEffect(() => {
    open = live.open;
  });

  return (
    <MakeLiveQuestion
      ask={live.ask}
      name={name}
      language={language}
      opener={opener}
      onKeep={live.keep}
      onConfirm={live.confirm}
    />
  );
}

const isThere = (id: string) => host.querySelector(`[data-testid="${id}"]`) != null;
const given = (id: string) => {
  if (!isThere(id)) throw new Error(`${id} is not on the screen.`);

  return drawn.given.get(id) as Given;
};
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const render = (name = 'Adaeze & Tunde’s wedding', language: Language = 'en') =>
  act(() => root.render(<Page name={name} language={language} />));

/** Lays the question out as tall as `content`, its buttons at its end, in what a 360 by 640 phone has for it. */
function lays(content: number) {
  const room = Math.min(content, ROOM);
  const at = (y: number, height: number) => ({ nativeEvent: { layout: { y, height } } });
  Object.assign(drawn, { content, room });
  act(() => {
    given(BODY).onLayout(at(0, room));
    given('demo.makeLive.answers').onLayout(at(content - 152, 136));
    given(isThere(CLOSE) ? CLOSE : CONFIRM).onLayout(at(8, 60));
    if (isThere(KEEP)) given(KEEP).onLayout(at(76, 60));
    given(BODY).onContentSizeChange(320, content);
  });
}

/** `quick` is let go within 130 ms, which has `onPressOut` come after `onPress`. A longer press has it first. */
type Press = 'quick' | 'held';
const PRESSES: readonly Press[] = ['quick', 'held'];

/** A finger, as React Native hears it: a button that is off as it goes down hears none of it. */
function finger(id: string) {
  const heard = 'onPressIn' in given(id) && given(id).disabled !== true;
  if (heard) act(() => given(id).onPressIn());

  return {
    lifts: (press: Press = 'quick') => {
      if (!heard || !isThere(id)) return;
      const event = { released: id };
      const { onPress, onPressOut } = given(id);
      act(() => {
        for (const hears of press === 'held' ? [onPressOut, onPress] : [onPress, onPressOut])
          hears(event);
      });
    },
    drags: (by: number) =>
      act(() => {
        if (heard) given(id).onPressOut({ cancelled: id });
        given(BODY).onScrollBeginDrag();
        drawn.offset += by;
        const event = { nativeEvent: { contentOffset: { y: drawn.offset } } };
        given(BODY).onScroll(event);
        given(BODY).onTouchEnd();
        given(BODY).onScrollEndDrag(event);
      }),
  };
}
const tap = (id: string, press?: Press) => finger(id).lifts(press);
/** A key, or a screen reader's double tap on Android: no finger goes down. */
const click = (id: string) => {
  if (given(id).disabled !== true) act(() => given(id).onPress({ clicked: id }));
};
const asks = (content = 400) => {
  act(() => open());
  lays(content);
};
const settles = () => wait(SETTLED);
const requests = async () => {
  await wait(MAKING_MS);

  return asked;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  drawn.given.clear();
  Object.assign(drawn, {
    focused: [],
    focusBack: [],
    said: [],
    reading: false,
    held: null,
    escapes: {},
    windows: 0,
  });
  Object.assign(drawn, { down: 640, offset: 0, room: 0, content: 0 });
  asked = 0;
  answers = [];
  host = document.createElement('div');
  root = createRoot(host);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Make live’s question (sc-190512)', () => {
  it('names the event, says what was settled, and has Make live over Not yet', () => {
    asks();

    expect(given(TITLE).accessibilityLabel).toBe('Make Adaeze & Tunde’s wedding live?');
    expect(host.textContent).toContain(CONFIRM_LINE.en);
    expect(host.textContent).toMatch(/Make liveNot yet$/);
  });

  it.each([
    ['es', '¿Publicar Gala?', 'Publicar', 'Todavía no'],
    ['fr', 'Publier Gala\u00a0?', 'Publier', 'Pas encore'],
    ['pt', 'Publicar Gala?', 'Publicar', 'Ainda não'],
  ] as const)('is asked in %s', (language, title, makes, keeps) => {
    render('Gala', language);
    asks();

    expect(host.textContent).toBe(`${title}${CONFIRM_LINE[language]}${makes}${keeps}`);
  });

  it('breaks a word wider than its line as its language does, and has it heard whole', () => {
    render('Gala', 'fr');
    asks();
    const read = () => host.querySelector('[data-testid="demo.makeLive.line"]')?.textContent;
    const wide = (width: number) =>
      act(() => given('demo.makeLive.sentence').onLayout({ nativeEvent: { layout: { width } } }));
    wide(100);
    expect(read()).toBe(CONFIRM_LINE.fr);
    wide(99);
    expect(read()).toContain('l’évé-\nnement');
    expect(read()).toContain('L’organi-\nsateur');
    expect(given('demo.makeLive.line').accessibilityLabel).toBe(CONFIRM_LINE.fr);
  });

  it('stands in a window of its own in every state, so nothing behind it is reached', async () => {
    const inWindow = () =>
      host.querySelector('[data-testid="window"] [data-testid="demo.makeLive.question"]') != null &&
      given('demo.makeLive.question').accessibilityViewIsModal;
    answers = ['failed', 'renamed', 'madeByOther'];
    asks();
    expect(inWindow()).toBe(true);
    for (let turn = 0; turn < 3; turn += 1) {
      await settles();
      tap(CONFIRM);
      expect(inWindow()).toBe(true);
      await requests();
      expect(inWindow()).toBe(true);
    }
    expect(isThere(CLOSE)).toBe(true);
  });
});

describe('a press', () => {
  it('counts once the question has settled with focus on its title, and starts one request', async () => {
    asks();
    expect(drawn.focused).toEqual([]);
    await settles();
    expect(drawn.focused).toEqual(['Make Adaeze & Tunde’s wedding live?']);
    tap(CONFIRM);
    tap(CONFIRM);

    expect(await requests()).toBe(1);
    expect(isThere('window')).toBe(false);
  });

  it('counts on, with focus left where it is, when the question is laid out again', async () => {
    asks();
    await settles();
    drawn.down = 500;
    render();
    lays(300);
    await settles();
    expect(drawn.focused).toHaveLength(1);
    tap(CONFIRM);

    expect(await requests()).toBe(1);
  });

  it('starts nothing as the second of a double press, or as a key, before then', async () => {
    asks();
    tap(CONFIRM);
    click(CONFIRM);
    await wait(SETTLED - 1);
    tap(CONFIRM);
    click(CONFIRM);

    expect(await requests()).toBe(0);
    expect(isThere(CONFIRM)).toBe(true);
  });

  it.each(PRESSES)(
    '%s, begun before then starts nothing however late it is let go',
    async (press) => {
      asks();
      const early = finger(CONFIRM);
      await settles();
      early.lifts(press);
      expect(await requests()).toBe(0);

      tap(CONFIRM, press);
      expect(await requests()).toBe(1);
    },
  );

  it('on Not yet has to begin after then too', async () => {
    asks();
    tap(KEEP);
    expect(isThere('window')).toBe(true);
    await settles();
    tap(KEEP);
    expect(isThere('window')).toBe(false);
  });

  it('starts nothing while the event is being made live, and must begin anew after a failed try', async () => {
    answers = ['failed'];
    asks();
    await settles();
    tap(CONFIRM);
    const during = finger(CONFIRM);
    expect(await requests()).toBe(1);
    during.lifts();
    tap(CONFIRM);
    const early = finger(CONFIRM);
    await settles();
    early.lifts();
    expect(await requests()).toBe(1);

    tap(CONFIRM);
    expect(await requests()).toBe(2);
    expect(isThere('window')).toBe(false);
  });

  it.each(PRESSES)('%s, held from one try to the next starts nothing', async (press) => {
    answers = ['failed'];
    asks();
    await settles();
    const held = finger(CONFIRM);
    click(CONFIRM);
    expect(await requests()).toBe(1);
    await settles();
    held.lifts(press);

    expect(await requests()).toBe(1);
  });

  it('must begin anew once the event has been renamed', async () => {
    answers = ['renamed'];
    asks(TALL);
    await settles();
    tap(CONFIRM);
    tap(CONFIRM);
    expect(drawn.offset).toBe(TALL - ROOM);
    await requests();
    render('Adaeze & Tunde’s white wedding');
    expect(drawn.offset).toBe(0);
    given(CONFIRM).onFocus();
    tap(CONFIRM);
    expect(await requests()).toBe(1);

    expect(drawn.focused.at(-1)).toBe('Make Adaeze & Tunde’s white wedding live?');
    tap(CONFIRM);
    expect(await requests()).toBe(2);
  });
});

describe('a button under the faded edge', () => {
  it.each(PRESSES)(
    '%s, takes no press: the question shows its end, and a new press on it whole starts one request',
    async (press) => {
      asks(TALL);
      await settles();
      tap(CONFIRM, press);
      expect(drawn.offset).toBe(TALL - ROOM);
      expect(await requests()).toBe(0);

      tap(CONFIRM, press);
      expect(await requests()).toBe(1);
    },
  );

  it('takes no key and no double tap that comes to it unseen', async () => {
    asks(TALL);
    await settles();
    click(CONFIRM);
    expect(drawn.offset).toBe(TALL - ROOM);
    expect(await requests()).toBe(0);
  });

  it.each(PRESSES)('%s, starts nothing where it came whole under the finger', async (press) => {
    asks(TALL);
    await settles();
    const down = finger(CONFIRM);
    act(() => given(KEEP).onFocus());
    expect(drawn.offset).toBe(TALL - ROOM);
    down.lifts(press);

    expect(await requests()).toBe(0);
  });

  it('takes no drag either: letting go shows the end', async () => {
    asks(TALL);
    await settles();
    finger(CONFIRM).drags(12);
    expect(drawn.offset).toBe(TALL - ROOM);
    expect(await requests()).toBe(0);
  });

  it('counts a key after a press that was cancelled there', async () => {
    asks(TALL);
    await settles();
    finger(CONFIRM).drags(12);
    expect(drawn.offset).toBe(TALL - ROOM);
    click(CONFIRM);

    expect(await requests()).toBe(1);
  });

  it('is left where a drag back up from it goes', async () => {
    asks(TALL + 300);
    await settles();
    act(() => given(BODY).onScroll({ nativeEvent: { contentOffset: { y: 300 } } }));
    drawn.offset = 300;
    finger(CONFIRM).drags(-200);

    expect(drawn.offset).toBe(100);
  });

  it('leaves alone a later drag that begins elsewhere', async () => {
    asks(TALL);
    await settles();
    act(() => {
      given(CONFIRM).onPressIn();
      given(CONFIRM).onPressOut({ cancelled: CONFIRM });
      given(BODY).onTouchEnd();
    });
    finger(TITLE).drags(12);

    expect(drawn.offset).toBe(12);
  });

  it('comes whole into view for a key that reaches it, and its press then counts', async () => {
    asks(TALL);
    await settles();
    act(() => given(CONFIRM).onFocus());
    expect(drawn.offset).toBe(TALL - ROOM);
    click(CONFIRM);

    expect(await requests()).toBe(1);
  });

  it('comes whole into view for a screen reader that reaches it, and its press then counts', async () => {
    drawn.reading = true;
    asks(TALL);
    await settles();
    expect(drawn.offset).toBe(0);
    drawn.held = CONFIRM;
    await wait(300);
    expect(drawn.offset).toBe(TALL - ROOM);
    click(CONFIRM);

    expect(await requests()).toBe(1);
  });
});

describe('a try', () => {
  it('that fails says so over the buttons, which stay at the end with focus where it was', async () => {
    answers = ['failed'];
    asks(TALL);
    await settles();
    tap(CONFIRM);
    tap(CONFIRM);
    expect(drawn.said).toEqual(['Making live…']);
    await requests();
    lays(TALL + 140);
    await settles();

    expect(isThere(FAILED)).toBe(true);
    expect(drawn.offset).toBe(TALL + 140 - ROOM);
    expect(drawn.said).toEqual(['Making live…', 'Not made live. Try again in a moment.']);
    expect(drawn.focused).toHaveLength(1);
  });

  it('keeps the buttons where they were for a question that was not at its end', async () => {
    answers = ['failed'];
    asks(TALL + 8);
    await settles();
    act(() => given(BODY).onScroll({ nativeEvent: { contentOffset: { y: 104 } } }));
    drawn.offset = 104;
    tap(CONFIRM);
    await requests();
    lays(TALL + 148);

    expect(TALL + 148 - ROOM - drawn.offset).toBe(TALL + 8 - ROOM - 104);
  });

  it('somebody else was before shows the app’s message, and a press carried over does not close it', async () => {
    answers = ['madeByOther'];
    asks();
    await settles();
    const carried = finger(KEEP);
    const makeLive = host.querySelector(`[data-testid="${CONFIRM}"]`);
    click(CONFIRM);
    await requests();
    lays(300);
    expect(host.querySelector(`[data-testid="${CLOSE}"]`)).not.toBe(makeLive);
    carried.lifts();
    tap(CLOSE);
    expect(isThere('window')).toBe(true);
    expect([isThere(CONFIRM), isThere(KEEP)]).toEqual([false, false]);
    expect(host.textContent).toBe(
      'Somebody else changed this event while you had it open.It’s live now. The page shows what it is now.Close',
    );

    await settles();
    expect(drawn.focused.at(-1)).toBe('Somebody else changed this event while you had it open.');
    tap(CLOSE);
    expect(isThere('window')).toBe(false);
    expect(asked).toBe(1);
  });

  it('somebody else was before closes for a key, though a finger was down on Not yet as it went', async () => {
    answers = ['madeByOther'];
    asks();
    await settles();
    finger(KEEP);
    click(CONFIRM);
    await requests();
    lays(300);
    await settles();
    click(CLOSE);

    expect(isThere('window')).toBe(false);
  });

  it('that finds a draft unable to go live closes the question', async () => {
    answers = ['blocked'];
    asks();
    await settles();
    tap(CONFIRM);
    await requests();

    expect(isThere('window')).toBe(false);
    expect(drawn.said).toEqual(['Making live…']);
  });
});

describe('the ways back', () => {
  const WAYS = [
    ['Not yet', () => tap(KEEP)],
    ['Back', () => act(() => given('window').onRequestClose())],
    ['Escape', () => act(() => given('demo.makeLive.question').onAccessibilityEscape())],
  ] as const;

  it.each(WAYS)('%s closes the question, with focus on what opened it', async (_way, goes) => {
    asks();
    await settles();
    goes();

    expect(isThere('window')).toBe(false);
    expect(drawn.focusBack).toEqual([{ called: 'Make live' }]);
    expect(await requests()).toBe(0);
  });

  describe('Escape in Expo Go, which takes the window down unheard', () => {
    beforeEach(() => {
      drawn.escapes = null;
    });

    it('leaves the page’s own touches to the page, and a press there asks again in a new window', async () => {
      asks();
      await settles();
      expect(given(PLACE).pointerEvents).toBe('none');

      asks();
      expect(drawn.windows).toBe(2);
      expect(isThere('window')).toBe(true);
      await settles();
      expect(await requests()).toBe(0);
      tap(KEEP);
      expect(isThere('window')).toBe(false);
    });

    it('asks once for two quick presses', async () => {
      asks();
      asks();
      await settles();
      expect(drawn.windows).toBe(1);
    });

    it('leaves a request that is out to its answer', async () => {
      asks();
      await settles();
      tap(CONFIRM);
      asks();
      await wait(MAKING_MS);
      expect([asked, drawn.windows, isThere('window')]).toEqual([1, 1, false]);
    });
  });

  it('keeps the page’s touches as they are in a build that hears Escape', () => {
    asks();
    expect(given(PLACE).pointerEvents).toBe('auto');
  });

  it.each(WAYS)('%s does nothing while the event is being made live', async (_way, goes) => {
    answers = ['failed'];
    asks();
    await settles();
    tap(CONFIRM);
    goes();
    expect(isThere('window')).toBe(true);
    await requests();

    expect(isThere(FAILED)).toBe(true);
  });
});
