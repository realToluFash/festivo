import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type SeatingAccessRequest, seatingAccessRequests } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

export function AccessRequests({
  plan,
  people,
  onChair = false,
  style,
}: {
  plan: SeatingPlan;
  people: readonly SeatingGuest[];
  onChair?: boolean;
  style?: StyleProp<ViewStyle> | undefined;
}) {
  const { t } = useTranslation();
  const requests = seatingAccessRequests(t, plan, people);
  return (
    <SeatingRequestLines
      requests={requests}
      showNames={people.length > 1 || (onChair && people[0]?.fullName == null)}
      label={t('seating.needsOf')}
      requestLabel={(name, request) => t('seating.accessRequestSaid', { name, request })}
      style={style}
      testID="seating.asked"
    />
  );
}

export function SeatingRequestLines({
  requests,
  showNames,
  label,
  requestLabel,
  style,
  testID,
}: {
  requests: readonly SeatingAccessRequest[];
  showNames: boolean;
  label: string;
  requestLabel: (name: string, request: string) => string;
  style?: StyleProp<ViewStyle> | undefined;
  testID: string;
}) {
  if (requests.length === 0) return null;

  return (
    <View style={[styles.block, style]} testID={testID}>
      <Text size={12.5} weight="semibold" wholeLines accessible={false} style={styles.secondary}>
        {label}
      </Text>
      {requests.map(({ id, name, request }) => (
        <View key={id} accessible accessibilityLabel={requestLabel(name, request)}>
          {showNames && (
            <Text size={14} weight="semibold" wholeLines={1.45} accessible={false}>
              {name}
            </Text>
          )}
          <Text size={14.5} weight="medium" wholeLines={1.4} accessible={false}>
            {request}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: tokens.spaceXs },
  secondary: { color: tokens.colorInkSecondary },
});
