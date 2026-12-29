// @vitest-environment jsdom
import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ListPicker } from './ListPicker.tsx';
import { FocusedScreen } from './SummaryOverlays.tsx';
import { useSystemBack } from './useSystemBack.ts';

const { listeners, swipe, presses, Kids, none } = vi.hoisted(() => ({
  listeners: [] as (() => boolean)[],
  swipe: { over: () => {} },
  presses: new Map<string, () => void>(),
  Kids: ({ children }: { children?: ReactNode }) => <>{children}</>,
  none: (...names: string[]) => Object.fromEntries(names.map((name) => [name, () => null])),
}));

vi.mock('react-native', () => ({
  Animated: {
    Value: class {
      interpolate = () => 0;
    },
    View: Kids,
    timing: () => ({ start: () => {}, stop: () => {} }),
  },
  BackHandler: {
    addEventListener: (_: string, listener: () => boolean) => {
      listeners.push(listener);
      return { remove: () => listeners.splice(listeners.indexOf(listener), 1) };
    },
  },
  DeviceEventEmitter: { emit: () => {} },
  Easing: { inOut: () => 0, sin: 0 },
  FlatList: ({
    data,
    renderItem,
  }: {
    data: { code: string }[];
    renderItem: (row: { item: { code: string } }) => ReactNode;
  }) => data.map((item) => <div key={item.code}>{renderItem({ item })}</div>),
  KeyboardAvoidingView: Kids,
  Modal: function Modal({
    visible,
    onShow,
    children,
  }: {
    visible: boolean;
    onShow?: () => void;
    children: ReactNode;
  }) {
    const [up, setUp] = useState(false);
    if (visible !== up) {
      setUp(visible);
      if (visible) queueMicrotask(() => onShow?.());
    }
    return visible ? children : null;
  },
  Platform: { OS: 'android', select: (one: { android?: unknown }) => one.android },
  Pressable: ({
    testID,
    onPress,
    children,
  }: {
    testID?: string;
    onPress?: () => void;
    children?: ReactNode;
  }) => {
    if (testID != null && onPress != null) presses.set(testID, onPress);
    return children;
  },
  ScrollView: Kids,
  StyleSheet: { create: (sheet: unknown) => sheet, flatten: () => ({}), absoluteFill: {} },
  TextInput: () => null,
  View: Kids,
  useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
}));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native-svg', () => ({
  default: () => null,
  ...none('Defs', 'LinearGradient', 'Path', 'Rect', 'Stop'),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: Kids,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../layout/useLayout.ts', () => ({
  useLayout: () => ({ kind: 'phone', width: 400, height: 800 }),
}));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('./AskLayer.tsx', () => none('AskLayer'));
vi.mock('./EscapeAsBack.tsx', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    EscapeAsBack: ({ viewRef, children }: { viewRef?: never; children?: ReactNode }) => {
      useImperativeHandle(viewRef, () => ({
        untilSwipeEnds: () => new Promise<void>((over) => (swipe.over = over)),
      }));
      return children ?? null;
    },
  };
});
vi.mock('./Field.tsx', () => ({
  FocusEdge: () => null,
  focusEdge: () => ({}),
  useFocusEdge: () => ({ focused: false, edging: {} }),
  useHeld: () => ({}),
  useRefused: () => null,
}));
vi.mock('./FocusNav.tsx', () => none('FocusNav'));
vi.mock('./Glyph.tsx', () => none('Glyph'));
vi.mock('./Screen.tsx', () => ({
  OwnWindowOrigin: Kids,
  Screen: Kids,
  ScreenScroll: { Provider: Kids },
  SETTLED_MS: 0,
  TitleFocus: { Provider: Kids },
  useBodyScreenScroll: () => ({ resized: [], scrolled: [] }),
  useFocusOnAnswer: () => ({ shown: { current: null } }),
}));
vi.mock('./Sheet.tsx', () => ({
  SilentWindowName: () => null,
  useFocusBack: () => {},
  useUnnamedWindow: () => false,
  useWindowTurn: (shown: boolean) => ({ shown, gone: () => {} }),
  WINDOW_ARRIVES_MS: 0,
}));
vi.mock('./SummaryRows.tsx', () => none('TextAction'));
vi.mock('./Text.tsx', () => ({ Text: Kids }));
vi.mock('./Toast.tsx', () => none('Toast'));
vi.mock('./UnseenName.tsx', () => none('UnseenName'));
vi.mock('./focusedField.ts', () => ({ controlTaken: () => {} }));
vi.mock('./focusedFieldInSight.ts', () => ({ useFocusedFieldInSight: () => ({}) }));
vi.mock('./keyboardWatch.ts', () => ({
  LIFT: {},
  putKeysAway: () => {},
  useKeysUp: () => false,
}));
vi.mock('./pickerFocusBack.ts', () => ({
  usePickerFocusBack: () => ({ opening: () => {}, closing: () => {}, openerKey: 0 }),
}));
vi.mock('./screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => {},
  useScreenReaderOn: () => false,
}));
vi.mock('./settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const leavePage = vi.fn();
const leaveForm = vi.fn();
const COUNTRIES = [
  { code: 'GB', name: 'United Kingdom' },
  { code: 'NG', name: 'Nigeria' },
];
let root: Root;

function Page({ formOpen, handsBack }: { formOpen: boolean; handsBack: boolean }) {
  const [country, setCountry] = useState('GB');
  useSystemBack(true, leavePage);

  return (
    <FocusedScreen
      open={formOpen}
      title="New enquiry"
      verb={null}
      onCancel={leaveForm}
      opener={{ current: null }}
      fills
    >
      <ListPicker
        label="Country"
        searchLabel="Search"
        choices={COUNTRIES}
        value={country}
        onChange={setCountry}
        onBackAfterPicker={handsBack ? leaveForm : undefined}
        testID="country"
      />
    </FocusedScreen>
  );
}

// Effects run as an act ends, so the timers they start are waited for in one of their own.
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 5)));
const draw = async (page: ReactNode) => {
  await act(async () => root.render(page));
  await settle();
};
const press = async (testID: string) => {
  const pressed = presses.get(testID);
  if (pressed == null) throw new Error(`${testID} is not on the screen`);
  await act(async () => pressed());
};
// As React Native asks: the newest listener first, until one takes the Back.
const activityBack = async () => {
  await act(async () => void [...listeners].reverse().some((listener) => listener()));
  await settle();
};
const pickerWindowGoes = async () => {
  await settle();
  await act(async () => swipe.over());
};

beforeEach(() => {
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
  presses.clear();
  vi.clearAllMocks();
  expect(listeners).toEqual([]);
});

describe('a Back the country list hands on as it closes over a form (qa4 #217437)', () => {
  const chooseIn = async (handsBack: boolean) => {
    await draw(<Page formOpen handsBack={handsBack} />);
    await press('country');
    await press('country.NG');
  };

  it.each([
    ['still up', async () => {}],
    ['gone', pickerWindowGoes],
  ])('leaves only the form when the list’s window is %s', async (_, window) => {
    await chooseIn(true);
    await window();
    await activityBack();

    expect(leaveForm).toHaveBeenCalledOnce();
    expect(leavePage).not.toHaveBeenCalled();
  });

  it('leaves only the form when the form gives the list no way back of its own', async () => {
    await chooseIn(false);
    await activityBack();

    expect(leaveForm).toHaveBeenCalledOnce();
    expect(leavePage).not.toHaveBeenCalled();
  });

  it('leaves the page once the form has closed', async () => {
    await chooseIn(true);
    await pickerWindowGoes();
    await draw(<Page formOpen={false} handsBack />);
    await activityBack();

    expect(leavePage).toHaveBeenCalledOnce();
    expect(leaveForm).not.toHaveBeenCalled();
  });
});
