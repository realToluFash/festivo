import { type ReactNode, type Ref, type RefCallback, useRef } from 'react';
import {
  Platform,
  type StyleProp,
  StyleSheet,
  Switch,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { OnMark, useUnbroken } from '../writeToGuests/WriteList.tsx';
import { dayWords } from './automaticLines.ts';
import type { Receipt } from './automaticReceipt.ts';
import type { Message, Paid, State } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { longestWordAt } from '../../kit/longestWord.ts';
import { FADE_HIGH } from './moreFade.ts';

export const INK2 = tokens.colorInkSecondary;
export const HEED = tokens.colorAttentionText;

/** What a layer opens from, so that the focus and the place go back to it, and where a line comes that has to be seen. */
export type Way =
  | 'summary'
  | 'rules'
  | 'saved'
  | 'reminders.setDate'
  | `${Message}.${'card' | 'heading' | 'switch' | 'preview' | 'channels'}`
  | `${Paid}.unsaved`
  | `inbox.${Receipt}`
  | 'before.who'
  | WhoWay;
/** In Who it reached: its title, its list's heading, what is pressed there, the review of a resend, its card's heading and the way to its lists, and a guest by name. */
export type WhoWay =
  `who${'' | '.list' | '.filter' | '.resend' | '.review' | '.card' | '.lists'}` | `guest.${string}`;
export type Hold = (way: Way) => RefCallback<ViewInstance>;

/** iOS's two largest steps, where a mark beside words would leave too little of their line: it stands over them. */
export const marksOver = (textScale: number): boolean => textScale >= 3;

/** A sentence with its day kept on one line, until larger text needs every place to break, or at every size where its words step down instead. */
export function useDayHeld(steps = false): (words: string, day: string) => string {
  const speech = useWords();
  const unbroken = useUnbroken();

  return (words, day) => {
    const date = dayWords(speech, day);

    return words.replace(date, steps ? date.replaceAll(' ', '\u00a0') : unbroken(date));
  };
}

/** A switch as wide as its row's target. The picture takes no press of its own, or it would turn before its question is answered. */
export function SwitchPicture({ on, off = false }: { on: boolean; off?: boolean }) {
  return (
    <View
      style={off && styles.blocked}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Switch
        value={on}
        trackColor={{ true: tokens.colorAccent, false: tokens.colorInsetBorder }}
        // Android's keyboard stops on a switch that is on offer, though its row is the one that is pressed.
        {...(Platform.OS === 'android' ? { thumbColor: tokens.colorCard, disabled: true } : {})}
      />
    </View>
  );
}

export function StateWord({ state }: { state: State }) {
  const { t } = useWords();
  const side = useMarkSize(16);
  if (state === 'on') return <OnMark word={t('eventMessages.automatic.on')} />;
  const word = (
    <Words size={15} line={1.3} ink={INK2}>
      {t('eventMessages.automatic.off')}
    </Words>
  );
  if (state === 'plainOff') return word;

  return (
    <View style={styles.state}>
      <View style={[styles.ring, { width: side, height: side, borderRadius: side / 2 }]} />
      {word}
    </View>
  );
}

/** What a card says on the left and the way in on the right. Its press is its own row's height and no more, as the next row's begins there. */
export function LinkRow({
  words,
  link,
  whole = false,
  spoken,
  onPress,
  ref,
  testID,
}: {
  words: string;
  link: string;
  /** Where both do not fit on one line, the words keep theirs and the link goes under them. */
  whole?: boolean;
  spoken: string;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const stacked = useStacked();
  const scale = useTextScale();
  const mark = useMarkSize(16);
  const label = useRef<TextHandle>(null);

  return (
    <View
      ref={useWholeRow()}
      collapsable={false}
      style={[styles.row, stacked && styles.rowStacked]}
    >
      <Words
        size={15}
        ink={INK2}
        figures
        accessible
        style={
          !stacked &&
          (whole ? styles.ownLine : [styles.grow, { minWidth: longestWordAt(15 * scale, words) }])
        }
      >
        {words}
      </Words>
      <Pressable
        ref={ref}
        label={label}
        onPress={onPress}
        hitSlop={{ left: 12, right: 12 }}
        style={({ pressed }) => [
          styles.link,
          whole && !stacked && styles.atEnd,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        testID={testID}
      >
        <PillWords
          ref={label}
          size={15}
          weight="semibold"
          ink={tokens.colorAccent}
          style={styles.shrink}
        >
          {link}
        </PillWords>
        <KitMark name="chevron" size={mark} ink={tokens.colorAccent} weight={2.4} />
      </Pressable>
    </View>
  );
}

export function FactLine({
  glyph,
  strong = false,
  heard = true,
  children,
  ref,
  testID,
}: {
  glyph: 'warn' | 'clock' | 'tick' | 'info';
  strong?: boolean;
  /** Not where the switch beside it says the same words. */
  heard?: boolean;
  children: string;
  ref?: Ref<ViewInstance>;
  testID?: string;
}) {
  const mark = useMarkSize(14);
  const ink = glyph === 'warn' ? HEED : strong ? tokens.colorInk : INK2;

  return (
    <View
      ref={ref}
      style={styles.fact}
      accessibilityElementsHidden={!heard}
      importantForAccessibility={heard ? 'auto' : 'no-hide-descendants'}
      testID={testID}
    >
      <AtFirstLine on words={13} line={1.4} mark={mark}>
        {glyph === 'clock' ? (
          <MessageGlyph name="clock" size={mark} ink={ink} weight={2.2} />
        ) : (
          <KitMark name={glyph} size={mark} ink={ink} weight={2.2} />
        )}
      </AtFirstLine>
      <Words
        size={13}
        line={1.4}
        weight={strong ? 'semibold' : 'regular'}
        ink={strong ? tokens.colorInk : INK2}
        figures
        accessible={heard}
        style={styles.grow}
      >
        {children}
      </Words>
    </View>
  );
}

const SAPPHIRE = ['#1B3FB5', '#2A62E8'] as const;

/** Something to know, in one line. The kit fills no notice with this jewel yet. */
export function NoteLine({ children, testID }: { children: string; testID: string }) {
  const mark = useMarkSize(16);

  return (
    <View style={styles.note} testID={testID}>
      <AtFirstLine on words={13} line={1.35} mark={mark}>
        <KitMark name="info" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
      </AtFirstLine>
      <Words
        size={13}
        line={1.35}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        accessible
        style={styles.grow}
      >
        {children}
      </Words>
    </View>
  );
}

export function SmallHead({ children, header = true }: { children: string; header?: boolean }) {
  return (
    <Words
      size={13}
      weight="semibold"
      ink={INK2}
      accessible
      accessibilityRole={header ? 'header' : undefined}
      style={styles.smallHead}
    >
      {children}
    </Words>
  );
}

/** A sentence of a sheet: 15 on 1.45. */
export function Prose({
  soft = false,
  style,
  children,
}: {
  soft?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Words
      size={15}
      line={1.45}
      ink={soft ? INK2 : tokens.colorInk}
      figures
      accessible
      style={style}
    >
      {children}
    </Words>
  );
}

const FADES = {
  page: 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 30px)',
  card: 'linear-gradient(180deg, rgba(255,255,255,0) 0px, #FFFFFF 40px)',
};

/** Over the foot of a body for as long as more of it follows. It is always there: iOS leaves a gradient made during a turn blank. */
export function MoreFade({ on, shown }: { on: keyof typeof FADES; shown: boolean }) {
  return (
    <View
      style={[
        styles.fade,
        { height: FADE_HIGH[on], backgroundImage: FADES[on], opacity: shown ? 1 : 0 },
      ]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  blocked: { opacity: 0.4 },
  state: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  ring: { borderWidth: 2, borderColor: BOARD.colorReplyGrey },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
  },
  // No flexGrow: Yoga takes a row's only child that grows and shrinks as 0 wide, so the row would never wrap.
  ownLine: { flexShrink: 1, flexBasis: 'auto' },
  atEnd: { marginLeft: 'auto' },
  rowStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  link: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingTop: 2 },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: SAPPHIRE[0],
    backgroundImage: `radial-gradient(ellipse 80% 130% at 0% 0%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 60%), linear-gradient(120deg, ${SAPPHIRE[0]} 0%, ${SAPPHIRE[1]} 100%)`,
    boxShadow: '0 6px 14px -8px rgba(27,63,181,0.6)',
  },
  smallHead: { paddingHorizontal: 4 },
});
