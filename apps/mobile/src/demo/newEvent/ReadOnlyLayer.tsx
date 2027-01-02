import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival } from '../layerHooks.ts';
import { AtFirstLine, useMarkSize } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { LayerBody, Over } from '../writeToGuests/WriteLayer.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';

const WIDE = 420;
const SIDE = 20;
const HIT = Platform.OS === 'android' ? 48 : 44;
/** The title's first line at ordinary text, which the way out stands on. */
const LINE = 26;
const ROUND = 28;

/** Why the organisation creates nothing for now, over the form it refused. */
export function ReadOnlyLayer({
  organisation,
  speech,
  onClose,
  testID,
}: {
  organisation: string;
  speech: Speech;
  onClose: () => void;
  testID: string;
}) {
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const { bottom } = useSafeAreaInsets();
  const heading = useArrival(false);
  const cross = useMarkSize(16);
  const shield = useMarkSize(18);
  const [more, setMore] = useState(false);

  return (
    <Over form="middle" dialog={WIDE} white grabbed={false} onClose={onClose} testID={testID}>
      <LayerBody hugs foot={phone ? bottom + 16 : SIDE} onMore={setMore} testID={`${testID}.body`}>
        <View style={styles.body}>
          <View style={styles.top}>
            <AtFirstLine on words={20} line={1.3} mark={LINE}>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={t('toast.close')}
                testID={`${testID}.close`}
              >
                <View style={styles.round}>
                  <KitMark name="x" size={cross} ink={tokens.colorInk} weight={2.4} />
                </View>
              </Pressable>
            </AtFirstLine>
            <View style={styles.grow}>
              <Wording ref={heading} size={20} line={1.3} weight="bold" accessible heading>
                {t('readOnly.title', { organisation })}
              </Wording>
            </View>
          </View>
          <View style={styles.kept}>
            <AtFirstLine on words={15} line={1.4} mark={shield}>
              <KitMark name="shield" size={shield} ink={tokens.colorAccent} weight={2} />
            </AtFirstLine>
            <View style={styles.grow}>
              <Wording size={15} line={1.4} weight="semibold" ink={tokens.colorAccent} accessible>
                {t('readOnly.safe.form')}
              </Wording>
            </View>
          </View>
          <Wording size={15} line={1.4} accessible>
            {t('readOnly.inApp')}
          </Wording>
          <WideButton
            label={t('readOnly.back.form')}
            kind="tint"
            onPress={onClose}
            testID={`${testID}.back`}
          />
        </View>
      </LayerBody>
      <MoreFade on="card" shown={more} />
    </Over>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  body: { gap: 16, paddingTop: SIDE, paddingHorizontal: SIDE },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  close: {
    minWidth: HIT,
    minHeight: HIT,
    marginVertical: (LINE - HIT) / 2,
    marginHorizontal: (ROUND - HIT) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: {
    minWidth: ROUND,
    minHeight: ROUND,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: LOOK.page,
  },
  kept: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tokens.colorAccentTint,
  },
});
