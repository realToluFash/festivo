import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { type LayoutChangeEvent, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SeatReceipt } from '../../components/assistant/SeatReceipt.tsx';
import {
  SEAT_SMALL_LINE_HEIGHT,
  SEAT_SMALL_TEXT_SIZE,
  SeatProposedStatus,
  SeatRowHeading,
} from '../../components/assistant/SeatRowHeading.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { Refreshing } from '../../components/Refreshing.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { costLine } from '../enquiries/AssistantDraftModel.ts';
import type { BesideBackStatus } from '../events/EventFrame.tsx';
import type { Party } from '../seating/SeatingSample.ts';
import { planningOf } from '../seating/SeatingStart.ts';
import { StateMark } from '../seating/SeatingParts.tsx';
import { useAssistant } from './AssistantState.tsx';
import { AA, workingLine } from './assistantModel.ts';
import {
  type Card,
  type CardWords,
  type Chip,
  LEFT_OUT,
  LEFT_OUT_FR,
  SP_FR,
  type ReceiptWords,
  type Mark,
  type Offer,
  type Plan,
  type Row,
  SP,
  type SeatStart,
  accept,
  acceptable,
  chipWords,
  chipsOf,
  colleagueSeats,
  comingWithout,
  discard,
  endedByAuto,
  liveMarks,
  lookedAt,
  namesOf,
  offerOf,
  partyName,
  pendingMarks,
  planLine,
  proposalFor,
  seatAsked,
  seatedOn,
  undone,
} from './seatProposal.ts';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;
/** The closed bar's words grow to twice their size and no further, as the app's other words over a screen (sc-147449, QA #178116). */
const BAR_TEXT_CAP = 2;

/** Seats that stand on the plan: the card's accepted rows, or a colleague's, each undone as one. */
export interface Seated {
  key: string;
  marks: readonly Mark[];
  parties: readonly Party[];
}

export interface Said {
  words: string;
  key: string | null;
  tables: readonly string[];
}

export interface SeatAssist {
  start: SeatStart;
  plan: Plan;
  card: Card | null;
  asked: Chip | null;
  askedWords: string;
  working: string | null;
  offer: Offer;
  chips: readonly Chip[];
  cost: string | null;
  seated: readonly Seated[];
  marks: readonly Mark[];
  people: number;
  said: Said | null;
  offline: boolean;
  barHeight: number;
  setBarHeight: (height: number) => void;
  report: (plan: Plan, offline: boolean) => void;
  ask: (chip: Chip, words?: string) => void;
  typedAsk: (words: string) => boolean;
  accept: (table: string | null) => void;
  discard: (table: string | null) => void;
  undo: () => void;
  restart: () => void;
  colleague: (at: 't7' | 't8') => void;
  auto: () => void;
}

const SeatAt = createContext<SeatAssist | null>(null);

export function useSeatAssist(): SeatAssist | null {
  return useContext(SeatAt);
}

interface Held {
  plan: Plan;
  card: Card | null;
  seated: Seated[];
  said: Said | null;
  autoProposal: boolean;
  serial: number;
}

const partiesOf = (plan: Plan, marks: readonly Mark[]): Party[] =>
  plan.tray.filter((party) => marks.some((mark) => mark.party === party.id));

function opened(start: SeatStart): Held {
  const m = planningOf(start.seating, 'landscape');
  let held: Held = {
    plan: { items: m.items, tray: m.tray },
    card: null,
    seated: [],
    said: null,
    autoProposal: start.autoProposal,
    serial: 0,
  };
  if (start.chip != null) {
    const card = proposalFor(held.plan, start.chip, start.over);
    held = {
      ...held,
      card: start.fr ? { ...card, leftOut: [{ party: 'kwame', reason: 'outOfReach' }] } : card,
    };
  }
  for (const then of start.then) held = step(held, then, start.fr ? SP_FR : SP);
  return held;
}

function step(held: Held, then: SeatStart['then'][number], said: ReceiptWords = SP): Held {
  const serial = held.serial + 1;
  if (then.kind === 'colleague') {
    const marks = colleagueSeats(held.plan, then.at);
    return {
      ...held,
      plan: seatedOn(held.plan, marks),
      seated: [
        ...held.seated,
        { key: `colleague-${serial}`, marks, parties: partiesOf(held.plan, marks) },
      ],
      serial,
    };
  }
  if (then.kind === 'auto')
    return {
      ...held,
      card: endedByAuto(held.plan, held.card),
      autoProposal: true,
      said: null,
      serial,
    };
  if (held.card == null) return held;
  if (then.kind === 'discard') {
    const gone = discard(held.plan, held.card, then.table);
    return gone == null ? held : { ...held, card: gone.card, said: null, serial };
  }
  const done = accept(held.plan, held.card, then.table, said);
  if (done == null) return held;
  const key = `card-${serial}`;
  const tables = done.card.rows
    .filter(
      (row) =>
        row.at === 'accepted' &&
        held.card?.rows.find((r) => r.table === row.table)?.at === 'pending',
    )
    .map((row) => row.table);
  return {
    ...held,
    card: done.card,
    plan: seatedOn(held.plan, done.seat),
    seated:
      done.seat.length === 0
        ? held.seated
        : [...held.seated, { key, marks: done.seat, parties: partiesOf(held.plan, done.seat) }],
    said: { words: done.words, key: done.seat.length === 0 ? null : key, tables },
    serial,
  };
}

/** Held above the event's areas with sc-3983's conversation, so closing the sheet, turning the tablet and moving between areas keep the card and its chairs. */
export function SeatAssistProvider({ start, children }: { start: SeatStart; children: ReactNode }) {
  const [held, setHeld] = useState<Held>(() => opened(start));
  const [asked, setAsked] = useState<Chip | null>(start.chip);
  const [askedWords, setAskedWords] = useState(
    start.chip == null ? '' : chipWords(start.chip, held.plan.tray, null),
  );
  const [answering, setAnswering] = useState<Chip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [offline, setOffline] = useState(start.seating === 'offline');
  const [barHeight, setBarHeight] = useState(0);

  const deliver = useEffectEvent((chip: Chip) => {
    setAnswering(null);
    setElapsed(0);
    const card = proposalFor(held.plan, chip);
    setHeld((now) => ({ ...now, card, said: null }));
    readOut(planLine(card));
  });

  useEffect(() => {
    if (answering == null) return undefined;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(answering), ANSWER_AFTER_S * 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering]);

  const report = useCallback((plan: Plan, off: boolean) => {
    setHeld((now) =>
      now.plan.items === plan.items && now.plan.tray === plan.tray ? now : { ...now, plan },
    );
    setOffline(off);
  }, []);

  const value = useMemo<SeatAssist>(() => {
    const offer = offerOf({
      manage: start.manage,
      draftingOn: start.draftingOn,
      without: comingWithout(held.plan.tray),
      autoProposal: held.autoProposal,
    });
    const chipsShown = offer === 'chips' && asked == null;
    const marks = pendingMarks(held.plan, held.card);
    const ask = (chip: Chip, words?: string) => {
      setAsked(chip);
      setAskedWords(words ?? chipWords(chip, held.plan.tray, null));
      setAnswering(chip);
      setElapsed(0);
      setHeld((now) => ({ ...now, card: null, said: null }));
    };
    const act = (then: SeatStart['then'][number]) => {
      if (offline) return;
      const next = step(held, then, start.fr ? SP_FR : SP);
      setHeld(next);
      const said =
        then.kind === 'accept'
          ? next.said?.words
          : then.kind === 'discard' && held.card != null
            ? discard(held.plan, held.card, then.table)?.words
            : then.kind === 'auto' && next.card?.phase === 'ended'
              ? SP.autoEnded
              : null;
      if (said != null) readOut(said);
    };

    return {
      start,
      plan: held.plan,
      card: answering == null ? held.card : null,
      asked,
      askedWords,
      working: answering == null ? null : (workingLine(elapsed, LOCALE) ?? ''),
      offer,
      chips: chipsShown ? chipsOf(held.plan.tray) : [],
      cost: chipsShown ? costLine(start.allowance, LOCALE) : null,
      seated: held.seated,
      marks,
      people: marks.length,
      said: held.said,
      offline,
      barHeight,
      setBarHeight,
      report,
      ask,
      typedAsk: (words) => {
        if (!chipsShown || !seatAsked(words)) return false;
        ask('typed', words.trim());
        return true;
      },
      accept: (table) => act({ kind: 'accept', table }),
      discard: (table) => act({ kind: 'discard', table }),
      undo: () => {
        const said = held.said;
        if (offline || said?.key == null || held.card == null) return;
        setHeld({
          ...held,
          card: undone(held.card, said.tables),
          seated: held.seated.filter((one) => one.key !== said.key),
          said: null,
        });
        readOut((start.fr ? SP_FR : SP).undo);
      },
      restart: () => {
        setAsked(null);
        setAnswering(null);
        setHeld((now) => ({ ...now, card: null, said: null }));
      },
      colleague: (at) => setHeld((now) => step(now, { kind: 'colleague', at })),
      auto: () => act({ kind: 'auto' }),
    };
  }, [start, held, asked, askedWords, answering, elapsed, offline, barHeight, report]);

  return <SeatAt.Provider value={value}>{children}</SeatAt.Provider>;
}

export function useSeatBar(): boolean {
  const seat = useSeatAssist();
  const assistant = useAssistant();
  return seat != null && assistant != null && !assistant.open && seat.people > 0;
}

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
      size={SEAT_SMALL_TEXT_SIZE}
      weight={strong ? 'semibold' : 'medium'}
      style={[styles.small, muted ? styles.secondary : styles.ink]}
    >
      {children}
    </Text>
  );
}

/** Label and reason side by side; from the accessibility sizes the label takes its own line and the reason the full width (sc-147449, QA #178116). */
function Labelled({ label, words, testID }: { label: string; words: string; testID?: string }) {
  const { fontScale } = useWindowDimensions();
  const stacked = atAccessibilitySizes(fontScale);
  return (
    <View
      style={[styles.labelled, stacked && styles.labelledStacked]}
      accessible
      accessibilityLabel={`${label} ${words}`}
      testID={testID}
    >
      <Text size={SEAT_SMALL_TEXT_SIZE} weight="bold" style={[styles.small, styles.ink]}>
        {label}
      </Text>
      <Text
        size={SEAT_SMALL_TEXT_SIZE}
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
}: {
  glyph: 'info' | 'alert' | 'tick';
  words: string;
  tone: 'plain' | 'refused' | 'done';
}) {
  return (
    <View
      style={[styles.status, tone === 'refused' && styles.refused, tone === 'done' && styles.done]}
    >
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

function RowView({ row, seat, off }: { row: Row; seat: SeatAssist; off: boolean }) {
  const live = liveMarks(seat.plan, row);
  const people = row.at === 'pending' || row.at === 'stale' ? live.length : row.people;
  if (row.at === 'discarded')
    return (
      <View style={styles.row} testID={`seat.row.${row.table}`}>
        <Line glyph="info" words={SP.discardedRow(row.name, row.people)} tone="plain" />
      </View>
    );
  const names = namesOf(row.at === 'accepted' ? row.marks : live);
  const words: CardWords = seat.start.fr ? SP_FR : SP;

  return (
    <View
      style={[styles.row, row.at === 'pending' ? styles.rowOpen : styles.rowSettled]}
      testID={`seat.row.${row.table}`}
    >
      <SeatRowHeading
        name={row.name}
        countLabel={row.at === 'accepted' ? words.seatedRow(row.people) : words.people(people)}
        seated={row.at === 'accepted'}
      />
      {names !== '' && <Small>{names}</Small>}
      {row.at === 'pending' && <SeatProposedStatus label={words.proposed} />}
      <Labelled label={words.why} words={row.why} />
      {row.at === 'stale' && <Line glyph="alert" words={words.changed(row.name)} tone="refused" />}
      {(row.at === 'pending' || row.at === 'stale') && (
        <View style={styles.acts}>
          {row.at === 'pending' && (
            <TextAction
              label={words.accept}
              off={off}
              accessibilityLabel={words.acceptAt(row.name)}
              onPress={() => seat.accept(row.table)}
              testID={`seat.accept.${row.table}`}
            />
          )}
          <TextAction
            label={words.discard}
            plain
            off={off}
            accessibilityLabel={words.discardAt(row.name)}
            onPress={() => seat.discard(row.table)}
            testID={`seat.discard.${row.table}`}
          />
        </View>
      )}
    </View>
  );
}

function Out({ card, fr }: { card: Card; fr: boolean }) {
  const words: CardWords = fr ? SP_FR : SP;
  return (
    <>
      {card.notPlaced.length > 0 && (
        <View style={styles.out} testID="seat.notPlaced">
          <Text
            size={SEAT_SMALL_TEXT_SIZE}
            weight="bold"
            accessibilityRole="header"
            style={[styles.small, styles.secondary]}
          >
            {words.notPlaced}
          </Text>
          {card.notPlaced.map((one) => (
            <View key={one.party} style={styles.outLine}>
              <Small strong>{partyName(card, one.party)}</Small>
              <View style={styles.reason}>
                <Glyph name="alert" size={16} ink={tokens.colorAttention} weight={2.2} />
                <Labelled label={words.notPlacedLine} words={one.why} />
              </View>
            </View>
          ))}
        </View>
      )}
      {card.leftOut.length > 0 && (
        <View style={styles.out} testID="seat.leftOut">
          <Text
            size={SEAT_SMALL_TEXT_SIZE}
            weight="bold"
            accessibilityRole="header"
            style={[styles.small, styles.secondary]}
          >
            {words.leftOut}
          </Text>
          {card.leftOut.map((one) => (
            <View key={one.party} style={styles.outLine}>
              <Small strong>{partyName(card, one.party)}</Small>
              <View style={styles.reason}>
                <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
                <Labelled
                  label={fr ? LEFT_OUT_FR.label : SP.leftOutLine}
                  words={
                    fr && one.reason === 'outOfReach'
                      ? LEFT_OUT_FR.outOfReach
                      : LEFT_OUT[one.reason]
                  }
                  testID={`seat.leftOut.${one.party}`}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

/** Accept all and Discard sit side by side only where the card itself is 600 pt or wider and the text is below the accessibility sizes: the tablet's upright sheet. In the 372 pt panel, on a phone and from fontScale 1.7 they stack full width at 48 pt, in every locale (qa3's #193697). */
const SIDE_BY_SIDE_FROM = 600;

function CardView({ card, seat, off }: { card: Card; seat: SeatAssist; off: boolean }) {
  const { fontScale } = useWindowDimensions();
  const [cardWidth, setCardWidth] = useState(0);
  const wide = cardWidth >= SIDE_BY_SIDE_FROM && !atAccessibilitySizes(fontScale);
  const words: CardWords = seat.start.fr ? SP_FR : SP;
  if (card.phase === 'ended')
    return (
      <View style={styles.card} testID="seat.card">
        <Line glyph="info" words={SP.autoEnded} tone="plain" />
      </View>
    );
  const rows = card.rows.filter(
    (row) =>
      row.at !== 'cleared' &&
      !((row.at === 'pending' || row.at === 'stale') && liveMarks(seat.plan, row).length === 0),
  );
  const open = rows.some((row) => row.at === 'pending' || row.at === 'stale');
  const guests = acceptable(seat.plan, card);

  return (
    <View
      style={styles.card}
      onLayout={(e: LayoutChangeEvent) => setCardWidth(e.nativeEvent.layout.width)}
      testID="seat.card"
    >
      <View style={styles.cardTop}>
        <Text size={17} weight="bold" accessibilityRole="header" style={[styles.title, styles.ink]}>
          {planLine(card, words)}
        </Text>
        {card.over != null && <Small muted>{words.askRest}</Small>}
      </View>
      {rows.map((row) => (
        <RowView key={row.table} row={row} seat={seat} off={off} />
      ))}
      {card.said != null && <Line glyph="info" words={card.said} tone="plain" />}
      <Out card={card} fr={seat.start.fr} />
      {open && (
        <View style={[styles.cardActs, wide ? styles.cardActsRow : styles.cardActsStack]}>
          {guests > 0 && (
            <Pill
              label={words.acceptAll(guests)}
              kind={off ? 'off' : 'primary'}
              full={!wide}
              grows
              height={wide ? tokens.sizeHit : 48}
              onPress={() => seat.accept(null)}
              testID="seat.acceptAll"
            />
          )}
          <Pill
            label={words.discard}
            kind={off ? 'off' : 'secondary'}
            full={!wide}
            grows
            height={wide ? tokens.sizeHit : 48}
            onPress={() => seat.discard(null)}
            testID="seat.discardAll"
          />
        </View>
      )}
      {off && open && <Line glyph="info" words={words.offline} tone="plain" />}
    </View>
  );
}

export function SeatTalk({ seat }: { seat: SeatAssist }) {
  const assistant = useAssistant();
  if (seat.asked == null) return null;
  const off = seat.offline || assistant?.offline === true;

  return (
    <View style={styles.turn} testID="seat.turn">
      <View style={styles.question} accessible accessibilityLabel={`${AA.you}: ${seat.askedWords}`}>
        <Text size={16} weight="medium" style={styles.ink}>
          {seat.askedWords}
        </Text>
      </View>
      {seat.working != null
        ? seat.working !== '' && <Small muted>{seat.working}</Small>
        : seat.card != null && (
            <View style={styles.answer}>
              <CardView card={seat.card} seat={seat} off={off} />
              {seat.said != null && (
                <SeatReceipt
                  words={seat.said.words}
                  undoLabel={(seat.start.fr ? SP_FR : SP).undo}
                  onUndo={seat.said.key != null ? seat.undo : null}
                  off={off}
                  testID="seat.said"
                />
              )}
              <Text
                size={14}
                weight="semibold"
                style={[styles.small, styles.secondary]}
                testID="seat.lookedAt"
              >
                {`${AA.lookedAt} ${lookedAt(seat.plan, seat.card).join(' · ')}`}
              </Text>
            </View>
          )}
    </View>
  );
}

export function SeatOffer({ seat }: { seat: SeatAssist }) {
  if (seat.asked != null) return null;
  if (seat.offer === 'nobody' || seat.offer === 'autoHas')
    return (
      <View testID={`seat.offer.${seat.offer}`}>
        <Small>{seat.offer === 'nobody' ? SP.nobody : SP.autoHas}</Small>
      </View>
    );
  if (seat.chips.length === 0) return null;
  const hint = seat.cost ?? undefined;

  return (
    <View style={styles.chips} testID="seat.chips">
      {seat.chips.map((chip) => {
        const words = chipWords(chip, seat.plan.tray, null);
        return (
          <TextAction
            key={chip}
            label={words}
            glyph="sparkle"
            wraps
            accessibilityLabel={hint == null ? words : `${words}. ${hint}`}
            onPress={() => seat.ask(chip)}
            testID={`seat.chip.${chip}`}
          />
        );
      })}
      {seat.cost != null && <Small muted>{seat.cost}</Small>}
    </View>
  );
}

export function seatDrafts(seat: SeatAssist | null): boolean {
  return seat != null && seat.start.manage && seat.start.draftingOn;
}

export function SeatDemo({ seat }: { seat: SeatAssist }) {
  if (seat.card?.phase !== 'card') return null;

  return (
    <DemoOnly title={SP.demoTitle}>
      <TextAction
        label={SP.demoColleague}
        onPress={() => seat.colleague('t7')}
        testID="seat.demo.t7"
      />
      <TextAction
        label={SP.demoTable8}
        onPress={() => seat.colleague('t8')}
        testID="seat.demo.t8"
      />
      <TextAction label={SP.demoAuto} onPress={seat.auto} testID="seat.demo.auto" />
    </DemoOnly>
  );
}

const REFRESH_SHOWN_MS = 4000;

/** sc-3983 #187603: on the closed Seating states, a control that reloads the plan: Refreshing… beside Back for four seconds, then idle again, so QA can see Back hold its place at the largest text sizes. Where it will not sit whole beside Back it takes its own line under the heading, as Guests' does (sc-71821). */
export function useSeatRefresh(): {
  besideBack: BesideBackStatus | undefined;
  ownLine: ReactNode;
  control: ReactNode;
} {
  const seat = useSeatAssist();
  const { i18n } = useTranslation();
  const [refreshing, setRefreshing] = useState(false);
  const [beside, setBeside] = useState(true);

  useEffect(() => {
    if (!refreshing) return undefined;
    const done = setTimeout(() => setRefreshing(false), REFRESH_SHOWN_MS);
    return () => clearTimeout(done);
  }, [refreshing]);

  if (seat == null || !seat.start.refreshes)
    return { besideBack: undefined, ownLine: null, control: null };
  const words = seat.start.fr ? i18n.getFixedT('fr')('eventsScreen.refreshing') : undefined;
  const status = (where: string) => (
    <Refreshing testID={`seat.demo.refreshing.${where}`} words={words} wraps={where === 'line'} />
  );

  return {
    besideBack: refreshing ? { node: status('beside'), onPlaced: setBeside } : undefined,
    ownLine: refreshing && !beside ? status('line') : null,
    control: (
      <DemoOnly title={SP.demoRefreshTitle}>
        <TextAction
          label={SP.demoRefresh}
          off={refreshing}
          onPress={() => setRefreshing(true)}
          testID="seat.demo.refresh"
        />
      </DemoOnly>
    ),
  };
}

/** One row by default; from the accessibility sizes, the two lines across the bar and Review full width under them (sc-147449, QA #178116). */
export function SeatBar({ bottom, side }: { bottom: number; side: number }) {
  const seat = useSeatAssist();
  const assistant = useAssistant();
  const shown = useSeatBar();
  const { fontScale } = useWindowDimensions();
  if (!shown || seat == null || assistant == null) return null;
  const stacked = atAccessibilitySizes(fontScale);
  const words = seat.start.fr ? SP_FR : SP;
  const measured = (event: LayoutChangeEvent) =>
    seat.setBarHeight(Math.ceil(event.nativeEvent.layout.height));

  return (
    <View
      style={[styles.bar, stacked && styles.barStacked, { bottom, left: side, right: side }]}
      onLayout={measured}
      testID="seat.bar"
    >
      <View style={[styles.barWords, stacked ? styles.barWordsStacked : styles.grow]}>
        <Glyph name="sparkle" size={18} ink={tokens.colorAccentText} weight={2} />
        <View style={styles.grow}>
          <Text size={15} weight="semibold" maxFontSizeMultiplier={BAR_TEXT_CAP} style={styles.ink}>
            {words.bar(seat.people)}
          </Text>
          <Text
            size={SEAT_SMALL_TEXT_SIZE}
            weight="medium"
            maxFontSizeMultiplier={BAR_TEXT_CAP}
            style={[styles.small, styles.secondary]}
          >
            {words.barLine}
          </Text>
        </View>
      </View>
      <Pill
        label={words.review}
        kind="secondary"
        full={stacked}
        grows={stacked}
        height={tokens.sizeHit}
        onPress={() => assistant.setOpen(true)}
        testID="seat.review"
      />
    </View>
  );
}

/** Room under Seating's last row for the closed bar: as tall as the bar is drawn, and never less than its one-row height. */
export function useSeatBarRoom(): number {
  const seat = useSeatAssist();
  const shown = useSeatBar();
  if (!shown || seat == null) return 0;
  return Math.max(SEAT_BAR_ROOM, seat.barHeight + tokens.spaceLg);
}

export const SEAT_BAR_ROOM = 96;

export function SeatBanner() {
  const seat = useSeatAssist();
  const insets = useSafeAreaInsets();
  if (seat == null || seat.people === 0) return null;

  return (
    <View
      style={[styles.banner, { marginRight: tokens.space3xl + insets.right }]}
      testID="seat.banner"
    >
      <StateMark state="proposed" side={18} />
      <Text
        size={SEAT_SMALL_TEXT_SIZE}
        weight="semibold"
        style={[styles.small, styles.ink, styles.grow]}
      >
        {(seat.start.fr ? SP_FR : SP).banner}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  small: { lineHeight: SEAT_SMALL_LINE_HEIGHT },
  title: { lineHeight: 17 * 1.3 },
  turn: { gap: tokens.spaceMd },
  question: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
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
  rowSettled: { borderColor: tokens.colorBorder },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusInset,
  },
  done: { backgroundColor: tokens.colorInset },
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
