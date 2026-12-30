import { StyleSheet, View } from 'react-native';

import { Words } from '../overviewStages/StageMarks.tsx';
import { useWholeRow } from '../pressedRow.tsx';
import { INK2, Pill, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { nobodyFound, story } from './seatingRoomWords.ts';

export interface NobodyProps {
  /** Those who have not said they are coming were left out of the search. */
  widens: boolean;
  onWiden: () => void;
}

export function NobodyFound({ widens, onWiden }: NobodyProps) {
  const { t } = useSpeech();

  return (
    <View ref={useWholeRow()} collapsable={false} style={styles.nobody}>
      <Words
        size={15}
        line={1.45}
        ink={INK2}
        accessible
        style={shared.centred}
        testID="demo.seatingRoom.nobody"
      >
        {nobodyFound(t, widens)}
      </Words>
      {widens && (
        <Pill
          kind="tint"
          glyph="plus"
          size={15}
          ranged
          label={story(t, 'includeUnsure')}
          onPress={onWiden}
          testID="demo.seatingRoom.include"
        />
      )}
    </View>
  );
}

export const NOBODY_BLANK = 20;

const styles = StyleSheet.create({
  nobody: { alignItems: 'center', gap: 12, paddingVertical: NOBODY_BLANK, paddingHorizontal: 16 },
});
