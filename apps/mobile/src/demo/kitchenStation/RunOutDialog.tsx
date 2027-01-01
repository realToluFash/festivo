import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, useRise } from '../layerHooks.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { INK2, Press, TextPress } from '../serviceNext/NextKit.tsx';
import { Wording } from '../WholeLine.tsx';
import { LayerBody, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { PressZone } from '../serviceNext/PressZone.tsx';
import type { StationActs } from './stationActs.ts';
import { type Dish, nameOfDish } from './stationEvening.ts';

const WIDTH = 320;
const EDGE = 16;

/** Run out lasts for the rest of the event, so it is asked first. Its button takes no press in its first half second. */
export function RunOutDialog({
  dish,
  asked,
  needs,
  acts,
}: {
  dish: Dish;
  /** Which asking this is. */
  asked: number;
  needs: number;
  acts: StationActs;
}) {
  const { t } = useSpeech();
  const { width, height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const title = useArrival(false);
  const rise = useRise(tokens.motionRise);
  const line = [
    needs > 0 && t('station.runOut.stillNeed', { count: needs }),
    t('station.runOut.lead'),
  ].filter((one) => one !== false);

  return (
    <View style={styles.scrim} testID="station.question">
      <Animated.View
        style={[
          styles.box,
          {
            width: Math.min(WIDTH, width - 2 * EDGE),
            maxHeight: height - top - bottom - 2 * EDGE,
            transform: [{ translateY: rise }],
          },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={acts.keepDish}
        role="alertdialog"
      >
        <LayerBody hugs foot={10} testID="station.question.body">
          <View style={styles.inside}>
            <Wording ref={title} size={20} line={1.25} weight="bold" accessible heading>
              {t('station.runOut.question', { item: nameOfDish(dish) })}
            </Wording>
            <Words size={15} line={1.4} ink={INK2} figures accessible>
              {line.join(' ')}
            </Words>
            <PressZone stands={asked} strict isNew style={styles.confirm}>
              <Press
                label={t('station.runOut.confirm')}
                kind="primary"
                wide
                onPress={acts.runOut}
                testID="station.question.runOut"
              />
            </PressZone>
            <TextPress
              label={t('station.runOut.cancel')}
              centred
              onPress={acts.keepDish}
              testID="station.question.cancel"
            />
          </View>
        </LayerBody>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimDialog,
  },
  box: {
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 8, paddingTop: 20, paddingHorizontal: 20 },
  confirm: { paddingTop: 4 },
});
