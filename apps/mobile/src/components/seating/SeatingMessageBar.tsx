import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { useStopsTouch } from './stopsTouch.ts';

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
  const stopsTouch = useStopsTouch();

  return (
    <View
      style={place}
      onLayout={onLayout}
      importantForAccessibility="yes"
      testID={`${testID}.group`}
    >
      <View style={look} focusable={stopsTouch} importantForAccessibility="no" testID={testID}>
        {children}
      </View>
    </View>
  );
}
