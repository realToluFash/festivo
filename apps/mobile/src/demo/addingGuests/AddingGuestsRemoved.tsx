import type { Ref } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PillWords, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** Who has just been removed, and the way to have them back. It has no timer. */
export function RemovedStrip({
  words,
  wordsRef,
  undoSaid,
  undoRef,
  onUndo,
  inRows = false,
  style,
  testID,
}: {
  words: string;
  wordsRef?: Ref<TextHandle>;
  undoSaid: string;
  undoRef?: Ref<ViewInstance>;
  onUndo: () => void;
  /** Among a review's rows its words keep the chosen size, and Undo goes under where they start. */
  inRows?: boolean;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const Line = inRows ? Words : Wording;

  return (
    <View
      style={[
        styles.strip,
        stacked && styles.stacked,
        stacked && inRows && styles.stackedInRows,
        style,
      ]}
      testID={`${testID}.removed`}
    >
      <Line
        ref={wordsRef ?? null}
        size={15}
        line={1.35}
        accessible
        style={stacked ? null : styles.grow}
      >
        {words}
      </Line>
      <Pressable
        ref={undoRef}
        onPress={onUndo}
        style={({ pressed }) => [
          styles.undo,
          stacked && inRows && styles.undoUnder,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={undoSaid}
        testID={`${testID}.undo`}
      >
        <PillWords size={15} line={1.2} weight="semibold" ink={tokens.colorAccent}>
          {t('toast.undo')}
        </PillWords>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: BOARD.colorTrackStrip,
  },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingTop: 10 },
  stackedInRows: { gap: 2, paddingTop: 12, paddingBottom: 8 },
  undo: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  undoUnder: {
    alignSelf: 'flex-start',
    marginLeft: -12,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
});
