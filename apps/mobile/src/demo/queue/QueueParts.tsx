import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import {
  ControlButton as QueueControl,
  ControlGap,
  PlaceNumber,
  QueueGlyph,
  TagPill as QueueTagPill,
} from '../../components/QueueParts.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { Control, Tag } from './QueueModel.ts';

export { ControlGap, PlaceNumber, QueueGlyph as Glyph };

export const CONTROL_LABEL: Record<Control, (place: string) => string> = {
  front: (p) => `Bring ${p} forward`,
  up: (p) => `Move ${p} up`,
  down: (p) => `Move ${p} down`,
};

export function TagPill({ tag }: { tag: Tag }) {
  return <QueueTagPill kind={tag.kind} label={tag.label} />;
}

export function ControlButton({
  control,
  place,
  side,
  onPress,
  ref,
  testID,
}: {
  control: Control;
  place: string;
  side: number;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  return (
    <QueueControl
      move={control === 'front' ? 'forward' : control}
      label={CONTROL_LABEL[control](place)}
      side={side}
      onPress={onPress}
      ref={ref}
      testID={testID}
    />
  );
}

export function FlagLine({ flag }: { flag: string }) {
  return (
    <View style={styles.flag}>
      <QueueGlyph
        paths={['M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z', 'M4 22v-7']}
        ink={tokens.colorBrokenText}
        side={13}
      />
      <Text size={14} weight="semibold" style={styles.flagText}>
        {flag}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flagText: { color: tokens.colorBrokenText },
});
