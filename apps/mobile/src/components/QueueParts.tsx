import { type QueueMove, type QueueTag, numberFormat } from '@soirely/domain';
import type { Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { dateLocale } from '../i18n/index.ts';
import { tokens } from '../theme/tokens.ts';
import { Text } from './Text.tsx';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const MOVE_PATHS: Record<QueueMove, readonly string[]> = {
  forward: ['M5 4h14', 'M12 20V9', 'm7 13 5-5 5 5'],
  up: ['m18 15-6-6-6 6'],
  down: ['m6 9 6 6 6-6'],
};

export const MOVED_UP_PATHS: readonly string[] = ['M12 19V5', 'm5 12 7-7 7 7'];

export const OWED_PATHS: readonly string[] = ['M12 7v5l3 2'];

export function QueueGlyph({
  paths,
  ink,
  side = 18,
  circle = false,
}: {
  paths: readonly string[];
  ink: string;
  side?: number;
  circle?: boolean;
}) {
  return (
    <View {...hidden}>
      <Svg
        width={side}
        height={side}
        viewBox="0 0 24 24"
        fill="none"
        stroke={ink}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {circle && <Circle cx={12} cy={12} r={9} />}
        {paths.map((d) => (
          <Path key={d} d={d} />
        ))}
      </Svg>
    </View>
  );
}

const TAG_PATHS: Record<QueueTag['kind'], readonly string[]> = {
  next: ['M5 12h14', 'm12 5 7 7-7 7'],
  tray: ['M4 16h16', 'M6 16a6 6 0 0 1 12 0'],
  served: ['M20 6 9 17l-5-5'],
  owed: OWED_PATHS,
};

export function TagPill({ kind, label }: { kind: QueueTag['kind']; label: string }) {
  const accent = kind === 'next' || kind === 'tray';
  const ink = accent ? tokens.colorAccentText : tokens.colorInk;

  return (
    <View style={[styles.tag, accent ? styles.tagAccent : styles.tagPlain]}>
      <QueueGlyph paths={TAG_PATHS[kind]} ink={ink} side={13} circle={kind === 'owed'} />
      <Text size={13} weight="semibold" style={{ color: ink }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function ControlButton({
  move,
  label,
  side,
  onPress,
  ref,
  testID,
}: {
  move: QueueMove;
  label: string;
  side: number;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.control,
        { width: side, height: side, borderRadius: side / 2 },
        pressed && styles.pressed,
      ]}
      testID={testID}
    >
      <QueueGlyph paths={MOVE_PATHS[move]} ink={tokens.colorInk} side={20} />
    </Pressable>
  );
}

export function ControlGap({ side }: { side: number }) {
  return <View style={{ width: side, height: side }} />;
}

export function PlaceNumber({ n, next }: { n: number; next: boolean }) {
  return (
    <View {...hidden} style={[styles.number, next ? styles.numberNext : styles.numberPlain]}>
      <Text size={16} weight="bold" accessible={false} style={next ? styles.onAccent : styles.ink}>
        {numberFormat(dateLocale()).format(n)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    minHeight: 26,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tagAccent: { backgroundColor: tokens.colorAccentTint },
  tagPlain: { backgroundColor: tokens.colorInset },
  control: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
  },
  pressed: { opacity: tokens.opacityPressed },
  number: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberNext: { backgroundColor: tokens.colorAccent },
  numberPlain: { backgroundColor: tokens.colorInset },
  onAccent: { color: tokens.colorInkOnDark },
  ink: { color: tokens.colorInk },
});
