import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DevicePush } from '../kit/pushDevice.ts';
import { tokens } from '../theme/tokens.ts';
import { useCardWords } from './Cover.tsx';
import { CardGlyph, CardSays, OnCard, SummaryCard } from './Summary.tsx';

/** How you hear on Confetti: the bell, the channels and their counts, and a step only while push does not reach this device. */
export function NotificationsCard({
  says,
  counts,
  device,
  wide,
  onTurnOn,
  onSettings,
}: {
  says: string;
  counts: string;
  device: DevicePush;
  wide: boolean;
  onTurnOn: () => void;
  onSettings: () => void;
}) {
  const { t } = useTranslation();
  const face = wide ? 64 : 56;
  const size = wide ? 24 : 22;
  const off = {
    allowed: null,
    notAsked: {
      line: t('notificationSettings.pushNotAsked'),
      step: t('notificationSettings.turnOnPush'),
      onPress: onTurnOn,
    },
    blocked: {
      line: t('notificationSettings.pushBlocked'),
      step: t('notificationSettings.openSettings'),
      onPress: onSettings,
    },
  }[device];
  const words = useCardWords(off?.line ?? null);

  return (
    <SummaryCard
      size={wide ? 'wide' : 'page'}
      height={200}
      words={words.boxes}
      step={
        off == null ? null : { label: off.step, onPress: off.onPress, testID: 'notifications.step' }
      }
      testID="notifications.card"
    >
      <View style={styles.face} onLayout={words.onArea}>
        <CardGlyph name={off == null ? 'bell' : 'bellOff'} side={face} />
        <View style={styles.words} onLayout={words.onWords}>
          <CardSays text={says} size={size} heading besideGlyph testID="notifications.says" />
          <OnCard text={counts} />
        </View>
      </View>
      {off != null && (
        // Keyed by its words, so a line that changes in place is measured again.
        <View key={off.line} style={styles.line} onLayout={words.onLine}>
          <OnCard text={off.line} strong />
        </View>
      )}
    </SummaryCard>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  words: { flexShrink: 1, minWidth: 0, gap: tokens.spaceHair },
  line: { alignSelf: 'flex-start' },
});
