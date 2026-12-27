import { type ReactNode, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { Mark, PillWords, useMarkSize } from '../overviewStages/StageMarks.tsx';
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
