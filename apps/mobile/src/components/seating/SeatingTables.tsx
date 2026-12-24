import {
  type ColleagueRing,
  type SeatingChair,
  type SeatingPlan,
  chosenBy,
} from '@soirely/api-client';
import { CHAIR_RADIUS_CM, boxOf, seatedAt } from '@soirely/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { dateLocale } from '../../i18n/index.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import {
  CARD_GAP,
  CARD_ROOM,
  CARD_ROOM_TOP,
  PILL_HEIGHT,
  PILL_WIDTH,
  type CardMark,
  cardRingsOf,
  sayChosen,
  seatRingsAt,
} from '../../kit/seatingPresence.ts';
import { CHAIRS_FROM_SCALE, chairPoints } from '../../kit/seatingRoom.ts';
import { cardChairTargets } from '../../kit/seatingActs.ts';
import { chairTarget } from '../../kit/seatingTap.ts';
import { proposedChairSaid, proposedSeatsAt } from '../../kit/seatingProposed.ts';
import { placeName, placeOccupancySaid, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { ProposedLine, SECTION_INK, presenceInk } from './SeatingMarks.tsx';
import { hidden, placeShape } from './SeatingShapes.tsx';
import { useChairWord, useProposedSeats } from './proposedSeats.ts';
import type { ShapeLabel } from '../../kit/seatingRoomWords.ts';

const CARD_WIDTH = 212;
const DRAW_WIDTH = 188;
const DRAW_HEIGHT = 132;
const DRAW_MOST = 0.45;
const SWATCH = 12;
const CARD_RADIUS = tokens.spaceXxl;
const NO_RINGS: readonly ColleagueRing[] = [];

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
  rings,
  held,
  picking,
  onTap,
  onTapChair,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  lit: readonly string[];
  top: number;
  rings: Readonly<Record<string, readonly ColleagueRing[]>>;
  held: SeatingChair | null;
  picking: boolean;
  onTap: (row: ListRow) => void;
  onTapChair: (row: ListRow, seat: number) => void;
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
    <ScrollView
      nestedScrollEnabled
      contentContainerStyle={[styles.views, { paddingTop: top }]}
      testID="seating.tables"
    >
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
            rings={rings[row.id] ?? NO_RINGS}
            held={held}
            picking={picking}
            onPress={() => onTap(row)}
            onChair={(seat) => onTapChair(row, seat)}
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
  rings,
  held,
  picking,
  onPress,
  onChair,
}: {
  plan: SeatingPlan;
  row: ListRow;
  lit: boolean;
  rings: readonly ColleagueRing[];
  held: SeatingChair | null;
  picking: boolean;
  onPress: () => void;
  onChair: (seat: number) => void;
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
  const proposed = useProposedSeats();
  const proposedSeats = proposedSeatsAt(proposed, row.id);
  const shape = placeShape({ plan, item: row.item, v, look: { proposed: proposedSeats }, labels });
  const name = placeName(t, row);
  const section = plan.sections.find((one) => one.id === row.item.one.sectionId);
  const count = t('seating.listCount', { taken: row.taken, seats: row.seats });
  const said = [
    placeOccupancySaid(t, name, row),
    ...proposedSeats.map((seat) => proposedChairSaid(t, proposed, row.id, seat, name)),
  ].join('. ');
  const [drawnAt, setDrawnAt] = useState<{ x: number; y: number } | null>(null);
  const chairWord = useChairWord();
  const points = chairPoints(row.item, v);
  const targets =
    s < CHAIRS_FROM_SCALE || drawnAt == null ? [] : cardChairTargets(plan, row, held, picking);

  return (
    <View style={styles.cardRoom}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, lit && styles.cardLit, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ selected: lit }}
        accessibilityLabel={chosenBy(sayChosen(t), dateLocale(), said, rings)}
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
              section == null
                ? styles.swatchNone
                : { backgroundColor: SECTION_INK[section.colour] },
            ]}
          />
          <Text size={13} weight="semibold" accessible={false}>
            {sectionWords(t, plan, row)}
          </Text>
        </View>
        <ProposedLine placeId={row.id} />
        <View
          style={styles.drawing}
          {...hidden}
          onLayout={(e) => setDrawnAt({ x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y })}
        >
          <Svg width={DRAW_WIDTH} height={DRAW_HEIGHT}>
            {shape}
          </Svg>
          {s >= CHAIRS_FROM_SCALE && <SeatRings row={row} v={v} rings={rings} />}
        </View>
      </Pressable>
      {drawnAt != null &&
        targets.map(({ seat, mine }) => {
          const target = chairTarget(points, seat, CHAIR_RADIUS_CM * s);
          if (target == null) return null;
          const guest = mine ? null : seatedAt(plan, row.id, seat);

          return (
            <Pressable
              key={seat}
              {...(mine ? hidden : {})}
              onPress={() => onChair(seat)}
              accessibilityRole={mine ? undefined : 'button'}
              accessibilityLabel={
                mine
                  ? undefined
                  : `${name}, ${t('seating.seatSaid', {
                      seat,
                      state: chairWord(row.id, { seat, state: 'taken', guest }).word,
                    })}`
              }
              style={{
                position: 'absolute',
                left: drawnAt.x + target.x - target.side / 2,
                top: drawnAt.y + target.y - target.side / 2,
                width: target.side,
                height: target.side,
              }}
              testID={`seating.card.${row.id}.chair.${seat}`}
            />
          );
        })}
      {cardRingsOf(rings).map((mark) => (
        <CardRing key={mark.ring.userId} mark={mark} />
      ))}
    </View>
  );
}

const unheard = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** A colleague's ring about a card (sc-60717): 2 px of the card's white, then 3 px of their colour, their initials on a pill at its top edge. */
function CardRing({
  mark: { ring, out, pillTop, pillLeft, more },
}: {
  mark: CardMark<ColleagueRing>;
}) {
  return (
    <>
      <View
        {...unheard}
        style={[
          styles.ring,
          {
            top: -out,
            left: -out,
            right: -out,
            bottom: -out,
            borderRadius: CARD_RADIUS + out,
            borderColor: presenceInk(ring.tone),
          },
        ]}
      />
      <View
        {...unheard}
        style={[
          styles.gap,
          {
            top: 3 - out,
            left: 3 - out,
            right: 3 - out,
            bottom: 3 - out,
            borderRadius: CARD_RADIUS + out - 3,
          },
        ]}
      />
      <WhoPill ring={ring} at={{ position: 'absolute', top: pillTop, left: pillLeft }} />
      {more != null && (
        <View
          {...unheard}
          style={[
            styles.initials,
            styles.more,
            { position: 'absolute', top: pillTop, left: more.left },
          ]}
        >
          <Text size={12} weight="bold" accessible={false}>
            {more.words}
          </Text>
        </View>
      )}
    </>
  );
}

/** A colleague's initials on their colour, the pill every ring carries. */
export function WhoPill({ ring, at }: { ring: ColleagueRing; at?: ViewStyle }) {
  return (
    <View {...unheard} style={[styles.initials, { backgroundColor: presenceInk(ring.tone) }, at]}>
      <Text size={12} weight="bold" accessible={false} style={styles.onDark}>
        {ring.initials}
      </Text>
    </View>
  );
}

/** A chosen seat on the card's drawing: its chair ringed as the room rings it, with the pill. */
function SeatRings({
  row,
  v,
  rings,
}: {
  row: ListRow;
  v: { s: number; ox: number; oy: number };
  rings: readonly ColleagueRing[];
}) {
  const { rings: at, mores } = seatRingsAt(rings, chairPoints(row.item, v), CHAIR_RADIUS_CM * v.s);

  if (at.length === 0) return null;

  return (
    <>
      <Svg width={DRAW_WIDTH} height={DRAW_HEIGHT} style={StyleSheet.absoluteFill} {...unheard}>
        {at.map(({ ring, x, y, rr }) => (
          <Circle
            key={`gap${ring.userId}`}
            cx={x}
            cy={y}
            r={rr}
            fill="none"
            stroke={tokens.colorCard}
            strokeWidth={4}
          />
        ))}
        {at.map(({ ring, x, y, rr }) => (
          <Circle
            key={`ring${ring.userId}`}
            cx={x}
            cy={y}
            r={rr + 1.5}
            fill="none"
            stroke={presenceInk(ring.tone)}
            strokeWidth={3}
          />
        ))}
      </Svg>
      {at.map(({ ring, pillLeft, pillTop }) => (
        <WhoPill
          key={ring.userId}
          ring={ring}
          at={{ position: 'absolute', left: pillLeft, top: pillTop }}
        />
      ))}
      {mores.map(({ seat, words, pillLeft, pillTop }) => (
        <View
          key={`more${seat}`}
          {...unheard}
          testID="seating.chairMore"
          style={[
            styles.initials,
            styles.more,
            { position: 'absolute', left: pillLeft, top: pillTop },
          ]}
        >
          <Text size={12} weight="bold" accessible={false}>
            {words}
          </Text>
        </View>
      ))}
    </>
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
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: CARD_GAP },
  cardRoom: { margin: CARD_ROOM, marginTop: CARD_ROOM_TOP },
  ring: { position: 'absolute', borderWidth: 3 },
  gap: { position: 'absolute', borderWidth: 2, borderColor: tokens.colorCard },
  more: { backgroundColor: tokens.colorInset },
  initials: {
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
