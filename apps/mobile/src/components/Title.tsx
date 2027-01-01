import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  PixelRatio,
  Platform,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
} from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { type WeightName } from '../theme/fonts.ts';
import {
  atAccessibilitySizes,
  cutRoom,
  type DrawnTitle,
  drawsBelowScale,
  fitWordsAt,
  lineStart,
  piecesIn,
  reportTitle,
  titleCapKey,
  titleCapOn,
  titleSize,
  windowAt,
  wordsIn,
  wordsRoomKey,
  wholeWordsDrawing,
  wholePixelRoom,
  wordsSlot,
} from '../layout/textSize.ts';
import { useWindowFrame } from '../layout/useLayout.ts';
import { Text, TitleCap, type TextProps } from './Text.tsx';

type WholeWordsProps = TextProps & { size: number; children: string };

interface WordsLook {
  weight?: WeightName | undefined;
  style?: StyleProp<TextStyle> | undefined;
  /** The width the texts have, known from the container, so the size does not wait on seeing a text wrap. */
  room?: number | undefined;
  /** Measures each word in pieces split after a hyphen it already has, where the platform's line may break without breaking a word (sc-69816, sc-126524). */
  breakAfterHyphens?: boolean | undefined;
  /** The line height as a share of the size, where a text keeps one other than the kit's (sc-102956). */
  line?: number | undefined;
  /** The start is a title's own size, which draws scaled; only a step down from it draws unscaled (sc-140670). */
  titleStart?: boolean | undefined;
}

/** Each of these words drawn hidden and unbounded, to know how wide it is before anything that shows it is laid out. */
export function MeasuredWords({
  words,
  onWidth,
  ...look
}: Pick<
  TextProps,
  'size' | 'weight' | 'family' | 'style' | 'maxFontSizeMultiplier' | 'allowFontScaling'
> & {
  words: readonly string[];
  onWidth: (word: string, width: number) => void;
}) {
  return (
    // Measured at their own size, never under a title's cap, or a stepped-down title would measure smaller and step up again.
    <TitleCap.Provider value={null}>
      <View
        style={styles.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {[...new Set(words)].map((word) => (
          <Text
            // A new Text per size and start, so a layout read at the last one is never filed under this one when the title's cap moves (sc-69816, sc-74113).
            key={`${look.size ?? ''}|${look.maxFontSizeMultiplier ?? 1}|${word}`}
            {...look}
            style={[look.style, styles.word]}
            onLayout={(event) => onWidth(word, event.nativeEvent.layout.width)}
            accessible={false}
          >
            {word}
          </Text>
        ))}
      </View>
    </TitleCap.Provider>
  );
}

/** Each of `words` measured hidden in `weight` (SemiBold unless said) at exactly `start`, unscaled: its width, or undefined until it has been laid out. Widths filed in `kept` outlive the caller, and stand until it measures its own. Take useDrawnWidths instead for words drawn in a look of their own (a style, a medium weight) or scaled by the OS from `size`. */
export function useMeasuredAt(
  start: number,
  words: readonly string[],
  kept?: Map<string, number>,
  weight: 'regular' | 'semibold' | 'bold' = 'semibold',
): { widths: (number | undefined)[]; measure: ReactNode } {
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});

  return {
    widths: words.map((word) => measured[`${start}|${word}`] ?? kept?.get(`${start}|${word}`)),
    measure: (
      <MeasuredWords
        words={words}
        size={start}
        weight={weight}
        allowFontScaling={false}
        onWidth={(word, width) => {
          const key = `${start}|${word}`;
          kept?.set(key, width);
          setMeasured((now) => (now[key] === width ? now : { ...now, [key]: width }));
        }}
      />
    ),
  };
}

/** Each piece of `texts` measured hidden as drawn at `start` in `look`, scaled by the OS from `size` when the look allows it, split after a hyphen where the platform breaks there, and a text's widest piece there (sc-131078). Take useMeasuredAt for plain words at exactly `start`, unscaled. */
export function useDrawnWidths(
  texts: readonly string[],
  size: number,
  start: number,
  look: Pick<TextProps, 'weight' | 'style' | 'allowFontScaling'>,
) {
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const pieces = piecesIn(texts, Platform.OS);
  const at = (piece: string) => measured[`${start}|${piece}`];

  return {
    ready: pieces.every((piece) => at(piece) != null),
    widest: (text: string) =>
      Math.max(0, ...piecesIn([text], Platform.OS).map((piece) => at(piece) ?? 0)),
    measure: (
      <MeasuredWords
        words={pieces}
        {...look}
        size={size}
        maxFontSizeMultiplier={start / size}
        onWidth={(piece, width) => {
          const key = `${start}|${piece}`;
          setMeasured((now) => (now[key] === width ? now : { ...now, [key]: width }));
        }}
      />
    ),
  };
}

/** One size for several texts, from their words measured hidden at `start`, never below `size` (sc-13496). */
export function useWholeWords(
  size: number,
  start: number,
  texts: readonly string[],
  look: WordsLook = {},
) {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const belowScale = drawsBelowScale(Platform.OS, fontScale);
  const words = look.breakAfterHyphens ? piecesIn(texts, Platform.OS) : wordsIn(texts);
  const given = look.room != null && look.room > 0 ? look.room : undefined;
  const inWindow = windowAt(windowWidth, useWindowFrame().width);
  const roomKey = wordsRoomKey(start, inWindow, given);
  const seenKey = `${roomKey}|${texts.join('\n')}`;
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const [room, setRoom] = useState<{ key: string; width: number } | null>(null);
  const [reported, setReported] = useState<number | null>(null);
  const [seen, setSeen] = useState<{ key: string; width: number } | null>(null);
  const [cut, setCut] = useState<{ key: string; width: number } | null>(null);
  const widths = words.map((word) => measured[`${start}|${word}`]).filter((width) => width != null);
  const natural = texts.map((text) => measured[`${start}|${text}`]);
  // A text drawn at the start is as wide as its room only when it wrapped, so a narrower reading says nothing of the room.
  const wrapped =
    seen?.key === seenKey && natural.some((width) => width != null && width > seen.width + 0.5);
  const slot = wordsSlot(
    {
      wrapped: wrapped ? seen.width : null,
      kept: room,
      reported: given ?? reported,
    },
    start,
    inWindow,
    given,
  );
  const atStart = belowScale
    ? words.map((word) => measured[`at|${start}|${word}`]).filter((width) => width != null)
    : widths;
  const fitted = slot > 0 && widths.length === words.length && atStart.length === words.length;
  // A width read back can hide a word the platform's line will not fit, so a word the drawn lines cut narrows the room to them (sc-131074).
  const proven = cut?.key === seenKey ? Math.min(slot, cut.width) : slot;
  const fitsIn = Platform.OS === 'android' ? wholePixelRoom(proven, PixelRatio.get()) : proven;
  const scaledAt = look.titleStart ? start : size * fontScale;
  const drawn = fitted
    ? fitWordsAt(
        Platform.OS,
        fontScale,
        size,
        start,
        scaledAt,
        { scaled: Math.max(...widths), atStart: Math.max(...atStart) },
        fitsIn,
      )
    : start;

  // Kept under its `wordsRoomKey`, the start, window and reported room, so it outlives a change of the texts.
  if (wrapped && (room?.key !== roomKey || room.width !== seen.width)) {
    setRoom({ key: roomKey, width: seen.width });
  }

  const measure = (
    <MeasuredWords
      words={[...words, ...texts]}
      size={size}
      weight={look.weight ?? 'regular'}
      style={look.style ?? null}
      maxFontSizeMultiplier={start / size}
      onWidth={(word, width) => {
        setMeasured((current) => ({ ...current, [`${start}|${word}`]: width }));
      }}
    />
  );
  // Android draws the start smaller than it says, so the step down is taken from each piece at exactly the start (sc-131074).
  const measureAtStart = belowScale && (
    <MeasuredWords
      words={words}
      size={start}
      weight={look.weight ?? 'regular'}
      style={look.style ?? null}
      allowFontScaling={false}
      onWidth={(word, width) => {
        setMeasured((current) => ({ ...current, [`at|${start}|${word}`]: width }));
      }}
    />
  );

  const draw = wholeWordsDrawing(Platform.OS, fontScale, size, drawn, scaledAt, look.line);

  return {
    measure: (
      <>
        {measure}
        {measureAtStart}
      </>
    ),
    naturalWidth: (text: string) => measured[`${start}|${text}`],
    drawnAtStart: drawn === start,
    drawn,
    /** The props to draw the text with: its size, its scaling and its line height (sc-131078). */
    draw,
    maxFontSizeMultiplier: drawn / size,
    /** A text given a `room` is not drawn until it is fitted, so no frame cuts a word; one given no room never waits (sc-69816). */
    pending: look.room !== undefined && !fitted,
    // A box rounded a fraction short of its last line has iOS draw that line's words clipped on the line above (sc-69816).
    lineHeight: draw.lineHeight,
    /** The width each of the texts has, whatever the texts say, until its container reports another. */
    room: setReported,
    /** The width a text drawn at the start was laid out at, its room if it wrapped. */
    seen: (width: number) => setSeen({ key: seenKey, width }),
    /** The lines a text drawn with `draw` was laid out in. */
    lines: (lines: readonly { text: string; width: number }[]) => {
      const width = cutRoom(lines);
      if (width != null && !(cut?.key === seenKey && cut.width <= width))
        setCut({ key: seenKey, width });
    },
  };
}

/** Steps down from `start` rather than break a word, never below `size` (sc-13496). */
export function WholeWords({
  size,
  start,
  children,
  onLayout,
  onTextLayout,
  onDrawn,
  room,
  breakAfterHyphens,
  line,
  titleStart,
  ...rest
}: WholeWordsProps & {
  start: number;
  onDrawn?: ((size: number) => void) | undefined;
  room?: number | undefined;
  breakAfterHyphens?: boolean | undefined;
  line?: number | undefined;
  titleStart?: boolean | undefined;
}) {
  const words = useWholeWords(size, start, [children], {
    weight: rest.weight,
    style: rest.style,
    room,
    breakAfterHyphens,
    line,
    titleStart,
  });
  const { lineHeight, ...draw } = words.draw;
  const drawnSize = words.maxFontSizeMultiplier * size;

  useEffect(() => onDrawn?.(drawnSize), [onDrawn, drawnSize]);

  return (
    <>
      {words.measure}
      <Text
        {...rest}
        // A new size mounts a new Text, so iOS never draws one size in the box laid out for another (sc-69816).
        key={drawnSize}
        {...draw}
        lineAsDrawn
        style={[rest.style, { lineHeight }, words.pending && styles.pending]}
        onLayout={(event) => {
          onLayout?.(event);
          if (words.drawnAtStart) words.seen(event.nativeEvent.layout.width);
        }}
        onTextLayout={(event) => {
          onTextLayout?.(event);
          words.lines(event.nativeEvent.lines);
        }}
      >
        {children}
      </Text>
    </>
  );
}

/** A text at its size × the text size, its words wrapping whole, hidden until fitted to `room` (sc-92315). */
export function ScaledWords({
  size,
  scale,
  ...rest
}: Omit<ComponentProps<typeof WholeWords>, 'start' | 'breakAfterHyphens'> & { scale: number }) {
  return <WholeWords size={size} start={size * scale} breakAfterHyphens {...rest} />;
}

/** A text as it was below the accessibility sizes; from AX1 at its size × the text size, wrapping between words, stepping down alone while its widest word is wider than `room`, never under its size (sc-92315, sc-135108). Without a `room`, as where the text sets its container's width, it reads one from its own first wrap (sc-204108). */
export function GrownWords({
  size,
  room,
  children,
  ...rest
}: WholeWordsProps & { room?: number | undefined }) {
  const { fontScale } = useWindowDimensions();

  if (!atAccessibilitySizes(fontScale)) {
    return (
      <Text size={size} {...rest}>
        {children}
      </Text>
    );
  }

  return (
    <CappedWholeWords size={size} room={room} breakAfterHyphens {...rest}>
      {children}
    </CappedWholeWords>
  );
}

/** Grows with the text up to a title's cap, and no larger than `under` when given, then steps down rather than break a word, never below `size` (sc-67338). */
export function CappedWholeWords({
  under = Infinity,
  ...props
}: WholeWordsProps & {
  under?: number | undefined;
  onDrawn?: ((size: number) => void) | undefined;
  room?: number | undefined;
  breakAfterHyphens?: boolean | undefined;
  line?: number | undefined;
}) {
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap);

  return <WholeWords {...props} start={lineStart(props.size, fontScale, cap ?? Infinity, under)} />;
}

/** Grows less than other text at the accessibility sizes, and steps down rather than break a word (sc-13496). */
export function Title({
  size,
  grows = true,
  ...rest
}: WholeWordsProps & {
  onDrawn?: ((size: number) => void) | undefined;
  room?: number | undefined;
  line?: number | undefined;
  /** False where a title keeps its default size at every text size, as Guests' on its side with the actions under it (sc-67659). */
  grows?: boolean | undefined;
}) {
  const { fontScale } = useWindowDimensions();

  return (
    <WholeWords
      weight="bold"
      {...rest}
      size={size}
      start={grows ? titleSize(size, fontScale) : size}
      titleStart
    />
  );
}

/** Where a page's title says the size it drew at, so the frame caps what is under it there (sc-67338). */
export const PageTitleDrawn = createContext<((size: number) => void) | undefined>(undefined);

export function usePageTitleDrawn() {
  return useContext(PageTitleDrawn);
}

/** A page's title drawn in the frame's body, as an event area's, which tells the frame the size it drew at (sc-67338). */
export function BodyTitle(
  props: WholeWordsProps & {
    room?: number | undefined;
    grows?: boolean | undefined;
    line?: number | undefined;
  },
) {
  return <Title {...props} onDrawn={usePageTitleDrawn()} />;
}

/** The size a page's title of `size` drew at, for the page `at`; until it says, the size it will draw at unless a word steps it down (sc-67338). */
export function useTitleCap(at: string, size: number) {
  const { fontScale } = useWindowDimensions();
  const key = titleCapKey(at, fontScale);
  const [drawn, setDrawn] = useState<DrawnTitle | null>(null);
  const onDrawn = useCallback(
    (next: number) => setDrawn((now) => reportTitle(now, key, next)),
    [key],
  );

  return { ...titleCapOn(drawn, key, size, fontScale), onDrawn };
}

/** A menu row's words: main's text at the standard sizes; from AX1 no larger than the page title, wrapping between words, a piece too wide for its line stepping down until it fits whole (sc-75213, sc-78219). */
export function MenuWords({
  size,
  weight,
  style,
  accessible = false,
  accessibilityRole,
  grows = true,
  children,
}: {
  size: number;
  weight: 'medium' | 'semibold' | 'bold';
  style?: StyleProp<TextStyle>;
  accessible?: boolean;
  accessibilityRole?: 'header';
  grows?: boolean;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const look = { size, weight, accessible, accessibilityRole, style };
  const fill = grows && styles.words;

  if (!atAccessibilitySizes(fontScale)) {
    return (
      <Text {...look} style={[fill, style]}>
        {children}
      </Text>
    );
  }

  return (
    <View style={fill} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      <CappedWholeWords {...look} room={room} breakAfterHyphens>
        {children}
      </CappedWholeWords>
    </View>
  );
}

const styles = StyleSheet.create({
  // Each word at its full size, unbounded, so a text can be sized before any of it breaks a word.
  measure: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 10000,
    alignItems: 'flex-start',
    opacity: 0,
  },
  // A caller's stretch or flex would make a word as wide as the box above, and every text would step down to its floor (sc-37693); a caller's width, as This week's row title gives its text, would make every word as wide as the room, and none would step down (sc-131075).
  word: { flex: 0, alignSelf: 'flex-start', width: 'auto' },
  pending: { opacity: 0 },
  // Grows across a row and stretches down a column, where flex 1 would leave it no height.
  words: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
});
