import { type ReactNode, useRef } from 'react';
import { type StyleProp, View, type ViewInstance, type ViewStyle } from 'react-native';

import { useKeysCover } from './keyboardWatch.ts';
import { useWindowOrigin } from './Screen.tsx';

export function KeysClear({
  style,
  above = 0,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  /** Room kept between the view's foot and the keys' top edge while they cover it. */
  above?: number;
  children: ReactNode;
}) {
  const origin = useWindowOrigin();
  const own = useRef<ViewInstance>(null);
  const { cover, measure } = useKeysCover(own, origin);

  return (
    <View
      ref={own}
      onLayout={measure}
      style={[style, { paddingBottom: cover > 0 ? cover + above : 0 }]}
    >
      {children}
    </View>
  );
}
