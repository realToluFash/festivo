// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Shown } from './EventsModel.ts';
import { EventSidebar } from './EventFrame.tsx';

interface Drawn {
  children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  ref?: Ref<unknown>;
  testID?: string;
  style?: unknown;
  contentContainerStyle?: unknown;
  accessibilityLabel?: string;
  keyboardShouldPersistTaps?: string;
  onPress?: () => void;
  onFocus?: (event: object) => void;
  onScroll?: (event: object) => void;
  onLayout?: () => void;
  onStartShouldSetResponderCapture?: (event: object) => boolean;
}

const WINDOW = 834;
const KEYS_TOP = 420;

const ipad = vi.hoisted(() => ({
  os: 'ios',
  reader: false,
  keysTop: null as number | null,
  y: 0,
  /** Where each row stands before the sidebar is scrolled. */
  at: {} as Record<string, readonly [top: number, tall: number]>,
  went: [] as string[],
  keysAway: 0,
  scroll: {} as Record<string, unknown>,
  takes: new WeakMap<Element, (event: object) => boolean>(),
  presses: new WeakMap<Element, () => void>(),
  styles: new WeakMap<Element, unknown>(),
}));

vi.mock('react-native', () => {
  const Box = ({ children, ref, testID, accessibilityLabel, ...props }: Drawn) => (
    <div
      ref={(node) => {
        const { onPress, onStartShouldSetResponderCapture: takes } = props;
        if (node != null) ipad.styles.set(node, props.style);
        if (node != null && takes != null) ipad.takes.set(node, takes);
        if (node != null && onPress != null) ipad.presses.set(node, onPress);
        if (typeof ref === 'function') ref(node);
        else if (ref != null) ref.current = node;
      }}
      data-name={testID ?? accessibilityLabel}
      tabIndex={props.onPress == null ? undefined : 0}
      onFocus={props.onFocus}
    >
      {typeof children === 'function' ? children({ pressed: false }) : children}
    </div>
  );
  const ScrollView = ({ ref, onLayout, ...props }: Drawn) => {
    const self = useRef<HTMLElement>(null);
    ipad.scroll = props as Record<string, unknown>;
    useImperativeHandle(ref, () =>
      Object.assign(self.current ?? {}, {
        scrollTo: ({ y }: { y: number }) => {
          ipad.y = y;
          props.onScroll?.({ nativeEvent: { contentOffset: { y } } });
        },
      }),
    );

    return (
      <div onDoubleClick={onLayout} data-name="lays">
        <Box {...props} ref={self} />
      </div>
    );
  };

  return {
    Platform: {
      get OS() {
        return ipad.os;
      },
      select: ({ ios }: { ios?: unknown }) => ios,
    },
    Pressable: Box,
    ScrollView,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
    View: Box,
    useWindowDimensions: () => ({ width: 1194, height: 834, fontScale: 1 }),
  };
});
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 60, left: 0 }),
}));
vi.mock('react-i18next', () => ({
  I18nextProvider: ({ children }: { children: ReactNode }) => children,
  useTranslation: () => ({ t: (key: string) => key, i18n: { cloneInstance: () => ({}) } }),
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeyboardTopAhead: () => ipad.keysTop,
  putKeysAway: () => {
    ipad.keysAway += 1;
  },
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => ipad.reader }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({
    tell: () => undefined,
    looking: { name: 'Tolu', role: 'Owner' },
    onTab: (tab: string) => ipad.went.push(tab),
    openSection: (section: string) => ipad.went.push(section),
  }),
}));
vi.mock('../../components/todayShell.ts', () => ({
  TodayShellProvider: ({ children }: { children: ReactNode }) => children,
  useTodayShell: () => ({ useOrgOpener: () => ({}), person: {}, search: false }),
}));
vi.mock('../../components/sideFit.tsx', () => ({
  useSideFit: () => ({ size: 15, measure: null }),
}));
vi.mock('../../components/TodayCover.tsx', () => ({
  SETTINGS_ID: { Settings: 'settings' },
  PHONE_TAB_BAR: 60,
  TabBarFade: () => null,
}));
vi.mock('../../components/Text.tsx', async () => ({
  Text: () => null,
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/Title.tsx', () => ({}));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/Sheet.tsx', () => ({}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Brand.tsx', () => ({ Brand: () => null }));
vi.mock('../../components/EventMesh.tsx', () => ({ EventMesh: () => null, eventColour: () => '' }));
vi.mock('../../components/EventThumb.tsx', () => ({ EventThumb: () => null }));
vi.mock('../../components/Initials.tsx', () => ({ Initials: () => null }));
vi.mock('../../components/OrgPill.tsx', () => ({ OrgPill: () => null }));
vi.mock('../../components/AssistantRows.tsx', () => ({}));
vi.mock('../../components/Buttons.tsx', () => ({}));
vi.mock('../../components/PhoneAreaTitle.tsx', () => ({}));
vi.mock('../../components/SettingsParts.tsx', () => ({}));
vi.mock('../../components/Summary.tsx', () => ({}));
vi.mock('../../layout/useLayout.ts', () => ({ useNameLines: () => 1 }));
vi.mock('../assistant/AssistantParts.tsx', () => ({}));
vi.mock('../assistant/AssistantFrame.tsx', () => ({}));
vi.mock('../assistant/AssistantState.tsx', () => ({ useAssistant: () => null }));
vi.mock('../assistant/RunningOrder.tsx', () => ({}));
vi.mock('../assistant/SeatProposal.tsx', () => ({}));
vi.mock('../demoShell.ts', () => ({ demoShell: () => ({}) }));
vi.mock('../settings/Frame.tsx', () => ({}));
vi.mock('./ActionToast.tsx', () => ({}));
vi.mock('./PanePin.tsx', () => ({}));

let host: HTMLElement;
let root: Root;

const named = (name: string) => {
  const found = host.querySelector<HTMLElement>(`[data-name="${name}"]`);
  if (found == null) throw new Error(`${name} is not drawn.`);

  return found;
};
const BACK = 'event.side.back';
const GUESTS = 'event.side.guests';
const MESSAGES = 'event.side.messages';
const PERSON = 'todayScreen.personRole';

const draw = (keysTop: number | null) => {
  ipad.keysTop = keysTop;
  act(() =>
    root.render(
      <EventSidebar
        event={{} as Shown}
        now={new Date(0)}
        area="seating"
        onArea={(area) => ipad.went.push(area)}
        badge={null}
        without={undefined}
        loading
        behind={{
          name: 'Events',
          short: 'Events',
          heard: 'Back to events',
          screen: 'events',
          onPress: () => ipad.went.push('back'),
        }}
      />,
    ),
  );
  act(() => {
    named('lays').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  });
};

/** A finger put down and lifted: the scroll view, then whoever takes it on the way in, then what is pressed, and the scroll view again for what nobody answers. */
const tap = (target: Element) => {
  Object.assign(ipad, { went: [], keysAway: 0 });
  const up = ipad.keysTop != null;
  const taps = ipad.scroll['keyboardShouldPersistTaps'] ?? 'never';
  if (up && taps === 'never') return ['keys away'];
  const out: Element[] = [];
  for (let one: Element | null = target; one != null; one = one.parentElement) out.push(one);
  const taken = out.some((currentTarget) =>
    ipad.takes.get(currentTarget)?.({ nativeEvent: {}, target, currentTarget }),
  );
  if (taken) return [];
  const pressed = out.find((one) => ipad.presses.has(one));
  if (pressed == null) return up ? ['keys away'] : [];
  ipad.presses.get(pressed)?.();

  return ipad.went;
};
const words = (name: string) => named(name).lastElementChild ?? named(name);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(ipad, { os: 'ios', reader: false, keysTop: null, y: 0, went: [], keysAway: 0 });
  ipad.at = {
    [BACK]: [66, 44],
    [GUESTS]: [KEYS_TOP - 44, 44],
    [MESSAGES]: [KEYS_TOP - 11, 44],
    settings: [700, 44],
    [PERSON]: [756, 52],
  };
  Object.assign(HTMLElement.prototype, {
    measureInWindow(this: HTMLElement, measured: (...at: number[]) => void) {
      const name = this.dataset.name ?? '';
      if (name === 'event.side') return measured(0, 0, 264, WINDOW);
      const [top, tall] = ipad.at[name] ?? [0, 0];

      return measured(0, top - ipad.y, 240, tall);
    },
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('an event’s sidebar with the keyboard up (sc-190524)', () => {
  it('opens a whole row on the first press, and puts the keyboard away as it goes', () => {
    draw(KEYS_TOP);

    expect([tap(words(GUESTS)), ipad.keysAway]).toEqual([['guests'], 1]);
    expect([tap(words(BACK)), ipad.keysAway]).toEqual([['back'], 1]);
  });

  it('opens nothing from a row the keys cut, until it is scrolled whole or they go', () => {
    draw(KEYS_TOP);
    expect(tap(words(MESSAGES))).toEqual([]);
    ipad.y = 32;
    expect(tap(words(MESSAGES))).toEqual([]);
    ipad.y = 33;
    expect(tap(words(MESSAGES))).toEqual(['messages']);

    ipad.y = 0;
    draw(null);
    expect(tap(words(MESSAGES))).toEqual(['messages']);
  });

  it('goes by where the keys are as they change height', () => {
    draw(KEYS_TOP);
    expect(tap(words(MESSAGES))).toEqual([]);
    draw(KEYS_TOP + 55);
    expect(tap(words(MESSAGES))).toEqual(['messages']);
    draw(KEYS_TOP - 1);
    expect(tap(words(GUESTS))).toEqual([]);
  });

  it('counts Settings and the person at its foot as two rows', () => {
    draw(750);

    expect(tap(words('settings'))).toEqual(['Settings']);
    expect(tap(words(PERSON))).toEqual([]);
  });

  it('puts the keyboard away from where there is no row', () => {
    draw(KEYS_TOP);

    expect(tap(named('event.side.loading'))).toEqual(['keys away']);
  });

  it('scrolls its last row over the keys, with its foot where it was', () => {
    const room = () => Object.assign({}, ...[ipad.scroll['contentContainerStyle']].flat(9));
    const column = () => {
      const inner = named('event.side').firstElementChild;

      return Object.assign({}, ...[inner && ipad.styles.get(inner)].flat(9));
    };
    draw(null);
    expect(room()).toMatchObject({ paddingBottom: 0 });
    draw(KEYS_TOP);
    expect(room()).toMatchObject({ paddingBottom: WINDOW - KEYS_TOP });
    expect(column()).toMatchObject({ minHeight: WINDOW });
  });

  it('brings a row a keyboard’s focus goes to whole over the keys, and moves for no other', () => {
    draw(KEYS_TOP);
    act(() => named(GUESTS).focus());
    act(() => named(BACK).focus());
    expect(ipad.y).toBe(8);
    act(() => named('settings').focus());

    expect(700 + 44 - ipad.y).toBeLessThanOrEqual(KEYS_TOP);
    expect(tap(words('settings'))).toEqual(['Settings']);
  });

  it('leaves a screen reader’s press alone', () => {
    ipad.reader = true;
    draw(KEYS_TOP);

    expect(tap(words(MESSAGES))).toEqual(['messages']);
  });

  it.each([
    ['ios', 0],
    ['android', 60],
  ])('ends over the taskbar: %s', (os, marginBottom) => {
    ipad.os = os;
    draw(null);

    expect(Object.assign({}, ...[ipad.scroll['style']].flat(9))).toMatchObject({ marginBottom });
  });
});
