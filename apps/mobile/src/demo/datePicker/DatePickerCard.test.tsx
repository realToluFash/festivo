// @vitest-environment jsdom
import { type ReactNode, act, useContext, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TitleCap } from '../../components/Text.tsx';
import { shell } from '../addingGuests/drawnForTests.tsx';
import { type Begins, LinkOpens, linkOpening, useLinkedPress } from './linkOpens.ts';
import { type Picking, PickerLayer, rememberOpener } from './MomentPick.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const ios = vi.hoisted(() => ({
  module: true,
  made: 0,
  given: {} as { style?: Record<string, number>; value?: Date; locale?: string },
  turn: (_picked: Date) => {},
  choose: () => {},
  escape: () => {},
  touch: {} as Record<string, (event: { nativeEvent: Record<string, number> }) => void>,
  said: [] as (string | null)[],
  focus: [] as unknown[],
  cards: [] as { width?: number }[],
  swipesBack: [] as [string, boolean | undefined][],
  /** The title’s cap over each of the card’s words, and whether it has a limit of its own. */
  caps: [] as (number | null)[],
  most: [] as boolean[],
}));

vi.mock('react-native', async () => {
  const { REACT_NATIVE, Drawn } = await drawn();
  type Props = Parameters<typeof Drawn>[0] & {
    onTouchStart?: (typeof ios.touch)[string];
    onAccessibilityEscape?: () => void;
  };

  return {
    ...REACT_NATIVE,
    View: (props: Props) => {
      if (props.onTouchStart != null) ios.touch = props as unknown as typeof ios.touch;
      if (props.onAccessibilityEscape != null) ios.escape = props.onAccessibilityEscape;
      if (props.testID === 'demo.datePicker.card')
        ios.cards.push(Object.assign({}, ...[props.style].flat(3).filter(Boolean)));

      return <Drawn {...props} />;
    },
  };
});
vi.mock('expo-router', () => {
  const stack = (name: string, parent?: object) => ({
    getParent: () => parent,
    setOptions: ({ gestureEnabled }: { gestureEnabled?: boolean }) =>
      ios.swipesBack.push([name, gestureEnabled]),
  });
  const demo = stack('demo', stack('root'));

  return { useNavigation: () => demo };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({
    top: shell.window.height > shell.window.width ? 20 : 0,
    right: 0,
    bottom: 0,
    left: 0,
  }),
}));
vi.mock('@react-native-community/datetimepicker', () => ({
  default: function Calendar(
    given: typeof ios.given & { onChange: (event: unknown, picked: Date) => void },
  ) {
    ios.given = given;
    ios.turn = (picked) => given.onChange({}, picked);
    useEffect(() => {
      ios.made += 1;
    }, []);

    return null;
  },
}));
vi.mock('../../../modules/day-choice/index.ts', () => {
  const Choice = ({ onChooseDay, children }: { onChooseDay: () => void; children: ReactNode }) => {
    ios.choose = onChooseDay;

    return children;
  };

  return {
    get DayChoiceView() {
      return ios.module ? Choice : null;
    },
  };
});
vi.mock('../../components/MomentPick.tsx', () => ({
  MomentBox: () => null,
  PickerLayer: () => <p data-testid="clock" />,
  pick: () => undefined,
  rememberOpener: () => undefined,
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string | null) => {
    if (words !== (ios.said.at(-1) ?? null)) ios.said.push(words);
  },
}));
vi.mock('../../components/Screen.tsx', () => ({ bothRefs: () => () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: unknown) => ios.focus.push(view),
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { MARKS } = await drawn();
  const { TitleCap: Cap } = await import('../../components/Text.tsx');

  return {
    ...MARKS,
    Words: (props: Parameters<typeof MARKS.Words>[0]) => {
      ios.caps.push(useContext(Cap));
      ios.most.push('maxFontSizeMultiplier' in props);

      return <MARKS.Words {...props} />;
    },
  };
});
vi.mock('../Measured.tsx', () => ({
  Measured: ({ children }: { children: ReactNode }) => <aside data-unheard>{children}</aside>,
}));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({ StayingBar: () => <i data-testid="bar" /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const ID = 'demo.datePicker';
const TODAY = { date: '2026-10-24', time: '23:59' };
const EMPTY = { date: '', time: '23:59' };
const UPRIGHT = { width: 375, height: 667 };
const TURNED = { width: 667, height: 375 };

const take = vi.fn();
const closed = vi.fn();
let host: HTMLElement;
let root: Root;
let shown: { picking: Partial<Picking>; begins?: Begins };

const draw = () =>
  act(() =>
    root.render(
      <LinkOpens.Provider value={linkOpening(shown.begins ?? {})}>
        <PickerLayer
          picking={{
            title: 'Reply by',
            mode: 'date',
            field: EMPTY,
            opensOn: TODAY,
            take,
            ...shown.picking,
          }}
          locale="en-GB"
          onClose={closed}
        />
      </LinkOpens.Provider>,
    ),
  );
const lines = (title: number, days = 1) => {
  for (const at of [0, 1]) {
    shell.tall[`${ID}.measured.title.${at}`] = title * 48;
    shell.tall[`${ID}.measured.day.${at}`] = days * 38;
    shell.tall[`${ID}.measured.longest.${at}`] = days * 38;
    shell.tall[`${ID}.measured.button.${at}`] = 51;
  }
  shell.tall[`${ID}.measured.title.over`] = title * 48;
};
/** The phone held so, at the largest text. */
const hold = (window: typeof UPRIGHT) => {
  shell.window = window;
  shell.room = window === UPRIGHT ? 343 : 399;
};
const open = (picking: Partial<Picking> = {}, begins?: Begins) => {
  shown = { picking, ...(begins != null && { begins }) };
  draw();
};
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const day = () => at(`${ID}.day`)?.textContent ?? null;
const press = (id: string) => act(() => at(id)?.click());
const tapDay = (chosen: string) =>
  act(() => {
    ios.turn(new Date(`${chosen}T23:59:00Z`));
    ios.choose();
  });
const touch = (x: number, y: number) =>
  act(() => {
    const nativeEvent = { locationX: x, locationY: y, pageX: x, pageY: y, timestamp: 0 };
    ios.touch.onTouchStart?.({ nativeEvent });
    ios.touch.onTouchEnd?.({ nativeEvent: { ...nativeEvent, timestamp: 80 } });
  });
const scrollTo = (y: number) =>
  act(() => {
    const view = at(`${ID}.scroll`);
    if (view == null) return;
    view.scrollTop = y;
    view.dispatchEvent(new Event('scroll'));
  });
/** "1" for each part of what scrolls that is whole and answers. */
const whole = () =>
  [...host.querySelectorAll<HTMLElement>(`[data-testid^="${ID}.cover."]`)]
    .map(({ dataset }) => (dataset.pointers === 'none' ? '1' : '0'))
    .join('');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  take.mockReset();
  closed.mockReset();
  Object.assign(ios, {
    module: true,
    made: 0,
    said: [],
    focus: [],
    cards: [],
    swipesBack: [],
    caps: [],
    most: [],
  });
  Object.assign(shell, { layout: 'phone', textScale: 3.571, tall: {}, wentTo: [] });
  shell.body = { room: 327, content: 454 };
  shell.tall[`${ID}.calendar`] = 454;
  lines(1);
  hold(UPRIGHT);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('closing it (sc-221458)', () => {
  const ways: [string, () => void][] = [
    ['a tap outside the card', () => at(`${ID}.outside`)?.click()],
    ['VoiceOver’s two-finger scrub', () => ios.escape()],
  ];

  it.each(ways)('by %s leaves an empty date empty, and takes a day that was chosen', (_way, go) => {
    open();
    act(go);
    expect(take).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalledTimes(1);

    tapDay('2026-10-30');
    act(go);
    expect(take.mock.calls).toEqual([[{ date: '2026-10-30', time: '23:59' }]]);
  });

  it('by its button takes the day it opened on', () => {
    open();
    press('events.pick.done');
    expect(take.mock.calls).toEqual([[TODAY]]);
  });

  it('takes any change of day as the choice without the calendar’s module', () => {
    ios.module = false;
    open();
    act(() => ios.turn(new Date('2026-10-30T23:59:00Z')));
    press(`${ID}.outside`);
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('hands the screen reader back to the box that opened it', () => {
    const box = { current: { name: 'empty' } as never };
    rememberOpener(box);
    open();
    act(() => root.render(null));
    box.current = { name: 'filled' } as never;
    act(() => vi.advanceTimersByTime(300));
    expect(ios.focus).toEqual([{ name: 'filled' }]);
  });
});

it('leaves the clock to the app', () => {
  open({ mode: 'time' });
  expect(at('clock')).not.toBeNull();
  expect(at(ID)).toBeNull();
});

describe('the calendar’s width', () => {
  it('is a limit, which iOS keeps to, and never a width', () => {
    open();
    expect(ios.given.style).toEqual({ maxWidth: 343 });
    expect(at(`${ID}.card`)?.dataset.wide).toBe('359');
  });

  it('gives a title beside it room where it does not fit', () => {
    hold(TURNED);
    open();
    expect(ios.given.style).toEqual({ maxWidth: 399 });

    lines(4, 2);
    draw();
    expect(ios.given.style).toEqual({ maxWidth: 343 });
  });
});

it('grows with the reader’s text, over a page that holds its own words down', () => {
  shown = { picking: {} };
  hold(TURNED);
  act(() =>
    root.render(
      <TitleCap.Provider value={43}>
        <PickerLayer
          picking={{ title: 'Reply by', mode: 'date', field: EMPTY, opensOn: TODAY, take }}
          locale="en-GB"
          onClose={closed}
        />
      </TitleCap.Provider>,
    ),
  );
  expect(ios.caps.length).toBeGreaterThan(0);
  expect(new Set(ios.caps)).toEqual(new Set([null]));
  expect(new Set(ios.most)).toEqual(new Set([false]));
});

describe('a title with no room beside the calendar', () => {
  const inCalendar = () => at(`${ID}.scroll`)?.contains(at(`${ID}.title`)) ?? false;

  it('scrolls with the calendar, and the day and the button stay out of it', () => {
    hold(TURNED);
    open();
    expect(inCalendar()).toBe(false);

    lines(2, 5);
    shell.tall[`${ID}.measured.title.over`] = 2 * 80;
    draw();
    expect(inCalendar()).toBe(true);
    expect(at(`${ID}.titleRoom`)).toBeNull();
    expect(at(`${ID}.scroll`)?.contains(at(`${ID}.day`))).toBe(false);
    expect(at(`${ID}.scroll`)?.contains(at('events.pick.done'))).toBe(false);
    expect(whole()).toHaveLength(2 + 7);
  });

  it('is placed by the longest day, so choosing one moves nothing', () => {
    hold(TURNED);
    lines(2);
    for (const one of [0, 1]) shell.tall[`${ID}.measured.longest.${one}`] = 5 * 38;
    open();
    expect(inCalendar()).toBe(true);
    shell.wentTo = [];
    tapDay('2026-10-25');
    expect(inCalendar()).toBe(true);
    expect(shell.wentTo).toEqual([]);
  });

  it('goes over the calendar for a day with a word wider than the column', () => {
    hold(TURNED);
    open({ written: () => 'quarta, 30 de setembro' });
    expect(inCalendar()).toBe(false);

    open({ written: () => 'quarta-feira, 30 de setembro' });
    act(() => root.render(null));
    draw();
    expect(inCalendar()).toBe(true);
  });

  it('leaves the month’s arrows covered under three lines at AX5, until their row is whole', () => {
    hold(TURNED);
    lines(3, 5);
    shell.tall[`${ID}.measured.title.over`] = 3 * 80;
    open();
    const month = 3;
    expect(whole()[month]).toBe('0');

    scrollTo(20);
    expect(whole()[month]).toBe('1');
  });
});

it('makes room for the button at the height it has: 72 points at AX5', () => {
  lines(1);
  shell.tall[`${ID}.measured.title.0`] = 80;
  open();
  expect(day()).toBeNull();

  shell.tall[`${ID}.measured.button.0`] = 72;
  draw();
  expect(day()).toBe('Sat, 24 Oct 2026');
});

it('says a date in figures as the field writes it, and lets it break after a separator', () => {
  hold(TURNED);
  open({ written: () => '15/11/2026' });
  expect(day()).toBe('15/\u200B11/\u200B2026');
  expect(at(`${ID}.day`)?.getAttribute('aria-label')).toBe('15/11/2026');
});

describe('as it opens', () => {
  const hidden = () => at(`${ID}.card`)?.dataset.unseen;

  it('is as wide as it stays from its first layout: a title fitted to no room is never drawn', () => {
    open();
    expect(new Set(ios.cards.map(({ width }) => width))).toEqual(new Set([359]));
  });

  it.each([
    ['the calendar', `${ID}.calendar`],
    ['the title', `${ID}.measured.title.0`],
  ])('waits for the height of %s, and shows without it in the end', (_what, id) => {
    shell.tall[id] = 0;
    open();
    expect(hidden()).toBe('true');
    act(() => vi.advanceTimersByTime(500));
    expect(hidden()).toBe('false');
    expect(whole()).toBe('');
  });

  it('is never hidden again, by a turn or by words not measured yet', () => {
    open();
    expect(hidden()).toBe('false');
    Object.assign(shell.tall, { [`${ID}.measured.title.0`]: 0, [`${ID}.measured.title.1`]: 0 });
    hold(TURNED);
    draw();
    expect(hidden()).toBe('false');
  });
});

it('holds the page’s own swipe back while it is open: iOS ends the calendar’s swipe for it', () => {
  open();
  expect(ios.swipesBack).toEqual([
    ['demo', false],
    ['root', false],
  ]);
  act(() => root.render(null));
  expect(ios.swipesBack.slice(2)).toEqual([
    ['demo', true],
    ['root', true],
  ]);
});

describe('the day by the button', () => {
  it('is written where the calendar scrolls, in the field’s own words', () => {
    open();
    expect(day()).toBeNull();

    lines(3);
    draw();
    expect(day()).toBe('Sat, 24 Oct 2026');

    open({ written: () => 'le 24 octobre' });
    expect(day()).toBe('le 24 octobre');
  });

  it('is said as it changes there, and not as the card opens or the phone is turned', () => {
    open();
    tapDay('2026-10-24');
    tapDay('2026-10-23');
    hold(TURNED);
    draw();
    expect(day()).toBe('Fri, 23 Oct 2026');
    expect(ios.said).toEqual([]);

    tapDay('2026-10-25');
    expect(ios.said).toEqual(['Sun, 25 Oct 2026']);
  });
});

describe('where the calendar scrolls', () => {
  beforeEach(() => hold(TURNED));

  it('answers in the weeks that are whole, and nowhere else', () => {
    open();
    expect(whole()).toBe('1111100');
    expect(at(`${ID}.above`)?.dataset.unseen).toBe('true');
    expect(at(`${ID}.below`)?.dataset.unseen).toBe('false');

    scrollTo(127);
    expect(whole()).toBe('0001111');
    expect(at(`${ID}.above`)?.dataset.unseen).toBe('false');
    expect(at(`${ID}.below`)?.dataset.unseen).toBe('true');
  });

  it('follows the month in view: an arrow, a day in another month', () => {
    open();
    touch(380, 43);
    expect(whole()).toBe('11111000');
    touch(326, 43);
    expect(whole()).toBe('1111100');
    tapDay('2026-11-30');
    expect(whole()).toBe('11111000');
  });

  it('covers nothing while the month and the year are on wheels', () => {
    open();
    touch(90, 43);
    expect(whole()).toBe('');
    expect(at(`${ID}.below`)?.dataset.unseen).toBe('true');
    expect(at('bar')).toBeNull();
    touch(90, 43);
    expect(whole()).toBe('1111100');
  });

  it('keeps the calendar, its day and its month through a turn, and goes back to its top', () => {
    open();
    tapDay('2026-10-15');
    touch(380, 43);
    scrollTo(127);
    shell.wentTo = [];
    hold(UPRIGHT);
    draw();
    expect(ios.made).toBe(1);
    expect(whole()).toBe('');
    hold(TURNED);
    draw();
    expect(ios.made).toBe(1);
    expect(shell.wentTo).toEqual([0, 0]);
    expect(whole()).toBe('11111000');
    expect(day()).toBe('Thu, 15 Oct 2026');
  });
});

describe('a link that opens on it', () => {
  beforeEach(() => hold(TURNED));

  it('begins on its own day, title and place', () => {
    open({}, { day: '2026-10-25', title: 'A longer title', atEnd: true });
    expect(day()).toBe('Sun, 25 Oct 2026');
    expect(at(`${ID}.title`)?.textContent).toBe('A longer title');
    expect(shell.wentTo).toEqual([127]);
    expect(whole()).toBe('0001111');
    press(`${ID}.outside`);
    expect(take.mock.calls).toEqual([[{ date: '2026-10-25', time: '23:59' }]]);
  });

  it('presses the form’s date once, and leaves the next calendar to the form', () => {
    const link = linkOpening({ day: '2026-10-25' });
    const pressed = vi.fn();
    const Form = ({ opened }: { opened: boolean }) => {
      useLinkedPress(pressed);

      return opened ? (
        <PickerLayer
          picking={{ title: '', mode: 'date', field: EMPTY, opensOn: TODAY, take }}
          locale="en-GB"
          onClose={closed}
        />
      ) : null;
    };
    const show = (opened: boolean) =>
      act(() =>
        root.render(
          <LinkOpens.Provider value={link}>
            <Form opened={opened} />
          </LinkOpens.Provider>,
        ),
      );
    show(false);
    expect(pressed).toHaveBeenCalledTimes(1);
    show(true);
    expect(day()).toBe('Sun, 25 Oct 2026');
    show(false);
    show(true);
    expect(day()).toBe('Sat, 24 Oct 2026');
    expect(pressed).toHaveBeenCalledTimes(1);
  });
});
