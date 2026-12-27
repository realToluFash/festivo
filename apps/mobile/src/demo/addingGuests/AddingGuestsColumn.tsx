import { type ReactNode, type RefObject, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { WholeWords } from '../../components/Title.tsx';
import type { WeightName } from '../../theme/fonts.ts';
import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { Mark, PillWords, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { useSheetRoom } from './AddingGuestsLayer.tsx';
import { inOneColumn } from './addingGuestsRules.ts';
import { story } from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** Whether the review is one column: `bar` and `foot`, at their tallest, are laid out unseen, so it is the same with the keys up and as rows are fixed. Null until they are. */
export function useReviewColumn(bar: ReactNode, foot: ReactNode) {
  const room = useSheetRoom('review');
  const [barHigh, setBarHigh] = useState(0);
  const [footHigh, setFootHigh] = useState(0);
  const high = (set: (height: number) => void) => (event: LayoutChangeEvent) =>
    set(event.nativeEvent.layout.height);

  return {
    column:
      barHigh === 0 || footHigh === 0 ? null : inOneColumn({ room, bar: barHigh, foot: footHigh }),
    measure: (
      <View style={styles.measure} pointerEvents="none" {...hiddenBehind(true)}>
        <View onLayout={high(setBarHigh)}>{bar}</View>
        <View onLayout={high(setFootHigh)}>{foot}</View>
      </View>
    ),
  };
}

/** Every word whole: where the longest is wider than the line, all of it is drawn at the largest size that word fits, and never under `least`. */
export function WholeLine({
  size,
  least = size,
  weight = 'regular',
  ink = tokens.colorInk,
  figures = false,
  style,
  ref,
  children,
}: {
  size: number;
  least?: number;
  weight?: WeightName;
  ink?: string;
  figures?: boolean;
  style?: StyleProp<ViewStyle>;
  ref?: RefObject<TextHandle | null>;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const start = size * fontScale;

  return (
    <View style={style} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      {start <= least ? (
        <Words {...(ref == null ? {} : { ref })} {...{ size, weight, ink, figures }} accessible>
          {children}
        </Words>
      ) : (
        <WholeWords
          {...(ref == null ? {} : { ref })}
          size={least}
          start={start}
          room={room}
          titleStart
          line={1.3}
          weight={weight}
          accessible
          style={[{ color: ink }, figures && styles.figures]}
        >
          {children}
        </WholeWords>
      )}
    </View>
  );
}

export function NextButton({
  onPress,
  style,
  testID,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const { t } = useSpeech();
  const chevron = useMarkSize(18);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.next, style, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={story(t, 'nextSaid')}
      testID={testID}
    >
      <Mark name="down" size={chevron} ink={tokens.colorAccent} weight={2.4} />
      <PillWords size={16} line={1.25} weight="semibold" ink={tokens.colorAccent}>
        {story(t, 'next')}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  next: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingLeft: 18,
    paddingRight: 20,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
});
