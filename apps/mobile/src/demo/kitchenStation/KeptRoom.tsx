import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

/** Room that stays as tall as what was in it has been, so that nothing under it moves up when some of that goes. */
export function KeptRoom({
  as,
  style,
  children,
}: {
  /** What is in it now: it is measured again with each change of this. */
  as: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const size = `${width}|${fontScale}`;
  const own = useRef<ViewInstance>(null);
  const [room, setRoom] = useState({ size, tall: 0 });
  useLayoutEffect(() => {
    const tall = own.current?.getBoundingClientRect().height ?? 0;
    setRoom((was) => (was.size !== size || tall > was.tall ? { size, tall } : was));
  }, [size, as]);

  return (
    <View style={{ minHeight: room.size === size ? room.tall : 0 }}>
      <View ref={own} collapsable={false} style={style}>
        {children}
      </View>
    </View>
  );
}
