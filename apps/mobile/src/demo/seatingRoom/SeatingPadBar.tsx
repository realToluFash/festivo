import {
  Animated,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PillWords, Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import type { PadBar, PadPress } from './seatingPadBar.ts';
import { pressWaits } from './seatingRoomBar.ts';
import { DETAIL_INK, TWICE } from './SeatingRoomBar.tsx';
import { PadFacts, usePadGrown } from './SeatingPadWords.tsx';
import { tied } from './seatingRoomWords.ts';
import { usePassing } from './usePassing.ts';

const FOOT_WIDE = 500;
/** With **Review seats** beside its line. */
const REVIEW_WIDE = 520;

/** What just happened, or what the next press does. A line with one press is a pill; anything longer has its presses under it. */
export function SeatingPadBar({
  bar,
  busy,
  saving,
  style,
  onPress,
  onGone,
}: {
  bar: PadBar;
  /** Nothing can be sent: a save is on its way, or there is no connection. */
  busy: boolean;
  saving: boolean;
  /** The strip over the room that it stands in. */
  style: StyleProp<ViewStyle>;
  onPress: (press: PadPress) => void;
  onGone: () => void;
}) {
  const { stays, words, detail, presses, at } = bar;
  const grown = usePadGrown();
  const passing = usePassing(onGone, stays);
  const under = detail != null || presses.length > 1;
  const waits = (press: PadPress) => pressWaits(press, { busy, saving });
  useReadOut([words, detail].filter((part) => part != null).join(' '));
  const buttons = presses.map(({ press, label }) => (
    <Pressable
      key={press}
      onPress={() => onPress(press)}
      disabled={waits(press)}
      style={({ pressed }) => [styles.target, (pressed || waits(press)) && styles.waits]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: waits(press) }}
      testID={`demo.seatingPad.bar.${press}`}
    >
      <View style={[styles.press, at === 'foot' && styles.pressTall]}>
        <PillWords
          size={14}
          line={1.2}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          maxFontSizeMultiplier={TWICE}
        >
          {label}
        </PillWords>
      </View>
    </Pressable>
  ));

  return (
    <View style={[styles.strip, style]} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.bar,
          at === 'top' ? styles.top : styles.foot,
          presses.some(({ press }) => press === 'review') && styles.review,
          under && styles.under,
          presses.length === 0 && (at === 'top' ? styles.topAlone : styles.footAlone),
          passing.style,
        ]}
        {...passing.touches}
        testID="demo.seatingPad.bar"
      >
        <Words
          size={15}
          line={at === 'top' ? 1.25 : 1.4}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          accessible
          accessibilityRole={presses.some(({ press }) => press === 'retry') ? 'alert' : undefined}
          maxFontSizeMultiplier={TWICE}
          style={!under && styles.words}
        >
          {tied(words)}
        </Words>
        {!under && buttons}
        {under && (
          <View style={styles.presses}>
            {detail != null && (
              <PadFacts
                size={14}
                line={1.35}
                ink={DETAIL_INK}
                figures
                accessible
                maxFontSizeMultiplier={TWICE}
                style={grown ? styles.detailOver : styles.detail}
              >
                {detail}
              </PadFacts>
            )}
            {buttons}
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute' },
  waits: { opacity: tokens.opacityPressed },
  bar: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: tokens.colorInk,
    boxShadow: BOARD.shadowCard,
  },
  top: { minHeight: 48, paddingVertical: 2, paddingLeft: 16, paddingRight: 6, borderRadius: 24 },
  topAlone: { paddingRight: 16 },
  foot: {
    maxWidth: FOOT_WIDE,
    paddingVertical: 8,
    paddingLeft: 18,
    paddingRight: 10,
    borderRadius: 22,
  },
  review: { maxWidth: REVIEW_WIDE },
  footAlone: { paddingVertical: 14, paddingRight: 18 },
  under: {
    width: '100%',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
    paddingTop: 14,
    paddingBottom: 10,
    paddingRight: 12,
  },
  words: { flexShrink: 1, minWidth: 0 },
  detail: { flex: 1, minWidth: 0 },
  /** The presses go under it. */
  detailOver: { width: '100%' },
  presses: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  target: { minHeight: tokens.sizeHit, flexShrink: 0, justifyContent: 'center' },
  press: {
    minHeight: 36,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  pressTall: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20 },
});
