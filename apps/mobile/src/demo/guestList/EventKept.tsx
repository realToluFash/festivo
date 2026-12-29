import { type ComponentProps, useCallback, useState } from 'react';
import { Animated, type LayoutChangeEvent, StyleSheet } from 'react-native';

import type { SampleEvent } from '../events/EventsSample.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import { staysUnderBar } from '../overviewStages/eventNamed.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useListWords } from './GuestListSpeech.tsx';

const ONE_LINE = 13 * 1.35;

/** How much of a list's top its event takes as the list moves under it: none where that and what else stays there would leave less than a closed row (sc-190512, #217033). */
export function useEventKept(
  event: SampleEvent | null,
  {
    above,
    controls,
    foot = 0,
    row,
  }: { above: number; controls: number; foot?: number; row: number },
) {
  const scale = useTextScale();
  const [frame, setFrame] = useState<number | null>(null);
  const [line, setLine] = useState(ONE_LINE * scale);
  const tall = above + line;
  const kept =
    event != null && (frame == null || staysUnderBar(tall, frame - controls - foot, scale, row));
  const onFrame = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setFrame(nativeEvent.layout.height),
    [],
  );
  const onEvent = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setLine(nativeEvent.layout.height),
    [],
  );

  return { tall: kept ? tall : 0, onFrame, onEvent };
}

/** The title's event once more, over a list that has moved on. A screen reader meets it at the title alone. */
export function EventKept({
  event,
  above,
  side,
  style,
}: {
  event: SampleEvent | null;
  above: number;
  side: number;
  style?: ComponentProps<typeof Animated.View>['style'];
}) {
  const { language } = useListWords();
  if (event == null) return null;

  return (
    <Animated.View
      style={[styles.kept, { paddingTop: above, paddingHorizontal: side }, style]}
      pointerEvents="none"
      {...hiddenBehind(true)}
      testID="demo.guestList.kept"
    >
      <EventNamed event={event} language={language} testID="demo.guestList.kept.event" />
    </Animated.View>
  );
}

/** From where the event stands in the title up to the list's top, and down with a pull. */
export function restsAt(y: Animated.Value, from: number) {
  return {
    transform: [
      {
        translateY: y.interpolate({
          inputRange: [-1, from],
          outputRange: [from + 1, 0],
          extrapolateRight: 'clamp',
        }),
      },
    ],
  };
}

const styles = StyleSheet.create({
  kept: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: BOARD.colorPage,
  },
});
