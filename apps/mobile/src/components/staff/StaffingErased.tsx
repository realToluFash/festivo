import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { SecondaryButton } from '../Buttons.tsx';
import { Text } from '../Text.tsx';

/** What Staff, Hours worked and Who's here say once an event's staffing is erased (sc-206777), as the demo draws it. */
export function StaffingErased({
  hoursOf = null,
  hoursHidden = false,
  testID,
}: {
  /** The event whose Hours worked it opens; null on Hours itself. */
  hoursOf?: string | null;
  hoursHidden?: boolean;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.card} testID={testID}>
      <Text size={17} weight="semibold" accessibilityRole="header">
        {t('staffingErased.title')}
      </Text>
      <Text size={15} weight="medium" style={styles.line}>
        {t('staffingErased.line')}
      </Text>
      {hoursHidden && (
        <Text size={15} weight="medium" style={styles.line}>
          {t('staffingErased.hidden')}
        </Text>
      )}
      {hoursOf != null && (
        <View style={styles.next}>
          <SecondaryButton
            label={t('staffHours.worked')}
            link
            onPress={() => router.push({ pathname: '/events/[id]/hours', params: { id: hoursOf } })}
            testID={`${testID}.hours`}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: tokens.spaceXs,
    paddingVertical: 18,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorInset,
  },
  line: { color: tokens.colorInkSecondary },
  next: { alignSelf: 'flex-start', paddingTop: tokens.spaceSm },
});
