import { INSERTABLE_TOKENS, type MessageToken } from '@soirely/domain';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { useArrival } from '../layerHooks.ts';
import { LayerBody, Over, type Spot } from './WriteLayer.tsx';
import { Between, Card, HelpLine, SheetBar } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';

const INK2 = tokens.colorInkSecondary;

export function InsertMenu({
  at,
  onInsert,
  onClose,
}: {
  at: Spot | null;
  onInsert: (token: MessageToken) => void;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const title = useArrival(false);
  const plus = useMarkSize(20);

  return (
    <Over
      form="menu"
      at={at}
      white={!phone}
      onClose={onClose}
      head={
        phone && (
          <SheetBar
            title={t('eventMessages.insert')}
            titleRef={title}
            back={t('eventBudget.mark.close')}
            onBack={onClose}
            stacked={stacked}
            gutter={20}
            testID="demo.write.tokens"
          />
        )
      }
      testID="demo.write.tokens"
    >
      <LayerBody hugs foot={phone ? bottom + 6 : 10}>
        <Card style={phone ? styles.card : styles.bare}>
          {INSERTABLE_TOKENS.map((token, index) => {
            const word = t(`eventMessages.token.${token}`);
            const line = t(`eventMessages.tokenLine.${token}`);

            return (
              <Pressable
                key={token}
                onPress={() => onInsert(token)}
                style={({ pressed }) => pressed && styles.pressed}
                accessibilityRole="button"
                accessibilityLabel={`${word}, ${line}`}
                testID={`demo.write.token.${token}`}
              >
                {index > 0 && <Between inset={16} />}
                <View style={styles.row}>
                  <View style={styles.grow}>
                    <Words size={17} line={1.3} weight="medium">
                      {word}
                    </Words>
                    <Words size={13} line={1.4} ink={INK2}>
                      {line}
                    </Words>
                  </View>
                  <KitMark name="plus" size={plus} ink={tokens.colorAccent} weight={2.2} />
                </View>
              </Pressable>
            );
          })}
        </Card>
        <View style={phone ? styles.notePhone : styles.note}>
          <HelpLine words={t('eventMessages.typedBraces')} />
        </View>
      </LayerBody>
    </Over>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  card: { marginHorizontal: 20, marginTop: 9, overflow: 'hidden' },
  bare: { borderWidth: 0, borderRadius: 0, boxShadow: 'none' },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
    paddingHorizontal: 16,
  },
  notePhone: { marginTop: 11, marginHorizontal: 24 },
  note: { marginTop: 4, marginHorizontal: 20 },
});
