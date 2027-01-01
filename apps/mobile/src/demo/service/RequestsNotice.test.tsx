// @vitest-environment jsdom
import { type ReactNode, type Ref, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { RequestsRoute } from './RequestsScreen.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  ref?: Ref<HTMLDivElement>;
}
interface Pressed {
  label: string;
  onPress: () => void;
  testID?: string;
}

const page = vi.hoisted(() => ({
  kind: 'phone',
  state: '',
  did: [] as string[],
}));

vi.mock('expo-router', () => ({ useLocalSearchParams: () => ({ state: page.state }) }));
vi.mock('react-native', () => {
  const Box = ({ children, testID, ref }: Drawn) => (
    <div ref={ref} data-testid={testID}>
      {children}
    </div>
  );

  return {
    Platform: { OS: 'android' },
    Pressable: Box,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    View: Box,
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../../components/Buttons.tsx', () => {
  const Button = ({ label, onPress, testID }: Pressed) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  );

  return { PrimaryButton: Button, SecondaryButton: Button };
});
vi.mock('../../components/Field.tsx', () => ({ Field: () => null, TextField: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  moveOnto: (words: string, move: () => void) => {
    page.did.push(`reads ${words}`);
    move();
  },
  useReadOut: (words: string | null) => {
    if (words != null) page.did.push(`says ${words}`);
  },
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  focusScreenReaderWithFallback: (view: HTMLElement | null) => {
    page.did.push(`focus on ${view?.dataset.testid}`);

    return Promise.resolve();
  },
  moveScreenReaderFocus: (view: HTMLElement | null) => {
    if (view != null) page.did.push('focus elsewhere');
  },
}));
vi.mock('../../components/Sheet.tsx', () => ({ Sheet: () => null, SheetScrollView: () => null }));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: Drawn) => <span>{children}</span>,
}));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: page.kind }) }));
vi.mock('../../steps/Lines.tsx', () => ({ DemoOnly: ({ children }: Drawn) => children }));
vi.mock('../DemoScreen.tsx', () => ({ goBack: vi.fn() }));
vi.mock('../nextTray/TrayInHand.tsx', () => ({ Kicker: () => null }));
vi.mock('../queue/QueueParts.tsx', () => ({ FlagLine: () => null, Glyph: () => null }));
vi.mock('./HowItsGoingParts.tsx', () => ({
  Chip: () => null,
  PATHS: {},
  Strip: () => null,
  TabBar: () => null,
  shared: {},
}));
vi.mock('./RequestsForm.tsx', () => ({ AddRequest: () => null }));

const box = document.createElement('div');
let root: Root;

function press(name: string) {
  act(() => box.querySelector<HTMLElement>(`[data-testid="${name}"]`)!.click());
}
function open(state: string, kind: string) {
  Object.assign(page, { state, kind });
  act(() => root.render(<RequestsRoute />));
  page.did.length = 0;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ['phone', 'takeClosedOlder', 'take', 'Not taken. Grace Udo closed this request at 20:23.'],
  ['phone', 'closedFirstOlder', 'done', 'Not closed. Grace Udo closed this request at 20:23.'],
  [
    'tabletPortrait',
    'takeClosedOlder',
    'take',
    'Not taken. Grace Udo closed this request at 20:23.',
  ],
  [
    'tabletLandscape',
    'closedFirstOlder',
    'done',
    'Not closed. Grace Udo closed this request at 20:23.',
  ],
])(
  'lands once on the new notice, not the older one, counts both its lines and says nothing beside it (%s, %s; sc-219938)',
  (kind, state, action, words) => {
    open(state, kind);
    press(`requests.${action}.blind`);
    act(() => vi.runAllTimers());
    expect(page.did).toEqual([
      `reads ${words} Could the blind behind them come down a little?`,
      'focus on requests.first.blind',
    ]);
    press('requests.demo.quickFails');
    act(() => vi.runAllTimers());
    expect(page.did).toHaveLength(2);
  },
);

it('still announces a request that closes as pressed, with the focus on the heading', () => {
  open('yours', 'phone');
  press('requests.done.chair');
  act(() => vi.runAllTimers());
  expect(page.did).toEqual(['says Done at table 9. A high chair for seat 6.', 'focus elsewhere']);
});
