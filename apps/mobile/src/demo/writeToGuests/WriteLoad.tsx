import { StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Between, Card, WideButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';

const WIDTHS = [
  [130, 210],
  [110, 180],
  [140, 200],
  [96, 170],
] as const;

/** The list while it is read for the first time. */
export function LoadingList() {
  const { t } = useSpeech();
  const words = t('eventMessages.loading');
  useReadOut(words);

  return (
    <View testID="demo.write.loading">
      <Words size={15} line={1.4} ink={tokens.colorInkSecondary} accessible style={styles.words}>
        {words}
      </Words>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Card style={styles.card}>
          {WIDTHS.map(([name, line], at) => (
            <View key={name}>
              {at > 0 && <Between inset={68} />}
              <View style={styles.row}>
                <View style={styles.disc} />
                <View style={styles.lines}>
                  <View style={[styles.line, styles.name, { width: name }]} />
                  <View style={[styles.line, { width: line }]} />
                </View>
              </View>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}

export function FailedList({ onRetry }: { onRetry: () => void }) {
  const { t } = useSpeech();
  const mark = useMarkSize(20);
  const words = t('eventMessages.loadFailed');
  useReadOut(words);

  return (
    <Card style={styles.failed} testID="demo.write.failed">
      <View style={styles.reason}>
        <AtFirstLine on words={17} line={1.3} mark={mark}>
          <KitMark name="alert" size={mark} ink={tokens.colorBrokenText} weight={2.2} />
        </AtFirstLine>
        <Words size={17} line={1.3} weight="semibold" accessible style={styles.grow}>
          {words}
        </Words>
      </View>
      <WideButton
        label={t('eventMessages.tryAgain')}
        kind="tint"
        glyph="refresh"
        hugs
        onPress={onRetry}
        testID="demo.write.tryAgain"
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  words: { paddingTop: 2, paddingBottom: 8, paddingHorizontal: 4 },
  card: { overflow: 'hidden' },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  disc: { width: 40, height: 40, borderRadius: 20, backgroundColor: LOOK.hair },
  lines: { flex: 1, gap: 9 },
  line: { maxWidth: '100%', height: 10, borderRadius: 5, backgroundColor: LOOK.hair },
  name: { height: 12, borderRadius: 6 },
  failed: { alignItems: 'flex-start', gap: 12, marginTop: 4, padding: 16 },
  reason: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
});
