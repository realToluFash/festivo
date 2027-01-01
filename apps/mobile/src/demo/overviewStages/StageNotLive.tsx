import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AtFirstLine, Words } from './StageMarks.tsx';
import { unitsKept } from './overviewStagesFit.ts';
import { jewelFill } from './overviewStagesTokens.ts';
import { useBeside } from './useBeside.ts';

/** The roster is not refreshing, at the accessibility sizes. Only drawn: the page reads it out once, for itself and for the Cover window over it. */
export function StageNotLive({
  words,
  style,
  testID,
}: {
  words: string;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const mark = useBeside(13)(1.1);

  return (
    <View
      style={[styles.notice, jewelFill('topaz'), style]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={words}
      testID={testID}
    >
      <AtFirstLine on words={13} mark={mark}>
        <Glyph name="wifiOff" size={mark} ink={tokens.colorCard} weight={2.6} />
      </AtFirstLine>
      <Words size={13} weight="semibold" ink={tokens.colorCard} figures style={styles.words}>
        {unitsKept(words)}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  words: { flexShrink: 1, minWidth: 0 },
});
