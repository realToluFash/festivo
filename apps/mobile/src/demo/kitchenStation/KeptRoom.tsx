import { type ReactNode, useState } from 'react';
import { type StyleProp, View, type ViewStyle, useWindowDimensions } from 'react-native';

/** Room that stays as tall as what was in it has been, so that nothing under it moves up when some of that goes. */
export function KeptRoom({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const size = `${width}|${fontScale}`;
  const [room, setRoom] = useState({ size, tall: 0 });

  return (
    <View style={{ minHeight: room.size === size ? room.tall : 0 }}>
      <View
        onLayout={({ nativeEvent }) => {
          const tall = nativeEvent.layout.height;
          setRoom((was) => (was.size !== size || tall > was.tall ? { size, tall } : was));
        }}
        style={style}
      >
        {children}
      </View>
    </View>
  );
}
