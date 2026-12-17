import type { ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { actionsUnder } from '../../layout/titleFit.ts';
import { tokens } from '../../theme/tokens.ts';

export const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
  set(Math.ceil(event.nativeEvent.layout.width));

/** Back at its stepped-down form, Assistant and the 44 pt bell share the top line while they fit; else Assistant takes the row under it (sc-3983, #185001). */
export function assistantGoesUnder({
  room,
  sides,
  back,
  assistant,
}: {
  room: number;
  sides: number;
  back: number;
  assistant: number;
}): boolean {
  return actionsUnder({
    room: Math.max(0, room - sides * 2),
    title: back,
    extra: 0,
    plus: 0,
    bell: assistant + tokens.spaceSm + tokens.sizeHit,
    gap: tokens.spaceSm,
  });
}

/** The bell keeps the top line's end beside Back; Assistant sits before it there, or alone in the row under, its left edge under Back's. */
export function AssistantRows({
  under,
  top,
  bell,
  assistant,
  inset,
  onAssistantWidth,
}: {
  under: boolean;
  top: (ends: ReactNode) => ReactNode;
  bell: ReactNode;
  assistant: ReactNode;
  inset: object;
  onAssistantWidth: (event: LayoutChangeEvent) => void;
}) {
  const measured = <View onLayout={onAssistantWidth}>{assistant}</View>;

  if (!under)
    return top(
      <View style={styles.ends}>
        {measured}
        {bell}
      </View>,
    );

  return (
    <>
      {top(bell)}
      <View style={[styles.under, inset]} testID="event.assistant.under">
        {measured}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  under: { flexDirection: 'row', paddingTop: tokens.spaceSm },
});
