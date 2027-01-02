// @vitest-environment jsdom
import { type ReactNode, type Ref, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { GuestsTab } from './WriteGuestsTab.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import type { Person } from './writeRules.ts';

const shell = vi.hoisted(() => ({ layout: 'phone', scale: 1 }));

const { Drawn, List } = vi.hoisted(() => ({
  Drawn: ({
    children,
    ref,
    accessibilityLabel,
  }: {
    children?: ReactNode;
    ref?: Ref<HTMLDivElement>;
    accessibilityLabel?: string;
  }) => (
    <div ref={ref} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
  List: ({
    data,
    keyExtractor,
    renderItem,
    ListHeaderComponent,
  }: {
    data: readonly unknown[];
    keyExtractor: (item: unknown) => string;
    renderItem: (row: { item: unknown; index: number }) => ReactNode;
    ListHeaderComponent?: ReactNode;
  }) => (
    <div>
      {ListHeaderComponent}
      {data.map((item, index) => (
        <div key={keyExtractor(item)}>{renderItem({ item, index })}</div>
      ))}
    </div>
  ),
}));

vi.mock('react-native', () => ({
  Animated: {
    Value: class {
      setValue() {}
      addListener() {
        return '';
      }
      removeListener() {}
      interpolate() {
        return 0;
      }
    },
    FlatList: List,
    View: Drawn,
    event: () => () => undefined,
  },
  Dimensions: { get: () => ({ width: 834, height: 1194, fontScale: shell.scale }) },
  FlatList: List,
  Platform: { OS: 'ios', select: (of: { ios?: unknown }) => of.ios },
  Pressable: Drawn,
  RefreshControl: () => null,
  ScrollView: Drawn,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
  View: Drawn,
  useWindowDimensions: () => ({ width: 834, height: 1194, fontScale: shell.scale }),
}));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  G: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/Field.tsx', () => ({ TextField: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Refreshing.tsx', () => ({ Refreshing: () => null }));
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  AnchoredMenu: () => null,
  anchorUnder: () => null,
  useAnchorFollowsTurn: () => undefined,
}));
vi.mock('../../components/SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  Text: Drawn,
  TitleCap: (await import('react')).createContext(null),
}));
vi.mock('../../components/Title.tsx', () => ({ CappedWholeWords: Drawn }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeyboardTopAhead: () => null,
  useKeysUp: () => false,
  useWindowKeysCover: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => shell.layout }));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('./WriteFrame.tsx', () => ({ useFoot: () => 0 }));

const WEDDING = TOLD.planning.event;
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

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it.each([
  ['a phone', 'phone', 1, 'en', 'Guests'],
  ['a phone', 'phone', 1, 'es', 'Invitados'],
  ['an iPad on its side', 'landscape', 1, 'fr', 'Invités'],
  ['an iPad upright', 'portrait', 1, 'pt', 'Convidados'],
  ['an iPad at the largest text', 'portrait', 3.1, 'es', 'Invitados'],
] as const)(
  'draws the guest list’s own rows on %s (%s, text ×%d) in %s, and names the event where no sidebar does',
  (_on, layout, scale, language, title) => {
    Object.assign(shell, { layout, scale });
    act(() =>
      root.render(
        <SpeechProvider language={language}>
          <GuestsTab
            event={WEDDING}
            people={[RUTH]}
            stage="planning"
            titleRef={{ current: null }}
            onElse={() => undefined}
          />
        </SpeechProvider>,
      ),
    );

    expect(host.textContent).toContain(title);
    expect(host.textContent).toContain('Ruth Example');
    expect(host.textContent?.includes(eventNamed(WEDDING, language))).toBe(layout !== 'landscape');
  },
);
