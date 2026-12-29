// @vitest-environment jsdom
import { type CSSProperties, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { W } from '../whosHere/WhosHereModel.ts';
import { WhosHereScreen } from './StageWhosHere.tsx';
import { type StageState, WORDS } from './overviewStagesRules.ts';
import { visitNow } from './overviewStagesVisit.ts';

const at = vi.hoisted(() => ({
  fontScale: 3.571,
  kind: 'tabletLandscape' as 'phone' | 'tabletPortrait' | 'tabletLandscape',
  tablet: true,
  reader: false,
  focusBack: [] as unknown[],
}));

type Laid = { nativeEvent: object };
interface Held extends HTMLElement {
  laid?: ((event: Laid) => void) | undefined;
  takes?: ((event: Laid) => boolean) | undefined;
  measureInWindow?: (told: (x: number, y: number, wide: number, tall: number) => void) => void;
}

const FRAME = { top: 200, tall: 634 };

vi.mock('expo-router', () => ({
  router: { push: () => undefined, canGoBack: () => true },
  useFocusEffect: () => undefined,
}));
vi.mock('expo-device', () => ({
  DeviceType: { PHONE: 1, TABLET: 2 },
  get deviceType() {
    return at.tablet ? 2 : 1;
  },
}));
vi.mock('react-native', async () => {
  const { useCallback } = await import('react');
  type Props = {
    children?: ReactNode;
    testID?: string;
    style?: unknown;
    disabled?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessibilityElementsHidden?: boolean;
    accessibilityState?: { checked?: boolean; selected?: boolean };
    accessibilityViewIsModal?: boolean;
    onLayout?: (event: Laid) => void;
    onStartShouldSetResponderCapture?: (event: Laid) => boolean;
    ref?: ((node: unknown) => void) | { current: unknown } | null;
  };
  const styleOf = (style: unknown): CSSProperties => {
    const all: unknown = typeof style === 'function' ? style({ pressed: false }) : style;

    return Object.assign({}, ...[all].flat(4).filter(Boolean)) as CSSProperties;
  };
  function Box({ as: Tag = 'div', ...props }: Props & { as?: 'div' | 'button' }) {
    const { ref } = props;
    const held = useCallback(
      (node: Held | null) => {
        if (node != null) node.measureInWindow = (told) => told(0, FRAME.top, 1194, FRAME.tall);
        if (typeof ref === 'function') ref(node);
        else if (ref != null) ref.current = node;
      },
      [ref],
    );

    return (
      <Tag
        ref={(node: Held | null) => {
          held(node);
          if (node != null) {
            node.laid = props.onLayout;
            node.takes = props.onStartShouldSetResponderCapture;
          }
        }}
        data-testid={props.testID}
        aria-label={props.accessibilityLabel}
        aria-hidden={props.accessibilityElementsHidden}
        aria-modal={props.accessibilityViewIsModal}
        data-on={props.accessibilityState?.checked ?? props.accessibilityState?.selected}
        style={{ flexDirection: styleOf(props.style).flexDirection }}
        {...(Tag === 'button' ? { disabled: props.disabled, onClick: props.onPress } : {})}
      >
        {props.children}
      </Tag>
    );
  }

  return {
    Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
      visible && <section>{children}</section>,
    Platform: { OS: 'ios', select: (of: { ios?: unknown }) => of.ios },
    Pressable: (props: Props) => <Box as="button" {...props} />,
    ScrollView: (props: Props) => <Box {...props} testID={props.testID ?? 'scroll'} />,
    StyleSheet: { create: (styles: object) => styles },
    View: Box,
    useWindowDimensions: () => ({ fontScale: at.fontScale }),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }),
}));
vi.mock('../../components/EscapeAsBack.tsx', () => ({ EscapeAsBack: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useAnnounce: () => () => undefined,
  useReadOut: () => undefined,
}));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => at.reader }));
vi.mock('../../components/Sheet.tsx', async () => {
  const { useEffect, useRef } = await import('react');

  return {
    Sheet: ({ open, children }: { open: boolean; children: ReactNode }) =>
      open && <aside data-testid="beside">{children}</aside>,
    SheetScrollView: ({ children }: { children: ReactNode }) => children,
    SilentWindowName: () => null,
    WINDOW_ARRIVES_MS: 0,
    useFocusBack: (open: boolean, opener: { current: unknown }) => {
      const was = useRef(open);
      useEffect(() => {
        if (was.current && !open) at.focusBack.push(opener.current);
        was.current = open;
      }, [open, opener]);
    },
    useWindowTurn: (shown: boolean) => ({ shown, gone: () => undefined }),
  };
});
vi.mock('../../components/Text.tsx', async () => ({
  Text: ({
    children,
    testID,
    accessibilityElementsHidden,
  }: {
    children: ReactNode;
    testID?: string;
    accessibilityElementsHidden?: boolean;
  }) => (
    <span data-testid={testID} aria-hidden={accessibilityElementsHidden}>
      {children}
    </span>
  ),
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/Title.tsx', () => ({
  MeasuredWords: () => null,
  Title: ({ children }: { children: ReactNode }) => <h1>{children}</h1>,
  useTitleCap: () => ({ cap: 43, onDrawn: () => undefined }),
}));
vi.mock('../../components/titleWidth.ts', () => ({ titleWithInkRoom: (words: string) => words }));
vi.mock('../../components/TodayCover.tsx', () => ({ tabBarFoot: () => 12 }));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: at.kind, height: 834 }) }));
vi.mock('../../openSheets.ts', () => ({ useOpenSheet: () => undefined }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../updateRequired.ts', () => ({ useModalOpen: (open: boolean) => open }));
vi.mock('../windowOfItsOwn.ts', () => ({
  useTitleTakesFocus: () => ({ read: undefined, hidden: false }),
}));
vi.mock('./StageDestination.tsx', () => ({ StageDestination: () => null }));
vi.mock('./StageToast.tsx', () => ({
  StageToast: ({ words }: { words: string }) => <output>{words}</output>,
}));

let host: HTMLElement;
let root: Root;
let shown: { state: StageState; view: 'people' | 'stations' };

const draw = () => act(() => root.render(<WhosHereScreen {...shown} event={null} at={null} />));
const open = (state: StageState, view: 'people' | 'stations' = 'people') => {
  shown = { state, view };
  draw();
};
const find = (testID: string) => host.querySelector<Held>(`[data-testid="${testID}"]`);
const press = (testID: string) => act(() => find(testID)?.click());
const labelled = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const page = () => find('demo.whosHere.onePane');
const lay = (node: Held | null | undefined, width: number) =>
  act(() => node?.laid?.({ nativeEvent: { layout: { width } } }));
const measured = (words: string) =>
  [...host.querySelectorAll<Held>('div')].find((one) => one.textContent === words);
const pane = () =>
  ['people', 'stations'].filter(
    (view) => find(`demo.whosHere.view.${view}`)?.getAttribute('data-on') === 'true',
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(at, {
    fontScale: 3.571,
    kind: 'tabletLandscape',
    tablet: true,
    reader: false,
    focusBack: [],
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('Who’s here on an iPad from the first accessibility size on (sc-190512)', () => {
  it('has one pane at a time on its side, and both just below that size', () => {
    at.fontScale = 1.786;
    open('day');
    expect(pane()).toEqual(['people']);
    expect(find('demo.whosHere.station.Bar')).toBeNull();

    at.fontScale = 1.353;
    draw();
    expect(page()).toBeNull();
    expect(pane()).toEqual([]);
    expect(find('demo.whosHere.person.cover.ngozi')).not.toBeNull();
    expect(find('demo.whosHere.station.Bar')).not.toBeNull();
  });

  it('leaves a phone its own page at every size', () => {
    Object.assign(at, { kind: 'phone', tablet: false });
    open('day');

    expect(page()).toBeNull();
    expect(find('demo.whosHere.addStaff')).not.toBeNull();
  });

  it('keeps the pane, the filter and the page itself on a turn and in a narrower window', () => {
    open('day');
    press('demo.whosHere.filter.here');
    const before = page();

    at.kind = 'tabletPortrait';
    draw();
    expect(find('demo.whosHere.filter.here')?.getAttribute('data-on')).toBe('true');
    press('demo.whosHere.view.stations');

    at.kind = 'phone';
    draw();
    expect(pane()).toEqual(['stations']);
    at.kind = 'tabletLandscape';
    draw();
    expect(pane()).toEqual(['stations']);
    expect(page()).toBe(before);
  });

  it('keeps the two actions in the bar, and leads the page with them in a narrow window alone', () => {
    const within = () =>
      [W.hoursWorked, W.door].map((words) => page()?.contains(labelled(words)) ?? null);

    open('day');
    expect(within()).toEqual([false, false]);
    at.kind = 'phone';
    draw();
    expect(within()).toEqual([true, true]);
    expect(page()?.contains(find('demo.whosHere.back'))).toBe(false);
    expect(page()?.textContent?.startsWith(`${W.hoursWorked}${W.door}${W.title}`)).toBe(true);

    at.kind = 'tabletPortrait';
    open('dayNarrow');
    expect(within()).toEqual([true, true]);
  });

  it('stands Stations under People in a window too narrow for the two words side by side', () => {
    const stands = () => find('demo.whosHere.switch')?.style.flexDirection;
    at.kind = 'phone';
    open('day', 'stations');
    lay(measured('Stations'), 177);

    lay(find('demo.whosHere.switch'), 475);
    expect(stands()).toBe('row');
    lay(find('demo.whosHere.switch'), 336);
    expect(stands()).toBe('column');
    expect(pane()).toEqual(['stations']);
  });

  it('moves the event’s name under Staff in a window too narrow for its longest word beside it', () => {
    const named = () => find('demo.whosHere.named')?.style.flexDirection;
    at.kind = 'phone';
    open('day');
    lay(find('demo.whosHere.back')?.parentElement, 180);
    lay(measured('wedding'), 167);

    lay(find('demo.whosHere.bar'), 507);
    expect(named()).toBe('row');
    lay(find('demo.whosHere.bar'), 368);
    expect(named()).toBe('column');
  });

  it('says a station has nobody under the person due on it, and only while it has', () => {
    open('day');
    expect(host.textContent).toContain('Nobody here on Bar');
    open('dayVacated');
    expect(host.textContent).not.toContain('Nobody here on');
  });

  it('takes no press on Call or Cover while the fade is over any part of them', () => {
    const TALL = 70;
    const fadeAt = FRAME.top + FRAME.tall - 48;
    const takes = (label: string, bottom: number) => {
      const around = labelled(label)?.parentElement as Held;
      act(() => around.laid?.({ nativeEvent: { layout: { height: TALL } } }));

      return around.takes?.({
        nativeEvent: { locationY: 5, pageY: bottom - TALL + 5 },
      });
    };
    open('day');
    const frame = page()?.parentElement as Held;
    act(() => frame.laid?.({ nativeEvent: {} }));

    for (const label of ['Call Ngozi Eze', 'Cover Bar']) {
      expect(takes(label, fadeAt)).toBe(false);
      expect(takes(label, fadeAt + 1)).toBe(true);
      expect(takes(label, fadeAt + TALL)).toBe(true);
    }
    at.reader = true;
    draw();
    expect(takes('Cover Bar', fadeAt + TALL)).toBe(false);
  });

  it('says why Cover is off with the button, and not a second time', () => {
    open('dayOffline', 'stations');
    const cover = find('demo.whosHere.cover.Bar') as HTMLButtonElement;

    expect(cover.disabled).toBe(true);
    expect(cover.getAttribute('aria-label')).toBe(`Cover Bar. ${WORDS.needsConnection}`);
    expect(find('demo.whosHere.needsConnection')?.getAttribute('aria-hidden')).toBe('true');
    press('demo.whosHere.view.people');
    expect(labelled('Call Ngozi Eze')).not.toBeNull();
    expect((find('demo.whosHere.person.cover.ngozi') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Cover from Who’s here on an iPad (sc-190512)', () => {
  it('takes the whole window at the accessibility sizes and stands beside the roster below them', () => {
    open('day', 'stations');
    press('demo.whosHere.cover.Bar');
    expect(find('demo.overviewStages.cover.window')?.getAttribute('aria-modal')).toBe('true');
    expect(find('beside')).toBeNull();
    press('demo.overviewStages.cover.cancel');

    at.fontScale = 1.353;
    draw();
    press('demo.whosHere.cover.Bar');
    expect(find('demo.overviewStages.cover.window')).toBeNull();
    expect(find('beside')).not.toBeNull();
  });

  it('goes back on Cancel to the same page and pane, and to the button that opened it', () => {
    open('day');
    press('demo.whosHere.view.stations');
    const before = page();
    const cover = find('demo.whosHere.cover.Bar');
    press('demo.whosHere.cover.Bar');
    at.kind = 'tabletPortrait';
    draw();
    press('demo.overviewStages.cover.cancel');

    expect(find('demo.overviewStages.cover.window')).toBeNull();
    expect(page()).toBe(before);
    expect(pane()).toEqual(['stations']);
    expect(at.focusBack).toEqual([cover]);
  });

  it('has the people, what the move does and the move in that order, in one scroll', () => {
    open('day', 'stations');
    press('demo.whosHere.cover.Bar');
    press('demo.overviewStages.cover.who.chidi');
    const scroll = find('demo.overviewStages.cover.page');
    const read = scroll?.textContent ?? '';
    const places = [
      'Everyone else here',
      'Ifeoma Nduka',
      'Bisi Okon',
      'What this move does',
      'Move Chidi Okeke to Bar',
    ].map((words) => read.indexOf(words));

    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((one, other) => one - other));
    expect(scroll?.contains(find('demo.overviewStages.cover.cancel'))).toBe(false);
  });

  it('takes no press on the move while the fade is over any part of it', () => {
    const [WINDOW, TALL] = [820, 110];
    open('dayCoverOpen');
    const around = find('demo.overviewStages.cover.move')?.parentElement as Held;
    const frame = find('demo.overviewStages.cover.window') as Held;
    act(() => {
      around.laid?.({ nativeEvent: { layout: { height: TALL } } });
      frame.laid?.({ nativeEvent: { layout: { height: WINDOW } } });
    });
    const takes = (bottom: number) =>
      around.takes?.({ nativeEvent: { locationY: 5, pageY: bottom - TALL + 5 } });

    expect(takes(WINDOW - 48)).toBe(false);
    expect(takes(WINDOW - 47)).toBe(true);
    expect(takes(WINDOW)).toBe(true);
  });

  it('keeps the person and what the move would do with no connection, and sends nothing', () => {
    at.kind = 'tabletPortrait';
    open('dayNarrowCoverOffline');
    const move = find('demo.overviewStages.cover.move') as HTMLButtonElement;
    const { staff } = Object.values(visitNow().events)[0]?.told ?? {};

    expect(find('demo.overviewStages.cover.who.chidi')?.getAttribute('data-on')).toBe('true');
    expect(host.textContent).toContain('Unstaffed');
    expect(host.textContent).toContain('Garden room');
    expect(move.disabled).toBe(true);
    expect(move.getAttribute('aria-label')).toBe(
      `Move Adesewa Oluwadamilola Adeyemi-Balogun to Bar. ${WORDS.needsConnection}`,
    );
    press('demo.overviewStages.cover.move');
    expect(Object.values(visitNow().events)[0]?.told.staff).toBe(staff);
  });
});
