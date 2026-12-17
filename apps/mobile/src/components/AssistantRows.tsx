import type { ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';

import { actionsUnder } from '../layout/titleFit.ts';
import { tokens } from '../theme/tokens.ts';

export const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
  set(Math.ceil(event.nativeEvent.layout.width));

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
  inset?: ViewStyle;
  onAssistantWidth: (event: LayoutChangeEvent) => void;
}) {
  const measured = (
    <View style={under && styles.underButton} onLayout={onAssistantWidth}>
      {assistant}
    </View>
  );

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
  underButton: { flexShrink: 1 },
  under: { flexDirection: 'row', paddingTop: tokens.spaceSm },
});
