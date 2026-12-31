// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import type { Shown } from './EventsModel.ts';
import { InsideEvent } from '../doorCode/Inside.tsx';
import { EventFrame } from './EventFrame.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  style?: unknown;
  contentContainerStyle?: unknown;
}

const device = vi.hoisted(() => ({ layout: 'phone', insets: { left: 0, right: 0 } }));

vi.mock('react-native', () => {
  const flat = (style: unknown): Record<string, number> =>
    Object.assign({}, ...[style].flat(9).filter(Boolean)) as Record<string, number>;
  const Box = ({ children, testID, style, contentContainerStyle }: Drawn) => {
    const {
      paddingHorizontal: both = 0,
      paddingLeft,
      paddingRight,
    } = {
      ...flat(style),
      ...flat(contentContainerStyle),
    };

    return (
      <div data-testid={testID} data-left={paddingLeft ?? both} data-right={paddingRight ?? both}>
        {children}
      </div>
    );
  };

  return {
    PixelRatio: { get: () => 1 },
    Platform: { OS: 'android', select: () => undefined },
    Pressable: () => null,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
    View: Box,
    useWindowDimensions: () => ({ width: 914, height: 411, fontScale: 1 }),
  };
});
vi.mock('expo-router', () => ({ router: {} }));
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
vi.mock('../../components/SettingsParts.tsx', () => ({ Back: () => null, NameOrBack: () => null }));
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
  const sides = { left: 0, right: 0 };
  let node = host.querySelector<HTMLElement>(`[data-testid="${name}"]`);
  if (node == null) throw new Error(`${name} is not drawn.`);
  for (; node != null && node !== host; node = node.parentElement) {
    sides.left += Number(node.dataset.left ?? 0);
    sides.right += Number(node.dataset.right ?? 0);
  }

  return sides;
}

function drawFrame(layout: string, insets: { left: number; right: number }) {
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
      >
        <i data-testid="body" />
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

it('starts the page of someone with no organisation past the camera too (sc-217675)', () => {
  Object.assign(device, { layout: 'phone', insets: { left: 48, right: 0 } });
  act(() =>
    root.render(
      <InsideEvent
        at="overview"
        role="Can view"
        who="João"
        locale="en-GB"
        band={<i data-testid="band" />}
        onAt={() => undefined}
        onSignOut={() => undefined}
        onAccount={() => undefined}
      />,
    ),
  );

  expect(sidesOf('band')).toEqual({ left: 48, right: 0 });
});
