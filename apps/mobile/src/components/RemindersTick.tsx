import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { CheckMark } from './SecurityTwoFactor.tsx';
import { Text } from './Text.tsx';

const BOX_HEIGHT = Platform.OS === 'android' ? tokens.sizeHitPhonePrimary : tokens.sizeHit;

/** Also send Reminders to answer by SMS (sc-163997): unticked each time the offer opens, and never holding the send back. */
export function RemindersTick({
  offer,
  ticked,
  disabled,
  onTick,
}: {
  offer: { credits: number; noEmail: number };
  ticked: boolean;
  disabled: boolean;
  onTick: () => void;
}) {
  const { t } = useTranslation();
  const label = t('eventMessages.remindersTexts.label');
  const cost = t('eventMessages.remindersTexts.credits', { count: offer.credits });
  const missed =
    offer.noEmail > 0 ? t('eventMessages.remindersTexts.noEmail', { count: offer.noEmail }) : null;

  return (
    <Pressable
      style={styles.box}
      disabled={disabled}
      onPress={onTick}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked, disabled }}
      accessibilityLabel={label}
      accessibilityHint={[cost, missed].filter(Boolean).join(' ')}
      testID="events.makeLive.remindersTick"
    >
      <CheckMark on={ticked} />
      <View style={styles.grow}>
        <Text size={15} weight="semibold" accessible={false} style={styles.label}>
          {label}
        </Text>
        <Text size={13.5} accessible={false} style={[styles.small, styles.secondary]}>
          {cost}
        </Text>
        {missed != null && (
          <Text
            size={13.5}
            accessible={false}
            style={[styles.small, styles.secondary]}
            testID="events.makeLive.remindersTick.missed"
          >
            {missed}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  small: { lineHeight: 13.5 * 1.4, fontVariant: ['tabular-nums'] },
  label: { lineHeight: 15 * 1.4 },
  secondary: { color: tokens.colorInkSecondary },
  grow: { flex: 1, gap: 2 },
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    minHeight: BOX_HEIGHT,
    paddingVertical: tokens.spaceSm,
  },
});
