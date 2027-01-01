// @vitest-environment jsdom
import { type ReactNode, type Ref, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HowItsGoingRoute } from './HowItsGoingScreen.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  ref?: Ref<HTMLDivElement>;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  onPress?: () => void;
}
interface Pressed {
  label: string;
  onPress: () => void;
  testID?: string;
}

const page = vi.hoisted(() => ({ kind: 'phone', state: '', lang: 'en' }));

vi.mock('expo-router', () => ({
  router: { push: vi.fn() },
  useLocalSearchParams: () => ({ state: page.state, lang: page.lang }),
}));
vi.mock('react-native', () => {
  const Box = ({
    children,
    testID,
    ref,
    accessibilityLabel,
    accessibilityState,
    onPress,
  }: Drawn) => (
    <div
      ref={ref}
      data-testid={testID}
      data-selected={accessibilityState?.selected}
      aria-label={accessibilityLabel}
      onClick={onPress}
    >
      {children}
    </div>
  );

  return {
    Platform: { OS: 'android' },
    Pressable: Box,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    View: Box,
    useWindowDimensions: () => ({ width: 412, height: 915, fontScale: 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Defs: () => null,
  Path: () => null,
  Pattern: () => null,
  Rect: () => null,
}));
vi.mock('../../components/Buttons.tsx', () => {
  const Button = ({ label, onPress, testID }: Pressed) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  );

  return { PrimaryButton: Button, QuietButton: Button, SecondaryButton: Button };
});
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/QueueParts.tsx', () => ({
  ControlGap: () => null,
  PlaceNumber: () => null,
  ControlButton: () => null,
  QueueGlyph: () => null,
  TagPill: () => null,
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  ReadOut: ({ children }: Drawn) => children,
  readOut: () => () => undefined,
  useReadOut: () => undefined,
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/ServiceOffline.tsx', () => ({ ServiceOfflineNotice: () => null }));
vi.mock('../../components/Sheet.tsx', () => ({
  Sheet: ({ open, children, testID }: Drawn & { open: boolean }) =>
    open ? <div data-testid={testID}>{children}</div> : null,
}));
vi.mock('../../components/StatusChip.tsx', () => ({
  StatusChip: ({ word }: { word: string }) => <span>{word}</span>,
}));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: Drawn) => <span>{children}</span>,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: page.kind }) }));
vi.mock('../../steps/Lines.tsx', () => ({ DemoOnly: ({ children }: Drawn) => children }));
vi.mock('../DemoScreen.tsx', () => ({ goBack: vi.fn() }));
vi.mock('../undoDock/UndoDock.tsx', () => ({ FitTabBar: () => null, WholeTitle: () => null }));
vi.mock('./RunOutPanel.tsx', () => ({ Refusal: () => null, RunOutPanel: () => null }));

const box = document.createElement('div');
let root: Root;

function find(testID: string): HTMLElement {
  const found = box.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
  if (found == null) throw new Error(`Nothing drawn as ${testID}`);
  return found;
}
const row = (id: string) => find(`service.section.${id}`).textContent;
const press = (testID: string) => act(() => find(testID).click());
function open(state: string, kind: string, lang = 'en') {
  Object.assign(page, { state, kind, lang });
  act(() => root.render(<HowItsGoingRoute />));
}

const COUNTS = /\d+ of \d+|left each/u;
const LAYOUTS = ['phone', 'tabletPortrait', 'tabletLandscape'];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe.each(LAYOUTS)('the app’s section counts on %s (sc-223966)', (kind) => {
  it('draws both counts where guests are due, and none where nobody is', () => {
    open('nobodyDue', kind);
    expect(row('D')).toContain('0 of 8 · 8 left each');
    for (const id of ['A', 'C', 'E']) expect(row(id)).not.toMatch(COUNTS);
    expect(row('A')).toContain('Kunle Ajayi · No tray');
    expect(row('C')).toBe('Section CNobody on it');
  });

  it('keeps 8 of 8 and 0 left each on Mains, and drops them as the room moves to Dessert', () => {
    open('sectionServed', kind);
    expect(row('A')).toContain('8 of 8 · 0 left each');
    press('service.demo.dessert');
    expect(row('A')).not.toMatch(COUNTS);
  });

  it('opens the Queue of a section with no tables from its row', () => {
    open('nobodyDue', kind);
    expect(box.textContent).not.toContain('No tables in Section E yet');
    press('service.select.E');
    expect(find('queue.titled').textContent).toContain('No tables in Section E yet');
    expect(find('service.select.E').dataset.selected).toBe('true');
  });
});

it('reads a tray under way, and its pause, in the language asked for (sc-223966)', () => {
  open('sectionServed', 'phone', 'fr');
  expect(row('B')).toContain('En route');
  const pause = find('service.pause.B.Funmi Bakare');
  expect(pause.textContent).toBe('Mettre en pause');
  expect(pause.getAttribute('aria-label')).toBe(
    'Mettre en pause le plateau de Funmi Bakare pour Table 9',
  );
  press('service.pause.B.Funmi Bakare');
  expect(row('B')).toContain('En pause');
});
