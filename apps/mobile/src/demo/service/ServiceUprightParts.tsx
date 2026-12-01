import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { shared } from './HowItsGoingParts.tsx';
import type { View as RoomView } from './ServiceRoomModel.ts';

const NOTE = 'Firing and moving the room on are sc-4009’s, in their own demo (/demo/service-fire).';

const VIEW_WORDS: Record<RoomView, string> = {
  going: 'How it’s going',
  plan: 'Plan',
  list: 'List',
};

export function ViewButtons({
  current,
  onPick,
  testPrefix,
}: {
  current: RoomView;
  onPick: (v: RoomView) => void;
  testPrefix: string;
}) {
  return (
    <View style={styles.views}>
      {(['going', 'plan', 'list'] as const).map((v) => (
        <Pressable
          key={v}
          onPress={() => onPick(v)}
          accessibilityRole="togglebutton"
          accessibilityState={{ checked: current === v }}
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
    flexWrap: 'wrap',
    alignSelf: 'flex-start',
    gap: 4,
    padding: 4,
    borderRadius: 26,
    backgroundColor: tokens.colorTrack,
  },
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
});
