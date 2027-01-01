import {
  type PropsWithChildren,
  type Ref,
  createElement,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';

type Style = Record<string, unknown>;
interface Scrolled {
  offset: number;
  told: number;
  onScroll?: ((event: object) => void) | undefined;
}
interface DrawnProps extends PropsWithChildren {
  ref?: Ref<unknown> | undefined;
  accessible?: boolean;
  style?: unknown;
  testID?: string;
  onLayout?: (event: object) => void;
  onPress?: () => void;
  onScroll?: (event: object) => void;
  onContentSizeChange?: (wide: number, tall: number) => void;
  contentContainerStyle?: unknown;
  contentOffset?: { y: number };
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean; selected?: boolean; busy?: boolean };
  accessibilityElementsHidden?: boolean;
  pointerEvents?: string;
  onPointerDown?: () => void;
  onPointerUp?: () => void;
  onTouchStart?: () => void;
  onTouchEnd?: () => void;
  onFocus?: (event: object) => void;
  scrollsToTop?: boolean;
}

/** react-native for a page's test, laid out in a column of boxes as Yoga would, so that what moves and what stays can be asked. A line of words is as tall as its line. */
export const device = { width: 393, height: 852, fontScale: 1 };
const tellers = new Map<HTMLElement, { onLayout: (event: object) => void; told: string }>();
const scrolls = new Map<Element, Scrolled>();
const moves = new Map<Element, Value | number>();
const movedBy = (node: Element) => numberOf(moves.get(node) ?? 0);

const flat = (style: unknown): Style =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : typeof style === 'function'
      ? flat((style as (state: object) => unknown)({ pressed: false }))
      : ((style || {}) as Style);
const num = (value: unknown): number => (typeof value === 'number' ? value : 0);
const padding = (style: Style, side: 'Top' | 'Bottom') =>
  num(style[`padding${side}`] ?? style.paddingVertical ?? style.padding);
const isLaid = (node: Element | null): node is HTMLElement =>
  node instanceof HTMLElement && node.dataset.laid != null;
const styleOf = (node: Element): Style =>
  isLaid(node) ? (JSON.parse(node.dataset.laid ?? '{}') as Style) : {};
const inFlow = (node: Element) =>
  [...node.children].filter(isLaid).filter((one) => styleOf(one).position !== 'absolute');
const withMargins = (node: HTMLElement) => {
  const { marginTop, marginBottom } = styleOf(node);

  return tallOf(node) + num(marginTop) + num(marginBottom);
};

/** Measured once until something is drawn or scrolled again. */
const measured = { tall: new Map<Element, number>(), top: new Map<Element, number>() };
const measureAgain = () => {
  measured.tall.clear();
  measured.top.clear();
};
const once =
  (kept: Map<Element, number>, measure: (node: HTMLElement) => number) => (node: HTMLElement) => {
    const had = kept.get(node);
    if (had != null) return had;
    const made = measure(node);
    kept.set(node, made);

    return made;
  };
const tallOf = once(measured.tall, tallNow);
const topOf = once(measured.top, topNow);

function tallNow(node: HTMLElement): number {
  const style = styleOf(node);
  if (typeof style.height === 'number') return style.height;
  if (node.tagName === 'SPAN') return num(style.lineHeight) || 20;
  if (scrolls.has(node)) return device.height - topOf(node);
  const kids = inFlow(node).map(withMargins);
  const inside =
    style.flexDirection === 'row'
      ? Math.max(0, ...kids)
      : kids.reduce((all, tall) => all + tall, 0) + num(style.gap) * Math.max(0, kids.length - 1);

  return Math.max(num(style.minHeight), inside + padding(style, 'Top') + padding(style, 'Bottom'));
}

function topNow(node: HTMLElement): number {
  const parent = node.parentElement;
  if (!isLaid(parent)) return movedBy(node);
  const [style, own] = [styleOf(parent), styleOf(node)];
  const start =
    topOf(parent) -
    (scrolls.get(parent)?.offset ?? 0) +
    padding(style, 'Top') +
    num(own.marginTop) +
    movedBy(node);
  if (style.flexDirection === 'row' || own.position === 'absolute') return start;
  const all = inFlow(parent);

  return all
    .slice(0, all.indexOf(node))
    .reduce((at, kid) => at + withMargins(kid) + num(style.gap), start);
}

const blank = HTMLElement.prototype.getBoundingClientRect;
HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
  if (!isLaid(this)) return blank.call(this);
  const [top, height] = [topOf(this), tallOf(this)];

  return { top, height, y: top, bottom: top + height, x: 0, left: 0, width: 353 } as DOMRect;
};

Object.assign(HTMLElement.prototype, {
  measureLayout(
    this: HTMLElement,
    within: HTMLElement,
    found: (x: number, y: number, wide: number, tall: number) => void,
  ) {
    found(0, topOf(this) - topOf(within), 353, tallOf(this));
  },
  measureInWindow(
    this: HTMLElement,
    found: (x: number, y: number, wide: number, tall: number) => void,
  ) {
    found(0, topOf(this), 353, tallOf(this));
  },
});

const most = (frame: Element) =>
  Math.max(0, tallOf(frame.firstElementChild as HTMLElement) - tallOf(frame as HTMLElement));

/** As a finger scrolls it; `settle` tells of it. */
export function scrollTo(frame: HTMLElement, y: number): void {
  const scroll = scrolls.get(frame);
  if (scroll == null) return;
  scroll.offset = Math.min(Math.max(0, y), most(frame));
  measureAgain();
}

/** Tells everything drawn where it is now, as often as that changes something, as a device does after a frame. */
export function settle(run: (told: () => void) => void): void {
  for (let pass = 0; pass < 12; pass += 1) {
    measureAgain();
    const tells: (() => void)[] = [];
    for (const [frame, scroll] of scrolls) {
      scroll.offset = Math.min(scroll.offset, most(frame));
      const { offset } = scroll;
      if (offset === scroll.told) continue;
      scroll.told = offset;
      tells.push(() => scroll.onScroll?.({ nativeEvent: { contentOffset: { y: offset } } }));
    }
    for (const [node, one] of tellers) {
      const within = isLaid(node.parentElement) ? topOf(node.parentElement) : 0;
      const y = topOf(node) - movedBy(node) - within;
      const layout = { x: 0, y, width: 353, height: tallOf(node) };
      const told = `${y}|${layout.height}`;
      if (one.told === told) continue;
      one.told = told;
      tells.push(() => one.onLayout({ nativeEvent: { layout } }));
    }
    if (tells.length === 0) return;
    run(() => tells.forEach((tell) => tell()));
  }
  throw new Error('It never came to rest');
}

const attributes = ({ style, ...props }: DrawnProps) => ({
  'data-laid': JSON.stringify(flat(style)),
  'data-testid': props.testID,
  'data-pointers': props.pointerEvents,
  'aria-label': props.accessibilityLabel,
  'aria-checked': props.accessibilityState?.checked,
  'aria-selected': props.accessibilityState?.selected,
  'aria-busy': props.accessibilityState?.busy,
  'aria-hidden': props.accessibilityElementsHidden,
  role: props.accessibilityRole,
  onPointerDown: props.onPointerDown,
  onPointerUp: props.onPointerUp,
  onTouchStart: props.onTouchStart,
  onTouchEnd: props.onTouchEnd,
  onFocus: props.onFocus,
  'data-to-top': props.scrollsToTop,
});

function useOwn({ ref, onLayout, style }: DrawnProps) {
  const own = useRef<HTMLElement>(null);
  useImperativeHandle(ref, () => own.current, []);
  useLayoutEffect(() => {
    measureAgain();
    const node = own.current;
    if (node == null) return;
    const transform = flat(style).transform as { translateY?: Value | number }[] | undefined;
    moves.set(node, transform?.find((one) => one.translateY != null)?.translateY ?? 0);
    if (onLayout == null) return;
    tellers.set(node, { onLayout, told: tellers.get(node)?.told ?? '' });
  });
  useLayoutEffect(() => {
    const node = own.current;

    return () => {
      if (node == null) return;
      tellers.delete(node);
      moves.delete(node);
    };
  }, []);

  return own;
}

export function View(props: DrawnProps) {
  return createElement('div', { ...attributes(props), ref: useOwn(props) }, props.children);
}

export function Text(props: DrawnProps) {
  return createElement('span', { ...attributes(props), ref: useOwn(props) }, props.children);
}

export function Pressable(props: DrawnProps) {
  const { disabled, onPress, children } = props;

  return createElement(
    'button',
    { ...attributes(props), type: 'button', disabled, onClick: onPress, ref: useOwn(props) },
    children,
  );
}

export function ScrollView({
  ref,
  contentContainerStyle,
  onContentSizeChange: sized,
  children,
  ...props
}: DrawnProps) {
  const own = useOwn(props);
  const { onScroll } = props;
  const from = props.contentOffset?.y ?? 0;
  useLayoutEffect(() => {
    const frame = own.current;
    if (frame == null) return;
    scrolls.set(frame, { offset: from, told: from });

    return () => void scrolls.delete(frame);
  }, [own, from]);
  useLayoutEffect(() => {
    const scroll = own.current == null ? null : scrolls.get(own.current);
    if (scroll != null) scroll.onScroll = onScroll;
  });
  // Animated's lets go of the device's list with each drawing: what is in it cannot move it while it settles, even by a handle it kept.
  const there = useRef(false);
  useLayoutEffect(() => {
    there.current = true;

    return () => {
      there.current = false;
    };
  });
  useImperativeHandle(ref, () => ({
    scrollTo: ({ y }: { y: number }) => {
      if (there.current && own.current != null) scrollTo(own.current, y);
    },
    getInnerViewRef: () => own.current?.firstElementChild,
    getNativeScrollRef: () => (there.current ? own.current : null),
  }));

  return createElement(
    'div',
    { ...attributes(props), ref: own },
    createElement(
      View,
      {
        style: contentContainerStyle,
        onLayout: (event: object) => {
          const { nativeEvent } = event as { nativeEvent: { layout: { height: number } } };
          sized?.(353, nativeEvent.layout.height);
        },
      },
      children,
    ),
  );
}

const numberOf = (one: Value | number) => (typeof one === 'number' ? one : one.now());

/** Animated's sums, done whenever they are asked for. */
class Value {
  now: () => number;
  constructor(at: number | (() => number)) {
    this.now = typeof at === 'number' ? () => at : at;
  }
  setValue(at: number) {
    this.now = () => at;
    measureAgain();
  }
  interpolate({
    inputRange: [from = 0, to = 1],
    outputRange: [first, last],
    extrapolate,
  }: {
    inputRange: number[];
    outputRange: unknown[];
    extrapolate?: string;
  }) {
    return new Value(() => {
      const part = (this.now() - from) / (to - from);
      const held = extrapolate === 'clamp' ? Math.min(1, Math.max(0, part)) : part;

      return num(first) + held * (num(last) - num(first));
    });
  }
  addListener() {
    return '';
  }
  removeListener() {}
  stopAnimation() {}
}
const sum =
  (work: (one: number, other: number) => number) => (one: Value | number, other: Value | number) =>
    new Value(() => work(numberOf(one), numberOf(other)));
interface Going {
  start: (done?: (end: { finished: boolean }) => void) => void;
  stop: () => void;
}
const atOnce = (go: () => void): Going => ({
  start: (done) => {
    go();
    done?.({ finished: true });
  },
  stop: () => undefined,
});
const ends = (value: Value, { toValue }: { toValue: number }) =>
  atOnce(() => value.setValue(toValue));
const all = (each: Going[]) => atOnce(() => each.forEach((one) => one.start()));
export const Animated = {
  Value,
  subtract: sum((one, other) => one - other),
  divide: sum((one, other) => one / other),
  multiply: sum((one, other) => one * other),
  View,
  Text,
  ScrollView,
  createAnimatedComponent: <T,>(part: T) => part,
  event:
    (
      [{ nativeEvent }]: [{ nativeEvent: { contentOffset: { y: Value } } }],
      { listener }: { listener?: (event: object) => void },
    ) =>
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      nativeEvent.contentOffset.y.setValue(event.nativeEvent.contentOffset.y);
      listener?.(event);
    },
  timing: ends,
  spring: ends,
  parallel: all,
  sequence: all,
};
export const AccessibilityInfo = {
  isReduceMotionEnabled: () => Promise.resolve(true),
  isScreenReaderEnabled: () => Promise.resolve(false),
  addEventListener: () => ({ remove: () => undefined }),
};
export const BackHandler = { addEventListener: () => ({ remove: () => undefined }) };
export const Dimensions = { get: () => device };
export const Easing = { out: (one: unknown) => one, cubic: () => 0, bezier: () => () => 0 };
export const Keyboard = {
  isVisible: () => false,
  addListener: () => ({ remove: () => undefined }),
  dismiss: () => undefined,
};
export const PixelRatio = { get: () => 2, roundToNearestPixel: (size: number) => size };
export const Platform = {
  OS: 'ios',
  select: ({ ios, native, default: usual }: Record<string, unknown>) => ios ?? native ?? usual,
};
export const StyleSheet = {
  create: <T,>(styles: T) => styles,
  flatten: flat,
  absoluteFill: { position: 'absolute' },
  hairlineWidth: 1,
};
export const TextInput = { State: { currentlyFocusedInput: () => null as unknown } };
export const useWindowDimensions = () => ({ ...device });
