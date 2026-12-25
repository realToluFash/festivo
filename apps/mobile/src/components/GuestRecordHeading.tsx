import { View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { Text } from './Text.tsx';

export function GuestRecordHeading({
  name,
  holderLabel,
}: {
  name: string;
  holderLabel: string | undefined;
}) {
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={holderLabel == null ? name : `${name}, ${holderLabel}`}
      testID="guest.record.for"
    >
      <Text size={tokens.typeTitleDialog.size} weight="bold" wholeLines={1.3} aria-hidden>
        {name}
      </Text>
      {holderLabel != null && (
        <Text size={tokens.typeBodyPhone.size} weight="medium" wholeLines={1.45} muted aria-hidden>
          {holderLabel}
        </Text>
      )}
    </View>
  );
}
