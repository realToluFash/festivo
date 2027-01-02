import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  type LayoutChangeEvent,
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Measured } from '../../components/Measured.tsx';
import {
  AtFirstLine,
  Hairline,
  Mark,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { SteadyWords, type Turns } from '../SteadyWords.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { useBusyInBrowser } from './useBusyInBrowser.ts';
import { type CheckRow, unbroken } from './writeLines.ts';

export const RULE = '#E3E3EA';
const INK2 = tokens.colorInkSecondary;

export function Card({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View collapsable={false} style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

/** What a pill needs over and under it to be 44 points to press, or 48 on Android. Its row grows by none of it. */
export function pressRound(pill: number, os: typeof Platform.OS) {
  const more = ((os === 'android' ? 48 : 44) - pill) / 2;

  return { paddingVertical: more, marginVertical: -more };
}

export const PRESS_ROUND = pressRound(36, Platform.OS);

const BUTTON = {
  main: tokens.colorInkOnDark,
  tint: tokens.colorAccent,
  off: tokens.colorInkTertiary,
} as const;

export function WideButton({
  label,
  kind,
  glyph,
  hugs = false,
  tall = false,
  low = false,
  shares = false,
  starts = false,
  over = false,
  turns,
  dim,
  busy = false,
  spoken = label,
  described,
  onPress,
  onPressIn,
  onPressOut,
  onFocus,
  ref,
  testID,
}: {
  label: string;
  kind: keyof typeof BUTTON;
  glyph?: KitGlyph;
  hugs?: boolean;
  tall?: boolean;
  low?: boolean;
  /** Half of a row it has with another. */
  shares?: boolean;
  /** Its words run to several lines, and each starts beside the glyph. */
  starts?: boolean;
  /** As wide as its card, its glyph over its words, which have the whole width. */
  over?: boolean;
  /** All it says in turn, and the width there is for the button. */
  turns?: Turns;
  /** What it was pressed for is on its way or done: it keeps its colour this faint, and does not answer. */
  dim?: number | undefined;
  /** It keeps the focus while what it was pressed for is on its way, and says that it is busy. */
  busy?: boolean;
  /** The button aloud, where it also says whose it is. */
  spoken?: string;
  /** What is read after that, with hints off too. */
  described?: string | undefined;
  onPress: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  onFocus?: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const ink = BUTTON[kind];
  const mark = useMarkSize(18);
  const off = kind === 'off';
  const rests = off || dim != null;
  const button = useRef<ViewInstance>(null);
  useImperativeHandle(ref, () => button.current as ViewInstance, []);
  useBusyInBrowser(button, busy);
  const stacked = useStacked();
  const look = { size: hugs || low ? 15 : 16, line: 1.25, weight: 'semibold', ink } as const;

  return (
    <Pressable
      ref={button}
      onPress={busy ? undefined : onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onFocus={onFocus}
      disabled={busy ? Platform.OS !== 'web' : rests}
      style={({ pressed }) => [
        styles.button,
        tall && styles.buttonTall,
        low && styles.buttonLow,
        hugs && styles.buttonHugs,
        shares && styles.buttonShares,
        starts && (stacked ? styles.buttonStarts : styles.buttonLines),
        over && styles.buttonOver,
        kind === 'main' && jewelled('violet', 18),
        kind === 'tint' && styles.buttonTint,
        off && styles.buttonOff,
        dim != null && { opacity: dim },
        pressed && !busy && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      {...(described != null && { accessibilityValue: { text: described } })}
      accessibilityState={{ disabled: rests || busy, busy }}
      {...(busy && { 'aria-busy': true })}
      testID={testID}
    >
      {glyph != null &&
        (starts && !over ? (
          <AtFirstLine on={stacked} words={look.size} line={look.line} mark={mark}>
            <KitMark name={glyph} size={mark} ink={ink} weight={2.2} />
          </AtFirstLine>
        ) : (
          <KitMark name={glyph} size={mark} ink={ink} weight={2.2} />
        ))}
      {stacked && turns != null && turns.wide > 0 ? (
        <SteadyWords
          {...look}
          centred
          all={turns.all}
          room={turns.wide - 2 * styles.button.paddingHorizontal}
        >
          {label}
        </SteadyWords>
      ) : stacked && !hugs && glyph == null ? (
        <WholeLine {...look} centred accessible={false} style={styles.buttonWhole}>
          {unbroken(label)}
        </WholeLine>
      ) : (
        <PillWords {...look} style={over || starts ? styles.shrink : styles.buttonWords}>
          {unbroken(label)}
        </PillWords>
      )}
    </Pressable>
  );
}

/** A bar's own pill: Send, Done. Off, it stays where it is and says that it cannot be pressed yet. */
export function BarPill({
  label,
  off = false,
  onPress,
  testID,
}: {
  label: string;
  off?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <View style={[styles.barPill, off ? styles.buttonOff : jewelled('violet', 10)]}>
        <PillWords
          size={15}
          line={1.25}
          weight="semibold"
          ink={off ? tokens.colorInkTertiary : tokens.colorInkOnDark}
        >
          {label}
        </PillWords>
      </View>
    </Pressable>
  );
}

export function LinkButton({
  label,
  spoken = label,
  hint,
  size = 15,
  weight = 'semibold',
  chevron = false,
  off = false,
  onPress,
  onFocus,
  ref,
  style,
  testID,
}: {
  label: string;
  spoken?: string;
  /** What is read after its name: where it leads. */
  hint?: string | undefined;
  size?: number;
  weight?: 'regular' | 'semibold';
  chevron?: boolean;
  off?: boolean;
  onPress: () => void;
  onFocus?: () => void;
  ref?: Ref<ViewInstance>;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const mark = useMarkSize(15);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onFocus={onFocus}
      disabled={off}
      hitSlop={6}
      style={({ pressed }) => [styles.link, style, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={hint}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <PillWords
        size={size}
        line={1.25}
        weight={weight}
        ink={off ? INK2 : tokens.colorAccent}
        style={styles.shrink}
      >
        {label}
      </PillWords>
      {chevron && <Mark name="chevron" size={mark} ink={tokens.colorAccent} weight={2.6} />}
    </Pressable>
  );
}

export function TickBox({ on, small = false }: { on: boolean; small?: boolean }) {
  const side = useMarkSize(small ? 17 : 22);

  return (
    <View
      style={[
        styles.tick,
        { width: side, height: side },
        small && styles.tickSmall,
        on && styles.tickOn,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {on && (
        <KitMark
          name="tick"
          size={Math.round(side * 0.62)}
          ink={tokens.colorInkOnDark}
          weight={3.2}
        />
      )}
    </View>
  );
}

/** An error beside what it is about, read out as it comes. */
export function ErrorLine({ words, testID }: { words: string; testID?: string }) {
  const mark = useMarkSize(15);
  useReadOut(words, { quietAtMount: true });

  return (
    <View style={styles.help} testID={testID}>
      <AtFirstLine on words={13} line={1.4} mark={mark}>
        <Mark name="warn" size={mark} ink={tokens.colorBrokenText} weight={2.4} />
      </AtFirstLine>
      <Words
        size={13}
        line={1.4}
        weight="semibold"
        ink={tokens.colorBrokenText}
        accessible
        accessibilityRole="alert"
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

export type HelpGlyph = KitGlyph | CheckRow['mark'];

export function MessageMark({
  name,
  size,
  ink = INK2,
  weight = 2,
}: {
  name: HelpGlyph;
  size: number;
  ink?: string;
  weight?: number;
}) {
  if (name === 'email') return <KitMark name="mail" size={size} ink={ink} weight={weight} />;
  if (name === 'page' || name === 'sms')
    return <MessageGlyph name={name} size={size} ink={ink} weight={weight} />;
  if (name === 'whatsapp') return <MessageGlyph name="wa" size={size} ink={ink} weight={weight} />;

  return <KitMark name={name} size={size} ink={ink} weight={weight} />;
}

export function HelpLine({
  words,
  glyph,
  size = 13,
  glyphSize = 14,
  testID,
}: {
  words: string;
  glyph?: HelpGlyph;
  size?: number;
  glyphSize?: number;
  testID?: string;
}) {
  const mark = useMarkSize(glyphSize);

  return (
    <View style={styles.help} testID={testID}>
      {glyph != null && (
        <AtFirstLine on words={size} line={1.4} mark={mark}>
          <MessageMark name={glyph} size={mark} />
        </AtFirstLine>
      )}
      <Words size={size} line={1.4} ink={INK2} accessible style={styles.shrink}>
        {words}
      </Words>
    </View>
  );
}

export function SectionWord({ children, count }: { children: string; count?: string | undefined }) {
  return (
    <Words size={15} weight="bold" accessible accessibilityRole="header" style={styles.section}>
      {children}
      {count != null && (
        <Words size={15} weight="semibold" ink={INK2}>
          {` · ${count}`}
        </Words>
      )}
    </Words>
  );
}

export interface BarProps {
  title: string;
  /** The title aloud, where it also says what is not on screen. */
  titleSaid?: string;
  titleRef?: ComponentProps<typeof Words>['ref'];
  /** False where the title is the first line of what scrolls. */
  titled?: boolean;
  /** For a title a host wrote, which its own field has whole. */
  titleLines?: number;
  event?: ReactNode;
  /** A line under the title for the eye alone: what it says is on the page. */
  under?: ReactNode;
  /** Between the two ends of a bar with no title, while all of it fits there. */
  middle?: ReactNode;
  /** Null where there is no way back, and one end closes it. */
  back: string | null;
  backRef?: Ref<ViewInstance>;
  onBack: () => void;
  /** No way back while a save is on its way. */
  waits?: boolean;
  end?: ReactNode;
  stacked: boolean;
  gutter: number;
  testID: string;
}

/** The words of a bar's title, for a page that gives them a row of their own over its bar. */
export function BarTitle({
  children,
  titleRef,
  said = children,
  titleLines,
  style,
  ...rest
}: Pick<ComponentProps<typeof Words>, 'nativeID' | 'line' | 'onTextLayout' | 'style'> &
  Pick<BarProps, 'titleRef'> & {
    said?: string;
    titleLines?: number | undefined;
    children: string;
  }) {
  return (
    <PillWords
      ref={titleRef}
      size={17}
      weight="bold"
      accessible
      accessibilityRole="header"
      accessibilityLabel={said}
      numberOfLines={titleLines}
      style={[styles.barTitle, titleLines != null && styles.barTitleCut, style]}
      {...rest}
    >
      {children}
    </PillWords>
  );
}

/** Both ends take the wider one's width, except where the title has a line of its own, as it does once they leave it no room for a word or for two lines. There, an end that does not fit beside the other goes under it. */
export function SheetBar({
  title,
  titleSaid = title,
  titleRef,
  titled = true,
  titleLines,
  event,
  under,
  middle,
  back,
  backRef,
  onBack,
  waits = false,
  end,
  stacked: large,
  gutter,
  testID,
}: BarProps) {
  const scale = useTextScale();
  const [widest, setWidest] = useState({ back: { scale, width: 0 }, end: { scale, width: 0 } });
  const [row, setRow] = useState(0);
  const [longest, setLongest] = useState(0);
  const [tallAt, setTallAt] = useState<string | null>(null);
  const drawnAt = `${title}|${scale}`;
  const wide = { back: widest.back.width, end: widest.end.width };
  const side = Math.max(wide.back, wide.end);
  const holds = (sides: number) => row === 0 || sides + 2 * styles.barRow.gap + longest <= row;
  // Whole words come first: a title leaves the middle for what the two sides leave it, as in iOS's own bar, and goes under them where that would break a word or take three lines.
  const stacked = large || tallAt === drawnAt || !holds(wide.back + wide.end);
  const even = side > 0 && holds(2 * side) && !stacked && [styles.sideEven, { minWidth: side }];
  const wider = (which: keyof typeof wide) => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width);
    setWidest((was) => ({
      ...was,
      [which]: {
        scale,
        width: was[which].scale === scale ? Math.max(was[which].width, width) : width,
      },
    }));
  };
  const close = under != null && !stacked;
  const ids = {
    back: `${testID}.backs`,
    title: `${testID}.titled`,
    event: `${testID}.named`,
    end: `${testID}.ends`,
  };
  const named = event != null && event !== false;
  const words = (
    <BarTitle
      titleRef={titleRef}
      nativeID={ids.title}
      line={close ? 1.2 : 1.3}
      said={titleSaid}
      titleLines={titleLines}
      onTextLayout={({ nativeEvent }) => {
        if (nativeEvent.lines.length > 2) setTallAt(drawnAt);
      }}
      style={named && under === undefined && !stacked && styles.barUnderEvent}
    >
      {title}
    </BarTitle>
  );
  const heading =
    under === undefined ? (
      words
    ) : (
      <View
        style={[
          styles.shrink,
          !stacked && styles.barTitles,
          close && styles.barClose,
          named && styles.barUnderEvent,
        ]}
      >
        {words}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {under}
        </View>
      </View>
    );

  return (
    <View
      experimental_accessibilityOrder={
        named ? [ids.back, ids.title, ids.event, ids.end] : undefined
      }
      style={{ paddingHorizontal: gutter }}
    >
      {named && (
        <View nativeID={ids.event} style={styles.barNamed} pointerEvents="none">
          {event}
        </View>
      )}
      {(titled ? !large : middle != null) && (
        <Measured>
          <View
            style={styles.barLongest}
            onLayout={(event) => setLongest(Math.ceil(event.nativeEvent.layout.width))}
          >
            {titled
              ? title.split(' ').map((word, at) => (
                  <PillWords key={`${at}|${word}`} size={17} line={1.3} weight="bold">
                    {word}
                  </PillWords>
                ))
              : middle}
          </View>
        </Measured>
      )}
      <View
        onLayout={(event) => setRow(event.nativeEvent.layout.width)}
        style={[styles.barRow, stacked && styles.barWraps, !large && styles.barMiddle]}
      >
        <View nativeID={ids.back} style={[styles.side, even]}>
          <View onLayout={wider('back')}>
            {back != null && (
              <LinkButton
                {...(backRef && { ref: backRef })}
                label={back}
                size={17}
                weight="regular"
                off={waits}
                onPress={onBack}
                style={styles.barBack}
                testID={`${testID}.back`}
              />
            )}
          </View>
        </View>
        {titled && !stacked && heading}
        {!titled && longest > 0 && holds(wide.back + wide.end) && middle}
        <View nativeID={ids.end} style={[styles.side, styles.sideEnd, even]}>
          <View onLayout={wider('end')}>{end}</View>
        </View>
      </View>
      {titled && stacked && <View style={styles.barUnder}>{heading}</View>}
    </View>
  );
}

/** Between two rows of a card, from the words to the card's own padding. */
export function Between({ inset, end = 16 }: { inset: number; end?: number }) {
  return (
    <View style={{ marginRight: end }}>
      <Hairline inset={inset} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  shrink: { flexShrink: 1, minWidth: 0 },
  card: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 26,
  },
  buttonTall: { minHeight: 52 },
  buttonLow: { minHeight: 44 },
  buttonHugs: { minHeight: 44, alignSelf: 'flex-start' },
  buttonShares: { flex: 1, paddingHorizontal: 12 },
  buttonLines: { paddingVertical: 7 },
  buttonStarts: { alignItems: 'flex-start', paddingVertical: 12, borderRadius: 24 },
  buttonOver: {
    alignSelf: 'stretch',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  buttonTint: { backgroundColor: tokens.colorAccentTint },
  buttonOff: { backgroundColor: '#EDEDF2' },
  buttonWords: { flexShrink: 1, textAlign: 'center' },
  buttonWhole: { flex: 1, minWidth: 0 },
  round: PRESS_ROUND,
  barPill: {
    minHeight: 36,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  link: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tick: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 6,
    backgroundColor: tokens.colorCard,
  },
  tickSmall: { borderRadius: 5 },
  tickOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  help: { maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  section: { paddingLeft: 4 },
  barNamed: { marginBottom: -8 },
  barUnderEvent: { marginVertical: 8 },
  barRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 8 },
  barBack: { minHeight: Platform.OS === 'android' ? 48 : 44 },
  barLongest: { alignSelf: 'flex-start' },
  barWraps: { flexWrap: 'wrap', rowGap: 4 },
  barMiddle: { alignContent: 'center' },
  barTitle: { flexShrink: 1, textAlign: 'center' },
  barTitles: { alignItems: 'center' },
  barClose: { marginVertical: 4 },
  /** Android draws a centred line it has cut a little wider than its box, and clips its first letter. */
  barTitleCut: { paddingHorizontal: Platform.OS === 'android' ? 6 : 0 },
  barUnder: { paddingBottom: 12 },
  side: { flexGrow: 1, flexShrink: 0, alignItems: 'flex-start' },
  sideEven: { flexBasis: 0 },
  sideEnd: { alignItems: 'flex-end' },
});
