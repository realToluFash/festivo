// @vitest-environment jsdom
import {
  act,
  createContext,
  createElement,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { LayoutChangeEvent } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { backScale, pillBack, pillWidth } from '../layout/focusedHeader.ts';
import { titleSize } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { AppFrame, type InsideEvent } from './AppFrame.tsx';
import { EventHeaderRow } from './EventHeaderRow.tsx';

type LayoutHandler = (event: Pick<LayoutChangeEvent, 'nativeEvent'>) => void;

const layout = new WeakMap<HTMLElement, LayoutHandler>();
const openBell = vi.fn();
const openAssistant = vi.fn();
const phone = { width: 375, height: 667 };
const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
let insets = noInsets;
let shortBackLabel = 'Back';

const layoutElement = (
  tag: string,
  {
    ref,
    children,
    testID,
    onLayout,
    onPress,
    accessibilityLabel,
    accessible,
    focusable,
  }: {
    ref?: RefObject<HTMLElement | null>;
    children: ReactNode;
    testID?: string;
    onLayout?: LayoutHandler;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessible?: boolean;
    focusable?: boolean;
  },
) =>
  createElement(
    tag,
    {
      'data-testid': testID,
      'aria-label': accessibilityLabel,
      tabIndex: accessible === false && focusable === false ? -1 : undefined,
      onClick: onPress,
      ref: (node: HTMLElement | null) => {
        if (node != null && onLayout != null) layout.set(node, onLayout);
        if (ref != null) ref.current = node;
      },
    },
    children,
  );

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: (props: Parameters<typeof layoutElement>[1]) => layoutElement('div', props),
  Pressable: (props: Parameters<typeof layoutElement>[1]) => layoutElement('button', props),
  useWindowDimensions: () => ({ ...phone, fontScale: 2 }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { place: string }) => {
      if (key === 'frame.back') return shortBackLabel;
      if (key === 'frame.backTo')
        return shortBackLabel === 'Retour'
          ? `Retour à ${values?.place}`
          : `Back to ${values?.place}`;
      return key;
    },
  }),
}));
vi.mock('../layout/useLayout.ts', () => ({
  useWindowFrame: () => phone,
  useLayout: () => ({ kind: 'phone', ...phone }),
  useAccessibilitySizes: () => true,
}));
vi.mock('expo-router', () => ({
  useFocusEffect: () => {},
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: () => {} }),
  useRoute: () => ({ key: 'event' }),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaInsetsContext: createContext(null),
  useSafeAreaInsets: () => insets,
  useSafeAreaFrame: () => phone,
}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('../../modules/offline-band-guard/index.ts', () => ({ OfflineBandGuardView: null }));
vi.mock('react-native-svg', () => ({}));
vi.mock('../api.ts', () => ({}));
vi.mock('../termsInForce.ts', () => ({ useTermsInForce: () => null }));
vi.mock('../appPush.ts', () => ({ usePushTaps: () => {} }));
vi.mock('../heldScreenOpens.ts', () => ({ useHeldScreen: () => {} }));
vi.mock('../invitations.ts', () => ({
  useWaitingInvitations: () => ({ invitations: [], outcomes: {} }),
}));
vi.mock('../joinOffers.ts', () => ({ useDomainOffer: () => ({}) }));
vi.mock('../signedIn.ts', () => ({
  useSignedIn: () => ({ account: null, organisation: null, organisations: [] }),
  onMovedOn: () => {},
}));
vi.mock('../twoFactorStanding.ts', () => ({ useTwoFactorStanding: () => null }));
vi.mock('../kit/serverNow.ts', () => ({ useServerNow: () => new Date(0) }));
vi.mock('../sidebarEvents.ts', () => ({}));
vi.mock('./assistant/AssistantFrame.tsx', () => ({}));
vi.mock('./assistant/RunningOrderCard.tsx', () => ({ AssistantBar: () => null }));
vi.mock('./SearchButton.tsx', () => ({}));
vi.mock('./CreateWalkWindow.tsx', () => ({}));
vi.mock('./Sheet.tsx', () => ({ Sheet: () => null, SheetScrollView: () => null }));
vi.mock('./Notice.tsx', () => ({}));
vi.mock('./TodayCover.tsx', () => ({
  TABS: [],
  TabBar: () => null,
  TabBarFade: () => null,
  tabBarFoot: () => 0,
  phoneTabBarClearance: () => 0,
}));
vi.mock('./OrgPill.tsx', () => ({}));
vi.mock('./TodaySidebar.tsx', () => ({}));
vi.mock('./ManagedBanner.tsx', () => ({}));
vi.mock('./OrgDropDown.tsx', () => ({}));
vi.mock('./OutsideRows.tsx', () => ({}));
vi.mock('./UnofferedFocus.tsx', () => ({}));
vi.mock('./Screen.tsx', () => ({
  BodyTop: createContext(0),
  SETTLED_MS: 0,
  useFocusOnAnswer: () => ({}),
  useWindowOrigin: () => 0,
}));
vi.mock('./TopPrimary.tsx', () => ({}));
vi.mock('./ListTop.tsx', () => ({}));
vi.mock('./HeaderRow.tsx', () => ({}));
vi.mock('./AccessPaused.tsx', () => ({}));
vi.mock('./TwoFactorOverdue.tsx', () => ({}));
vi.mock('./FrameOverlay.tsx', () => ({
  FrameOverlay: createContext(null),
  FrameFloat: createContext(null),
  FrameOverlayHost: () => null,
  useFrameOverlayShown: () => false,
  useNewFrameOverlay: () => null,
}));
vi.mock('./useEdgeSwipeBack.ts', () => ({ EdgeSwipeStrip: createContext(null) }));
vi.mock('./useSystemBack.ts', () => ({ useSystemBack: () => {} }));
vi.mock('./OfflineBand.tsx', () => ({
  useOfflineBand: () => ({ band: null, drawn: false }),
}));
vi.mock('./listFrame.ts', () => ({
  LIST_EDGES: { phone: { paddingHorizontal: 0 } },
  useSideFrame: () => ({}),
}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Initials.tsx', () => ({ Initials: () => null }));
vi.mock('./ReadOut.tsx', () => ({
  ReadsAloud: createContext(true),
  useReadOut: () => {},
  useTurningWords: () => null,
}));
vi.mock('./SummaryRows.tsx', () => ({
  TurningMark: () => null,
  RowList: () => null,
  Row: () => null,
}));
vi.mock('./Title.tsx', () => ({
  Title: () => null,
  PageTitleDrawn: createContext(null),
  useTitleCap: (_key: string, size: number) => ({ drawn: false, cap: titleSize(size, 2) }),
  MeasuredWords: ({
    words,
    onWidth,
  }: {
    words: readonly string[];
    onWidth: (word: string, width: number) => void;
  }) =>
    layoutElement('div', {
      testID: `measure.${words[0]}`,
      children: null,
      onLayout: (event) => onWidth(words[0]!, event.nativeEvent.layout.width),
    }),
}));
vi.mock('./Text.tsx', async () => {
  const { createContext } = await import('react');
  return {
    Text: ({ children, size }: { children: ReactNode; size: number }) =>
      createElement('span', { 'data-text-size': size }, children),
    TitleCap: createContext<number | null>(null),
  };
});
vi.mock('./BellButton.tsx', () => ({
  BellInPane: createContext(false),
  BellButton: ({ withAssistant }: { withAssistant: boolean }) =>
    createElement(
      'button',
      { 'data-testid': 'frame.bell', onClick: openBell },
      withAssistant ? 'Assistant and bell' : 'Bell',
    ),
}));
vi.mock('./assistant/AssistantParts.tsx', () => ({
  AssistantUnavailableLine: () => null,
  AssistantButton: ({ measure }: { measure?: boolean }) =>
    measure
      ? createElement('span', { 'data-testid': 'measure.Assistant' }, 'Assistant')
      : createElement(
          'button',
          { 'data-testid': 'assistant.open', onClick: openAssistant },
          'Assistant',
        ),
}));
vi.mock('./assistant/EventAssistant.tsx', () => ({
  useEventAssistant: () => ({ off: false }),
}));

function layOut(element: HTMLElement, width: number) {
  element.getBoundingClientRect = () => ({ width }) as DOMRect;
}

function measure(element: HTMLElement, width: number) {
  layOut(element, width);
  const onLayout = layout.get(element);
  if (onLayout == null) throw new Error('Expected a measured header element');
  act(() => onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } } }));
}

function measureShortWord(back: HTMLElement, word: string, width: number) {
  const preceding = back.previousElementSibling;
  if (preceding instanceof HTMLElement && preceding.dataset.testid === `measure.${word}`)
    measure(preceding, width);
}

function measureAssistant(container: HTMLElement, width: number) {
  const natural = container.querySelector('[data-testid="measure.Assistant"]')?.parentElement;
  if (natural == null) throw new Error('Expected the natural Assistant measurement');
  measure(natural, width);
}

it.each([
  { room: 335, nameWidth: 170, under: false, backLabel: 'Back' },
  { room: 290, nameWidth: 170, under: true, backLabel: 'Upcoming events' },
  { room: 290, nameWidth: 235, under: true, backLabel: 'Back' },
])(
  'keeps the controls operable at $room pt with $backLabel',
  ({ room, nameWidth, under, backLabel }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    openBell.mockClear();
    openAssistant.mockClear();
    const goBack = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    const button = (id: string) => {
      const node = container.querySelector<HTMLButtonElement>(`button[data-testid="${id}"]`);
      if (node == null) throw new Error(`Expected header button ${id}`);
      return node;
    };

    try {
      act(() =>
        root.render(
          createElement(EventHeaderRow, {
            back: {
              label: 'Upcoming events',
              orBack: { place: 'Upcoming events', plain: 'Back' },
              onPress: goBack,
            },
            cap: null,
            beside: undefined,
          }),
        ),
      );

      const measurement = button('frame.back.measure');
      expect(measurement.textContent).toBe('Back');
      measure(measurement.parentElement!.parentElement!.parentElement!, room);
      measure(measurement.parentElement!, 92);
      const nameMeasurement = () =>
        container.querySelector<HTMLElement>('[data-testid="measure.Upcoming events"]')!;
      measure(nameMeasurement(), nameWidth);
      measure(button('frame.back'), room - 220);
      expect(button('frame.back').textContent).toBe('Back');

      measureAssistant(container, 160);
      if (under) {
        measure(nameMeasurement(), nameWidth);
        const sizing = pillBack(backScale(2, null));
        const slot = room - tokens.sizeHit - tokens.spaceSm;
        measure(button('frame.back'), Math.min(slot, pillWidth(sizing, nameWidth, sizing.full)));
      }

      const assistantRow = container.querySelector('[data-testid="event.assistant.under"]');
      const currentMeasurement = button('frame.back.measure');
      const header = currentMeasurement.parentElement!.parentElement!.parentElement!;
      const back = button('frame.back');
      expect([currentMeasurement.tabIndex, back.tabIndex]).toEqual([-1, 0]);
      const bell = button('frame.bell');
      const assistant = button('assistant.open');
      measureShortWord(back, 'Back', 200);
      const backRoom = under ? room - tokens.sizeHit - tokens.spaceSm : room - 220;
      if (backLabel === 'Back') measure(back, backRoom);
      expect(back.textContent).toBe(backLabel);
      expect(back.getAttribute('aria-label')).toBe('Back to Upcoming events');
      expect(back.querySelector('span')?.getAttribute('data-text-size')).toBe(
        String(pillBack(backScale(2, null)).full),
      );
      expect(bell.textContent).toBe('Bell');
      const controls = Array.from(header.querySelectorAll('button')).filter(
        (control) => control !== currentMeasurement,
      );
      expect(controls).toEqual(under ? [back, bell] : [back, assistant, bell]);
      if (under) {
        expect(header.nextElementSibling).toBe(assistantRow);
        expect(assistantRow?.contains(assistant)).toBe(true);
      } else {
        expect(assistantRow).toBeNull();
      }

      back.click();
      bell.click();
      assistant.click();
      expect(goBack).toHaveBeenCalledOnce();
      expect(openBell).toHaveBeenCalledOnce();
      expect(openAssistant).toHaveBeenCalledOnce();
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it.each([
  { destination: 'Overview', short: 'Back', refresh: 'Refreshing…' },
  { destination: 'Aperçu', short: 'Retour', refresh: 'Actualisation…' },
])('keeps $short at full size while Seating refreshes', ({ destination, short, refresh }) => {
  shortBackLabel = short;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const goBack = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  const render = (beside: ReactNode) =>
    act(() =>
      root.render(
        createElement(EventHeaderRow, {
          back: { label: destination, onPress: goBack },
          cap: 43,
          beside,
        }),
      ),
    );

  try {
    render(null);

    const backMeasurement = () =>
      container.querySelector<HTMLElement>('[data-testid="frame.back.measure"]')!;
    const measured = backMeasurement();
    measure(measured.parentElement!.parentElement!.parentElement!, 335);
    measure(measured.parentElement!, 92);
    measureAssistant(container, 230);

    const header = backMeasurement().parentElement!.parentElement!.parentElement!;
    const backButton = () =>
      container.querySelector<HTMLButtonElement>('[data-testid="frame.back"]')!;
    measure(container.querySelector<HTMLElement>(`[data-testid="measure.${destination}"]`)!, 200);
    measure(backButton(), 220);
    const back = backButton();
    const bell = container.querySelector('[data-testid="frame.bell"]');
    expect(back.parentElement).toBe(header);
    expect(bell?.parentElement).toBe(header);
    expect(header.nextElementSibling?.getAttribute('data-testid')).toBe('event.assistant.under');

    const sizing = pillBack(backScale(2, 43));
    const expectFullSizeBack = (room: number) => {
      measureShortWord(back, short, 200);
      measure(back, room);
      expect(back.textContent).toBe(short);
      expect(back.querySelector('span')?.getAttribute('data-text-size')).toBe(String(sizing.full));
    };
    expectFullSizeBack(220);

    render(createElement('span', { 'data-testid': 'events.page.refreshing' }, refresh));
    const status = header.querySelector('[data-testid="events.page.refreshing"]');
    expect(backButton()).toBe(back);
    expect(back.parentElement).toBe(header);
    expect(back.nextElementSibling?.contains(status)).toBe(true);
    expectFullSizeBack(190);

    render(null);
    expect(header.querySelector('[data-testid="events.page.refreshing"]')).toBeNull();
    expect(backButton()).toBe(back);
    expectFullSizeBack(220);

    back.click();
    expect(goBack).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    shortBackLabel = 'Back';
  }
});

it('restores the full name when Assistant leaves its row while the refresh slot stays mounted', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const beside = { status: null, onPlaced: vi.fn() };
  const back = { label: 'Overview', onPress: vi.fn() };
  const backButton = () => container.querySelector<HTMLElement>('[data-testid="frame.back"]')!;
  const labelSize = () => backButton().querySelector('span')?.getAttribute('data-text-size');

  try {
    act(() => root.render(createElement(EventHeaderRow, { back, beside, cap: null })));
    const naturalBack = container.querySelector<HTMLElement>(
      '[data-testid="frame.back.measure"]',
    )!.parentElement!;
    const sizing = pillBack(backScale(2, null));
    const wordWidth = 170;
    const sharedRoom = 120;
    const fullWidth = pillWidth(sizing, wordWidth, sizing.full);
    const nameMeasurement = () =>
      container.querySelector<HTMLElement>('[data-testid="measure.Overview"]')!;

    measure(naturalBack.parentElement!.parentElement!, 335);
    measure(naturalBack, 92);
    measure(nameMeasurement(), wordWidth);
    measure(backButton(), sharedRoom);
    measureShortWord(backButton(), 'Back', 200);
    measure(backButton(), sharedRoom);
    expect(backButton().textContent).toBe('Back');
    expect(labelSize()).toBe(String(sizing.full));

    measureAssistant(container, 230);
    expect(container.querySelector('[data-testid="event.assistant.under"]')).not.toBeNull();
    measure(nameMeasurement(), wordWidth);
    measure(backButton(), fullWidth);
    expect(backButton().textContent).toBe('Overview');
    act(() =>
      root.render(
        createElement(EventHeaderRow, {
          back,
          beside: { ...beside, status: createElement('span', null, 'Refreshing…') },
          cap: null,
        }),
      ),
    );
    expect(labelSize()).toBe(String(sizing.full));
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each(['guests', 'seating'] as const)(
  'keeps Back at full size when moving from Overview to %s',
  (area) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const onPress = vi.fn();
    const event = { onArea: vi.fn(), card: { event: null, now: new Date(0) } };
    const render = (place: InsideEvent['area']) => {
      const frame: ComponentProps<typeof AppFrame> = {
        current: 'events',
        title: place,
        inEvent: { ...event, area: place },
        back: { label: 'Overview', onPress },
        untitled: true,
        children: null,
      };
      act(() => root.render(createElement(AppFrame, frame)));
    };
    const backButton = () => container.querySelector<HTMLElement>('[data-testid="frame.back"]')!;
    const nameMeasurement = () =>
      container.querySelector<HTMLElement>('[data-testid="measure.Overview"]')!;
    const labelSize = (back: HTMLElement) =>
      back.querySelector('span')?.getAttribute('data-text-size');

    try {
      render('overview');
      const overviewMeasure = container.querySelector<HTMLElement>(
        '[data-testid="frame.back.measure"]',
      )!;
      measure(overviewMeasure.parentElement!.parentElement!.parentElement!, 335);
      measure(overviewMeasure.parentElement!, 92);
      measureAssistant(container, 230);
      expect(container.querySelector('[data-testid="event.assistant.under"]')).not.toBeNull();
      const overviewBack = backButton();
      const sizing = pillBack(backScale(2, null));
      const overviewWordWidth = 200;
      const overviewRoom = 225;
      measure(nameMeasurement(), overviewWordWidth);
      measure(overviewBack, overviewRoom);
      measureShortWord(overviewBack, 'Back', 200);
      measure(overviewBack, overviewRoom);
      expect(backButton().textContent).toBe('Back');
      expect(labelSize(backButton())).toBe(String(sizing.full));

      render(area);
      const areaBack = backButton();
      expect(labelSize(areaBack)).toBe(String(sizing.full));
      expect(areaBack).not.toBe(overviewBack);
      expect(container.querySelector('[data-testid="event.assistant.under"]')).toBeNull();

      const areaWordWidth = 150;
      const areaRoom = 120;
      measure(nameMeasurement(), areaWordWidth);
      measure(areaBack, areaRoom);
      measureShortWord(areaBack, 'Back', 200);
      measure(areaBack, areaRoom);
      expect(backButton().textContent).toBe('Back');
      expect(labelSize(backButton())).toBe(String(sizing.full));
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

describe('turning back to portrait', () => {
  const back = { label: 'Events', onPress: vi.fn() };
  let container: HTMLElement;
  let root: Root;

  const under = () => container.querySelector('[data-testid="event.assistant.under"]') != null;
  const row = () =>
    container.querySelector<HTMLElement>('[data-testid="frame.back.measure"]')!.parentElement!
      .parentElement!.parentElement!;
  const render = () =>
    act(() => root.render(createElement(EventHeaderRow, { back, cap: null, beside: undefined })));

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    root = createRoot(container);
    insets = { ...noInsets, left: 50, right: 48 };
    render();
    measure(row(), 780);
    measure(
      container.querySelector<HTMLElement>('[data-testid="frame.back.measure"]')!.parentElement!,
      91,
    );
    measureAssistant(container, 137);
    expect(under()).toBe(false);
  });

  afterEach(() => {
    act(() => root.unmount());
    insets = noInsets;
    vi.unstubAllGlobals();
  });

  it.each([
    { reference: 'one row', room: 379, wraps: false },
    { reference: 'two rows', room: 281, wraps: true },
  ])('takes the $reference of a direct open before any onLayout', ({ room, wraps }) => {
    layOut(row(), room);
    insets = noInsets;
    render();

    expect(under()).toBe(wraps);
  });

  it('ignores the width a late onLayout carries from the middle of the turn', () => {
    layOut(row(), 379);
    insets = noInsets;
    render();
    act(() =>
      layout.get(row())!({ nativeEvent: { layout: { x: 0, y: 0, width: 281, height: 44 } } }),
    );

    expect(under()).toBe(false);
  });

  it('comes back to one row in the commit that takes the side margins away', () => {
    measure(row(), 281);
    expect(under()).toBe(true);

    layOut(row(), 379);
    insets = noInsets;
    render();
    expect(under()).toBe(false);
  });
});
