import type { SeatingPlan } from '@soirely/api-client';
import { guestOf, seatingName } from '@soirely/domain';
import { ScrollView, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival } from '../layerHooks.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { INK2, WideAction } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { chairPlace, placeCalled, story } from './seatingRoomWords.ts';

/** Both people and both chairs before anything moves. A press outside leaves them where they were, as Cancel does. */
export function SwapAsk({
  plan,
  first,
  second,
  busy,
  onSwap,
  onKeep,
}: {
  plan: SeatingPlan;
  first: string;
  second: string;
  busy: boolean;
  onSwap: () => void;
  onKeep: () => void;
}) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const [one, other] = [guestOf(plan, first), guestOf(plan, second)];
  if (one?.seat == null || other == null) return null;
  const [name, otherName] = [seatingName(t, one), seatingName(t, other)];
  const place = chairPlace(t, plan, one.seat);

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]}>
      <View
        style={styles.dialog}
        accessibilityViewIsModal
        onAccessibilityEscape={onKeep}
        testID="demo.seatingRoom.swap"
      >
        <ScrollView bounces={false} contentContainerStyle={styles.inside}>
          <Words
            ref={heading}
            size={20}
            line={1.25}
            weight="bold"
            tracking={-0.01}
            accessible
            accessibilityRole="header"
          >
            {story(t, 'swapAsk', { first: name, second: otherName })}
          </Words>
          <Words size={15} line={1.45} ink={INK2} accessible>
            {other.seat == null
              ? t('seating.swapLine', {
                  table: placeCalled(t, plan, one.seat.id),
                  n: one.seat.seat,
                  name,
                })
              : story(t, 'swapLine', {
                  first: name,
                  firstPlace: chairPlace(t, plan, other.seat),
                  second: otherName,
                  secondPlace: place,
                })}
          </Words>
          <View style={styles.actions}>
            <WideAction
              label={t('seating.swap')}
              busy={busy}
              onPress={onSwap}
              testID="demo.seatingRoom.swap.go"
            />
            <WideAction
              kind="tint"
              label={t('seating.cancel')}
              onPress={onKeep}
              testID="demo.seatingRoom.swap.keep"
            />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spaceXxl,
    backgroundColor: tokens.scrimDialog,
  },
  dialog: {
    width: 320,
    maxWidth: '100%',
    maxHeight: '90%',
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 8, padding: 20, paddingBottom: 16 },
  actions: { gap: 8, paddingTop: 8 },
});
