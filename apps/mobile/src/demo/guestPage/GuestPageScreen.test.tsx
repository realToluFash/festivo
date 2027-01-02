// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GuestListPage } from '../guestList/GuestListScreen.tsx';
import {
  NO_VISIT,
  backOnline,
  guestsIn,
  keepVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import type { GuestPage } from './GuestPage.tsx';
import type { RecordSheet } from './GuestPageRecord.tsx';
import type { Told } from './guestPageRules.ts';
import { GuestPageScreen } from './GuestPageScreen.tsx';
import type { ReplaceAsk, TellSheet } from './GuestPageSheets.tsx';
import { ABIMBOLA, FOLASADE } from './guestPageSample.ts';
import type { StateKey } from './guestPageStates.ts';
import { writeHref } from '../writeToGuests/writeForEvent.ts';

const drawn = vi.hoisted(() => ({
  page: null as ComponentProps<typeof GuestPage> | null,
  record: null as ComponentProps<typeof RecordSheet> | null,
  tell: null as ComponentProps<typeof TellSheet> | null,
  ask: null as ComponentProps<typeof ReplaceAsk> | null,
  covered: [] as boolean[],
  listCovered: null as boolean | null,
  over: [] as string[],
}));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');

  return { useFocusEffect: (run: () => void) => useEffect(() => run(), [run]) };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: () => undefined }),
}));
vi.mock('../../components/GuestInvitation.tsx', () => ({ MarkInvited: () => null }));
vi.mock('../../components/Summary.tsx', () => ({ PageToast: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(1) };
});
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => {
    drawn.covered.push(covered);

    return {};
  },
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { createContext } = await import('react');

  return { Grown: createContext(1) };
});
vi.mock('../overviewStages/useEventWays.ts', () => ({
  useEventWays: () => ({}),
  useOpensOver: () => (href: string) => drawn.over.push(href),
}));
vi.mock('../guestList/GuestListFrame.tsx', () => ({ sideOf: () => 0 }));
vi.mock('../guestList/GuestListScreen.tsx', async () => {
  const { visitNow: now, guestsIn: guests } =
    await import('../overviewStages/overviewStagesVisit.ts');

  return {
    GuestListPage: ({ seen, within, covered }: ComponentProps<typeof GuestListPage>) => {
      drawn.listCovered = covered ?? false;
      const listed = seen == null ? null : guests(now(), seen.told.event.id);
      const guest = listed?.find(({ name }) => name === within?.start.guest);
      if (guest == null) throw new Error('Nobody’s page is open.');

      return within?.page?.draw({
        guest,
        companion: null,
        press: {},
        pane: false,
        alone: false,
        outside: false,
        side: 0,
        foot: 0,
        onClose: () => undefined,
      });
    },
  };
});
vi.mock('../editGuest/EditGuest.tsx', () => ({ EditGuest: () => null }));
vi.mock('./GuestPage.tsx', () => ({
  GuestPage: (props: ComponentProps<typeof GuestPage>) => {
    drawn.page = props;

    return null;
  },
}));
vi.mock('./GuestPageMenu.tsx', () => ({ BarDots: () => null, GuestMenu: () => null }));
vi.mock('./GuestPageRecord.tsx', () => ({
  AgreeSheet: () => null,
  RecordSheet: (props: ComponentProps<typeof RecordSheet>) => {
    drawn.record = props;

    return null;
  },
}));
vi.mock('./GuestPageSheets.tsx', () => ({
  ReplaceAsk: (props: ComponentProps<typeof ReplaceAsk>) => {
    drawn.ask = props;

    return null;
  },
  StandInSheet: () => null,
  TellSheet: (props: ComponentProps<typeof TellSheet>) => {
    drawn.tell = props;

    return null;
  },
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(drawn, { page: null, record: null, tell: null, ask: null, covered: [], over: [] });
  keepVisit(NO_VISIT);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey) =>
  act(() => root.render(<GuestPageScreen state={state} language="en" />));
const answered = (press: () => void) => {
  act(press);
  act(() => vi.runAllTimers());
};
function open<Part extends 'page' | 'record' | 'tell' | 'ask'>(
  part: Part,
): NonNullable<(typeof drawn)[Part]> {
  const now = drawn[part];
  if (now == null) throw new Error(`${part} was not drawn.`);

  return now as NonNullable<(typeof drawn)[Part]>;
}
const link = () => open('page').guest.linkReplacement;
const said = () => open('page').visit.said;
const told = (part: Partial<Told> = {}): Told => ({
  answer: 'coming',
  how: 'phone',
  companions: new Set(open('page').guest.companions.map(({ id }) => id)),
  holder: true,
  ...part,
});

describe('replacing a guest’s link (sc-190519)', () => {
  it('leaves the old link alone where Keep it is pressed', () => {
    draw('replace-link');
    answered(() => open('ask').onKeep());

    expect(link()).toBeUndefined();
    expect([open('page').visit.over, said()]).toEqual([null, null]);
  });

  it('offers to tell them, and says after Not now that nobody has the new link', () => {
    draw('replace-link');
    answered(() => open('ask').onReplace());
    expect(link()).toMatchObject({ notice: 'unsent' });
    expect(open('tell').open).toBe(true);
    act(() => open('tell').onClose());

    expect([open('tell').open, said()]).toEqual([false, 'linkReplaced']);
    expect(link()).toMatchObject({ notice: 'unsent' });
  });

  it('no longer says it is unsent once Send is pressed', () => {
    draw('tell');
    answered(() => open('tell').onSend());

    expect(link()).toMatchObject({ notice: 'pending' });
    expect(said()).toBeNull();
  });

  it('replaces nothing offline, and nothing by itself once the page is back online', () => {
    draw('not-replaced-offline');
    act(() => open('page').onAction('replace', null));
    answered(() => open('ask').onReplace());
    expect([link(), said()]).toEqual([undefined, 'notReplacedOffline']);

    const { id } = open('page').event;
    act(() => keepVisit(backOnline(visitNow(), id)));
    act(() => vi.runAllTimers());

    expect(visitNow().events[id]?.told.offlineAsOf).toBeNull();
    expect(link()).toBeUndefined();
  });
});

describe('a reply that reaches the record while the form is open (sc-190519)', () => {
  const replyListed = () => {
    const { event, guest } = open('page');

    return guestsIn(visitNow(), event.id)?.find(({ id }) => id === guest.id)?.reply;
  };

  beforeEach(() => draw('record-they-replied'));

  it('stops the first Save, and the form asks with what they said', () => {
    answered(() => open('record').onSave(told()));

    expect(open('record')).toMatchObject({ open: true, theirs: true });
    expect(open('record').guest).toMatchObject({ reply: 'notComing' });
    expect(open('record').guest.replyRecorded).toBeUndefined();
    expect([replyListed(), said()]).toEqual(['notComing', null]);
  });

  it('is replaced only once that is agreed', () => {
    answered(() => open('record').onSave(told()));
    answered(() => open('record').onSave(told(), true));

    expect(open('page').guest).toMatchObject({ reply: 'coming', replyRecorded: { how: 'phone' } });
    expect([replyListed(), said(), open('record').open]).toEqual(['coming', 'recorded', false]);
  });

  it('is left as it is where the form is closed', () => {
    answered(() => open('record').onSave(told()));
    act(() => open('record').onClose());

    expect(open('page').guest).toMatchObject({ reply: 'notComing' });
    expect(open('record').open).toBe(false);
  });
});

describe('the page behind Record a reply (sc-190519)', () => {
  it('is hidden from a screen reader for as long as the form is open', () => {
    draw('record-reply');
    expect(drawn.covered.at(-1)).toBe(true);
    act(() => open('record').onClose());

    expect(drawn.covered.at(-1)).toBe(false);
  });

  it('leaves Android’s Back to the form, and has it again once the form is closed', () => {
    draw('record-reply');
    expect(drawn.listCovered).toBe(true);
    act(() => open('record').onClose());

    expect(drawn.listCovered).toBe(false);
  });

  it('opens the form anew each time, whatever a state began with', () => {
    draw('record-answer-needed');
    expect(open('record').starts).toEqual({ answer: 'coming' });
    act(() => open('record').onClose());
    act(() => open('page').onAction('record', null));

    expect(open('record').open).toBe(true);
    expect(open('record').starts).toBeUndefined();
  });
});

describe('Record a reply on either side of the start (sc-190519)', () => {
  it.each([
    ['day-not-seated', true],
    ['day-no-reply', true],
    ['record-reply', false],
    ['record-they-replied', false],
  ] as const)('is told in %s whether the event has started', (state, started) => {
    draw(state);
    act(() => open('page').onAction('record', null));

    expect(open('record')).toMatchObject({ open: true, started });
  });
});

describe('Send reminder, opened by a link with words typed (sc-190522)', () => {
  it.each([
    ['reminder', ABIMBOLA, 'typing-one'],
    ['reminder-long-name', FOLASADE, 'typing-one-long-name'],
    ['reminder-long-message', ABIMBOLA, 'typing-one-long-message'],
  ] as const)(
    '%s is over the page of the guest it is to, as Send reminder is',
    (state, name, typed) => {
      draw(state);
      const { event, guest } = open('page');
      const [asked] = drawn.over;
      expect([guest.fullName, guest.reply]).toEqual([name, 'noReply']);
      expect(asked).toBe(writeHref(event.id, guest.id, 'en', typed));
      act(() => open('page').onAction('remind', null));

      expect(drawn.over).toEqual([asked, writeHref(event.id, guest.id, 'en')]);
    },
  );

  it('opens over nothing else', () => {
    draw('no-reply');

    expect(drawn.over).toEqual([]);
  });
});

describe('a decline recorded for a guest who has a seat (sc-190519)', () => {
  it('gives the seat back, and it is not theirs again if they come after all', () => {
    draw('day-seated');
    expect(open('page').seat).toMatchObject({ table: 'Table 5', seat: 2 });
    act(() => open('page').onAction('record', null));
    answered(() => open('record').onSave(told({ answer: 'notComing' })));
    expect(open('page').seat).toBeNull();

    act(() => open('page').onAction('record', null));
    answered(() => open('record').onSave(told()));
    expect(open('page').guest.reply).toBe('coming');
    expect(open('page').seat).toBeNull();
  });
});
