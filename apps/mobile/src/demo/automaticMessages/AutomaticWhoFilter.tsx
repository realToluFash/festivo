import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Hairline, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import type { Act, Flow } from './automaticFlow.ts';
import { INK2 } from './AutomaticParts.tsx';
import { AutomaticSheet } from './AutomaticSheet.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { whoPageOf } from './automaticWho.ts';

/** Which guests Who it reached shows, each way with its count. A press shows them and closes it. */
export function WhoFilter({ flow: { live, who }, act }: { flow: Flow; act: (one: Act) => void }) {
  const speech = useWords();
  const { t } = speech;
  const side = useMarkSize(22);
  const page = who && whoPageOf(speech, live.setup, who.receipt, who.picked);
  if (page == null) return null;

  return (
    <AutomaticSheet
      title={t('eventMessages.who.filter')}
      list
      onClose={() => act({ do: 'close' })}
      testID="demo.automatic.who.filters"
    >
      <View accessibilityRole="radiogroup">
        {page.items.map(({ key, words, count }, at) => {
          const on = key === page.show;

          return (
            <View key={key}>
              {at > 0 && <Hairline inset={54} />}
              <Pressable
                onPress={() => act({ do: 'who', act: { do: 'show', show: key } })}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                accessibilityRole="radio"
                accessibilityLabel={`${words}, ${count}`}
                accessibilityState={{ checked: on }}
                testID={`demo.automatic.who.filter.${key}`}
              >
                <View
                  style={[
                    styles.ring,
                    { width: side, height: side, borderRadius: side / 2 },
                    on && styles.ringOn,
                  ]}
                >
                  {on && <View style={[styles.dot, { width: side / 2.2, height: side / 2.2 }]} />}
                </View>
                <Words size={17} weight={on ? 'semibold' : 'regular'} style={styles.grow}>
                  {words}
                </Words>
                <Words size={17} ink={INK2} figures>
                  {count}
                </Words>
              </Pressable>
            </View>
          );
        })}
      </View>
    </AutomaticSheet>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 20,
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
  },
  ringOn: { borderColor: tokens.colorAccent },
  dot: { borderRadius: 11, backgroundColor: tokens.colorAccent },
});
