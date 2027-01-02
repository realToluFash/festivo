import type { SeatingPlan } from '@soirely/api-client';
import { guestOf, seatingName } from '@soirely/domain';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveTabletKeys } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival } from '../layerHooks.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { TWICE } from './SeatingRoomBar.tsx';
import type { Short } from './seatingRoomFlow.ts';
import { INK2, WideAction } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { chairPlace, placeCalled, story, tied } from './seatingRoomWords.ts';

/** A question over everything. A press outside leaves it be: only its two buttons answer. */
export function Ask({
  title,
  line,
  warning,
  go,
  busy,
  saving,
  onGo,
  onKeep,
  testID,
}: {
  title: string;
  line: string;
  /** What cannot be put back afterwards: the way on is then in ink, and the keyboard starts on Cancel. */
  warning?: string | undefined;
  go: string;
  busy: boolean;
  saving: boolean;
  onGo: () => void;
  onKeep: () => void;
  testID: string;
}) {
  const { t } = useSpeech();
  const keep = useRef<ViewInstance>(null);
  const warns = warning != null;
  useEffect(() => {
    if (!warns) return undefined;
    const move = setTimeout(() => moveTabletKeys(keep.current), SETTLED_MS);

    return () => clearTimeout(move);
  }, [warns]);
  const heading = useArrival(false);
  const phone = useShellLayout() === 'phone';

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]}>
      <View
        style={[styles.dialog, !phone && styles.dialogWide]}
        accessibilityViewIsModal
        onAccessibilityEscape={onKeep}
        testID={testID}
      >
        <ScrollView bounces={false} contentContainerStyle={styles.inside}>
          <Words
            ref={heading}
            size={20}
            maxFontSizeMultiplier={TWICE}
            line={1.25}
            weight="bold"
            tracking={-0.01}
            accessible
            accessibilityRole="header"
          >
            {title}
          </Words>
          <Words size={15} line={1.45} ink={INK2} maxFontSizeMultiplier={TWICE} accessible>
            {tied(line)}
          </Words>
          {warns && (
            <Words size={15} line={1.45} weight="semibold" maxFontSizeMultiplier={TWICE} accessible>
              {warning}
            </Words>
          )}
          <View style={styles.actions}>
            <WideAction
              kind={warns ? 'ink' : 'filled'}
              label={go}
              most={TWICE}
              busy={busy}
              onPress={onGo}
              testID={`${testID}.go`}
            />
            <WideAction
              ref={keep}
              kind="tint"
              most={TWICE}
              label={t('seating.cancel')}
              busy={saving}
              onPress={onKeep}
              testID={`${testID}.keep`}
            />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

/** Both people and both chairs before anything moves. */
export function SwapAsk({
  plan,
  first,
  second,
  busy,
  saving,
  onSwap,
  onKeep,
}: {
  plan: SeatingPlan;
  first: string;
  second: string;
  busy: boolean;
  saving: boolean;
  onSwap: () => void;
  onKeep: () => void;
}) {
  const { t } = useSpeech();
  const [one, other] = [guestOf(plan, first), guestOf(plan, second)];
  if (one?.seat == null || other == null) return null;
  const [name, otherName] = [seatingName(t, one), seatingName(t, other)];

  return (
    <Ask
      title={story(t, 'swapAsk', { first: name, second: otherName })}
      line={
        other.seat == null
          ? t('seating.swapLine', {
              table: placeCalled(t, plan, one.seat.id),
              n: one.seat.seat,
              name,
            })
          : story(t, 'swapLine', {
              first: name,
              firstPlace: chairPlace(t, plan, other.seat),
              second: otherName,
              secondPlace: chairPlace(t, plan, one.seat),
            })
      }
      go={t('seating.swap')}
      busy={busy}
      saving={saving}
      onGo={onSwap}
      onKeep={onKeep}
      testID="demo.seatingRoom.swap"
    />
  );
}

/** One chair was chosen and a party picked for it: the app's own question, wherever it was asked from. */
export function ShortAsk({
  plan,
  short: { placement, free, party },
  busy,
  saving,
  onJust,
  onKeep,
}: {
  plan: SeatingPlan;
  short: Short;
  busy: boolean;
  saving: boolean;
  onJust: () => void;
  onKeep: () => void;
}) {
  const { t } = useSpeech();
  const guest = guestOf(plan, placement.guestId);
  if (guest == null) return null;
  const name = seatingName(t, guest);

  return (
    <Ask
      title={t('seating.tableShort', {
        table: placeCalled(t, plan, placement.placeId),
        count: free,
      })}
      line={t('seating.tableShortParty', { name, party })}
      go={t('seating.seatJust', { name })}
      busy={busy}
      saving={saving}
      onGo={onJust}
      onKeep={onKeep}
      testID="demo.seatingRoom.short"
    />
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
  dialogWide: { width: 360 },
  inside: { gap: 8, padding: 20, paddingBottom: 16 },
  actions: { gap: 8, paddingTop: 8 },
});
