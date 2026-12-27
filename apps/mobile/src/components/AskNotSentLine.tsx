import { askNotSentLine, type OwnerAsk } from '@soirely/domain';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { ReadOut } from './ReadOut.tsx';
import { Text } from './Text.tsx';

export function AskNotSentLine({
  ask,
  namespace,
  testID,
}: {
  ask: Extract<OwnerAsk, { now: 'notSent' }>;
  namespace: 'limitReached' | 'eventMessages';
  testID: string;
}) {
  const { t } = useTranslation();
  const words = askNotSentLine(ask, t, namespace, dateLocale());

  return (
    <ReadOut
      words={words}
      interrupts
      accessibilityRole="alert"
      style={styles.notSent}
      testID={testID}
    >
      <View style={styles.notSentMark}>
        <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
      </View>
      <Text size={13.5} weight="semibold" style={styles.notSentLine}>
        {words}
      </Text>
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  notSent: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  notSentMark: { paddingTop: 1 },
  notSentLine: {
    flexShrink: 1,
    minWidth: 0,
    lineHeight: 13.5 * 1.4,
    color: tokens.colorBroken,
    fontVariant: ['tabular-nums'],
  },
});
