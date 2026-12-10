import type { SeatingPlan } from '@soirely/api-client';
import type { ChairState } from '@soirely/domain';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { sheetChairs } from '../../kit/seatingActs.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { kindWords, placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { AlertLine } from '../AlertLine.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { ChairMark } from './SeatingMarks.tsx';

const STRIP_SHOWN = 5;

type Chair = ReturnType<typeof sheetChairs>[number];

function useChairWords() {
  const { t } = useTranslation();

  return (chair: Chair) =>
    chair.state === 'taken'
      ? (chair.guest?.fullName ?? t('seating.taken'))
      : t(`seating.${chair.state}` as const);
}

function MarkAction({
  state,
  onMark,
  testID,
}: {
  state: ChairState;
  onMark: () => void;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <TextAction
      label={t(state === 'unusable' ? 'seating.markUsable' : 'seating.markUnusable')}
      onPress={onMark}
      testID={testID}
    />
  );
}

/** Arrange, a table's chair tapped while building: its state, and Mark unusable or usable. */
export function ChairPanel({
  plan,
  row,
  seat,
  editable,
  refused,
  onMark,
  legend,
}: {
  plan: SeatingPlan;
  row: ListRow;
  seat: number;
  editable: boolean;
  refused: string | null;
  onMark: (row: ListRow, seat: number) => void;
  legend: ReactNode;
}) {
  const { t } = useTranslation();
  const wordsOf = useChairWords();
  const chair = sheetChairs(plan, row).find((one) => one.seat === seat);
  if (chair == null) return null;

  return (
    <View style={styles.gap}>
      <View>
        <Text size={20} weight="bold" accessibilityRole="header">
          {t('seating.chairTitle', { name: placeName(t, row), n: seat })}
        </Text>
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('seating.chairLine', {
            shape: kindWords(t, row),
            section: sectionWords(t, plan, row),
          })}
        </Text>
      </View>
      <View style={styles.stateRow}>
        <ChairMark state={chair.state} />
        <Text size={16} weight="semibold" style={styles.grow}>
          {wordsOf(chair)}
        </Text>
      </View>
      {editable && (
        <MarkAction
          state={chair.state}
          onMark={() => onMark(row, seat)}
          testID="seating.chairPanel.mark"
        />
      )}
      {refused != null && <AlertLine text={refused} />}
      {legend}
    </View>
  );
}

/** Arrange, a row: its first chairs as a strip, and the chosen one's state with Mark unusable or usable. */
export function RowSeats({
  plan,
  row,
  chosen,
  editable,
  refused,
  onChoose,
  onMark,
}: {
  plan: SeatingPlan;
  row: ListRow;
  chosen: number | null;
  editable: boolean;
  refused: string | null;
  onChoose: (seat: number) => void;
  onMark: (row: ListRow, seat: number) => void;
}) {
  const { t } = useTranslation();
  const wordsOf = useChairWords();
  const chairs = sheetChairs(plan, row);
  const chair = chairs.find((one) => one.seat === chosen) ?? null;
  const label = row.item.kind === 'row' ? row.item.one.label : '';

  return (
    <View style={styles.gap}>
      <Text size={13} weight="medium" style={styles.secondary}>
        {t('seating.facesFront')}
      </Text>
      <View style={styles.strip}>
        {chairs.slice(0, STRIP_SHOWN).map((one) => (
          <Pressable
            key={one.seat}
            onPress={() => onChoose(one.seat)}
            style={[styles.stripSeat, chosen === one.seat && styles.lit]}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen === one.seat }}
            accessibilityLabel={t('seating.seatSaid', { seat: one.seat, state: wordsOf(one) })}
            testID={`seating.strip.${one.seat}`}
          >
            <ChairMark state={one.state} side={26} />
            <Text
              size={12}
              weight="semibold"
              accessible={false}
              style={[styles.secondary, styles.figures]}
            >
              {String(one.seat)}
            </Text>
          </Pressable>
        ))}
        {chairs.length > STRIP_SHOWN && (
          <Text size={13} weight="medium" style={styles.secondary}>
            {t('seating.moreRight', { count: chairs.length - STRIP_SHOWN })}
          </Text>
        )}
      </View>
      {chair != null && (
        <View>
          <Text size={15} weight="semibold">
            {t('seating.rowSeat', {
              label,
              n: chair.seat,
              state:
                chair.state === 'taken' && chair.guest?.fullName != null
                  ? t('seating.takenBy', { name: chair.guest.fullName })
                  : wordsOf(chair),
            })}
          </Text>
          {editable && (
            <MarkAction
              state={chair.state}
              onMark={() => onMark(row, chair.seat)}
              testID="seating.row.mark"
            />
          )}
          {refused != null && <AlertLine text={refused} />}
        </View>
      )}
    </View>
  );
}

/** Arrange, a single seat: its state, and Mark unusable or usable. */
export function SingleSeatState({
  plan,
  row,
  editable,
  refused,
  onMark,
}: {
  plan: SeatingPlan;
  row: ListRow;
  editable: boolean;
  refused: string | null;
  onMark: (row: ListRow, seat: number) => void;
}) {
  const wordsOf = useChairWords();
  const chair = sheetChairs(plan, row)[0];
  if (chair == null) return null;

  return (
    <View>
      <View style={styles.stateRow}>
        <ChairMark state={chair.state} />
        <Text size={15} weight="semibold" style={styles.grow}>
          {wordsOf(chair)}
        </Text>
      </View>
      {editable && (
        <MarkAction
          state={chair.state}
          onMark={() => onMark(row, chair.seat)}
          testID="seating.single.mark"
        />
      )}
      {refused != null && <AlertLine text={refused} />}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 14 },
  grow: { flex: 1 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  stateRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceXxs },
  stripSeat: {
    width: 48,
    minHeight: 52,
    borderRadius: tokens.spaceLg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  lit: { backgroundColor: tokens.colorAccentTint },
});
