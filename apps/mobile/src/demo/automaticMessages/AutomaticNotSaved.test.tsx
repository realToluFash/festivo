// @vitest-environment jsdom
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  act,
  useEffect,
  useImperativeHandle,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PhoneFoot } from '../phoneFoot.tsx';
import type { WriteFrame } from '../writeToGuests/WriteFrame.tsx';
import type { MessagesList } from '../writeToGuests/WriteList.tsx';
import type { AutomaticNotice } from './AutomaticNotice.tsx';
import type { ReplyBySaved } from './AutomaticReplyBy.tsx';
import type { SavingLine } from './AutomaticSaving.tsx';
import { AutomaticScreen } from './AutomaticScreen.tsx';
import type { AutomaticSheet } from './AutomaticSheet.tsx';
import type { StateKey } from './automaticStates.ts';

interface Place {
  y: number;
  height: number;
}

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  still: false,
  stacked: false,
  /** A screen reader is on: the page ends over the fade. */
  reader: false,
  places: {} as Record<string, Place>,
  scrolls: [] as { y: number; animated: boolean }[],
  offset: 0,
  said: [] as string[],
  focus: [] as string[],
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    ref?: Ref<unknown>;
    testID?: string;
    onPress?: () => void;
    onPressIn?: () => void;
    label?: string;
    accessibilityLabel?: string;
    accessibilityHint?: string;
    accessibilityState?: { checked?: boolean };
  }
  const placed = (ref: Ref<unknown> | undefined) => (view: HTMLElement | null) => {
    if (view != null)
      Object.assign(view, {
        measureInWindow: (at: (x: number, y: number, wide: number, height: number) => void) => {
          const id =
            view.dataset.testid ?? view.querySelector<HTMLElement>('[data-testid]')?.dataset.testid;
          const { y, height } = device.places[id ?? ''] ?? { y: 0, height: 0 };
          at(0, y, 393, height);
        },
      });
    if (typeof ref === 'function') ref(view);
    else if (ref != null) ref.current = view;
  };
  const Drawn = ({ children, ref, testID, accessibilityLabel }: DrawnProps) => (
    <div ref={placed(ref)} data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  );
  const Pressed = ({ children, ref, testID, onPress, onPressIn, label, ...rest }: DrawnProps) => (
    <button
      ref={placed(ref)}
      data-testid={testID}
      onMouseDown={onPressIn}
      onClick={onPress}
      aria-label={rest.accessibilityLabel}
      aria-description={rest.accessibilityHint}
      aria-checked={rest.accessibilityState?.checked}
    >
      {label ?? children}
    </button>
  );

  return { Drawn, Pressed };
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(device.still) },
  Animated: { View: Drawn },
  Platform: { OS: 'ios' },
  Pressable: Pressed,
  ScrollView: ({
    ref,
    children,
    testID,
    scrollsToTop,
    onContentSizeChange,
  }: {
    ref: Ref<unknown>;
    children: ReactNode;
    testID: string;
    scrollsToTop: boolean;
    onContentSizeChange: (width: number, height: number) => void;
  }) => {
    useImperativeHandle(ref, () => ({
      measureInWindow: (at: (x: number, y: number, wide: number, height: number) => void) =>
        at(0, 115, 393, device.reader ? 737 - 112 : 737),
      scrollTo: (to: { y: number; animated: boolean }) => device.scrolls.push(to),
    }));
    useEffect(() => onContentSizeChange(393, device.reader ? 900 - 112 : 900));

    return (
      <div data-testid={testID} data-to-top={scrollsToTop}>
        {children}
      </div>
    );
  },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  Switch: () => null,
  View: Drawn,
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../focusSettled.ts', () => ({ useFocusSettled: () => () => undefined }));
vi.mock('../../components/Screen.tsx', async () => ({
  SETTLED_MS: 0,
  ScreenScroll: (await import('react')).createContext(null),
  useWindowOrigin: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    device.focus.push(view?.dataset.testid ?? 'title'),
  useScreenReaderOn: () => device.reader,
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => device.said.push(words),
}));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: () => undefined }),
  useShellLayout: () => device.layout,
}));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(1),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: Drawn,
}));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Drawn }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useArrival: () => ({ current: null }),
  useLayerScroll: () => ({
    offset: { current: device.offset },
    handlers: {},
    laidOut: () => undefined,
  }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  Chevron: () => null,
  Hairline: () => null,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => device.stacked,
  useTextScale: () => 1,
}));
vi.mock('../writeToGuests/WriteFrame.tsx', () => ({
  useFoot: () => 110,
  useGutter: () => 0,
  WriteFrame: ({ children, backToList }: ComponentProps<typeof WriteFrame>) => (
    <PhoneFoot tall={device.layout === 'phone' ? 112 : null}>
      {backToList != null && <button data-testid="back" onClick={backToList} />}
      {children}
    </PhoneFoot>
  ),
}));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: Drawn,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('../writeToGuests/WriteList.tsx', () => ({
  MessagesList: ({ automatic }: ComponentProps<typeof MessagesList>) => automatic,
  OnMark: ({ word }: { word: string }) => word,
  useUnbroken: () => (words: string) => words.replaceAll(' ', '\u00a0'),
}));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({
  Card: Drawn,
  HelpLine: ({ words }: { words: string }) => words,
  WideButton: Pressed,
}));
vi.mock('./AutomaticInbox.tsx', () => ({ LaterInbox: () => null }));
vi.mock('./AutomaticWho.tsx', () => ({ WhoReached: () => null }));
vi.mock('./AutomaticResendBar.tsx', () => ({ CARD_MOST: 520, ResendBar: () => null }));
vi.mock('./AutomaticNotice.tsx', () => ({
  AutomaticNotice: ({ words, onClose }: ComponentProps<typeof AutomaticNotice>) => (
    <button data-testid="notice" onClick={onClose}>
      {words}
    </button>
  ),
}));
vi.mock('./AutomaticPreview.tsx', () => ({ PreviewSheet: () => <div data-testid="preview" /> }));
vi.mock('./AutomaticReplyBy.tsx', () => ({
  ReplyBySaved: ({ hold }: ComponentProps<typeof ReplyBySaved>) => (
    <Drawn ref={hold('saved')} testID="saved" />
  ),
  SetReplyBy: () => null,
}));
vi.mock('./AutomaticRules.tsx', () => ({ DeliveryRules: () => <div data-testid="rules" /> }));
vi.mock('./AutomaticSaving.tsx', () => ({
  SavingLine: ({ saving, follows, testID, children }: ComponentProps<typeof SavingLine>) => (
    <>
      {children}
      {follows && <i data-testid={`${testID}.follows`} />}
      {saving && <i data-testid={testID} />}
    </>
  ),
}));
vi.mock('./AutomaticSheet.tsx', () => ({
  AutomaticSheet: ({ children, onClose }: ComponentProps<typeof AutomaticSheet>) => (
    <>
      <button data-testid="close" onClick={onClose} />
      {children}
    </>
  ),
}));

const CARDS = { reminders: 'demo.automatic.reminders', before: 'demo.automatic.before' };
const CHANNELS = { reminders: `${CARDS.reminders}.channels`, before: `${CARDS.before}.channels` };
const LINE = {
  remindersSms: `${CARDS.reminders}.remindersSms.unsaved`,
  remindersWhatsApp: `${CARDS.reminders}.remindersWhatsApp.unsaved`,
  beforeTexts: `${CARDS.before}.beforeTexts.unsaved`,
};
const option = (paid: string) => `demo.automatic.channels.${paid}`;
const STILL_ON = 'Not saved. Also by SMS and WhatsApp is still on. Try again in Channels.';
const AWAY = 'Before you come: Also by SMS and WhatsApp is still on.';
const SAVED_MS = 900;
const HELD_MS = 2500;
/** On a phone the timeline is seen from 115 to 742, over the tabs, and fades out from 740. */
const IN_SIGHT: Record<string, Place> = {
  [CHANNELS.before]: { y: 690, height: 44 },
  [LINE.beforeTexts]: { y: 736, height: 36 },
  [CARDS.before]: { y: 560, height: 270 },
};
const UNDER_THE_TABS = { ...IN_SIGHT, [CHANNELS.before]: { y: 745, height: 44 } };

let host: HTMLElement;
let root: Root;

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const words = (testID: string) => find(testID)?.textContent ?? null;
const lines = () => Object.values(LINE).map(words);
const press = (...testIDs: string[]) =>
  testIDs.forEach((testID) => {
    const view = find(testID);
    if (view == null) throw new Error(`${testID} is not on the page`);
    act(() => view.click());
  });
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const open = (state: StateKey, layout: typeof device.layout = 'phone') => {
  device.layout = layout;
  act(() =>
    root.render(<AutomaticScreen key={`${state}.${layout}`} state={state} language="en" />),
  );
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(device, {
    still: false,
    stacked: false,
    reader: false,
    offset: 0,
    places: {},
    scrolls: [],
    said: [],
    focus: [],
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a card says which paid option did not save (boards 49, 50 and 56 to 59)', () => {
  it('has a line for each under its Channels, naming what is saved', () => {
    open('three-not-saved');
    expect(lines()).toEqual([
      'Not saved. Also by SMS is still on. Try again in Channels.',
      'Not saved. Also by WhatsApp is still off. Try again in Channels.',
      STILL_ON,
    ]);
    const card = find(CARDS.reminders);
    const order = [CHANNELS.reminders, LINE.remindersSms, LINE.remindersWhatsApp].map((testID) =>
      find(testID)?.closest(`[data-testid="${CARDS.reminders}"] > *`),
    );
    const rows = [...(card?.children ?? [])];

    expect(order.map((row) => rows.indexOf(row as Element))).toEqual([2, 3, 4]);
  });

  it('keeps each through its retry, and takes away only the one that saves', async () => {
    open('three-not-saved-channels');
    const before = lines();
    press(option('remindersSms'));
    expect(find(option('remindersSms'))?.ariaChecked).toBe('false');
    expect([lines(), words(`${option('remindersSms')}.trouble`)]).toEqual([
      before,
      'Not saved. Try again.',
    ]);
    await wait(SAVED_MS);
    press('close');

    expect(lines()).toEqual([null, before[1], before[2]]);
  });

  it('says Saving… on the switch being tried again alone, whether it then saves or not (board 65)', async () => {
    const [sms, whatsApp] = [option('remindersSms'), option('remindersWhatsApp')];
    const now = () => [
      find(`${sms}.saving`) != null,
      find(`${whatsApp}.saving`) != null,
      words(`${sms}.trouble`),
      words(LINE.remindersSms),
    ];
    const unsaved = 'Not saved. Try again.';
    for (const [state, after] of [
      ['retry-on-its-way', [null, null]],
      ['retry-not-saved', null],
    ] as const) {
      open(state);
      const line = words(LINE.remindersSms);
      expect(line).toMatch(/^Not saved\. /);
      expect(now()).toEqual([true, false, unsaved, line]);
      await wait(6000);
      expect(now()).toEqual([false, false, ...(after ?? [unsaved, line])]);
    }
  });

  it('gives a switch under its words the room for Saving… only where a save has failed', () => {
    device.stacked = true;
    const roomy = (paid: string) => find(`${option(paid)}.saving.follows`) != null;
    open('channels-not-saved');
    expect([roomy('remindersSms'), roomy('remindersWhatsApp')]).toEqual([false, true]);
  });

  it('says nothing beside a switch that saves for the first time', () => {
    open('text-alone-texts-on');
    press(option('beforeTexts'));

    expect(find(`${option('beforeTexts')}.saving`)).toBeNull();
  });

  it('keeps the room of a line that went, so the next switch stays under the finger (board 58)', async () => {
    const [sms, whatsApp] = [option('remindersSms'), option('remindersWhatsApp')];
    const rows = () =>
      [sms, whatsApp].map((row) => [words(`${row}.trouble`), words(`${row}.room`)]);
    const line = 'Not saved. Try again.';
    open('three-not-saved-channels');
    expect(rows()).toEqual([
      [line, null],
      [line, null],
    ]);
    press(sms);
    await wait(SAVED_MS);
    const saved = rows();
    expect(saved).toEqual([
      [null, line],
      [line, null],
    ]);
    open('one-tried-again');
    expect(rows()).toEqual(saved);
    open('whatsapp-tried-first');
    expect(rows()).toEqual([
      [line, null],
      [null, line],
    ]);
    open('one-tried-again');

    press('close', CHANNELS.reminders);
    expect(rows()).toEqual([
      [null, null],
      [line, null],
    ]);
  });

  it('asks for permission, and no other try, where a role may not change it (AM-25)', async () => {
    const [sms, whatsApp] = [option('remindersSms'), option('remindersWhatsApp')];
    const needsPermission = 'WhatsApp is still off. You need permission to turn it on.';
    const bothNeedIt = 'SMS and WhatsApp are still on. You need permission to turn them off.';
    device.places = {
      [CARDS.reminders]: { y: 200, height: 300 },
      [CHANNELS.reminders]: { y: 330, height: 44 },
      [LINE.remindersWhatsApp]: { y: 380, height: 36 },
    };
    open('channels-not-allowed');
    expect([words(`${whatsApp}.trouble`), words(LINE.remindersWhatsApp)]).toEqual([
      'Your role does not include the permission this needs.',
      needsPermission,
    ]);

    press(whatsApp);
    press('close');
    await wait(SAVED_MS);
    expect([words(LINE.remindersWhatsApp), device.said.at(-1)]).toEqual([
      needsPermission,
      needsPermission,
    ]);

    open('not-allowed-and-not-saved');
    expect(lines()).toEqual([
      'Not saved. Also by SMS is still on. Try again in Channels.',
      needsPermission,
      bothNeedIt,
    ]);
    press(CHANNELS.reminders, sms);
    await wait(SAVED_MS);
    expect(lines()).toEqual([null, needsPermission, bothNeedIt]);
  });

  it('takes no press that starts before the retry has saved, and the next one after', async () => {
    const sms = option('beforeTexts');
    const fingerDown = () =>
      act(() => find(sms)?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    const now = () => [words(LINE.beforeTexts), find(sms)?.ariaChecked];
    open('paid-not-saved-channels');
    press(sms, sms);
    expect(now()).toEqual([STILL_ON, 'false']);
    fingerDown();
    await wait(SAVED_MS);
    press(sms);
    expect(now()).toEqual([null, 'false']);
    fingerDown();
    press(sms);

    expect(now()).toEqual([null, 'true']);
  });
});

describe('a save that fails with its card on screen (board 53)', () => {
  it('brings the whole line over the tabs and reads it, the focus left where it is', async () => {
    device.places = IN_SIGHT;
    open('paid-not-saved-in-sight');
    device.scrolls = [];
    await wait(HELD_MS);

    expect(device.scrolls).toEqual([{ y: 736 + 36 + 8 - 740, animated: true }]);
    expect([device.said, device.focus, find('notice')]).toEqual([[STILL_ON], [], null]);
  });

  it('goes at once where motion is reduced, and no further than the line’s first words', async () => {
    device.places = { ...IN_SIGHT, [LINE.beforeTexts]: { y: 736, height: 700 } };
    device.still = true;
    open('paid-not-saved-in-sight');
    device.scrolls = [];
    await wait(HELD_MS);

    expect(device.scrolls).toEqual([{ y: 736 - 115 - 8, animated: false }]);
  });

  it('moves nothing where the whole line is in sight already', async () => {
    device.places = { ...IN_SIGHT, [LINE.beforeTexts]: { y: 696, height: 36 } };
    open('paid-not-saved-in-sight');
    device.scrolls = [];
    await wait(HELD_MS);

    expect([device.scrolls, device.said]).toEqual([[], [STILL_ON]]);
  });

  it('is read in its own row while Channels is open, and is in sight as that closes', async () => {
    device.places = IN_SIGHT;
    open('paid-saves-slowly');
    device.scrolls = [];
    press(CHANNELS.before, option('beforeTexts'));
    await wait(6000);

    expect(device.said).toEqual(['Not saved. Try again. Also by SMS and WhatsApp is on.']);
    expect([device.scrolls.length, find('notice')]).toEqual([1, null]);
  });
});

describe('a save that fails with its card out of sight (boards 54 and 55)', () => {
  it('moves nothing, and says so in the brief notice', async () => {
    device.places = UNDER_THE_TABS;
    open('paid-not-saved-scrolled-away');
    await wait(HELD_MS);

    expect([device.scrolls, device.said, words('notice')]).toEqual([[], [], AWAY]);
    expect(words(LINE.beforeTexts)).toBe(STILL_ON);
    press('notice');
    expect(find('notice')).toBeNull();
  });

  it('keeps what is on screen where it is as a line comes and goes above it', async () => {
    const card = {
      y: -300,
      get height() {
        return find(LINE.remindersSms) == null ? 264 : 300;
      },
    };
    device.places = { [CHANNELS.reminders]: { y: -100, height: 44 }, [CARDS.reminders]: card };
    open('paid-saves-slowly');
    press(CHANNELS.reminders, option('remindersSms'), 'close');
    await wait(6000);
    expect([device.scrolls, words('notice')]).toEqual([
      [{ y: 36, animated: false }],
      'Reminders to answer: Also by SMS is still on.',
    ]);
    device.scrolls = [];
    press(CHANNELS.reminders, option('remindersSms'), 'close');
    await wait(6000);

    expect([device.scrolls, words(LINE.remindersSms)]).toEqual([[{ y: 0, animated: false }], null]);
  });

  it('is the same back on Messages, and the card keeps its line for the return', async () => {
    open('paid-not-saved-on-messages');
    await wait(HELD_MS);
    expect([find(CARDS.before), words('notice')]).toEqual([null, AWAY]);
    press('demo.automatic.summary');

    expect([words('notice'), words(LINE.beforeTexts)]).toEqual([AWAY, STILL_ON]);
  });

  it('follows whoever leaves while it is still on its way', async () => {
    device.places = IN_SIGHT;
    open('paid-saves-slowly');
    press(CHANNELS.before, option('beforeTexts'), 'close', 'back');
    await wait(6000);

    expect(words('notice')).toBe(AWAY);
  });
});

describe('where a state’s timeline stands as it opens', () => {
  it('is at its end on a phone where Channels was closed from there (board 49)', () => {
    device.places = IN_SIGHT;
    open('paid-not-saved');

    expect(device.scrolls).toEqual([{ y: 900 - 737, animated: false }]);
  });

  it('keeps the line’s first words in sight where the end is further than that', () => {
    device.places = { ...IN_SIGHT, [LINE.beforeTexts]: { y: 200, height: 500 } };
    open('paid-not-saved');

    expect(device.scrolls).toEqual([{ y: 200 - 115 - 8, animated: false }]);
  });

  it('has the last line whole beside the list on an iPad, and is at its top on a phone (board 56)', () => {
    device.places = UNDER_THE_TABS;
    open('three-not-saved');
    expect(device.scrolls).toEqual([]);
    open('three-not-saved', 'landscape');

    expect(device.scrolls).toEqual([{ y: 560 + 270 + 28 - 742, animated: false }]);
  });

  it('has the row that was pressed over the tabs while its save is on its way (board 53)', () => {
    device.places = UNDER_THE_TABS;
    open('paid-not-saved-in-sight');

    expect(device.scrolls).toEqual([{ y: 745 + 44 + 8 - 742, animated: false }]);
  });

  it('is the same where the page ends over the fade for a screen reader', () => {
    device.reader = true;
    device.places = IN_SIGHT;
    open('paid-not-saved');
    device.places = UNDER_THE_TABS;
    open('paid-not-saved-in-sight');

    expect(device.scrolls.map(({ y }) => y)).toEqual([900 - 737, 745 + 44 + 8 - 742]);
  });

  it('is at its top in every state that was there before', () => {
    for (const state of ['timeline', 'channels-not-saved', 'switch-not-saved', 'draft'] as const)
      open(state);

    expect(device.scrolls).toEqual([]);
  });
});

it('is not sent to its top by a press on a sheet’s Close, which is under an iPad’s clock', () => {
  const answers = (['phone', 'portrait', 'landscape'] as const).map((layout) => {
    open('paid-not-saved-channels', layout);

    return find('demo.automatic.timeline')?.dataset.toTop;
  });

  expect(answers).toEqual(['true', 'false', 'false']);
});

describe('the event over a question that covers its page (boards 51, 60 and 61)', () => {
  const EVENT = 'Adaeze & Tunde’s wedding\u00a0· Thu\u00a05\u00a0Nov';

  it.each(['turning-off', 'turning-off-before', 'turning-off-requested'] as const)(
    'names it over the question in %s, but on an iPad on its side',
    (state) => {
      const named = (['phone', 'portrait', 'landscape'] as const).map((layout) => {
        open(state, layout);

        return words('demo.automatic.off')?.startsWith(EVENT);
      });

      expect(named).toEqual([true, true, false]);
    },
  );
});

describe('a draft’s sentence (board 52)', () => {
  const SENTENCE = 'On when the event goes live.';
  const inList = () => {
    const summary = find('demo.automatic.summary');

    return [summary?.textContent, summary?.ariaLabel].map((said) =>
      said?.includes('On when the event goes live'),
    );
  };

  it.each(['landscape', 'portrait'] as const)(
    'is over the timeline alone on an iPad, %s, seen and read out',
    (layout) => {
      open('draft', layout);

      expect([words('demo.automatic.draft'), inList()]).toEqual([SENTENCE, [false, false]]);
    },
  );

  it('is on each of a phone’s two views', () => {
    open('draft');
    expect(words('demo.automatic.draft')).toBe(SENTENCE);
    press('back');

    expect(inList()).toEqual([true, true]);
  });
});

describe('a reply-by date just saved (AM-03)', () => {
  it.each([
    ['in sight', { y: 300, height: 90 }, []],
    ['under the tabs', { y: 640, height: 150 }, [558]],
    ['taller than the page', { y: 500, height: 800 }, [877]],
    ['above the page', { y: -200, height: 90 }, [177]],
  ])('moves the timeline by the least that shows its notice, %s', async (_, place, downs) => {
    Object.assign(device, { places: { saved: place }, offset: 500 });
    open('reply-by-saved');
    await wait(1);

    expect(device.scrolls.map(({ y }) => y)).toEqual(downs);
  });
});

describe('a date or a count on a card', () => {
  it.each([
    ['closed', 'before-sent-to-all', 'reminders', 'Replies closed on Wed\u00a04\u00a0Nov.'],
    [
      'short of credits',
      'few-credits',
      'reminders',
      'Not enough credits for paid messages on Wed\u00a028\u00a0Oct',
    ],
    ['next', 'timeline', 'reminders', 'Next on Wed\u00a028\u00a0Oct, to 26 guests'],
    ['next', 'timeline', 'before', 'Next on Wed\u00a04\u00a0Nov, to 63 guests'],
    ['saved', 'requested-off', 'reminders', 'is still scheduled for Sun\u00a01\u00a0Nov.'],
    ['sent', 'before-sent-to-all', 'before', 'Sent on Wed\u00a04\u00a0Nov'],
    ['reached', 'before-sent-to-all', 'before', 'Reached 66\u00a0of\u00a066'],
  ] as const)('is not wrapped in two on its %s line, in %s, for %s', (_, state, message, line) => {
    open(state);

    expect(words(CARDS[message])).toContain(line);
  });
});

describe('Before you come once it has gone (211)', () => {
  it.each(['phone', 'portrait', 'landscape'] as const)(
    'gives its day, with who it reached under it, on its card and in Messages: %s',
    (layout) => {
      open('before-sent-to-all', layout);
      const card = words(CARDS.before);
      if (layout === 'phone') press('back');
      const summary = find('demo.automatic.summary');

      expect(card).toMatch(/Sent on Wed\u00a04\u00a0Nov\W*Reached 66\u00a0of\u00a066/u);
      expect(summary?.textContent).toMatch(/Sent on Wed\s4\sNov\W*Reached 66 of 66/u);
      expect(summary?.ariaLabel).toContain('Sent on Wed 4 Nov. Reached 66 of 66');
    },
  );
});

describe('the day replies closed, on the card of Reminders to answer (210 and 211)', () => {
  const CLOSED = `${CARDS.reminders}.closed`;
  const rowsOf = () => [...(find(CARDS.reminders)?.children ?? [])].map((row) => row.textContent);

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'stands under what is waiting, or under what the message is while it is off: %s',
    (layout) => {
      open('before-sent', layout);
      expect(rowsOf().at(-1)).toBe('Replies closed on Wed\u00a04\u00a0Nov.');
      expect(rowsOf().at(-2)).toContain('No sends waiting');
      open('off-at-once', layout);
      expect(rowsOf().at(-1)).toBe('Replies closed on Wed\u00a04\u00a0Nov.');
      expect(rowsOf().at(-2)).toContain('Reminders about what’s due');
    },
  );

  it('is what the switch is described by, on or off, and nothing is while replies are open', () => {
    const described = (['before-sent', 'closed-at-once-off', 'timeline'] as const).map((state) => {
      open(state);

      return find(`${CARDS.reminders}.switch`)?.getAttribute('aria-description');
    });

    expect(described).toEqual([
      'Replies closed on Wed 4 Nov.',
      'Replies closed on Sat 24 Oct.',
      null,
    ]);
  });

  it('is there for a member who only views, and not while replies are open', () => {
    open('closed-view-only');
    expect(words(CLOSED)).toBe('Replies closed on Wed\u00a04\u00a0Nov.');
    open('timeline');
    expect(words(CLOSED)).toBeNull();
    open('needs-a-date');
    expect(words(CLOSED)).toBeNull();
  });
});
