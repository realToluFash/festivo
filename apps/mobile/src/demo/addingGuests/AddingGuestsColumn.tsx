import { type ReactNode, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { Mark, PillWords, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { DOCKED_FROM, useSheetRoom } from './AddingGuestsLayer.tsx';
import { inOneColumn } from './addingGuestsRules.ts';
import { story } from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** Whether the review is one column: `bar` and every one of `feet`, each at its tallest, are laid out unseen, so it is the same with the keys up, as rows are fixed and as places change. Null until they all are. */
export function useReviewColumn(bar: ReactNode, feet: readonly ReactNode[]) {
  const room = useSheetRoom('review');
  const [barHigh, setBarHigh] = useState(0);
  const [feetHigh, setFeetHigh] = useState<Readonly<Record<number, number>>>({});
  const high = (set: (height: number) => void) => (event: LayoutChangeEvent) =>
    set(event.nativeEvent.layout.height);
  const heights = feet.map((_foot, at) => feetHigh[at] ?? 0);

  return {
    column:
      barHigh === 0 || heights.includes(0)
        ? null
        : inOneColumn({ room, bar: barHigh, foot: Math.max(...heights) }),
    measure: (
      <View style={styles.measure} pointerEvents="none" {...hiddenBehind(true)}>
        <View onLayout={high(setBarHigh)}>{bar}</View>
        {feet.map((foot, at) => (
          <View
            key={at}
            onLayout={high((height) => setFeetHigh((was) => ({ ...was, [at]: height })))}
          >
            {foot}
          </View>
        ))}
      </View>
    ),
  };
}

/** The share of the screen's height that keys leave over them. */
const OVER_KEYS = { phone: 0.6, landscape: 0.5, portrait: 0.7 } as const;

/** Whether a form is one column. It is typed in, so what its bar leaves is counted with the keys up, and before they come: it does not change under the cursor. */
export function useFormColumn(bar: ReactNode, docked: boolean) {
  const layout = useShellLayout();
  const stacked = useStacked();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [barHigh, setBarHigh] = useState(0);
  const from = insets.top + (docked && layout === 'phone' ? DOCKED_FROM : 0);
  const room = height * OVER_KEYS[layout] - from;

  return {
    column: stacked && barHigh > 0 && inOneColumn({ room, bar: barHigh, foot: 0 }),
    measure: stacked && (
      <View
        style={styles.measure}
        pointerEvents="none"
        onLayout={(event) => setBarHigh(event.nativeEvent.layout.height)}
        {...hiddenBehind(true)}
      >
        {bar}
      </View>
    ),
  };
}

/** The gap after the chevron and both paddings. */
const NEXT_ENDS = 46;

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
  const stacked = useStacked();
  const [wide, setWide] = useState(0);

  return (
    <Pressable
      onPress={onPress}
      onLayout={(event) => setWide(event.nativeEvent.layout.width)}
      style={({ pressed }) => [styles.next, style, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={story(t, 'nextSaid')}
      testID={testID}
    >
      <Mark name="down" size={chevron} ink={tokens.colorAccent} weight={2.4} />
      {stacked ? (
        <WholeLine
          {...{ size: 16, line: 1.25, weight: 'semibold', ink: tokens.colorAccent }}
          accessible={false}
          room={Math.max(0, wide - chevron - NEXT_ENDS)}
          style={styles.nextWords}
        >
          {story(t, 'next')}
        </WholeLine>
      ) : (
        <PillWords size={16} line={1.25} weight="semibold" ink={tokens.colorAccent}>
          {story(t, 'next')}
        </PillWords>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  pressed: { opacity: tokens.opacityPressed },
  nextWords: { flexShrink: 1 },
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
