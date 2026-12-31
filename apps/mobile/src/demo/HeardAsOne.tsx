import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { heardOnly } from '../components/heardOnly.ts';

/** Lines heard as one. TalkBack reads the lines of a `heardOnly` part again after it, unless they are hidden from it. */
export function HeardAsOne({
  said,
  place,
  style,
  children,
  testID,
}: {
  said: string;
  /** Where the whole stands among its neighbours; `style` lays out the lines in it. */
  place?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View style={place} {...heardOnly()} accessibilityLabel={said} testID={testID}>
      <View style={style} importantForAccessibility="no-hide-descendants">
        {children}
      </View>
    </View>
  );
}
