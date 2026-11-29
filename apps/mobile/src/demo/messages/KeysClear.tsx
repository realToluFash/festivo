import { type ReactNode, useRef } from 'react';
import { type StyleProp, View, type ViewInstance, type ViewStyle } from 'react-native';

import { useKeysCover } from '../../components/keyboardWatch.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';

export function KeysClear({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const origin = useWindowOrigin();
  const own = useRef<ViewInstance>(null);
  const { cover, measure } = useKeysCover(own, origin);

  return (
    <View ref={own} onLayout={measure} style={[style, { paddingBottom: cover }]}>
      {children}
    </View>
  );
}
