import type { ReactNode } from 'react';
import { Platform, View, type ViewProps } from 'react-native';

import { useScreenReaderOn } from '../screenReaderFocus.ts';

/** A message drawn over the room or the list: TalkBack reads its words and actions as one group, whatever lies behind them. */
export function SeatingMessageBar({
  place,
  look,
  onLayout,
  children,
  testID,
}: {
  place?: ViewProps['style'];
  look: ViewProps['style'];
  onLayout?: ViewProps['onLayout'];
  children: ReactNode;
  testID: string;
}) {
  const stopsTouch = useScreenReaderOn() && Platform.OS === 'android';

  return (
    <View
      style={place}
      onLayout={onLayout}
      importantForAccessibility="yes"
      testID={`${testID}.group`}
    >
      {/* Android offers TalkBack's touch to each view under the finger until a clickable one takes it, and `focusable` makes this one clickable. */}
      <View style={look} focusable={stopsTouch} importantForAccessibility="no" testID={testID}>
        {children}
      </View>
    </View>
  );
}
