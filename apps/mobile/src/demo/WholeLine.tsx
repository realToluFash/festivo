import { type ComponentProps, type Ref, useState } from 'react';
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
import { Words, useStacked } from './overviewStages/StageMarks.tsx';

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
  heading = false,
  label,
  room: given,
  most = Infinity,
  onDrawn,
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
  heading?: boolean;
  /** The line aloud, where it also says what is not on screen. */
  label?: string;
  /** The width it has, where its own box is only as wide as its words. */
  room?: number;
  /** The most it grows by, where what it stands in stops there. */
  most?: number | undefined;
  /** Told the size its words are drawn at, for a mark that stands in their first line. */
  onDrawn?: (size: number) => void;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<TextHandle>;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [wide, setWide] = useState(0);
  const start = size * Math.min(fontScale, most);
  const said = {
    accessible,
    ...(heading && ({ accessibilityRole: 'header' } as const)),
    ...(label != null && { accessibilityLabel: label }),
  };

  return (
    <View style={style} onLayout={(event) => setWide(event.nativeEvent.layout.width)}>
      {start <= least ? (
        <Words
          {...(ref == null ? {} : { ref })}
          {...{ size, line, weight, ink, figures, ...said }}
          style={centred && styles.centred}
        >
          {children}
        </Words>
      ) : (
        <WholeWords
          {...(ref == null ? {} : { ref })}
          size={least}
          start={start}
          room={given ?? wide}
          line={line}
          weight={weight}
          onDrawn={onDrawn}
          {...said}
          style={[{ color: ink }, figures && styles.figures, centred && styles.centred]}
        >
          {children}
        </WholeWords>
      )}
    </View>
  );
}

/** A form's words: from the first accessibility size they step down rather than break inside one. */
export function Wording({
  accessible = false,
  heading = false,
  centred = false,
  label,
  tracking = 0,
  style,
  ...look
}: Omit<ComponentProps<typeof WholeLine>, 'least' | 'room'> & { tracking?: number }) {
  const stacked = useStacked();
  if (stacked)
    return (
      <WholeLine
        {...look}
        {...{ accessible, heading, centred, style }}
        {...(label != null && { label })}
      />
    );

  return (
    <Words
      {...look}
      tracking={tracking}
      accessible={accessible}
      {...(heading && { accessibilityRole: 'header' })}
      {...(label != null && { accessibilityLabel: label })}
      style={[style, centred && styles.centred]}
    />
  );
}

const styles = StyleSheet.create({
  figures: { fontVariant: ['tabular-nums'] },
  centred: { textAlign: 'center' },
});
