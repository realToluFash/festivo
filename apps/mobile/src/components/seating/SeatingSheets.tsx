import {
  type ColleagueRing,
  type SeatingPlan,
  chairChosenBy,
  ringsOnChair,
} from '@soirely/api-client';
import type { WaitingParty } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { chairOffer } from '../../kit/seatingListOpen.ts';
import { sayChosen } from '../../kit/seatingPresence.ts';
import { moveTargets, sheetChairs } from '../../kit/seatingActs.ts';
import { freeWords, kindWords, placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { AlertLine } from '../AlertLine.tsx';
import { Glyph } from '../Glyph.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { Pill } from '../SettingsParts.tsx';
import { SheetScrollView } from '../Sheet.tsx';
import { Row, RowList, TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { CHAIR_SIDE, ChairMark, ShapeTile, TILE_SIDE } from './SeatingMarks.tsx';
import { WhoPill } from './SeatingTables.tsx';

export type ChairAct = 'unseat' | 'move' | 'mark' | 'seat' | 'swap';

function Title({ words, onClose }: { words: string; onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <View style={styles.head}>
      <Text size={22} weight="bold" accessibilityRole="header" style={styles.grow}>
        {words}
      </Text>
      <Pressable
        onPress={onClose}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('seating.close')}
        testID="seating.sheet.close"
      >
        <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
      </Pressable>
    </View>
  );
}

/** A table's, row's or single seat's guests in chair order, with each chair's actions, or Seat here and Swap while a guest is picked. A chair a colleague chose carries their initials after its word (sc-60717). */
export function PlaceSheet({
  plan,
  row,
  rings,
  party,
  chair,
  refused,
  readOnly,
  onChair,
  onAct,
  onClose,
}: {
  plan: SeatingPlan;
  row: ListRow;
  rings: readonly ColleagueRing[];
  party: WaitingParty | null;
  chair: number | null;
  /** Under the chosen chair: why Mark unusable was refused. */
  refused: string | null;
  readOnly: boolean;
  onChair: (seat: number | null) => void;
  onAct: (act: ChairAct, seat: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const name = placeName(t, row);

  return (
    <SheetScrollView contentContainerStyle={styles.sheet}>
      <Title words={name} onClose={onClose} />
      <Text size={14} weight="medium" style={styles.secondary}>
        {t('seating.tableLine', {
          shape: kindWords(t, row),
          section: sectionWords(t, plan, row),
          taken: row.taken,
          seats: row.seats,
        })}
      </Text>
      {party != null && (
        <NoteLine
          words={
            party.companions.length === 0
              ? t('seating.pickOne', { name: party.lead.fullName ?? '' })
              : t('seating.pickParty', {
                  name: party.lead.fullName ?? '',
                  count: party.companions.length,
                })
          }
        />
      )}
      {sheetChairs(plan, row).map(({ seat, state, guest }) => {
        const words =
          state === 'taken'
            ? (guest?.fullName ?? t('seating.taken'))
            : t(`seating.${state}` as const);
        const open = chair === seat && party == null;
        const label = chairChosenBy(
          sayChosen(t),
          dateLocale(),
          t('seating.seatSaid', { seat, state: words }),
          rings,
          seat,
        );
        const choosers = ringsOnChair(rings, seat);
        const offer = chairOffer({
          state,
          guestId: guest?.id ?? null,
          party,
          editable: !readOnly,
          chosen: open,
        });
        const pill = offer.pill === 'beingMoved' ? null : offer.pill;

        return (
          <View key={seat}>
            <Row
              title={t('seating.seatN', { n: seat })}
              line={words}
              lead={<ChairMark state={state} />}
              beside={
                choosers.length === 0 ? undefined : (
                  <View style={styles.whos}>
                    {choosers.map((ring) => (
                      <WhoPill key={ring.userId} ring={ring} />
                    ))}
                  </View>
                )
              }
              selected={open}
              pad={6}
              trail={
                pill == null ? undefined : (
                  <Pill
                    label={t(pill === 'seat' ? 'seating.seatHere' : 'seating.swap')}
                    kind={pill === 'seat' ? 'primary' : 'secondary'}
                    full={false}
                    height={tokens.sizeHitPhonePrimary}
                    grows
                    accessibilityLabel={`${t(pill === 'seat' ? 'seating.seatHere' : 'seating.swap')}, ${label}`}
                    onPress={() => onAct(pill, seat)}
                    testID={`seating.sheet.${pill === 'seat' ? 'seatHere' : 'swap'}.${seat}`}
                  />
                )
              }
              {...(offer.choosable
                ? {
                    onPress: () => onChair(open ? null : seat),
                    accessibilityLabel: label,
                    accessibilityState: { expanded: open },
                  }
                : offer.pill != null
                  ? {}
                  : { accessibilityLabel: label })}
              testID={`seating.chair.${seat}`}
            />
            {offer.acts.length > 0 && (
              <View style={styles.actions}>
                {offer.acts.includes('unseat') && (
                  <TextAction
                    label={t('seating.unseat')}
                    onPress={() => onAct('unseat', seat)}
                    testID="seating.sheet.unseat"
                  />
                )}
                {offer.acts.includes('move') && (
                  <TextAction
                    label={t('seating.moveTo')}
                    onPress={() => onAct('move', seat)}
                    testID="seating.sheet.moveTo"
                  />
                )}
                <TextAction
                  label={t(state === 'unusable' ? 'seating.markUsable' : 'seating.markUnusable')}
                  onPress={() => onAct('mark', seat)}
                  testID="seating.sheet.mark"
                />
              </View>
            )}
            {chair === seat && refused != null && <AlertLine text={refused} />}
          </View>
        );
      })}
    </SheetScrollView>
  );
}

export function MoveSheet({
  plan,
  rows,
  from,
  who,
  onMove,
  onClose,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  from: string;
  who: string;
  onMove: (to: ListRow) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const targets = moveTargets(rows, from);

  return (
    <SheetScrollView contentContainerStyle={styles.sheet}>
      <Title words={t('seating.moveWho', { name: who })} onClose={onClose} />
      <Text size={14} weight="medium" style={styles.secondary}>
        {targets.length === 0 ? t('seating.roomForNone', { count: 1 }) : t('seating.moveToLine')}
      </Text>
      <RowList
        items={targets.map((row) => ({
          key: row.id,
          inset: TILE_SIDE + tokens.spaceLg,
          row: (
            <Row
              title={placeName(t, row)}
              line={freeWords(t, plan, row)}
              lead={<ShapeTile plan={plan} item={row.item} />}
              opens
              pad={8}
              onPress={() => onMove(row)}
              testID={`seating.move.${row.id}`}
            />
          ),
        }))}
      />
    </SheetScrollView>
  );
}

function NoteLine({ words }: { words: string }) {
  return (
    <ReadOut words={words} style={styles.note}>
      <View style={styles.noteMark}>
        <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.grow, styles.noteText]}>
        {words}
      </Text>
    </ReadOut>
  );
}

/** A choice asked before anything is sent: Seat just them when the party doesn't fit, or Swap with whoever sits there. */
export function ChoiceSheet({
  title,
  line,
  go,
  onGo,
  onCancel,
}: {
  title: string;
  line: string | null;
  go: string;
  onGo: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  return (
    <SheetScrollView contentContainerStyle={styles.sheet}>
      <Title words={title} onClose={onCancel} />
      {line != null && (
        <ReadOut words={line}>
          <Text size={16} weight="medium">
            {line}
          </Text>
        </ReadOut>
      )}
      <Pill label={go} onPress={onGo} grows testID="seating.choice.go" />
      <Pill
        label={t('seating.cancel')}
        kind="secondary"
        onPress={onCancel}
        grows
        testID="seating.choice.cancel"
      />
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  whos: { flexDirection: 'row', gap: 4 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  noteMark: { paddingTop: 2 },
  noteText: { lineHeight: 13.5 * 1.4, color: tokens.colorInk },
  pressed: { opacity: tokens.opacityPressed },
  head: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  close: {
    width: tokens.sizeHitPhonePrimary,
    height: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXxl,
    paddingLeft: CHAIR_SIDE + tokens.spaceLg,
  },
  sheet: {
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
  },
});
