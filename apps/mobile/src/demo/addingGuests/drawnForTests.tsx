import {
  type FocusEventHandler,
  type ReactNode,
  type Ref,
  act,
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';

import type { Dismissing } from '../guestList/GuestListScreen.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { stacks } from '../overviewStages/overviewStagesFit.ts';

const fronts = new Set<() => void>();
/** Whether the page this is drawn on stands behind another. */
export const PageBehind = createContext(false);

/** What the parts of a phone are to a test that draws a whole screen in jsdom: each view a `div`, each field an `input`. */
export const shell = {
  layout: 'phone' as Layout,
  window: { width: 375, height: 812 },
  /** The room a phone's own bar takes at the foot. */
  bottom: 0,
  stacked: false,
  /** Whether a screen reader is on. */
  reader: false,
  textScale: 1,
  /** How wide each view says it is; at 0 none does. */
  room: 0,
  /** How tall a view says it is, by its test ID. */
  tall: {} as Record<string, number>,
  /** How far down its parent a view says it is, by its test ID. */
  down: {} as Record<string, number>,
  /** What a body has room for, and how tall what is in it is. */
  body: { room: 0, content: 0 },
  wentTo: [] as number[],
  systemBack: [] as (() => boolean)[],
  /** The page comes in front again, from behind another. */
  toFront: () => fronts.forEach((again) => again()),
};

interface Touched {
  nativeEvent: { pageY?: number };
  target?: EventTarget;
  currentTarget?: EventTarget;
}

interface DrawnProps {
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  style?: unknown;
  size?: number;
  contentContainerStyle?: unknown;
  pointerEvents?: string;
  disabled?: boolean;
  focusable?: boolean;
  accessibilityElementsHidden?: boolean;
  accessibilityViewIsModal?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string | undefined;
  experimental_accessibilityOrder?: readonly string[] | undefined;
  nativeID?: string;
  accessibilityState?: { checked?: boolean; expanded?: boolean };
  onPressIn?: (event: object) => void;
  onPressOut?: () => void;
  onPress?: (event: object) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onStartShouldSetResponderCapture?: (event: Touched) => boolean;
  onLayout?: (event: {
    nativeEvent: { layout: { y?: number; width: number; height?: number } };
  }) => void;
  testID?: string;
}

interface TypedProps {
  ref?: Ref<HTMLInputElement>;
  value: string;
  wrong?: boolean;
  grows?: number | true;
  placeholder?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityLabelledBy?: string;
  onChangeText: (typed: string) => void;
  onFocus?: FocusEventHandler;
  onBlur?: FocusEventHandler;
  testID: string;
}

function flat(style: unknown): Record<string, unknown> {
  if (typeof style === 'function') return flat(style({ pressed: false }));

  return Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : ((style || {}) as Record<string, unknown>);
}

export function Drawn({
  children,
  ref,
  style,
  accessibilityState,
  disabled = false,
  onPress,
  onLayout,
  ...props
}: DrawnProps) {
  const { room } = shell;
  const height = shell.tall[props.testID ?? ''];
  const y = shell.down[props.testID ?? ''];
  useEffect(() => {
    if (room > 0 || height != null)
      onLayout?.({
        nativeEvent: {
          layout: { width: room, ...(y != null && { y }), ...(height != null && { height }) },
        },
      });
    // The handler is new on every draw, and only another size is news.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, height, y]);

  return (
    <div
      ref={ref}
      id={props.nativeID}
      data-testid={props.testID}
      data-unseen={flat(style).opacity === 0}
      data-pointers={props.pointerEvents}
      data-foot={flat(props.contentContainerStyle).paddingBottom}
      data-lift={flat(style).paddingBottom}
      data-most={flat(style).maxHeight}
      data-over={flat(style).marginTop}
      data-under={flat(style).marginBottom}
      data-set={flat(style).alignSelf}
      data-size={props.size}
      data-in-row={flat(style).flexDirection === 'row'}
      data-unheard={props.accessibilityElementsHidden}
      data-modal={props.accessibilityViewIsModal}
      data-named={props.nativeID}
      data-order={props.experimental_accessibilityOrder?.join(' ')}
      data-checked={accessibilityState?.checked}
      data-expanded={accessibilityState?.expanded}
      data-disabled={disabled}
      data-focusable={props.focusable}
      data-wide={flat(style).width}
      data-position={flat(style).position}
      data-basis={flat(style).flexBasis}
      aria-label={props.accessibilityLabel}
      aria-description={props.accessibilityHint}
      onClickCapture={(event) => {
        if (props.onStartShouldSetResponderCapture?.({ nativeEvent: {} }) === true)
          event.stopPropagation();
      }}
      onMouseDown={props.onPressIn}
      onMouseUp={props.onPressOut}
      onClick={disabled ? undefined : onPress}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !disabled) onPress?.(event);
      }}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      onTouchStartCapture={(event) => {
        const { nativeEvent, target, currentTarget } = event;
        const touched = {
          nativeEvent: nativeEvent as Touched['nativeEvent'],
          target,
          currentTarget,
        };
        if (props.onStartShouldSetResponderCapture?.(touched) === true) event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

export function Typed({
  ref,
  value,
  wrong,
  grows,
  placeholder,
  accessibilityLabel,
  accessibilityHint,
  accessibilityLabelledBy,
  onChangeText,
  onFocus,
  onBlur,
  testID,
}: TypedProps) {
  return (
    <input
      ref={ref}
      data-testid={testID}
      aria-label={accessibilityLabel}
      aria-description={accessibilityHint}
      aria-labelledby={accessibilityLabelledBy}
      data-wrong={wrong}
      data-grows={grows === true}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChangeText(event.target.value)}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  );
}

interface ScrollsProps extends DrawnProps {
  onScroll?: (event: {
    nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number } };
  }) => void;
  onContentSizeChange?: (wide: number, tall: number) => void;
}

function Scrolls({ ref, onScroll, onContentSizeChange, onLayout, ...props }: ScrollsProps) {
  const drawn = useRef<HTMLDivElement>(null);
  const { room, content } = shell.body;
  const told = useRef(onScroll);
  useEffect(() => {
    told.current = onScroll;
  });
  useEffect(() => {
    const view = drawn.current;
    if (view == null || room === 0) return undefined;
    onLayout?.({ nativeEvent: { layout: { width: 0, height: room } } });
    onContentSizeChange?.(0, content);
    const scrolled = () =>
      told.current?.({
        nativeEvent: {
          contentOffset: { y: view.scrollTop },
          layoutMeasurement: { height: room },
        },
      });
    view.addEventListener('scroll', scrolled);

    return () => view.removeEventListener('scroll', scrolled);
    // As each view's own width is above: told once, and again only for another size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, content]);
  useImperativeHandle(ref, () =>
    Object.assign(drawn.current as HTMLDivElement, {
      scrollTo: ({ y }: { y: number }) => shell.wentTo.push(y),
      getInnerViewRef: () => null,
      getNativeScrollRef: () => null,
    }),
  );

  return <Drawn {...props} ref={drawn} />;
}

function Notice({
  title,
  words,
  says,
  further,
  actions = [],
  whole = false,
  testID,
}: {
  title?: string;
  words: string;
  says?: string;
  further?: string;
  actions?: readonly { label: string; onPress: () => void; testID: string }[];
  whole?: boolean;
  testID: string;
}) {
  return (
    <div data-testid={testID} data-whole={whole} aria-label={says}>
      {[title, words, further].filter((part) => part != null).join(' ')}
      {actions.map(({ label, onPress, testID: id }) => (
        <button key={id} data-testid={id} onClick={onPress}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** What a part of the page says, without what is hidden from a screen reader. */
export function heardOf(part: Element | null): string | null {
  const copy = part?.cloneNode(true) as Element | undefined;
  copy?.querySelectorAll('[data-unheard="true"]').forEach((one) => one.remove());

  return copy?.textContent ?? null;
}

/** The words a screen reader meets, in turn, where one part of a page gives it an order. iOS never looks again for a place that was not there, so that is an error. */
export function heardInOrder(host: HTMLElement): string[] {
  const [ordered, ...others] = [...host.querySelectorAll<HTMLElement>('[data-order]')];
  if (ordered == null || others.length > 0)
    throw new Error('Not one part of the page has an order.');

  return (ordered.dataset.order ?? '').split(' ').flatMap((id) => {
    const place = ordered.querySelector(`[data-named="${id}"]`);
    if (place == null) throw new Error(`${id} is not on the page.`);

    const heard = heardOf(place) ?? '';

    return heard === '' ? [] : [heard];
  });
}

/** Whether a touch so far down the window is kept from `view`, by a part of the page around it. */
export function touchIsKept(view: Element, pageY: number): boolean {
  let kept = true;
  const reached = () => {
    kept = false;
  };
  view.addEventListener('touchstart', reached);
  act(
    () =>
      void view.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true }), { pageY })),
  );
  view.removeEventListener('touchstart', reached);

  return kept;
}

const nothing = () => undefined;

/** For a list drawn as no more than its notices. */
export const NO_LIST: Dismissing = {
  reveals: () => nothing,
  onMoved: nothing,
  tapGoesOn: () => false,
  toHeading: nothing,
};

const ROWS = 3;

/** A long list draws its top, its first rows, or what stands in their place when it has none. */
function List({
  data,
  keyExtractor = (_item, index) => String(index),
  renderItem,
  ListHeaderComponent,
  ListEmptyComponent,
  style,
  contentContainerStyle,
  testID,
}: {
  data: readonly unknown[];
  keyExtractor?: (item: unknown, index: number) => string;
  renderItem: (row: { item: unknown; index: number }) => ReactNode;
  ListHeaderComponent?: ReactNode;
  ListEmptyComponent?: ReactNode;
  style?: unknown;
  contentContainerStyle?: unknown;
  testID?: string;
}) {
  return (
    <div
      data-testid={testID}
      data-under={flat(style).marginBottom}
      data-foot={flat(contentContainerStyle).paddingBottom}
    >
      {ListHeaderComponent}
      {data.length === 0 && ListEmptyComponent}
      {data.slice(0, ROWS).map((item, index) => (
        <div key={keyExtractor(item, index)}>{renderItem({ item, index })}</div>
      ))}
    </div>
  );
}

export const REACT_NATIVE = {
  Animated: {
    Value: class {
      interpolate = nothing;
      setValue = nothing;
      addListener = nothing;
      removeListener = nothing;
    },
    FlatList: List,
    View: Drawn,
    event: () => nothing,
  },
  Dimensions: { get: () => ({ width: 375, height: 812 }) },
  FlatList: List,
  RefreshControl: () => null,
  BackHandler: {
    addEventListener: (_name: string, heard: () => boolean) => {
      shell.systemBack.push(heard);

      return { remove: () => shell.systemBack.splice(shell.systemBack.indexOf(heard), 1) };
    },
  },
  Easing: {},
  Keyboard: {
    dismiss: nothing,
    isVisible: () => false,
    addListener: () => ({ remove: nothing }),
  },
  KeyboardAvoidingView: Drawn,
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'ios' },
  Pressable: Drawn,
  ScrollView: Scrolls,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: Drawn,
  useWindowDimensions: () => ({ ...shell.window, fontScale: shell.textScale }),
};

export const SAFE_AREA = {
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: shell.bottom, left: 0 }),
};

export const ROUTER = {
  useFocusEffect: (run: () => undefined | (() => void)) => {
    const behind = useContext(PageBehind);
    useEffect(() => {
      if (behind) return undefined;
      let left = run();
      const again = () => {
        left?.();
        left = run();
      };
      fronts.add(again);

      return () => {
        fronts.delete(again);
        left?.();
      };
    }, [behind, run]);
  },
};

export const FIELD = {
  TextField: Typed,
  focusChecked: ({ current }: { current: HTMLElement | null }) => current?.focus(),
  focusNewField: (field: HTMLElement | null) => {
    field?.focus();

    return nothing;
  },
};

export const READ_OUT = {
  moveThenSay: (_words: string, move: () => void) => {
    setTimeout(move);

    return nothing;
  },
  readOut: () => nothing,
  useReadOut: nothing,
  useSendingWords: nothing,
};

export const IN_SIGHT = { useFocusedFieldInSight: () => ({ hold: nothing, resized: nothing }) };

export const SCREEN = {
  SETTLED_MS: 0,
  ScreenScroll: createContext(null),
  useBodyScreenScroll: () => ({
    answering: nothing,
    answeringNow: () => false,
    resized: new Set(),
    scrolled: new Set(),
  }),
  useWindowOrigin: () => 0,
};

export const SHELL = {
  useShell: () => ({ layout: shell.layout, tell: nothing }),
  useShellLayout: () => shell.layout,
};

const LETTER = 6;

export const TITLE = {
  useMeasuredAt: (_size: number, words: readonly string[]) => ({
    widths: words.map((word) => word.length * LETTER),
    measure: null,
  }),
  useDrawnWidths: () => ({
    widest: (words: string) => words.length * LETTER,
    measure: null,
  }),
};

export const KIT = {
  HELPER_SIZE: 13,
  Helper: Drawn,
  KitMark: () => null,
  LOOK: {},
  Notice,
  jewelled: () => ({}),
  useBarFlash: () => ({ flash: nothing, measured: nothing }),
};

export const EVENTS_SHELL = { EventsShell: ({ children }: { children: ReactNode }) => children };

export const MARKS = {
  AtFirstLine: Drawn,
  BarWords: Drawn,
  Chevron: () => null,
  Dots: () => null,
  Grown: createContext(1),
  Hairline: () => null,
  Mark: () => null,
  PillWords: Drawn,
  Tile: () => null,
  TintDisc: () => null,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => shell.stacked || stacks(shell.textScale),
  useTextScale: () => shell.textScale,
};

const Chip = ({ word }: { word: string }) => <span>{word}</span>;

const Line = ({ label, ...props }: DrawnProps & { label?: string }) => (
  <Drawn {...props} {...(label != null && { accessibilityLabel: label })} />
);

export const WHOLE_LINE = { WholeLine: Line, Wording: Line };

export const AUTOMATIC = { MoreFade: () => null, NoteLine: Drawn };

export const LIST_PARTS = { AllergyChip: Chip, GroupChip: Chip };
