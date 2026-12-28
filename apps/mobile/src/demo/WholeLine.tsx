import { type Ref, useState } from 'react';
import {
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import type { TextHandle } from '../components/Text.tsx';
import { WholeWords } from '../components/Title.tsx';
import type { WeightName } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { Words } from './overviewStages/StageMarks.tsx';

/** Every word whole: where the longest is wider than the line, all of it is drawn at the largest size that word fits, and never under `least`. */
export function WholeLine({
  size,
  least = size,
  weight = 'regular',
  ink = tokens.colorInk,
  figures = false,
  line = 1.3,
  centred = false,
  accessible = true,
  room: given,
  style,
  ref,
  children,
}: {
  size: number;
  least?: number;
  weight?: WeightName;
  ink?: string;
  figures?: boolean;
  line?: number;
  centred?: boolean;
  accessible?: boolean;
  /** The width it has, where its own box is only as wide as its words. */
  room?: number;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<TextHandle>;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const start = size * fontScale;

  return (
    <View style={style} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      {start <= least ? (
        <Words
          {...(ref == null ? {} : { ref })}
          {...{ size, line, weight, ink, figures, accessible }}
          style={centred && styles.centred}
        >
          {children}
        </Words>
      ) : (
        <WholeWords
          {...(ref == null ? {} : { ref })}
          size={least}
          start={start}
          room={given ?? room}
          line={line}
          weight={weight}
          accessible={accessible}
          style={[{ color: ink }, figures && styles.figures, centred && styles.centred]}
        >
          {children}
        </WholeWords>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { fontVariant: ['tabular-nums'] },
  centred: { textAlign: 'center' },
});
