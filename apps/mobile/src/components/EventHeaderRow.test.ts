// @vitest-environment jsdom
import { act, createContext, createElement, type ComponentProps, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { LayoutChangeEvent } from 'react-native';
import { expect, it, vi } from 'vitest';

import { backScale, backWordSize, pillBack, pillWidth } from '../layout/focusedHeader.ts';
import { titleSize } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { AppFrame, type InsideEvent } from './AppFrame.tsx';
import { EventHeaderRow } from './EventHeaderRow.tsx';

type LayoutHandler = (event: Pick<LayoutChangeEvent, 'nativeEvent'>) => void;

const layout = new WeakMap<HTMLElement, LayoutHandler>();
const openBell = vi.fn();
const openAssistant = vi.fn();
const phone = { width: 375, height: 667 };
const insets = { top: 0, right: 0, bottom: 0, left: 0 };

const layoutElement = (
  tag: string,
  {
    children,
    testID,
    onLayout,
    onPress,
  }: {
    children: ReactNode;
    testID?: string;
    onLayout?: LayoutHandler;
    onPress?: () => void;
  },
) =>
  createElement(
    tag,
    {
      'data-testid': testID,
      onClick: onPress,
      ref: (node: HTMLElement | null) => {
        if (node != null && onLayout != null) layout.set(node, onLayout);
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
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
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
}));
vi.mock('./screenReaderFocus.ts', () => ({}));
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
vi.mock('./Screen.tsx', () => ({
  BodyTop: createContext(0),
  SETTLED_MS: 0,
  useFocusOnAnswer: () => ({}),
  useWindowOrigin: () => 0,
}));
vi.mock('./TopPrimary.tsx', () => ({}));
vi.mock('./ListTop.tsx', () => ({}));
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
vi.mock('./OfflineBand.tsx', () => ({ OfflineBand: () => null }));
vi.mock('./OfflineScrollHold.tsx', () => ({ OfflineBandMeasure: createContext(null) }));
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
  AssistantButton: () =>
    createElement(
      'button',
      { 'data-testid': 'assistant.open', onClick: openAssistant },
      'Assistant',
    ),
}));
vi.mock('./assistant/EventAssistant.tsx', () => ({
  useEventAssistant: () => ({ off: false }),
}));

function measure(element: HTMLElement, width: number) {
  const onLayout = layout.get(element);
  if (onLayout == null) throw new Error('Expected a measured header element');
  act(() => onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } } }));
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
      const header = measurement.parentElement!.parentElement!.parentElement!;
      expect(measurement.textContent).toBe('Back');
      measure(header, room);
      measure(measurement.parentElement!, 92);
      const nameMeasurement = () =>
        container.querySelector<HTMLElement>('[data-testid="measure.Upcoming events"]')!;
      measure(nameMeasurement(), nameWidth);
      measure(button('frame.back'), room - 220);
      expect(button('frame.back').textContent).toBe('Back');

      measure(button('assistant.open').parentElement!, 160);
      if (under) {
        measure(nameMeasurement(), nameWidth);
        const sizing = pillBack(backScale(2, null));
        const slot = room - tokens.sizeHit - tokens.spaceSm;
        measure(button('frame.back'), Math.min(slot, pillWidth(sizing, nameWidth, sizing.full)));
      }

      const assistantRow = container.querySelector('[data-testid="event.assistant.under"]');
      const back = button('frame.back');
      const bell = button('frame.bell');
      const assistant = button('assistant.open');
      expect(back.textContent).toBe(backLabel);
      expect(bell.textContent).toBe('Bell');
      const controls = Array.from(header.querySelectorAll('button')).filter(
        (control) => control !== measurement,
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

it('keeps Back in place while Seating refreshes and remounts its label at a new fitted size', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const goBack = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  const render = (beside: ReactNode) =>
    act(() =>
      root.render(
        createElement(EventHeaderRow, {
          back: { label: 'Overview', onPress: goBack },
          cap: 43,
          beside,
        }),
      ),
    );

  try {
    render(null);

    const measured = container.querySelector<HTMLElement>('[data-testid="frame.back.measure"]')!;
    const header = measured.parentElement!.parentElement!.parentElement!;
    const assistant = container.querySelector<HTMLButtonElement>('[data-testid="assistant.open"]')!;

    measure(header, 335);
    measure(measured.parentElement!, 265);
    measure(assistant.parentElement!, 160);

    const backButton = () =>
      container.querySelector<HTMLButtonElement>('[data-testid="frame.back"]')!;
    const back = backButton();
    const bell = container.querySelector('[data-testid="frame.bell"]');
    expect(back.parentElement).toBe(header);
    expect(bell?.parentElement).toBe(header);
    expect(header.nextElementSibling?.getAttribute('data-testid')).toBe('event.assistant.under');

    const sizing = pillBack(backScale(2, 43));
    const wordWidth = 200;
    const expectFittedBack = (room: number) => {
      measure(back, room);
      const size = backWordSize(sizing, wordWidth, room);
      expect(size).toBeLessThan(sizing.full);
      expect(back.querySelector('span')?.getAttribute('data-text-size')).toBe(String(size));
    };
    measure(back.previousElementSibling as HTMLElement, wordWidth);
    const fullSizeLabel = back.querySelector('span');
    expectFittedBack(220);
    expect(back.querySelector('span')).not.toBe(fullSizeLabel);

    render(createElement('span', { 'data-testid': 'events.page.refreshing' }, 'Refreshing…'));
    const status = header.querySelector('[data-testid="events.page.refreshing"]');
    expect(backButton()).toBe(back);
    expect(back.parentElement).toBe(header);
    expect(back.nextElementSibling?.contains(status)).toBe(true);
    expectFittedBack(190);

    render(null);
    expect(header.querySelector('[data-testid="events.page.refreshing"]')).toBeNull();
    expect(backButton()).toBe(back);
    expectFittedBack(220);

    back.click();
    expect(goBack).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('refits the Overview pill when Assistant leaves its row while the refresh slot stays mounted', () => {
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
    const assistant = container.querySelector<HTMLElement>('[data-testid="assistant.open"]')!;
    const sizing = pillBack(backScale(2, null));
    const wordWidth = 170;
    const sharedRoom = 120;
    const fittedSize = backWordSize(sizing, wordWidth, sharedRoom);
    const fullWidth = pillWidth(sizing, wordWidth, sizing.full);

    measure(naturalBack.parentElement!.parentElement!, 335);
    measure(naturalBack, fullWidth);
    measure(backButton().previousElementSibling as HTMLElement, wordWidth);
    measure(backButton(), sharedRoom);
    expect(fittedSize).toBeLessThan(sizing.full);
    expect(labelSize()).toBe(String(fittedSize));

    measure(assistant.parentElement!, 160);
    expect(container.querySelector('[data-testid="event.assistant.under"]')).not.toBeNull();
    measure(backButton().previousElementSibling as HTMLElement, wordWidth);
    expect(labelSize()).toBe(String(sizing.full));
    measure(backButton(), fullWidth);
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
  'fits Back afresh when moving from Overview to %s',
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
    const labelSize = (back: HTMLElement) =>
      back.querySelector('span')?.getAttribute('data-text-size');

    try {
      render('overview');
      const overviewMeasure = container.querySelector<HTMLElement>(
        '[data-testid="frame.back.measure"]',
      )!;
      measure(overviewMeasure.parentElement!.parentElement!.parentElement!, 335);
      measure(overviewMeasure.parentElement!, 210);
      measure(
        container.querySelector<HTMLElement>('[data-testid="assistant.open"]')!.parentElement!,
        180,
      );
      expect(container.querySelector('[data-testid="event.assistant.under"]')).not.toBeNull();
      const overviewBack = backButton();
      const sizing = pillBack(backScale(2, null));
      const overviewWordWidth = 200;
      const overviewRoom = 225;
      measure(overviewBack.previousElementSibling as HTMLElement, overviewWordWidth);
      measure(overviewBack, overviewRoom);
      const overviewSize = backWordSize(sizing, overviewWordWidth, overviewRoom);
      expect(overviewSize).toBeLessThan(sizing.full);
      expect(labelSize(overviewBack)).toBe(String(overviewSize));

      render(area);
      const areaBack = backButton();
      expect(labelSize(areaBack)).toBe(String(sizing.full));
      expect(areaBack).not.toBe(overviewBack);
      expect(container.querySelector('[data-testid="event.assistant.under"]')).toBeNull();

      const areaWordWidth = 150;
      const areaRoom = 120;
      measure(areaBack.previousElementSibling as HTMLElement, areaWordWidth);
      measure(areaBack, areaRoom);
      const areaSize = backWordSize(sizing, areaWordWidth, areaRoom);
      expect(areaSize).toBeLessThan(overviewSize);
      expect(labelSize(areaBack)).toBe(String(areaSize));
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);
