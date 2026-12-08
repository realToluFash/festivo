import type { SeatingPlan } from '@soirely/api-client';
import { boxOf } from '@soirely/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg from 'react-native-svg';

import type { ListRow } from '../../kit/seatingList.ts';
import { placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { SECTION_INK } from './SeatingMarks.tsx';
import { hidden, placeShape } from './SeatingShapes.tsx';
import type { ShapeLabel } from '../../kit/seatingRoomWords.ts';

const CARD_WIDTH = 212;
const DRAW_WIDTH = 188;
const DRAW_HEIGHT = 132;
const DRAW_MOST = 0.45;
const SWATCH = 12;

function sectionOrder(plan: SeatingPlan, row: ListRow): number {
  const at = plan.sections.findIndex((one) => one.id === row.item.one.sectionId);

  return at < 0 ? plan.sections.length : at;
}

/** The Tables view (sc-4013): a card per table by section then name, its chairs in order, not to scale. */
export function SeatingTables({
  plan,
  rows,
  lit,
  top,
  onTap,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  lit: readonly string[];
  top: number;
  onTap: (row: ListRow) => void;
}) {
  const { t } = useTranslation();
  const [only, setOnly] = useState<string | null>(null);
  const shown = rows
    .filter((row) => only == null || row.item.one.sectionId === only)
    .sort(
      (a, b) =>
        sectionOrder(plan, a) - sectionOrder(plan, b) ||
        placeName(t, a).localeCompare(placeName(t, b), undefined, { numeric: true }),
    );

  return (
    <ScrollView contentContainerStyle={[styles.views, { paddingTop: top }]} testID="seating.tables">
      {plan.sections.length > 0 && (
        <View style={styles.chips}>
          <Chip
            label={t('seating.allSections')}
            on={only == null}
            onPress={() => setOnly(null)}
            testID="seating.tables.all"
          />
          {plan.sections.map((section) => (
            <Chip
              key={section.id}
              label={section.name}
              ink={SECTION_INK[section.colour]}
              on={only === section.id}
              onPress={() => setOnly(section.id)}
              testID={`seating.tables.${section.id}`}
            />
          ))}
        </View>
      )}
      <View style={styles.cards}>
        {shown.map((row) => (
          <TableCard
            key={row.id}
            plan={plan}
            row={row}
            lit={lit.includes(row.id)}
            onPress={() => onTap(row)}
          />
        ))}
      </View>
    </ScrollView>
  );
}

function Chip({
  label,
  ink,
  on,
  onPress,
  testID,
}: {
  label: string;
  ink?: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      testID={testID}
    >
      {ink != null && <View style={[styles.swatch, { backgroundColor: ink }]} />}
      <Text size={13} weight="semibold" accessible={false} style={on ? styles.onDark : undefined}>
        {label}
      </Text>
    </Pressable>
  );
}

function TableCard({
  plan,
  row,
  lit,
  onPress,
}: {
  plan: SeatingPlan;
  row: ListRow;
  lit: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const box = boxOf(row.item);
  const hx = (box.x1 - box.x0) / 2;
  const hy = (box.y1 - box.y0) / 2;
  const s = Math.min((DRAW_WIDTH - 16) / (2 * hx), (DRAW_HEIGHT - 12) / (2 * hy), DRAW_MOST);
  const v = {
    s,
    ox: DRAW_WIDTH / 2 - row.item.one.xCm * s,
    oy: DRAW_HEIGHT / 2 - row.item.one.yCm * s,
  };
  const labels: ShapeLabel[] = [];
  const shape = placeShape({ plan, item: row.item, v, look: {}, labels });
  const name = placeName(t, row);
  const section = plan.sections.find((one) => one.id === row.item.one.sectionId);
  const count = t('seating.listCount', { taken: row.taken, seats: row.seats });

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, lit && styles.cardLit, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: lit }}
      accessibilityLabel={t('seating.placeSaid', { name, taken: row.taken, seats: row.seats })}
      testID={`seating.card.${row.id}`}
    >
      <View style={styles.cardHead}>
        <Text size={16} weight="bold" accessible={false} style={styles.grow}>
          {name}
        </Text>
        <Text size={14} weight="semibold" accessible={false} style={styles.figures}>
          {count}
        </Text>
      </View>
      <View style={styles.cardSection}>
        <View
          style={[
            styles.swatch,
            section == null ? styles.swatchNone : { backgroundColor: SECTION_INK[section.colour] },
          ]}
        />
        <Text size={13} weight="semibold" accessible={false}>
          {sectionWords(t, plan, row)}
        </Text>
      </View>
      <View style={styles.drawing} {...hidden}>
        <Svg width={DRAW_WIDTH} height={DRAW_HEIGHT}>
          {shape}
        </Svg>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  onDark: { color: tokens.colorInkOnDark },
  views: { padding: tokens.spaceXl, gap: tokens.spaceLg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  chip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  chipOn: { backgroundColor: tokens.colorInk, borderColor: tokens.colorInk },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: 3 },
  swatchNone: { borderWidth: 1.5, borderColor: tokens.seatEdge },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  card: {
    width: CARD_WIDTH,
    padding: tokens.spaceLg,
    gap: tokens.spaceXs,
    borderRadius: tokens.spaceXxl,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  cardLit: { backgroundColor: tokens.colorAccentTint },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  cardSection: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  drawing: { width: DRAW_WIDTH, height: DRAW_HEIGHT },
});
