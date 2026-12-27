import {
  type ColleagueRing,
  type SeatingPlan,
  chairChosenBy,
  chosenBy,
  ringsOnChair,
} from '@soirely/api-client';
import { type WaitingParty, seatingName } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type ReactNode, useContext, useEffect, useEffectEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { breakableName } from '../../kit/nameBreaks.ts';
import { sheetChairs } from '../../kit/seatingActs.ts';
import { type ListRow, type ListTab, tabRows } from '../../kit/seatingList.ts';
import { LIST_GAP } from '../../kit/seatingListColumns.ts';
import {
  LIST_EMPTY,
  chairOffer,
  listSeatedWords,
  listShapeWords,
  stillOpen,
} from '../../kit/seatingListOpen.ts';
import { sayChosen } from '../../kit/seatingPresence.ts';
import {
  CHAIR_LEFT,
  CHAIR_ROW,
  CHAIR_SAYS_SIZE,
  type ChairLayout,
  SEAT_LABEL,
  SEAT_LABEL_SIZE,
  chairNameLeft,
} from '../../kit/seatingValueRoom.ts';
import { placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { AlertLine } from '../AlertLine.tsx';
import { SETTLED_MS } from '../Screen.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import type { ChairAct } from './SeatingSheets.tsx';
import { useEventAssistant } from '../assistant/EventAssistant.tsx';
import { useChairLayout } from './SeatingChairRoom.tsx';
import { LIST_TILE, ListCells, useListColumns } from './SeatingListColumns.tsx';
import { ChairMark, ProposedLine, ShapeTile } from './SeatingMarks.tsx';
import { ListColumnContext, type Reveal, useReveal } from './SeatingReveal.tsx';
import { AccessRequests } from './SeatingRequests.tsx';
import { useChairWord, useProposedSeats } from './proposedSeats.ts';
import { proposedPlaceSaid } from '../../kit/seatingProposed.ts';
import { SeatingSegments } from './SeatingSegments.tsx';
import { WhoPill } from './SeatingTables.tsx';

const TABS: readonly ListTab[] = ['space', 'full', 'all'];
const TAB_KEY = {
  space: 'seating.listWithSpace',
  full: 'seating.listFull',
  all: 'seating.listAll',
} as const;
const ROW_HEIGHT = 56;
const NO_RINGS: readonly ColleagueRing[] = [];

const countWords = (t: TFunction, row: ListRow): string =>
  t('seating.listCount', { taken: row.taken, seats: row.seats });

const idsOf = (key: string): string[] => (key === '' ? [] : key.split(' '));

export interface ShortChoice {
  id: string;
  free: number;
  party: number;
}

/** On a tablet, the List as the desk draws it (sc-4016): its tabs, four columns, or Name above the other three where their words do not fit (sc-204943), and rows that open in place to their chairs, each with the Seats sheet's actions (sc-138425). Beside the assistant's panel each row is one column (sc-147449). */
export function SeatingTabletList({
  top,
  plan,
  rows,
  tab,
  onTab,
  party,
  editable,
  rings,
  open,
  onToggle,
  onClosed,
  chair,
  onChair,
  refused,
  short,
  onSeatRow,
  onAct,
  onShortJust,
  onShortCancel,
}: {
  /** The room the bar and the view switcher take over the List. */
  top: number;
  plan: SeatingPlan;
  rows: readonly ListRow[];
  tab: ListTab;
  onTab: (tab: ListTab) => void;
  party: WaitingParty | null;
  editable: boolean;
  rings: Readonly<Record<string, readonly ColleagueRing[]>>;
  open: string | null;
  onToggle: (id: string) => void;
  /** The open row left its tab or the plan: no row is open now. */
  onClosed: () => void;
  chair: number | null;
  onChair: (seat: number | null) => void;
  refused: string | null;
  short: ShortChoice | null;
  onSeatRow: (row: ListRow) => void;
  onAct: (row: ListRow, act: ChairAct, seat: number) => void;
  onShortJust: (row: ListRow) => void;
  onShortCancel: () => void;
}) {
  const { t } = useTranslation();
  const assistant = useEventAssistant();
  const beside = assistant?.form === 'panel' && assistant.open;
  const listed = tabRows(rows, tab);
  const headings = [
    t('seating.name'),
    t('seating.section'),
    t('seating.seats'),
    t('seating.listSeated'),
  ] as const;
  const columns = useListColumns({
    headings,
    names: listed.map((row) => placeName(t, row)),
    shapes: listed.map((row) => listShapeWords(t, row)),
    sections: listed.map((row) => sectionWords(t, plan, row)),
    counts: listed.map((row) => countWords(t, row)),
    seated: listed.map((row) => listSeatedWords(t, dateLocale(), row)),
    pill: party == null ? null : t('seating.seatHere'),
  });
  const under = !beside && columns.under;
  const idsKey = listed.map((row) => row.id).join(' ');
  const targets = useRef<Record<string, ViewInstance | null>>({});
  const lines = useRef<Record<string, ViewInstance | null>>({});
  const was = useRef({ tab, ids: idsOf(idsKey) });
  const { scroller, onScroll, reveal } = useReveal(top, useContext(ListColumnContext));

  useEffect(() => {
    const before = was.current;
    const ids = idsOf(idsKey);

    was.current = { tab, ids };
    const kept = stillOpen({ open, before, now: { tab, ids } });

    if (kept.open === open) return;
    onClosed();
    if (kept.focus == null) return;
    const to = kept.focus;
    const timer = setTimeout(() => moveScreenReaderFocus(targets.current[to] ?? null), SETTLED_MS);

    return () => clearTimeout(timer);
  }, [tab, idsKey, open, onClosed]);

  return (
    <ScrollView
      ref={scroller}
      nestedScrollEnabled
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={[styles.listView, { paddingTop: top }]}
      testID="seating.listPane"
    >
      <SeatingSegments
        items={TABS.map((one) => ({
          key: one,
          label: t('seating.listTab', { word: t(TAB_KEY[one]), n: tabRows(rows, one).length }),
        }))}
        on={tab}
        onPick={onTab}
        fit
        testID="seating.tab"
      />
      {listed.length === 0 && rows.length > 0 && tab !== 'all' && (
        <View
          ref={(view) => {
            targets.current[LIST_EMPTY] = view;
          }}
          accessible
          testID="seating.list.empty"
        >
          <Text size={14.5} weight="medium" accessible={false} style={styles.secondary}>
            {t(tab === 'full' ? 'seating.nothingFull' : 'seating.everyFull')}
          </Text>
        </View>
      )}
      {!beside && (
        <View
          style={[styles.header, under && styles.headerUnder]}
          onLayout={columns.onRoom}
          importantForAccessibility="no-hide-descendants"
        >
          {columns.measure}
          {under && (
            <Text size={12.5} weight="semibold" accessible={false} style={styles.secondary}>
              {headings[0]}
            </Text>
          )}
          <ListCells under={under}>
            {headings.map(
              (word, i) =>
                (i > 0 || !under) && (
                  <Text
                    key={i}
                    size={12.5}
                    weight="semibold"
                    accessible={false}
                    style={[styles.secondary, columns.cell(i)]}
                  >
                    {word}
                  </Text>
                ),
            )}
          </ListCells>
        </View>
      )}
      {listed.map((row) => (
        <View key={row.id}>
          <ListLine
            plan={plan}
            row={row}
            rings={rings[row.id] ?? NO_RINGS}
            open={open === row.id}
            beside={beside}
            under={under}
            cell={columns.cell}
            seats={party != null}
            off={!editable}
            onToggle={() => onToggle(row.id)}
            onSeat={() => onSeatRow(row)}
            target={(view) => {
              targets.current[row.id] = view;
            }}
            line={(view) => {
              lines.current[row.id] = view;
            }}
          />
          {short?.id === row.id && party != null && (
            <Revealed
              reveal={reveal}
              line={() => lines.current[row.id] ?? null}
              style={[styles.chairRow, styles.shortRow]}
              testID={`seating.list.short.${row.id}`}
            >
              <Text size={14.5} weight="semibold" style={styles.grow}>
                {t('seating.listShortLine', {
                  short: t('seating.tableShort', { table: placeName(t, row), count: short.free }),
                  party: t('seating.tableShortParty', {
                    name: seatingName(t, party.lead),
                    party: short.party,
                  }),
                })}
              </Text>
              <Pill
                label={t('seating.cancel')}
                kind="secondary"
                full={false}
                height={tokens.sizeHit}
                onPress={onShortCancel}
                testID="seating.list.short.cancel"
              />
              <Pill
                label={t('seating.seatJust', { name: seatingName(t, party.lead) })}
                kind={editable ? 'primary' : 'off'}
                full={false}
                height={tokens.sizeHit}
                onPress={() => onShortJust(row)}
                testID="seating.list.short.just"
              />
            </Revealed>
          )}
          {open === row.id && (
            <ChairLines
              plan={plan}
              row={row}
              rings={rings[row.id] ?? NO_RINGS}
              party={party}
              editable={editable}
              chair={chair}
              refused={refused}
              onChair={onChair}
              onAct={(act, seat) => onAct(row, act, seat)}
              reveal={reveal}
            />
          )}
        </View>
      ))}
    </ScrollView>
  );
}

/** Shown once, when a tap opens it, so opening a row or reading the plan again keeps the scroll where it was. */
function Revealed({
  reveal,
  line,
  style,
  testID,
  children,
}: {
  reveal: Reveal;
  /** The line tapped, measured from its own top however tall it is. */
  line: () => ViewInstance | null;
  style: object;
  testID?: string;
  children: ReactNode;
}) {
  const view = useRef<ViewInstance>(null);
  const shown = useEffectEvent(() => reveal(view.current, line()));
  useEffect(() => {
    const frame = requestAnimationFrame(shown);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <View ref={view} style={style} testID={testID}>
      {children}
    </View>
  );
}

function ListLine({
  plan,
  row,
  rings,
  open,
  beside,
  under,
  cell,
  seats,
  off,
  onToggle,
  onSeat,
  target,
  line,
}: {
  plan: SeatingPlan;
  row: ListRow;
  rings: readonly ColleagueRing[];
  open: boolean;
  /** Beside the assistant's panel: one column, its figures under the name. */
  beside: boolean;
  /** Name on a line of its own, above the other three. */
  under: boolean;
  cell: ReturnType<typeof useListColumns>['cell'];
  seats: boolean;
  off: boolean;
  onToggle: () => void;
  onSeat: () => void;
  target: (view: ViewInstance | null) => void;
  line: (view: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const name = placeName(t, row);
  const heard = proposedPlaceSaid(t, useProposedSeats(), row.id, name);
  const shape = listShapeWords(t, row);
  const section = sectionWords(t, plan, row);
  const count = countWords(t, row);
  const seated = listSeatedWords(t, dateLocale(), row);
  const said = rings.length === 0 ? heard : chosenBy(sayChosen(t), dateLocale(), heard, rings);

  return (
    <View ref={line} style={[styles.listRow, under && styles.rowUnder, open && styles.rowOpen]}>
      <Pressable
        ref={target}
        onPress={onToggle}
        style={({ pressed }) => [
          under ? styles.mainUnder : styles.listMain,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[said, shape, section, count, seated].join('. ')}
        testID={`seating.row.${row.id}`}
      >
        <View style={[styles.nameCell, beside ? styles.side : !under && cell(0)]}>
          <ShapeTile plan={plan} item={row.item} side={LIST_TILE} />
          <View style={styles.grow}>
            <Text size={15} weight="semibold" accessible={false}>
              {breakableName(name)}
            </Text>
            <View style={styles.whosLine}>
              <Text size={12.5} weight="medium" accessible={false} style={styles.secondary}>
                {breakableName(shape)}
              </Text>
              {rings.length > 0 && (
                <View style={styles.whos}>
                  {rings.map((ring) => (
                    <WhoPill key={ring.userId} ring={ring} />
                  ))}
                </View>
              )}
            </View>
            {beside && (
              <Text
                size={14}
                weight="semibold"
                accessible={false}
                style={styles.figures}
                testID={`seating.list.line.${row.id}`}
              >
                {t('seating.listLine', { of: count, section })}
              </Text>
            )}
            {beside && (
              <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
                {seated}
              </Text>
            )}
            <ProposedLine placeId={row.id} />
          </View>
        </View>
        {!beside && (
          <ListCells under={under}>
            <Text size={14} weight="medium" accessible={false} style={cell(1)}>
              {breakableName(section)}
            </Text>
            <Text
              size={14.5}
              weight="semibold"
              accessible={false}
              style={[styles.figures, cell(2)]}
            >
              {count}
            </Text>
            <Text size={14} weight="medium" accessible={false} style={[styles.secondary, cell(3)]}>
              {breakableName(seated)}
            </Text>
          </ListCells>
        )}
      </Pressable>
      {seats && (
        <Pill
          label={t('seating.seatHere')}
          kind={off ? 'off' : 'primary'}
          full={false}
          height={tokens.sizeHit}
          accessibilityLabel={`${t('seating.seatHere')}, ${name}`}
          onPress={onSeat}
          testID={`seating.act.${row.id}`}
        />
      )}
    </View>
  );
}

/** An open row's chairs, in one layout so their labels, names and actions line up (sc-207371). */
function ChairLines({
  plan,
  row,
  rings,
  party,
  editable,
  chair,
  refused,
  onChair,
  onAct,
  reveal,
}: {
  plan: SeatingPlan;
  row: ListRow;
  rings: readonly ColleagueRing[];
  party: WaitingParty | null;
  editable: boolean;
  chair: number | null;
  refused: string | null;
  onChair: (seat: number | null) => void;
  onAct: (act: ChairAct, seat: number) => void;
  reveal: Reveal;
}) {
  const { t } = useTranslation();
  const chairWord = useChairWord();
  const chairs = sheetChairs(plan, row);
  const pills = new Set(
    chairs.map(
      ({ state, guest }) =>
        chairOffer({ state, guestId: guest?.id ?? null, party, editable, chosen: false }).pill,
    ),
  );
  const { layout, measure, onRoom } = useChairLayout({
    labels: chairs.map(({ seat }) => t('seating.seatN', { n: seat })),
    says: chairs.map((one) => chairWord(row.id, one).word),
    seatHere: pills.has('seat') ? t('seating.seatHere') : null,
    swap: pills.has('swap') ? t('seating.swap') : null,
    beingMoved: pills.has('beingMoved') ? t('seating.beingMoved') : null,
  });

  return (
    <View onLayout={onRoom}>
      {measure}
      {chairs.map(({ seat, state, guest }) => (
        <ChairLine
          key={seat}
          plan={plan}
          row={row}
          seat={seat}
          state={state}
          guest={guest}
          layout={layout}
          rings={rings}
          party={party}
          editable={editable}
          chosen={chair === seat}
          refused={chair === seat ? refused : null}
          onChoose={() => onChair(chair === seat ? null : seat)}
          onAct={(act) => onAct(act, seat)}
          reveal={reveal}
        />
      ))}
    </View>
  );
}

function ChairLine({
  plan,
  row,
  seat,
  state,
  guest,
  layout,
  rings,
  party,
  editable,
  chosen,
  refused,
  onChoose,
  onAct,
  reveal,
}: {
  row: ListRow;
  seat: number;
  plan: SeatingPlan;
  state: ReturnType<typeof sheetChairs>[number]['state'];
  guest: ReturnType<typeof sheetChairs>[number]['guest'];
  layout: ChairLayout | null;
  rings: readonly ColleagueRing[];
  party: WaitingParty | null;
  editable: boolean;
  chosen: boolean;
  refused: string | null;
  onChoose: () => void;
  onAct: (act: ChairAct) => void;
  reveal: Reveal;
}) {
  const { t } = useTranslation();
  const offer = chairOffer({ state, guestId: guest?.id ?? null, party, editable, chosen });
  const shown = chosen && offer.choosable;
  const under = layout?.under === true && offer.pill != null;
  const { look, word } = useChairWord()(row.id, { seat, state, guest });
  const named = t('seating.seatSaid', { seat, state: word });
  const label = chairChosenBy(sayChosen(t), dateLocale(), named, rings, seat);
  const pills = ringsOnChair(rings, seat);
  const line = useRef<ViewInstance>(null);
  const inside = (
    <>
      <ChairMark state={look} side={CHAIR_ROW.mark} />
      <Text
        size={SEAT_LABEL_SIZE}
        weight="semibold"
        accessible={false}
        style={[
          styles.secondary,
          styles.figures,
          styles.seatNo,
          layout != null && { width: layout.label },
        ]}
      >
        {t('seating.seatN', { n: seat })}
      </Text>
      <View style={[styles.whosLine, styles.chairWord]}>
        <Text
          size={CHAIR_SAYS_SIZE}
          weight="semibold"
          accessible={false}
          style={[styles.chairWord, shown && styles.accent]}
        >
          {breakableName(word)}
        </Text>
        {pills.length > 0 && (
          <View style={styles.whos} testID={`seating.list.chairWhos.${row.id}.${seat}`}>
            {pills.map((ring) => (
              <WhoPill key={ring.userId} ring={ring} />
            ))}
          </View>
        )}
      </View>
    </>
  );
  const testID = `seating.list.chair.${row.id}.${seat}`;
  const act = (key: 'seatHere' | 'swap' | 'unseat' | 'moveTo' | 'markUnusable' | 'markUsable') =>
    `${t(`seating.${key}`)}, ${named}`;

  return (
    <>
      <View ref={line} style={[styles.chairRow, under && styles.chairUnder]}>
        {offer.choosable ? (
          <Pressable
            onPress={onChoose}
            style={({ pressed }) => [
              styles.chairWords,
              shown && styles.chairChosen,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ expanded: shown }}
            accessibilityLabel={label}
            testID={testID}
          >
            {inside}
          </Pressable>
        ) : (
          <View
            style={[styles.chairWords, under && styles.chairAbove]}
            accessible
            accessibilityLabel={label}
            testID={testID}
          >
            {inside}
          </View>
        )}
        {offer.pill != null && (
          <View style={under && styles.actionUnder}>
            {offer.pill === 'beingMoved' && (
              <Text size={14} weight="medium" style={styles.secondary}>
                {t('seating.beingMoved')}
              </Text>
            )}
            {offer.pill === 'seat' && (
              <Pill
                label={t('seating.seatHere')}
                kind={editable ? 'primary' : 'off'}
                full={false}
                height={tokens.sizeHit}
                accessibilityLabel={act('seatHere')}
                onPress={() => onAct('seat')}
                testID={`seating.list.seatHere.${seat}`}
              />
            )}
            {offer.pill === 'swap' && (
              <Pill
                label={t('seating.swap')}
                kind={editable ? 'secondary' : 'off'}
                full={false}
                height={tokens.sizeHit}
                accessibilityLabel={act('swap')}
                onPress={() => onAct('swap')}
                testID={`seating.list.swap.${seat}`}
              />
            )}
          </View>
        )}
      </View>
      {guest != null && (
        <AccessRequests
          plan={plan}
          people={[guest]}
          onChair
          style={[
            styles.chairAsked,
            { paddingLeft: chairNameLeft(layout) },
            shown && styles.chairAskedChosen,
          ]}
        />
      )}
      {shown && (
        <Revealed
          reveal={reveal}
          line={() => line.current}
          style={[styles.chairRow, styles.chairActions]}
        >
          {offer.acts.includes('unseat') && (
            <TextAction
              label={t('seating.unseat')}
              accessibilityLabel={act('unseat')}
              onPress={() => onAct('unseat')}
              testID="seating.list.unseat"
            />
          )}
          {offer.acts.includes('move') && (
            <TextAction
              label={t('seating.moveTo')}
              accessibilityLabel={act('moveTo')}
              onPress={() => onAct('move')}
              testID="seating.list.moveTo"
            />
          )}
          <TextAction
            label={t(state === 'unusable' ? 'seating.markUsable' : 'seating.markUnusable')}
            accessibilityLabel={act(state === 'unusable' ? 'markUsable' : 'markUnusable')}
            onPress={() => onAct('mark')}
            testID="seating.list.mark"
          />
        </Revealed>
      )}
      {shown && refused != null && (
        <Revealed
          reveal={reveal}
          line={() => line.current}
          style={[styles.chairRow, styles.chairActions]}
          testID="seating.list.refusal"
        >
          <AlertLine text={refused} />
        </Revealed>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  listView: { padding: tokens.spaceXl, gap: tokens.spaceLg, backgroundColor: tokens.colorCard },
  grow: { flex: 1, minWidth: 0 },
  chairWord: { flexShrink: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccent },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  whosLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  whos: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  header: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: LIST_GAP },
  headerUnder: {
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: tokens.spaceXxs,
  },
  side: { flex: 1 },
  listRow: {
    minHeight: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  rowUnder: { flexDirection: 'column', alignItems: 'stretch', paddingBottom: tokens.spaceSm },
  mainUnder: { minHeight: ROW_HEIGHT, gap: tokens.spaceXs, paddingTop: tokens.spaceSm },
  rowOpen: {
    backgroundColor: tokens.colorAccentTint,
    borderRadius: tokens.spaceLg,
    marginHorizontal: -CHAIR_ROW.reach,
    paddingHorizontal: CHAIR_ROW.reach,
  },
  listMain: {
    flex: 1,
    minHeight: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LIST_GAP,
  },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  chairRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingLeft: CHAIR_ROW.left,
    paddingRight: CHAIR_ROW.right,
    marginHorizontal: -CHAIR_ROW.reach,
    backgroundColor: tokens.colorAccentTint,
  },
  chairWords: {
    flex: 1,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  chairChosen: {
    backgroundColor: tokens.colorCard,
    borderRadius: tokens.spaceMd,
    paddingHorizontal: CHAIR_ROW.chosen,
    marginLeft: -CHAIR_ROW.chosen,
  },
  chairUnder: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: tokens.spaceXs,
    paddingBottom: tokens.spaceSm,
  },
  chairAbove: { flex: 0 },
  actionUnder: { alignItems: 'flex-start', paddingLeft: CHAIR_ROW.mark + CHAIR_ROW.gap },
  seatNo: { minWidth: SEAT_LABEL, flexShrink: 0 },
  chairActions: { columnGap: 20, flexWrap: 'wrap', paddingLeft: CHAIR_LEFT },
  chairAsked: {
    marginHorizontal: -CHAIR_ROW.reach,
    paddingRight: CHAIR_ROW.right,
    paddingBottom: tokens.spaceMd,
    backgroundColor: tokens.colorAccentTint,
  },
  chairAskedChosen: { paddingTop: tokens.spaceSm, paddingBottom: tokens.spaceXs },
  shortRow: { paddingVertical: tokens.spaceSm },
});
