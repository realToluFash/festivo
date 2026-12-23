import { StyleSheet, View, type ViewStyle } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Seating, requestOf } from './SeatingModel.ts';
import { W } from './SeatingWords.ts';

/** sc-202198: what each of these people wrote in Access, Other, as they entered it; nothing at all when nobody wrote any. */
export function AccessRequests({
  m,
  people,
  style,
  testID,
}: {
  m: Seating;
  people: readonly string[];
  style?: ViewStyle;
  testID: string;
}) {
  const asked = people.flatMap((who) => {
    const request = requestOf(m, who);
    return request == null ? [] : [{ who, request }];
  });
  if (asked.length === 0) return null;
  return (
    <View style={[styles.block, style]} testID={testID}>
      <Text size={12.5} weight="semibold" accessible={false} style={styles.secondary}>
        {W.accessNeeds}
      </Text>
      {asked.map(({ who, request }, i) => (
        <View key={i} accessible accessibilityLabel={`${W.accessNeeds}, ${who}: ${request}`}>
          {people.length > 1 && (
            <Text size={14} weight="semibold" accessible={false} style={styles.line}>
              {who}
            </Text>
          )}
          <Text size={14.5} weight="medium" accessible={false} style={styles.line}>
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
  line: { lineHeight: 14.5 * 1.4 },
});
