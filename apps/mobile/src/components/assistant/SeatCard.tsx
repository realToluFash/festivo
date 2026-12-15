import type { SeatingPlan } from '@soirely/api-client';
import {
  type SeatOut,
  type SeatRow,
  seatNamesAt,
  seatOutNames,
  seatPlanLine,
  shownSeatRows,
} from '@soirely/domain';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ChairMark } from '../seating/SeatingMarks.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { useEventAssistant } from './EventAssistant.tsx';
import type { SeatingAssist, HeldSeatCard, SeatCardActs } from './useSeatProposal.ts';

const SMALL = 14.5;
const SMALL_LINE = Math.ceil(SMALL * 1.4);
const BAR_TEXT_CAP = 2;
/** At 600 pt and wider, both tablet layouts and the 372 pt panel among them, Accept all and Discard sit side by side at 44 pt; narrower, they stack full width at 48. */
const SIDE_BY_SIDE_FROM = 600;
const STACKED_HEIGHT = 48;

function Small({
  children,
  strong = false,
  muted = false,
}: {
  children: ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <Text
      size={SMALL}
      weight={strong ? 'semibold' : 'medium'}
      style={[styles.small, muted ? styles.secondary : styles.ink]}
    >
      {children}
    </Text>
  );
}

function Labelled({ label, words, testID }: { label: string; words: string; testID?: string }) {
  const stacked = useAccessibilitySizes();
  return (
    <View
      style={[styles.labelled, stacked && styles.labelledStacked]}
      accessible
      accessibilityLabel={`${label} ${words}`}
      testID={testID}
    >
      <Text size={SMALL} weight="bold" style={[styles.small, styles.ink]}>
        {label}
      </Text>
      <Text
        size={SMALL}
        weight="medium"
        style={[styles.small, styles.ink, !stacked && styles.grow]}
      >
        {words}
      </Text>
    </View>
  );
}

function Line({
  glyph,
  words,
  tone,
  testID,
}: {
  glyph: 'info' | 'alert';
  words: string;
  tone: 'plain' | 'refused';
  testID?: string;
}) {
  return (
    <View style={[styles.status, tone === 'refused' && styles.refused]} testID={testID}>
      <Glyph
        name={glyph}
        size={16}
        ink={tone === 'refused' ? tokens.colorBroken : tokens.colorInkSecondary}
        weight={2.2}
      />
      <View style={styles.grow}>
        <Small strong>{words}</Small>
      </View>
    </View>
  );
}

function RowView({
  row,
  name,
  names,
  acts,
  off,
}: {
  row: SeatRow;
  name: string;
  names: string;
  acts: SeatCardActs;
  off: boolean;
}) {
  const { t } = useTranslation();

  if (row.at === 'discarded')
    return (
      <View style={styles.row} testID={`seat.row.${row.tableId}`}>
        <Line
          glyph="info"
          words={t('seatAssist.discardedRow', { table: name, count: row.people })}
          tone="plain"
        />
      </View>
    );

  return (
    <View
      style={[styles.row, row.at === 'pending' && styles.rowOpen]}
      testID={`seat.row.${row.tableId}`}
    >
      <View style={styles.rowHead}>
        <Text
          size={16}
          weight="bold"
          accessibilityRole="header"
          style={[styles.title, styles.ink, styles.grow]}
        >
          {name}
        </Text>
        {row.at === 'accepted' ? (
          <View style={styles.seated}>
            <Glyph name="tick" size={15} ink={tokens.colorInk} weight={2.6} />
            <Small strong>{t('seatAssist.seatedRow', { count: row.people })}</Small>
          </View>
        ) : (
          <Small strong>{t('seatAssist.people', { count: row.people })}</Small>
        )}
      </View>
      {names !== '' && <Small>{names}</Small>}
      {row.at === 'pending' && (
        <View style={styles.proposed}>
          <ChairMark state="proposed" side={16} />
          <Small strong>{t('seatAssist.proposed')}</Small>
        </View>
      )}
      <Labelled label={t('seatAssist.why')} words={row.why} />
      {row.at === 'stale' && (
        <Line
          glyph="alert"
          words={t('seatAssist.changed', { table: name, count: 1 })}
          tone="refused"
          testID={`seat.changed.${row.tableId}`}
        />
      )}
      {(row.at === 'pending' || row.at === 'stale') && (
        <View style={styles.acts}>
          {row.at === 'pending' && (
            <TextAction
              label={t('seatAssist.accept')}
              off={off}
              accessibilityLabel={t('seatAssist.acceptAt', { table: name })}
              onPress={() => acts.accept(row.tableId)}
              testID={`seat.accept.${row.tableId}`}
            />
          )}
          <TextAction
            label={t('seatAssist.discard')}
            plain
            off={off}
            accessibilityLabel={t('seatAssist.discardAt', { table: name })}
            onPress={() => acts.discard(row.tableId)}
            testID={`seat.discard.${row.tableId}`}
          />
        </View>
      )}
    </View>
  );
}

function Outs({
  plan,
  outs,
  label,
  line,
  ink,
  testID,
}: {
  plan: SeatingPlan | null;
  outs: readonly SeatOut[];
  label: string;
  line: string;
  ink: string;
  testID: string;
}) {
  const { t } = useTranslation();
  if (outs.length === 0) return null;

  return (
    <View style={styles.out} testID={testID}>
      <Text
        size={SMALL}
        weight="bold"
        accessibilityRole="header"
        style={[styles.small, styles.secondary]}
      >
        {label}
      </Text>
      {outs.map((one, at) => (
        <View key={at} style={styles.outLine}>
          <Small strong>{seatOutNames(t, dateLocale(), plan, one)}</Small>
          <View style={styles.reason}>
            <Glyph name="alert" size={16} ink={ink} weight={2.2} />
            <Labelled label={line} words={one.reason} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** sc-3993's card in the app (sc-147449): a row per table, Not placed and Left out by name, Accept all and Discard, and the message after an Accept with Undo beside it. */
export function SeatCardView({
  card,
  plan,
  off,
  acts,
}: {
  card: HeldSeatCard;
  plan: SeatingPlan | null;
  off: boolean;
  acts: SeatCardActs;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= SIDE_BY_SIDE_FROM;
  const locale = dateLocale();

  if (card.ended)
    return (
      <View style={styles.card} testID="seat.card">
        <Line glyph="info" words={t('seatAssist.autoEnded')} tone="plain" />
      </View>
    );
  const rows = shownSeatRows(card, plan);
  const open = rows.some((row) => row.at === 'pending' || row.at === 'stale');
  const guests = rows
    .filter((row) => row.at === 'pending')
    .reduce((sum, row) => sum + row.people, 0);
  const tableName = (row: SeatRow) =>
    plan?.tables.find((one) => one.id === row.tableId)?.name ?? row.name;
  const height = wide ? tokens.sizeHit : STACKED_HEIGHT;

  return (
    <View style={styles.answer}>
      <View style={styles.card} testID="seat.card">
        <View style={styles.cardTop}>
          <Text
            size={17}
            weight="bold"
            accessibilityRole="header"
            style={[styles.title, styles.ink]}
          >
            {seatPlanLine(t, card)}
          </Text>
          {card.over && <Small muted>{t('seatAssist.askRest')}</Small>}
        </View>
        {rows.map((row) => (
          <RowView
            key={row.tableId}
            row={row}
            name={tableName(row)}
            names={seatNamesAt(t, locale, plan, card, row)}
            acts={acts}
            off={off}
          />
        ))}
        {card.said != null && (
          <Line glyph="info" words={card.said} tone="plain" testID="seat.said.card" />
        )}
        <Outs
          plan={plan}
          outs={card.notPlaced}
          label={t('seatAssist.notPlaced')}
          line={t('seatAssist.notPlacedLine')}
          ink={tokens.colorAttention}
          testID="seat.notPlaced"
        />
        <Outs
          plan={plan}
          outs={card.leftOut}
          label={t('seatAssist.leftOut')}
          line={t('seatAssist.leftOutLine')}
          ink={tokens.colorBroken}
          testID="seat.leftOut"
        />
        {open && (
          <View style={[styles.cardActs, wide ? styles.cardActsRow : styles.cardActsStack]}>
            {guests > 0 && (
              <Pill
                label={t('seatAssist.acceptAll', { count: guests })}
                kind={off ? 'off' : 'primary'}
                full={!wide}
                grows
                height={height}
                onPress={() => acts.accept(null)}
                testID="seat.acceptAll"
              />
            )}
            <Pill
              label={t('seatAssist.discard')}
              kind={off ? 'off' : 'secondary'}
              full={!wide}
              grows
              height={height}
              onPress={() => acts.discard(null)}
              testID="seat.discardAll"
            />
          </View>
        )}
        {off && (open || card.done != null) && (
          <Line
            glyph="info"
            words={t('seating.changesNeedConnection')}
            tone="plain"
            testID="seat.offline"
          />
        )}
      </View>
      {card.done != null && (
        <View style={styles.said} testID="seat.done">
          <Glyph name="tick" size={16} ink={tokens.colorInk} weight={2.4} />
          <View style={styles.grow}>
            <Small strong>{card.done.words}</Small>
          </View>
          <TextAction label={t('seating.undo')} off={off} onPress={acts.undo} testID="seat.undo" />
        </View>
      )}
    </View>
  );
}

/** Seating's own lines before anything is asked: Nobody to seat or Auto-seat's proposal in place of the chips, or the chips with the cost line. */
export function SeatOffer({
  seating,
  onAsk,
  askable,
}: {
  seating: SeatingAssist;
  onAsk: (words: string) => void;
  askable: boolean;
}) {
  if (seating.chips.length === 0) return null;
  const hint = seating.cost ?? undefined;

  return (
    <View style={styles.chips} testID="seat.chips">
      {seating.chips.map(({ chip, words }) => (
        <TextAction
          key={chip}
          label={words}
          glyph="sparkle"
          wraps
          off={!askable}
          accessibilityLabel={hint == null ? words : `${words}. ${hint}`}
          onPress={() => onAsk(words)}
          testID={`seat.chip.${chip}`}
        />
      ))}
      {seating.cost != null && <Small muted>{seating.cost}</Small>}
    </View>
  );
}

/** Nobody to seat, or Auto-seat by group's proposal: its line in place of Explains only, and no chip. */
export function SeatInstead({ seating }: { seating: SeatingAssist }) {
  const { t } = useTranslation();
  if (seating.offer !== 'nobody' && seating.offer !== 'autoHas') return null;

  return (
    <View testID={`seat.offer.${seating.offer}`}>
      <Text size={SMALL} weight="medium" style={[styles.small, styles.secondary]}>
        {t(seating.offer === 'nobody' ? 'seatAssist.nobody' : 'seatAssist.autoHas')}
      </Text>
    </View>
  );
}

/** The least room the bar takes with the gap above it, which the List and the room scroll clear of. */
const SEAT_BAR_LEAST = 96;

/** The room to leave for the bar, measured, so it covers nothing at the largest text size (AC, Everywhere). */
export function useSeatBarRoom(): { room: number; measured: (height: number) => void } {
  const shown = useSeatBar();
  const [height, setHeight] = useState(0);

  return {
    room: shown ? Math.max(SEAT_BAR_LEAST, height + tokens.spaceLg) : 0,
    measured: setHeight,
  };
}

/** On a phone and an upright tablet, with the sheet closed and a row pending: the bar above the tab bar, with Review. */
export function useSeatBar(): boolean {
  const assistant = useEventAssistant();

  return (
    assistant != null &&
    assistant.area === 'seating' &&
    assistant.form === 'sheet' &&
    !assistant.open &&
    assistant.seats.people > 0
  );
}

export function SeatBar({
  bottom,
  side,
  measured,
}: {
  bottom: number;
  side: number;
  measured: (height: number) => void;
}) {
  const { t } = useTranslation();
  const assistant = useEventAssistant();
  const shown = useSeatBar();
  const stacked = useAccessibilitySizes();
  if (!shown || assistant == null) return null;

  return (
    <View
      style={[styles.bar, stacked && styles.barStacked, { bottom, left: side, right: side }]}
      onLayout={(e) => measured(Math.ceil(e.nativeEvent.layout.height))}
      testID="seat.bar"
    >
      <View style={[styles.barWords, stacked ? styles.barWordsStacked : styles.grow]}>
        <Glyph name="sparkle" size={18} ink={tokens.colorAccentText} weight={2} />
        <View style={styles.grow}>
          <Text size={15} weight="semibold" maxFontSizeMultiplier={BAR_TEXT_CAP} style={styles.ink}>
            {t('seatAssist.bar', { count: assistant.seats.people })}
          </Text>
          <Text
            size={SMALL}
            weight="medium"
            maxFontSizeMultiplier={BAR_TEXT_CAP}
            style={[styles.small, styles.secondary]}
          >
            {t('seatAssist.barLine')}
          </Text>
        </View>
      </View>
      <Pill
        label={t('seatAssist.review')}
        kind="secondary"
        full={stacked}
        grows={stacked}
        height={tokens.sizeHit}
        onPress={assistant.seats.review}
        testID="seat.review"
      />
    </View>
  );
}

/** On a tablet on its side, while a row is pending: sc-3993's banner over the Floor plan, Tables or List. */
export function SeatBanner() {
  const { t } = useTranslation();
  const assistant = useEventAssistant();
  if (assistant?.form !== 'panel' || assistant.seats.people === 0) return null;

  return (
    <View style={styles.banner} testID="seat.banner">
      <ChairMark state="proposed" side={18} />
      <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
        {t('seatAssist.banner')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  small: { lineHeight: SMALL_LINE },
  title: { lineHeight: 17 * 1.3 },
  answer: { gap: tokens.spaceMd },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardTop: { gap: tokens.spaceHair },
  row: {
    gap: tokens.spaceXxs,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
  },
  rowOpen: { borderStyle: 'dashed', borderColor: tokens.colorAttention },
  rowHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
  },
  seated: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  proposed: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusInset,
  },
  refused: {
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionWash,
  },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  out: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  outLine: { gap: tokens.spaceHair },
  labelled: { flex: 1, minWidth: 0, flexDirection: 'row', columnGap: tokens.spaceXs },
  labelledStacked: { flexDirection: 'column' },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  cardActs: { gap: tokens.spaceSm },
  cardActsRow: { flexDirection: 'row', flexWrap: 'wrap' },
  cardActsStack: { flexDirection: 'column' },
  said: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  chips: { gap: tokens.spaceXxs, alignItems: 'flex-start' },
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  barStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingRight: tokens.spaceXl,
    paddingVertical: tokens.spaceMd,
  },
  barWords: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  barWordsStacked: { alignItems: 'flex-start' },
  banner: {
    marginHorizontal: tokens.space3xl,
    marginBottom: tokens.spaceSm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorAttention,
    backgroundColor: tokens.colorAttentionWash,
  },
});
