import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Between, WideButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';

export type Blocker = 'dates' | 'hosts';

const WORDS: Readonly<Record<Blocker, { alone: string; under: string; way: string }>> = {
  dates: {
    alone: 'eventLive.endPassed',
    under: 'eventLive.endPassed',
    way: 'eventLive.changeDates',
  },
  hosts: { alone: 'eventHosts.none', under: 'eventPage.noHosts', way: 'eventHosts.add' },
};

/** What keeps a draft from being made live, in place of the way to do it. */
export function BlockedSteps({
  blocked,
  sends,
  onWay,
}: {
  blocked: readonly Blocker[];
  sends: boolean;
  onWay: (what: string) => void;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const mark = useMarkSize(20);

  return (
    <View style={styles.steps}>
      {blocked.map((one, at) => {
        const way = t(WORDS[one].way);
        const first = at === 0;
        const ring = (
          <AtFirstLine on words={16} line={1.4} mark={mark}>
            <View style={[styles.ring, { width: mark, height: mark, borderRadius: mark / 2 }]} />
          </AtFirstLine>
        );
        const words = (
          <Words size={16} line={1.4} weight="semibold" accessible style={styles.grow}>
            {t(first ? WORDS[one].alone : WORDS[one].under)}
          </Words>
        );
        if (first)
          return (
            <View key={one} style={styles.step}>
              <View style={styles.reason}>
                {ring}
                {words}
              </View>
              {sends && (
                <WideButton
                  label={way}
                  kind="main"
                  tall
                  onPress={() => onWay(way)}
                  testID={`demo.write.blocked.${one}`}
                />
              )}
            </View>
          );

        return (
          <View key={one}>
            <Between inset={32} />
            <View style={[styles.next, stacked && styles.nextStacked]}>
              <View style={[styles.reason, !stacked && styles.grow]}>
                {ring}
                {words}
              </View>
              {sends && (
                <Pressable
                  onPress={() => onWay(way)}
                  style={({ pressed }) => [styles.way, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={way}
                  testID={`demo.write.blocked.${one}`}
                >
                  <PillWords size={15} line={1.25} weight="semibold">
                    {way}
                  </PillWords>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  steps: { alignSelf: 'stretch', gap: 12 },
  step: { gap: 14 },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  ring: { borderWidth: 2, borderColor: tokens.colorInkSecondary },
  next: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  nextStacked: { flexDirection: 'column', alignItems: 'stretch' },
  way: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderWidth: 1.5,
    borderColor: '#E4E4EC',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
});
