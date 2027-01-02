// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import type { Shown } from './EventsModel.ts';
import { InsideEvent } from '../doorCode/Inside.tsx';
import { EventFrame, backToEventsIn } from './EventFrame.tsx';
import { WindowWide } from './WindowWide.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  style?: unknown;
  contentContainerStyle?: unknown;
  collapsable?: boolean;
}

const device = vi.hoisted(() => ({
  layout: 'phone',
  insets: { left: 0, right: 0 },
  back: () => undefined as void,
  dismissTo: vi.fn(),
}));

vi.mock('react-native', () => {
  const flat = (style: unknown): Record<string, number> =>
    Object.assign({}, ...[style].flat(9).filter(Boolean)) as Record<string, number>;
  const Box = ({ children, testID, style, contentContainerStyle, collapsable }: Drawn) => {
    const {
      paddingHorizontal: both = 0,
      paddingLeft = both,
      paddingRight = both,
      marginLeft = 0,
      marginRight = 0,
    } = {
      ...flat(style),
      ...flat(contentContainerStyle),
    };

    return (
      <div
        data-testid={testID}
        data-left={paddingLeft + marginLeft}
        data-right={paddingRight + marginRight}
        data-scrolls={contentContainerStyle != null}
        data-own-view={collapsable === false}
      >
        {children}
      </div>
    );
  };

  return {
    PixelRatio: { get: () => 1 },
    Platform: { OS: 'android', select: () => undefined },
    Pressable: ({ testID }: Drawn) => <i data-testid={testID} />,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
    View: Box,
    useWindowDimensions: () => ({ width: 914, height: 411, fontScale: 1 }),
  };
});
vi.mock('expo-router', () => ({ router: { dismissTo: device.dismissTo } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, ...device.insets }),
}));
vi.mock('react-i18next', () => ({
  I18nextProvider: ({ children }: Drawn) => children,
  useTranslation: () => ({ t: (key: string) => key, i18n: { cloneInstance: () => ({}) } }),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: () => undefined }),
}));
vi.mock('../../layout/useLayout.ts', () => ({
  useAccessibilitySizes: () => false,
  useLayout: () => ({ kind: device.layout === 'phone' ? 'phone' : 'tabletPortrait' }),
  useNameLines: () => 1,
}));
vi.mock('../../components/Text.tsx', async () => ({
  Text: () => null,
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/Title.tsx', async () => ({
  MeasuredWords: () => null,
  PageTitleDrawn: (await import('react')).createContext(undefined),
  Title: () => null,
  useTitleCap: () => ({ cap: 43, drawn: false, onDrawn: undefined }),
}));
vi.mock('../../components/TodayCover.tsx', () => ({
  PHONE_TAB_BAR: 60,
  SETTINGS_ID: {},
  TabBar: () => null,
  TabBarFade: () => null,
}));
vi.mock('../../components/Summary.tsx', () => {
  const Nothing = () => null;

  return {
    CardSays: Nothing,
    Line: Nothing,
    OnCard: Nothing,
    PageToast: Nothing,
    Row: Nothing,
    RowList: Nothing,
    SectionHead: Nothing,
    SummaryCard: Nothing,
    TextAction: Nothing,
  };
});
vi.mock('../../components/SettingsParts.tsx', () => ({
  Back: () => <i data-testid="page.back" />,
  NameOrBack: ({ testID }: Drawn) => <i data-testid={testID} />,
}));
vi.mock('../../components/AssistantRows.tsx', () => ({ widthOf: () => undefined }));
vi.mock('../../components/Buttons.tsx', () => ({}));
vi.mock('../../components/PhoneAreaTitle.tsx', () => ({}));
vi.mock('../../components/TodaySidebar.tsx', () => ({}));
vi.mock('../../components/AccountCard.tsx', () => ({ LineIcon: () => null }));
vi.mock('../../components/Brand.tsx', () => ({ Brand: () => null }));
vi.mock('../../components/Cover.tsx', () => ({ CARD_PIECES: [], Confetti: () => null }));
vi.mock('../../components/EventMesh.tsx', () => ({ EventMesh: () => null, eventColour: () => '' }));
vi.mock('../../components/EventThumb.tsx', () => ({ EventThumb: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Initials.tsx', () => ({ Initials: () => null }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/Sheet.tsx', () => ({ Sheet: () => null }));
vi.mock('../../components/Timeline.tsx', () => ({
  MilestoneRow: () => null,
  OwnerKey: () => null,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeysUp: () => false,
  useKeyboardTopAhead: () => null,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => false }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../assistant/AssistantParts.tsx', () => ({}));
vi.mock('../assistant/AssistantFrame.tsx', () => ({}));
vi.mock('../assistant/AssistantState.tsx', () => ({ useAssistant: () => null }));
vi.mock('../assistant/RunningOrder.tsx', () => ({}));
vi.mock('../assistant/SeatProposal.tsx', () => ({ useSeatAssist: () => null }));
vi.mock('../deleteAccount/DeleteFlow.tsx', () => ({
  DeleteFlow: () => null,
  DeleteWay: () => null,
}));
vi.mock('../deleteAccount/useDeletion.ts', () => ({ useDeletion: () => ({}) }));
vi.mock('../demoShell.ts', () => ({ demoShell: () => ({}) }));
vi.mock('../overviewStages/RootBack.tsx', () => ({
  RootBack: ({ onBack }: { onBack: () => void }) => {
    device.back = onBack;

    return null;
  },
}));
vi.mock('../people/PeopleRole.tsx', () => ({ Face: () => null }));
vi.mock('../settings/Frame.tsx', () => ({
  Bell: () => <i data-testid="bell" />,
}));
vi.mock('../station/TonightRows.tsx', () => ({}));
vi.mock('./ActionToast.tsx', () => ({}));
vi.mock('./PanePin.tsx', () => ({ usePinStore: () => ({}), useHoldsRow: () => false }));

const host = document.createElement('div');
let root: Root;

/** How far in from each side of the window what is named stands. */
function sidesOf(name: string) {
  const drawn = host.querySelector<HTMLElement>(`[data-testid="${name}"]`);
  if (drawn == null) throw new Error(`${name} is not drawn.`);

  return sidesFrom(drawn);
}

/** The scroll view around what is named, which clips whatever passes its own edges. */
function scrollSidesOf(name: string) {
  const scroll = host
    .querySelector(`[data-testid="${name}"]`)
    ?.closest<HTMLElement>('[data-scrolls="true"]');
  if (scroll == null) throw new Error(`${name} is not in a scroll view.`);

  return sidesFrom(scroll.parentElement);
}

function sidesFrom(from: HTMLElement | null) {
  const sides = { left: 0, right: 0 };
  let node = from;
  for (; node != null && node !== host; node = node.parentElement) {
    sides.left += Number(node.dataset.left ?? 0);
    sides.right += Number(node.dataset.right ?? 0);
  }

  return sides;
}

function drawFrame(
  layout: string,
  insets: { left: number; right: number },
  {
    fill = false,
    children = (<i data-testid="body" />) as ReactNode,
    phoneBack = undefined as ComponentProps<typeof EventFrame>['phoneBack'],
    overlay = undefined as ReactNode,
  } = {},
) {
  Object.assign(device, { layout, insets });
  act(() =>
    root.render(
      <EventFrame
        event={{ id: 'evt' } as Shown}
        now={new Date(0)}
        area="overview"
        onArea={() => undefined}
        more={false}
        onMore={() => undefined}
        fill={fill}
        phoneBack={phoneBack}
        overlay={overlay}
      >
        {children}
      </EventFrame>,
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const SIDE = tokens.spaceXxl;

it.each([
  ['upright', { left: 0, right: 0 }],
  ['with the camera on its left', { left: 48, right: 0 }],
  ['with the camera on its right', { left: 0, right: 48 }],
])('starts a phone’s event page and its top past the camera, %s (sc-217675)', (_, insets) => {
  drawFrame('phone', insets);
  const sides = { left: SIDE + insets.left, right: SIDE + insets.right };

  expect(sidesOf('body')).toEqual(sides);
  expect(sidesOf('bell')).toEqual(sides);
});

const LEFT = { left: 48, right: 0 };
const EDGES = { left: 0, right: 0 };

it('draws a band in the scrolled page, as Guests does, to the window’s edges (sc-217675)', () => {
  drawFrame('phone', LEFT, {
    children: (
      <WindowWide side={SIDE}>
        <i data-testid="band" />
      </WindowWide>
    ),
  });

  expect(sidesOf('band')).toEqual(EDGES);
  expect(scrollSidesOf('band')).toEqual(EDGES);
});

it('draws a band over a page that fills the frame, as Messages does, to the window’s edges (sc-217675)', () => {
  drawFrame('phone', LEFT, {
    fill: true,
    children: (
      <>
        <WindowWide side={0}>
          <i data-testid="band" />
        </WindowWide>
        <i data-testid="body" />
      </>
    ),
  });

  expect(sidesOf('band')).toEqual(EDGES);
  expect(sidesOf('body')).toEqual(LEFT);
});

it('takes a band out by the page’s side alone on a tablet (sc-217675)', () => {
  drawFrame('portrait', LEFT, {
    children: (
      <WindowWide side={tokens.space5xl}>
        <i data-testid="band" />
      </WindowWide>
    ),
  });

  expect(sidesOf('band')).toEqual(EDGES);
});

it.each([
  ['overview', 'inside.behind.back'],
  ['people', 'page.back'],
] as const)(
  'starts the %s of someone with no organisation past the camera, and their band at the window’s edges (sc-217675)',
  (at, back) => {
    Object.assign(device, { layout: 'phone', insets: LEFT });
    act(() =>
      root.render(
        <InsideEvent
          at={at}
          role="Can view"
          who="João"
          locale="en-GB"
          band={<i data-testid="band" />}
          behind={{ name: 'Events', plain: 'Events', onPress: () => undefined }}
          onAt={() => undefined}
          onSignOut={() => undefined}
          onAccount={() => undefined}
        />,
      ),
    );

    expect(sidesOf(back)).toEqual({ left: SIDE + LEFT.left, right: SIDE });
    expect(sidesOf('band')).toEqual(EDGES);
  },
);

it.each(['phone', 'portrait'])(
  'goes back to the event by the platform’s Back from a page inside it, on a %s (sc-190507)',
  (layout) => {
    const toEvent = vi.fn();
    drawFrame(layout, EDGES, {
      phoneBack: { label: 'Back to event', onPress: toEvent, plain: true },
    });
    device.back();

    expect(toEvent).toHaveBeenCalledOnce();
  },
);

it('keeps the page and its tab bar in a native view of their own, under a page drawn over them (sc-224596)', () => {
  drawFrame('phone', { left: 24, right: 24 }, { fill: true, overlay: <i data-testid="pushed" /> });
  const under = host.querySelector('[data-own-view="true"]');

  expect(under?.querySelector('[data-testid="body"]')).not.toBeNull();
  expect(under?.querySelector('[data-testid="bell"]')).not.toBeNull();
  expect(under?.querySelector('[data-testid="tab-overview"]')).not.toBeNull();
  expect(under?.querySelector('[data-testid="pushed"]')).toBeNull();
  expect(under?.nextElementSibling?.getAttribute('data-testid')).toBe('pushed');
});

it.each([
  ['fr', '/demo/events?words=fr'],
  ['en', '/demo/events'],
] as const)('opens Events in %s where no list is under the event (sc-190507)', (language, href) => {
  device.dismissTo.mockReset();
  backToEventsIn(language);

  expect(device.dismissTo).toHaveBeenCalledExactlyOnceWith(href);
});
