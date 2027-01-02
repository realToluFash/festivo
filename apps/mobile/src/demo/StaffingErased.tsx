import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { SecondaryButton } from '../components/Buttons.tsx';
import { Text } from '../components/Text.tsx';
import { tokens } from '../theme/tokens.ts';
import { HW } from './shiftClock/staffHoursModel.ts';
import { STAFF_ERASED as EW, HOURS_ERASED } from './staffingErased.ts';

export function StaffingErased({
  hidden = false,
  toHours = false,
  testID,
}: {
  /** The hours cannot be shown without showing who worked them. */
  hidden?: boolean;
  /** Everywhere but Hours itself: the one page that may still have a figure. */
  toHours?: boolean;
  testID: string;
}) {
  return (
    <View style={styles.card} testID={testID}>
      <Text size={17} weight="semibold" accessibilityRole="header">
        {EW.title}
      </Text>
      <Text size={15} weight="medium" style={styles.line}>
        {EW.line}
      </Text>
      {hidden && (
        <Text size={15} weight="medium" style={styles.line}>
          {EW.hidden}
        </Text>
      )}
      {toHours && (
        <View style={styles.next}>
          <SecondaryButton
            label={HW.worked}
            link
            onPress={() => router.push(HOURS_ERASED)}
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
