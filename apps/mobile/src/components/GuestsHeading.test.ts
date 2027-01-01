// @vitest-environment jsdom
import type { Guest, OrganisationEvent } from '@soirely/api-client';
import {
  act,
  createContext,
  createElement,
  Fragment,
  type ReactElement,
  type ReactNode,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { EventGuests, type GuestsTop } from './EventGuests.tsx';
import { GuestsHeading } from './GuestsHeading.tsx';

type Style = Record<string, unknown>;
interface Drawn {
  children?: ReactNode;
  testID?: string;
  style?: unknown;
  accessibilityElementsHidden?: boolean;
  pointerEvents?: string;
  collapsable?: boolean;
  onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
}

const { layouts, styles, shown, reads, none } = vi.hoisted(() => ({
  layouts: new WeakMap<Element, NonNullable<Drawn['onLayout']>>(),
  styles: new WeakMap<Element, unknown>(),
  shown: { assistant: true, width: 1376, height: 1032 },
  reads: { guests: vi.fn(), headcount: vi.fn() },
  none: (...names: string[]) => Object.fromEntries(names.map((name) => [name, () => null])),
}));

vi.mock('react-native', () => {
  const View = ({
    children,
    testID,
    style,
    accessibilityElementsHidden,
    pointerEvents,
    collapsable,
    onLayout,
  }: Drawn) =>
    createElement(
      'div',
      {
        'data-testid': testID,
        'aria-hidden': accessibilityElementsHidden,
        'data-pointer': pointerEvents,
        'data-collapsable': collapsable,
        ref: (node: Element | null) => {
          if (node == null) return;
          styles.set(node, style);
          if (onLayout != null) layouts.set(node, onLayout);
        },
      },
      children,
    );

  return {
    Animated: { View },
    AppState: { addEventListener: () => ({ remove: () => {} }) },
    Pressable: View,
    RefreshControl: () => createElement('i', { 'data-testid': 'refresh' }),
    StyleSheet: { create: <T>(sheet: T) => sheet },
    View,
    useWindowDimensions: () => ({ width: shown.width, height: shown.height, fontScale: 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ width: shown.width, height: shown.height }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-i18next', () => {
  const words = { t: (key: string) => key, i18n: { language: 'en' } };

  return { useTranslation: () => words };
});
vi.mock('expo-router', () => ({ router: {}, useIsFocused: () => true }));
vi.mock('expo-clipboard', () => ({ setStringAsync: () => {} }));
vi.mock('../api.ts', () => ({
  api: {
    ...reads,
    guestChanges: () => Promise.resolve({ rows: [], since: null }),
    flaggedGuests: () => Promise.resolve([]),
  },
}));
vi.mock('../followTopic.ts', () => ({ followReadingAgain: () => () => {} }));
vi.mock('../signedIn.ts', () => {
  const signedIn = { account: null, organisation: null };

  return { useSignedIn: () => signedIn, rereadOrganisations: () => {} };
});
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));
vi.mock('./BellButton.tsx', () => ({
  BellInPane: createContext(true),
  PaneBell: () => null,
  usePaneAssistant: () =>
    shown.assistant
      ? {
          assistant: createElement('button', { 'data-testid': 'assistant.button' }),
          bell: createElement('i'),
        }
      : null,
}));
vi.mock('./Text.tsx', () => ({ Text: () => null, TitleCap: createContext(null) }));
vi.mock('./Title.tsx', () => ({
  BodyTitle: () => createElement('h1'),
  PageTitleDrawn: createContext(null),
  usePageTitleDrawn: () => null,
  MeasuredWords: ({ onWidth }: { onWidth: (word: string, width: number) => void }) =>
    createElement('span', {
      'data-testid': 'measure.title',
      ref: (node: Element | null) => {
        if (node != null)
          layouts.set(node, ({ nativeEvent }) => onWidth('', nativeEvent.layout.width));
      },
    }),
}));
vi.mock('./HeaderRow.tsx', async () => ({ HeaderRow: (await import('react-native')).View }));
vi.mock('./WrittenOrder.tsx', async () => ({ WrittenOrder: (await import('react-native')).View }));
vi.mock('./TopPrimary.tsx', () => ({
  TopPrimary: ({ focusable }: { focusable: boolean }) =>
    createElement('button', { 'data-testid': 'guests.add', tabIndex: focusable ? 0 : -1 }),
  usePrimaryLabel: () => ({ wide: false, onSlot: () => {}, measure: null }),
}));
vi.mock('./topTitle.ts', () => ({
  COLUMN_TITLE: 26,
  PAGE_TITLE: 30,
  columnTitle: {},
  pageTitle: {},
}));
// React Native's iOS ScrollView: a refresh control is a child before the content, with no key on either (ScrollView.js, render).
vi.mock('./Screen.tsx', () => ({
  Screen: ({ children }: Drawn) => createElement('main', null, children),
  ScrollColumn: ({
    children,
    refreshControl,
  }: {
    children: ReactNode;
    refreshControl?: ReactElement;
  }) => {
    const content = createElement('section', null, children);

    return refreshControl == null
      ? createElement('div', null, content)
      : createElement('div', null, refreshControl, content);
  },
}));
vi.mock('./Summary.tsx', () => ({
  COLUMN: {},
  FailedBlock: () => createElement('p', { 'data-testid': 'guests.failed' }),
}));
vi.mock('./GuestsCard.tsx', () => ({
  GuestsCard: () => createElement('div', { 'data-testid': 'guests.card' }),
  GUESTS_CARD_HEIGHT: { phone: 180, tabletPortrait: 170, tabletLandscape: 140 },
}));
vi.mock('./EventsSearch.tsx', () => ({
  SearchField: () => createElement('input', { 'data-testid': 'guests.search' }),
}));
vi.mock('./AppFrame.tsx', () => none('FrameTop'));
vi.mock('./Buttons.tsx', () => none('QuietButton'));
vi.mock('./SettingsParts.tsx', () => none('Back'));
vi.mock('./OfflineScrollHold.tsx', () => ({
  BandTopControls: () => null,
  OfflineBandMeasure: createContext(null),
}));
vi.mock('./useEdgeSwipeBack.ts', () => ({
  useEdgeSwipeBack: () => ({ dragging: false, taking: false, shift: 0 }),
}));
vi.mock('./useSystemBack.ts', () => none('useSystemBack'));
vi.mock('./useLeaveAsk.ts', () => {
  const leaves = { release: () => {} };

  return { useLeaveAsk: () => leaves };
});
vi.mock('./GuestExport.tsx', () => ({
  ...none('ExportPanel', 'ExportSheet'),
  ExportButton: ({ measured = false, focusable = !measured }: Record<string, boolean>) =>
    createElement('button', {
      'data-testid': measured ? undefined : 'guests.export',
      tabIndex: focusable ? 0 : -1,
    }),
}));
vi.mock('./Glyph.tsx', () => none('Glyph'));
vi.mock('./GuestDetails.tsx', () => none('GuestDetails'));
vi.mock('./GuestRecord.tsx', () => none('GuestRecord'));
vi.mock('./GuestWhatsApp.tsx', () => none('AgreeWhatsApp'));
vi.mock('./GuestForm.tsx', () => none('GuestForm'));
vi.mock('./GuestsFromContacts.tsx', () => ({
  ...none('ChoosePeople', 'GuestBatchReview', 'pickContacts'),
  contactsPickable: false,
}));
vi.mock('./GuestNeeds.tsx', () => none('AllergyMark'));
vi.mock('./GuestInvitation.tsx', () => none('MarkInvited'));
vi.mock('./MakeLive.tsx', () => ({
  DraftRow: () => null,
  useMakeLive: () => ({ start: () => {}, sheet: null }),
}));
vi.mock('./screenReaderFocus.ts', () => none('moveScreenReaderFocus'));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => () => {} }));
vi.mock('./PasteReply.tsx', () => ({
  ...none('GroupHead', 'PasteButton', 'PasteNotice', 'PasteRow', 'WhoseReply'),
  usePaste: () => ({ nothing: false, onText: () => {} }),
  usePasteHeight: () => 44,
}));
vi.mock('./ReplyMark.tsx', () => none('MarkSlot'));
vi.mock('./SummaryOverlays.tsx', () =>
  none('AnchoredMenu', 'Ask', 'anchorUnder', 'useAnchorFollowsTurn'),
);
vi.mock('./SummaryRows.tsx', () => none('Row', 'RowList', 'TextAction'));
vi.mock('./seating/GuestSeat.tsx', () => none('GuestSeat'));

const guest = {
  id: 'g1',
  fullName: 'Ada Obi',
  greetAs: null,
  group: null,
  email: null,
  mobile: null,
  reply: 'accepted',
  repliedAt: null,
  invitation: null,
  companions: [],
} as unknown as Guest;
const counts = {
  onList: 1,
  accepted: 1,
  maybe: 0,
  awaitingReply: 0,
  held: 0,
  declined: 0,
  notYetInvited: 0,
  walkIns: 0,
  invited: 1,
  heldBy: { hostNoReply: 0, hostMaybe: 0, hostNotComing: 0 },
};
const event = {
  id: 'e1',
  name: 'Ada and Tobi',
  timeZone: 'Africa/Lagos',
  startsAt: '2027-02-01T12:00:00+01:00',
  endsAt: null,
  permissions: ['guests.read', 'guests.manage'],
  roleOnEvent: null,
} as unknown as OrganisationEvent;
const NOW = new Date('2026-12-22T09:00:00Z');
const nothing = () => {};
const ref = { current: null };

/** Guests as EventScreen draws it: what the list hands up is what its heading draws. */
function Guests() {
  const [top, setTop] = useState<GuestsTop | null>(null);

  return createElement(EventGuests, {
    event,
    phase: null,
    now: NOW,
    refreshLine: null,
    heading: createElement(
      Fragment,
      null,
      createElement(GuestsHeading, {
        kind: shown.width > shown.height ? 'tabletLandscape' : 'tabletPortrait',
        titleRef: ref,
        refreshing: null,
        exports: top?.exports == null ? null : { onPress: top.exports, offline: false },
        onAdd: top?.add ?? null,
        held: top?.held ?? null,
        addRef: null,
      }),
    ),
    addRef: ref,
    exportRef: ref,
    onTop: setTop,
    onOffline: nothing,
    onEventChange: nothing,
    onEventStale: nothing,
    offerLink: () => Promise.resolve(),
    tell: nothing,
    withdrawAction: nothing,
    onRemind: nothing,
    onShown: nothing,
  });
}

let container: HTMLElement;
let root: Root;
let answer: { arrives: (guests: Guest[]) => void; fails: () => void };

const find = (testID: string) => container.querySelector(`[data-testid="${testID}"]`);
const at = (testID: string) => {
  const found = find(testID);
  if (found == null) throw new Error(`Expected ${testID}`);
  return found;
};
const styleOf = (element: Element | null): Style =>
  Object.assign({}, ...[element == null ? null : styles.get(element)].flat(3).filter(Boolean));
const roomOf = (testID: string) => at(testID).parentElement?.parentElement ?? null;
const panes = () => {
  const [list, page] = container.querySelector('main')?.firstElementChild?.children ?? [];
  if (list == null || page == null) throw new Error('Expected a list and a page');
  return { list, page };
};
const measure = (element: Element | null, width: number) => {
  const onLayout = element == null ? undefined : layouts.get(element);
  if (onLayout == null) throw new Error('Expected a measured element');
  act(() => onLayout({ nativeEvent: { layout: { width } } }));
};
const open = async () => {
  reads.guests.mockReturnValue(
    new Promise((resolve, reject) => {
      answer = {
        arrives: (guests) => resolve({ guests, groups: [] }),
        fails: () => reject(new Error('no')),
      };
    }),
  );
  reads.headcount.mockResolvedValue({ counts });
  await act(async () => root.render(createElement(Guests)));
};
const measured = () => {
  measure(at('measure.title'), 80);
  measure(at('guests.titleRow'), 352);
  measure(roomOf('guests.export'), 92);
  measure(at('assistant.button').parentElement, 136);
};
const RESULTS = [
  { result: 'a list of guests', ends: () => answer.arrives([guest]), says: 'guests.search' },
  { result: 'an empty list', ends: () => answer.arrives([]), says: 'guests.empty' },
  { result: 'a load error', ends: () => answer.fails(), says: 'guests.failed' },
];

beforeEach(() => {
  Object.assign(shown, { assistant: true, width: 1376, height: 1032 });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('Assistant in Guests’ column on a tablet on its side (sc-200735)', () => {
  it.each(RESULTS)(
    'is the same button at the end of the same row once the read ends in $result, so a press on it is kept',
    async ({ ends, says }) => {
      await open();
      measured();
      const button = at('assistant.button');
      const row = at('guests.actionsRow');
      expect(row.contains(button)).toBe(true);
      expect(row.lastElementChild).toBe(button.parentElement);
      expect(styleOf(button.parentElement)).toMatchObject({ marginLeft: 'auto' });

      await act(async () => ends());

      expect(at(says)).toBeTruthy();
      expect(at('assistant.button')).toBe(button);
      expect(at('guests.actionsRow')).toBe(row);
      expect(row.lastElementChild).toBe(button.parentElement);
      expect(styleOf(button.parentElement)).toMatchObject({ marginLeft: 'auto' });
    },
  );

  it.each(RESULTS)(
    'keeps the list in its own column beside the page from loading to $result, so the row does not change width',
    async ({ ends, says }) => {
      await open();
      measured();
      const { list, page } = panes();
      const { width } = styleOf(list);
      expect(list.contains(at('guests.actionsRow'))).toBe(true);
      expect(width).toEqual(expect.any(Number));
      expect(styleOf(page)).not.toHaveProperty('display');

      await act(async () => ends());

      expect(list.contains(at(says))).toBe(true);
      expect(panes()).toEqual({ list, page });
      expect(styleOf(list)).toHaveProperty('width', width);
      expect(styleOf(page)).not.toHaveProperty('display');
    },
  );

  it.each(['guests.export', 'guests.add'])(
    'draws %s as a Sunk shape while loading, unseen where there is no list, and itself with one',
    async (action) => {
      const sunk = { backgroundColor: tokens.colorNeutralFill, borderRadius: tokens.radiusPill };
      const held = () => {
        expect(roomOf(action)?.getAttribute('aria-hidden')).toBe('true');
        expect(roomOf(action)?.getAttribute('data-pointer')).toBe('none');
        expect(styleOf(at(action).parentElement)).toMatchObject({ opacity: 0 });
      };
      for (const { ends, says } of RESULTS) {
        await open();
        measured();
        held();
        expect(styleOf(roomOf(action))).toMatchObject(sunk);

        await act(async () => ends());

        expect(styleOf(roomOf(action))).not.toHaveProperty('backgroundColor');
        if (says === 'guests.search') {
          expect(roomOf(action)?.hasAttribute('aria-hidden')).toBe(false);
          expect(roomOf(action)?.hasAttribute('data-pointer')).toBe(false);
          expect(styleOf(at(action).parentElement)).not.toHaveProperty('opacity');
        } else held();

        act(() => root.unmount());
        root = createRoot(container);
      }
    },
  );

  it('holds a group’s rows inside its own view, so Tab reaches Show all after them (sc-213938)', async () => {
    await open();
    await act(async () => answer.arrives([{ ...guest, reply: 'coming' }]));

    expect(at('guests.group.coming').getAttribute('data-collapsable')).toBe('false');
  });

  it('leaves Export and the + out of the keyboard’s order while they are held (sc-213938)', async () => {
    const stops = () =>
      ['guests.export', 'guests.add'].map((action) => at(action).getAttribute('tabindex'));
    for (const { ends, says } of RESULTS) {
      await open();
      measured();
      expect(stops()).toEqual(['-1', '-1']);

      await act(async () => ends());

      expect(stops()).toEqual(says === 'guests.search' ? ['0', '0'] : ['-1', '-1']);

      act(() => root.unmount());
      root = createRoot(container);
    }
  });

  it('holds the card, the search field and two-line rows ruled apart while loading, in the order the list brings them', async () => {
    await open();
    const [card, field, rows, ...rest] = at('guests.loading').children;
    if (card == null || field == null || rows == null) throw new Error('Expected three blocks');
    expect(rest).toEqual([]);
    expect(styleOf(card)).toMatchObject({ height: 140 });
    expect(styleOf(field)).toMatchObject({ height: 48 });
    expect(rows.children).toHaveLength(5);
    [...rows.children].forEach((row, index) => {
      const [disc, bars] = row.lastElementChild?.children ?? [];
      expect(styleOf(disc ?? null)).toMatchObject({ width: 22 });
      expect(bars?.children).toHaveLength(2);
      expect(row.children).toHaveLength(index === 0 ? 1 : 2);
      if (index > 0) expect(styleOf(row.firstElementChild)).toMatchObject({ height: 1 });
    });

    await act(async () => answer.arrives([guest]));

    expect(find('guests.loading')).toBeNull();
    const follows = at('guests.card').compareDocumentPosition(at('guests.search'));
    expect(follows & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps no unseen room where there is no Assistant to keep still', async () => {
    shown.assistant = false;
    await open();
    expect(at('guests.export')).toBeTruthy();

    await act(async () => answer.arrives([]));

    expect(find('guests.export')).toBeNull();
    expect(find('guests.add')).toBeNull();
  });

  it('holds nothing on a tablet upright', async () => {
    Object.assign(shown, { width: 1032, height: 1376 });
    await open();
    expect(find('guests.export')).toBeNull();
    expect(find('guests.add')).toBeNull();
  });
});
