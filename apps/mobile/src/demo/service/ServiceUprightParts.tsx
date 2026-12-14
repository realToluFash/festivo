import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { shared } from './HowItsGoingParts.tsx';
import type { View as RoomView } from './ServiceRoomModel.ts';
import { viewsA11y, viewsFor } from './serviceUprightLayout.ts';

const NOTE = 'Firing and moving the room on are sc-4009’s, in their own demo (/demo/service-fire).';

export const serviceLine = (course: string) => `Service · ${course} · course 3 of 4 since 19:58`;

const VIEW_WORDS: Record<RoomView, string> = {
  going: 'How it’s going',
  plan: 'Plan',
  list: 'List',
};

export function ViewButtons({
  current,
  onPick,
  upright,
  testPrefix,
  manage = true,
}: {
  current: RoomView;
  onPick: (v: RoomView) => void;
  upright: boolean;
  testPrefix: string;
  manage?: boolean;
}) {
  return (
    <View
      style={[styles.views, upright && styles.viewsWrap]}
      accessibilityRole={viewsA11y(upright, false).row}
    >
      {viewsFor(manage).map((v) => (
        <Pressable
          key={v}
          onPress={() => onPick(v)}
          accessibilityRole={viewsA11y(upright, current === v).role}
          accessibilityState={viewsA11y(upright, current === v).state}
          style={[styles.view, current === v && styles.viewOn]}
          testID={`${testPrefix}.view.${v}`}
        >
          <Text size={15} weight={current === v ? 'bold' : 'semibold'}>
            {VIEW_WORDS[v]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function FireControls({ course, testPrefix }: { course: string; testPrefix: string }) {
  const [pressed, setPressed] = useState(0);
  useReadOut(pressed === 0 ? null : NOTE, { answer: pressed });
  return (
    <View style={styles.fire}>
      <View style={styles.line}>
        <View style={styles.phase} />
        <Text size={16} weight="semibold" style={[shared.grow, styles.number]}>
          {serviceLine(course)}
        </Text>
      </View>
      <View style={styles.controls}>
        <PrimaryButton
          label={`Fire ${course}`}
          grow
          onPress={() => setPressed((n) => n + 1)}
          testID={`${testPrefix}.fire`}
        />
        <SecondaryButton
          label="Next course"
          grow
          onPress={() => setPressed((n) => n + 1)}
          testID={`${testPrefix}.next`}
        />
      </View>
      {pressed > 0 && (
        <Text size={14} style={shared.secondary}>
          {NOTE}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  views: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 4,
    padding: 4,
    borderRadius: 26,
    backgroundColor: tokens.colorTrack,
  },
  viewsWrap: { flexWrap: 'wrap' },
  view: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewOn: { backgroundColor: tokens.colorCard },
  fire: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 24 },
  phase: { width: 12, height: 12, borderRadius: 6, backgroundColor: tokens.colorAccent },
  number: { fontVariant: ['tabular-nums'] },
});
