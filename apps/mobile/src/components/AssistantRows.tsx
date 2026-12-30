import type { ReactNode, RefObject } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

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
  measureAssistant,
  inset,
  assistantBox,
  onAssistantWidth,
}: {
  under: boolean;
  top: (ends: ReactNode) => ReactNode;
  bell: ReactNode;
  assistant: ReactNode;
  measureAssistant: ReactNode;
  inset?: ViewStyle;
  assistantBox?: RefObject<ViewInstance | null>;
  onAssistantWidth: (event: LayoutChangeEvent) => void;
}) {
  return (
    <>
      <View
        style={styles.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View ref={assistantBox} style={styles.natural} onLayout={onAssistantWidth}>
          {measureAssistant}
        </View>
      </View>
      {under ? (
        <>
          {top(bell)}
          <View style={[styles.under, inset]} testID="event.assistant.under">
            <View style={styles.underButton}>{assistant}</View>
          </View>
        </>
      ) : (
        top(
          <View style={styles.ends}>
            <View>{assistant}</View>
            {bell}
          </View>,
        )
      )}
    </>
  );
}

const styles = StyleSheet.create({
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  measure: { position: 'absolute', opacity: 0 },
  natural: { alignSelf: 'flex-start' },
  underButton: { flexShrink: 1 },
  under: { flexDirection: 'row', paddingTop: tokens.spaceSm },
});
