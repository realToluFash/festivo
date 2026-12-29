import type {
  ColleagueRing,
  OrganisationEvent,
  Seating,
  SeatingMove,
  SeatingMoved,
  SeatingNumbers,
} from '@soirely/api-client';
import { ApiError } from '@soirely/api-client';
import {
  type EventPhase,
  type TrayFilter,
  pickedParty,
  seatedAt,
  seatingName,
  sharedCounts,
  bringsNewGuests,
  wallDay,
  withoutAccessRequests,
} from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import {
  fitting,
  inTheWay,
  placeKind,
  seatRefusal,
  seatedKey,
  toggledUnusable,
  undoRefusal,
} from '../../kit/seatingActs.ts';
import { barOnSave } from '../../kit/seatingArrange.ts';
import { BAR_MARK, BAR_WORDS_WRAP_WIDTH } from '../../kit/seatingWordRoom.ts';
import { openAfterView, pickBar, toggledRow } from '../../kit/seatingListOpen.ts';
import {
  type SeatingOpens,
  type SeatingPick,
  afterPick,
  seatingOpening,
  tapOutcome,
} from '../../kit/seatingTap.ts';
import {
  type ListRow,
  type ListTab,
  listRows,
  openingTab,
  tabRows,
} from '../../kit/seatingList.ts';
import {
  kindWords,
  namesWords,
  nowAtName,
  placeName,
  sectionWords,
  sideWords,
} from '../../kit/seatingWords.ts';
import { useAccessibilitySizes, useLayout } from '../../layout/useLayout.ts';
import { type PlanHeard, withHeard } from '../../kit/seatingLive.ts';
import { planReads } from '../../kit/planReads.ts';
import { afterFailedRead, keepPlan, rekeepPlan } from '../../kit/seatingKept.ts';
import { seatingSend } from '../../kit/seatingSend.ts';
import type { ShareStep } from '../../kit/tableSharing.ts';
import { type ScreenOffline, useHandOffline, useOffline, usePullToRefresh } from '../../offline.ts';
import { useSignedIn } from '../../signedIn.ts';
import { tokens } from '../../theme/tokens.ts';
import { bodyEdges } from '../bodyEdges.ts';
import { EventsFailed } from '../Events.tsx';
import { OverTabs } from '../FrameOverlay.tsx';
import { sidebarCardOf } from '../../kit/eventTop.ts';
import { useOfflineAsOf } from '../useOfflineAsOf.ts';
import { useServerNow } from '../../kit/serverNow.ts';
import { SeatBar, useSeatBarRoom } from '../assistant/SeatCard.tsx';
import { shareSeating, useSeatProposalShared } from '../assistant/seatProposalStore.ts';
import { proposedSeatsOf } from '../../kit/seatingProposed.ts';
import { AccessRequests } from './SeatingRequests.tsx';
import { ProposedSeatsContext } from './proposedSeats.ts';
import { Glyph } from '../Glyph.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { Screen } from '../Screen.tsx';
import { Sheet } from '../Sheet.tsx';
import { Skeleton } from '../Skeleton.tsx';
import { phoneTabBarClearance } from '../TodayCover.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { Row, RowList, TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { BodyTitle } from '../Title.tsx';
import { PAGE_TITLE, pageTitle } from '../topTitle.ts';
import { ChoiceSheet, MoveSheet, PlaceSheet, type ChairAct } from './SeatingSheets.tsx';
import { GlyphTile, SeatIcon, ShapeTile, TILE_SIDE } from './SeatingMarks.tsx';
import { SeatingMessageBar } from './SeatingMessageBar.tsx';
import { PrintButton, SeatingPrintSheet } from './SeatingPrintSheet.tsx';
import { SeatingRoomCard } from './SeatingRoomCard.tsx';
import { SeatingSegments } from './SeatingSegments.tsx';
import { type RoomChoice, SeatingTablet } from './SeatingTablet.tsx';
import { SeatingTabletList } from './SeatingTabletList.tsx';
import { SeatingTray } from './SeatingTray.tsx';
import { type SharePlace, ShareTablesAsk, ShareTablesCard } from './ShareTables.tsx';
import { useJustBack } from './useJustBack.ts';
import { usePlanLive } from './usePlanPresence.ts';
import { type TableSharing, useShareSend } from './useTableSharing.ts';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; seating: Seating; numbers: SeatingNumbers | null };

type Open =
  | { kind: 'place'; id: string }
  | { kind: 'move'; id: string; seat: number; fromList?: boolean }
  | {
      kind: 'short';
      id: string;
      seat: number | null;
      free: number;
      party: number;
      inPlace?: boolean;
    }
  | { kind: 'swap'; id: string; seat: number; inPlace?: boolean };

interface Message {
  tone: 'amber' | 'done' | 'tint';
  words: string;
  undo?: SeatingMove[] | undefined;
  lit?: string | undefined;
  /** A tick for a document that opened in the share sheet, the cloud-off mark for the tablet's offline line (sc-5034). */
  mark?: 'tick' | 'offline';
}

const BAR_INK: Record<Message['tone'], string> = {
  amber: tokens.colorAttention,
  tint: tokens.colorAccent,
  done: tokens.colorInkSecondary,
};

const TABS: readonly ListTab[] = ['space', 'full', 'all'];
const TAB_KEY = {
  space: 'seating.listWithSpace',
  full: 'seating.listFull',
  all: 'seating.listAll',
} as const;
const NO_FILTER: TrayFilter = { unsure: false, search: '', groups: [] };
const NO_PLAN_SIZE = 17;
const NO_PLAN_LINE_HEIGHT = NO_PLAN_SIZE * 1.4;
const BAR_SPACE = tokens.space6xl * 2;
const NO_RINGS: readonly ColleagueRing[] = [];
const NO_ROOM_RINGS: Readonly<Record<string, readonly ColleagueRing[]>> = {};

/** A plan Soirely answered with, whether to a read or to a write, says whether its tables are shared. */
function sharingRead({ plan }: Seating): ShareStep {
  return { type: 'read', shared: plan == null ? null : plan.sharing.sharedAt != null };
}

/** An event's Seating: on a phone the summary, the room card, Without a seat and the List (sc-4027); on a tablet the room by finger (sc-5033). */
export function EventSeating({
  event,
  phase = null,
  titleRef,
  opens,
  onOpened,
  sharing,
  onOffline,
  refreshStatus,
  switched = null,
}: {
  event: OrganisationEvent;
  /** Where the event is in its life, for the no-plan card's look (sc-158852). */
  phase?: EventPhase | null;
  titleRef: RefObject<TextHandle | null>;
  opens: SeatingOpens | null;
  onOpened: () => void;
  sharing: TableSharing;
  onOffline: (offline: ScreenOffline) => void;
  refreshStatus?: ReactNode;
  /** Now working in ‹name›. under the title, once a link from another organisation moved the account here (sc-133431). */
  switched?: ReactNode;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const grown = useAccessibilitySizes();
  const manages = event.permissions.includes('seating.manage');
  const readsAccessRequests = manages && event.permissions.includes('guests.manage');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const writeVersion = useRef(0);
  const heardPlans = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const [reads] = useState(planReads);
  const [start] = useState(() => seatingOpening(opens, manages));
  const [{ picked, panel }, setPick] = useState<SeatingPick>({
    picked: start.picked,
    panel: start.panel,
  });
  const setPicked = (id: string | null) => setPick((was) => afterPick(was, id));
  const [open, setOpen] = useState<Open | null>(start.sheet);
  const [chair, setChair] = useState<number | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [tab, setTab] = useState<ListTab | null>(null);
  const [listOpen, setListOpen] = useState<string | null>(null);
  const [trayOpen, setTrayOpen] = useState(start.trayOpen);
  const [barHeight, setBarHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<TrayFilter>(NO_FILTER);
  const opener = useRef<ViewInstance>(null);
  const printOpener = useRef<ViewInstance>(null);
  const [printing, setPrinting] = useState(false);
  const organisation = useSignedIn().organisation;
  const { height } = useWindowDimensions();
  const barInPage = kind === 'phone' && grown;
  const seatBar = useSeatBarRoom();

  /** Check status shows its progress on its own button, so its reload alone brings no Refreshing… (sc-213753). */
  const [onlyChecking, setOnlyChecking] = useState(false);
  const reload = useCallback(() => {
    setOnlyChecking(false);
    setAttempt((n) => n + 1);
  }, []);
  const { standing, step: stepShare } = sharing;
  const today = wallDay(useServerNow(), event.timeZone);
  const {
    watch,
    freshen,
    keep,
    stale: unreached,
    refreshing,
  } = useOffline({
    loaded: load.kind === 'loaded',
    reload,
    focusTitle: () => undefined,
  });
  // A pull or Try again joins a check already out and starts no reload of its own, so each says it is refreshing here.
  const stale = useMemo(
    () =>
      unreached && {
        ...unreached,
        retry: () => {
          setOnlyChecking(false);
          stepShare({ type: 'check' });
          unreached.retry();
        },
      },
    [unreached, stepShare],
  );
  const pull = usePullToRefresh(refreshing, () => {
    setOnlyChecking(false);
    // Only a person's own check takes Check status: reads the screen starts by itself follow every answer elsewhere, and would hold it (sc-209795).
    stepShare({ type: 'check' });
    (stale?.retry ?? freshen)();
  });
  useHandOffline(onOffline, { stale, refreshing: refreshing && !onlyChecking });
  const offline = stale != null;
  const editable = manages && !offline;
  const justBack = useJustBack();
  const arrangeable = manages && (!offline || refreshing || justBack);
  const asOf = useOfflineAsOf(stale?.at ?? null);

  /** A colleague's change lands on the plan as it is now, keeping the pick, the open row and the scroll, which are this screen's own (sc-5034). */
  const live = {
    heard: (heard: PlanHeard) => {
      if (heard.kind === 'reread') return reload();
      if (heard.kind === 'seating') heardPlans.current += 1;
      setLoad((was) => withHeard(was, heard));
      const shown = load.kind === 'loaded' ? load.seating : null;
      if (readsAccessRequests && heard.kind === 'seating' && bringsNewGuests(heard.seating, shown))
        reload();
    },
    gap: reload,
  };
  usePlanLive(event.id, kind === 'phone', live);

  useEffect(() => {
    if (opens != null) onOpened();
  }, [opens, onOpened]);

  useEffect(() => reads.show(), [reads]);

  useEffect(() => {
    const read = reads.begin();
    const version = writeVersion.current;
    const heardBefore = heardPlans.current;
    const isCurrent = () => read.live() && version === writeVersion.current;

    watch(Promise.all([api.seating(event.id), api.seatingNumbers(event.id).catch(() => null)]))
      .then(
        ([seating, numbers]) => {
          if (!isCurrent()) return;
          if (heardPlans.current !== heardBefore) {
            setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'loaded', seating, numbers }));
            // Not `reload`: this second read finishes the same check, so Refreshing… stays as it was.
            setAttempt((n) => n + 1);
            return;
          }
          keepPlan(event.id, { seating, numbers });
          setLoad({ kind: 'loaded', seating, numbers });
          stepShare(sharingRead(seating));
        },
        (error: unknown) => {
          if (!isCurrent()) return;
          const kept = afterFailedRead(error, event.id);

          if (kept != null) keep(kept.at);
          setLoad((was) =>
            was.kind === 'loaded'
              ? was
              : kept != null
                ? { kind: 'loaded', seating: kept.seating, numbers: kept.numbers }
                : { kind: 'failed' },
          );
          stepShare({ type: 'readFailed' });
        },
      )
      .then(() => {
        // A pull can join a read that a write or a later read has made old: its check ends unanswered, or Checking status… would never end.
        if (read.end(isCurrent())) stepShare({ type: 'readFailed' });
      });

    return read.replace;
  }, [event.id, attempt, reads, watch, keep, stepShare]);

  // The question goes with the plan it was about, so a new plan never opens it again. One being sent waits for its answer.
  const planGone = load.kind === 'loaded' && load.seating.plan == null;
  useEffect(() => {
    if (planGone && standing.stage !== 'sending') stepShare({ type: 'keep' });
  }, [planGone, standing.stage, stepShare]);

  useEffect(() => {
    if (load.kind === 'loaded')
      rekeepPlan(event.id, { seating: load.seating, numbers: load.numbers });
  }, [event.id, load]);

  /** The write's own plan shows at once; the summary's figures are the API's, read again. */
  const adopt = (seating: Seating) => {
    const version = ++writeVersion.current;
    setLoad((was) => (was.kind === 'loaded' ? { ...was, seating } : was));
    stepShare(sharingRead(seating));
    api.seatingNumbers(event.id).then(
      (numbers) => {
        if (version !== writeVersion.current) return;
        setLoad((was) => (was.kind === 'loaded' ? { ...was, numbers } : was));
      },
      () => undefined,
    );
  };

  const share = useShareSend({
    eventId: event.id,
    sharing,
    adopt,
    dropReads: () => {
      writeVersion.current += 1;
    },
    reread: reload,
  });

  const loaded = load.kind === 'loaded' ? load.seating : null;
  const shownSeating = useMemo(
    () =>
      loaded == null || readsAccessRequests
        ? loaded
        : { ...loaded, plan: withoutAccessRequests(loaded.plan) },
    [loaded, readsAccessRequests],
  );
  const plan = shownSeating?.plan ?? null;

  /** The assistant's seat card reads the plan on screen, and an Accept or Undo shows its own plan here (sc-147449). */
  const adopting = useRef(adopt);
  useEffect(() => {
    adopting.current = adopt;
  });
  const lent = useMemo(
    () => ({ plan, offline, adopt: (seating: Seating) => adopting.current(seating) }),
    [plan, offline],
  );
  useEffect(() => shareSeating(event.id, lent), [event.id, lent]);
  useEffect(() => () => shareSeating(event.id, null), [event.id]);
  const proposalCard = useSeatProposalShared(event.id).card;
  const proposed = useMemo(() => proposedSeatsOf(t, proposalCard, plan), [t, proposalCard, plan]);
  const rows = plan == null ? [] : listRows(plan);
  const party = plan == null || !manages ? null : pickedParty(plan, picked);
  const rowOf = (id: string) => rows.find((row) => row.id === id);
  const nameOf = (id: string) => {
    const row = rowOf(id);

    return row == null ? '' : placeName(t, row);
  };

  const close = () => {
    setOpen(null);
    setChair(null);
    setRefused(null);
  };

  /** Closing Move to… from an open List row leaves the chair chosen (pm, 8 Dec 2026, #138456). */
  const closeSheet = () => {
    if (open?.kind === 'move' && open.fromList === true) setOpen(null);
    else close();
  };

  const listClosed = useCallback(() => {
    setListOpen(null);
    setChair(null);
    setRefused(null);
  }, []);

  /** One write at a time, so a second press can't seat twice. */
  const [door] = useState(seatingSend);
  const sendingScreen = { offline: () => offline, adopt, reread: reload };

  const send = (
    write: () => Promise<SeatingMoved>,
    done: (moved: SeatingMoved) => void,
    failed: (error: unknown) => void,
  ) => {
    if (door.send(sendingScreen, write, done, failed)) setMessage(null);
  };

  const say = (words: string) => {
    close();
    setMessage({ tone: 'amber', words });
  };

  const done = (words: string, moves: SeatingMove[], lit?: string) => {
    close();
    setMessage({ tone: 'done', words, undo: moves, lit });
  };

  const undo = (moves: SeatingMove[]) =>
    send(
      () => api.undoSeating(event.id, moves),
      () => setMessage({ tone: 'done', words: t('seating.undone') }),
      (error) => say(t(undoRefusal(error))),
    );

  const seatAt = (row: ListRow, seat: number | null, justGuest = false, inPlace = false) => {
    if (party == null || plan == null) return;
    const lead = party.lead;
    const name = seatingName(t, lead);
    const there = seat == null ? null : seatedAt(plan, row.id, seat);

    if (there != null) {
      setOpen({ kind: 'swap', id: row.id, seat: seat ?? 0 });
      return;
    }
    send(
      () =>
        api.seatGuest(event.id, lead.id, { kind: placeKind(row), id: row.id }, { seat, justGuest }),
      (moved) => {
        const key = seatedKey(moved);
        const others = moved.moves.length - 1;

        if (key == null) return;
        setPicked(null);
        setTrayOpen(false);
        done(
          t(key, {
            name,
            count: others,
            table: placeName(t, row),
          }),
          moved.moves,
          row.id,
        );
      },
      (error) => {
        const refusal = seatRefusal(error, party);

        if (refusal.kind === 'short')
          setOpen({
            kind: 'short',
            id: row.id,
            seat,
            free: refusal.free,
            party: refusal.party,
            inPlace,
          });
        else
          say(
            t(refusal.key, {
              name,
              table: placeName(t, row),
              place: nowAtName(t, refusal.nowAt),
            }),
          );
      },
    );
  };

  const swap = (id: string, seat: number) => {
    const there = plan == null ? null : seatedAt(plan, id, seat);

    if (party == null || there == null) return;
    const name = seatingName(t, party.lead);

    send(
      () => api.swapGuests(event.id, party.lead.id, there.id),
      (moved) => {
        setPicked(null);
        done(t('seating.seatedOne', { name, table: nameOf(id) }), moved.moves, id);
      },
      (error) => {
        const refusal = seatRefusal(error, party);

        say(
          t(refusal.kind === 'short' ? 'seating.tableFull' : refusal.key, {
            name,
            table: nameOf(id),
            place: refusal.kind === 'said' ? nowAtName(t, refusal.nowAt) : undefined,
          }),
        );
      },
    );
  };

  const moveOne = (from: string, seat: number, to: ListRow) => {
    const there = plan == null ? null : seatedAt(plan, from, seat);

    if (there == null) return;
    const name = there.fullName ?? '';

    send(
      () =>
        api.seatGuest(event.id, there.id, { kind: placeKind(to), id: to.id }, { justGuest: true }),
      (moved) =>
        done(t('seating.seatedOne', { name, table: placeName(t, to) }), moved.moves, to.id),
      (error) => {
        const refusal = seatRefusal(error, { lead: there, companions: [] });

        say(
          t(refusal.kind === 'short' ? 'seating.tableFull' : refusal.key, {
            name,
            table: placeName(t, to),
            place: refusal.kind === 'said' ? nowAtName(t, refusal.nowAt) : undefined,
          }),
        );
      },
    );
  };

  const unseat = (id: string, seat: number) => {
    const there = plan == null ? null : seatedAt(plan, id, seat);

    if (there == null) return;
    const name = there.fullName ?? '';

    send(
      () => api.unseatGuests(event.id, { guestIds: [there.id] }),
      (moved) => done(t('seating.unseatedOne', { name }), moved.moves),
      () => say(t('seating.notSaved')),
    );
  };

  const mark = (row: ListRow, seat: number) => {
    if (plan == null || door.busy()) return;
    const there = inTheWay(plan, row, seat);

    setRefused(null);
    if (there != null) {
      setRefused(t('seating.spaceTaken', { name: there.fullName ?? t('seating.held') }));
      return;
    }
    const { item } = row;
    const write = (): Promise<{ seating: Seating }> => {
      if (item.kind === 'table')
        return api.changeSeatingTable(
          event.id,
          row.id,
          { unusableSeats: toggledUnusable(row, seat) },
          item.one.version,
        );
      if (item.kind === 'row')
        return api.changeSeatingRow(
          event.id,
          row.id,
          { unusableSeats: toggledUnusable(row, seat) },
          item.one.version,
        );
      return api.changeSingleSeat(
        event.id,
        row.id,
        { unusable: !item.one.unusable },
        item.one.version,
      );
    };

    door.send(
      sendingScreen,
      write,
      () => undefined,
      // The API says why, as someone taking the chair first; either way the plan is read again.
      (error: unknown) =>
        setRefused(
          error instanceof ApiError
            ? (Object.values(error.fieldErrors())[0] ?? t('seating.notSaved'))
            : t('seating.notSaved'),
        ),
    );
  };

  const onAct = (row: ListRow, act: ChairAct, seat: number) => {
    if (act === 'unseat') unseat(row.id, seat);
    else if (act === 'move') setOpen({ kind: 'move', id: row.id, seat });
    else if (act === 'mark') mark(row, seat);
    else if (act === 'seat') seatAt(row, seat);
    else setOpen({ kind: 'swap', id: row.id, seat });
  };

  const listAct = (row: ListRow, act: ChairAct, seat: number) => {
    if (act === 'move') setOpen({ kind: 'move', id: row.id, seat, fromList: true });
    else if (act === 'seat') seatAt(row, seat, false, true);
    else onAct(row, act, seat);
  };

  const openPlace = (row: ListRow, seat: number | null) => {
    setMessage(null);
    setRefused(null);
    setChair(seat);
    setOpen({ kind: 'place', id: row.id });
  };

  /** `inPlace` for a tap on a tablet's Floor plan or Tables, whose short and swap choices open in the room (sc-187723). */
  const tap = (row: ListRow, seat: number | null, inPlace = false) => {
    const there = plan == null || seat == null ? null : seatedAt(plan, row.id, seat);
    const outcome = tapOutcome({
      builds: false,
      picking: party != null,
      editable,
      taken: there != null,
      own: party != null && there?.id === party.lead.id,
    });

    if (outcome === 'none') return;
    if (outcome === 'seat') seatAt(row, seat, false, inPlace);
    else if (outcome === 'swap' && seat != null)
      setOpen({ kind: 'swap', id: row.id, seat, inPlace });
    else openPlace(row, seat);
  };

  const lit = party != null ? fitting(rows, party) : message?.lit == null ? [] : [message.lit];
  const opening = openingTab(rows);
  const shownTab = tab ?? opening;
  const listed = tabRows(rows, shownTab);

  const listRow = (row: ListRow) => {
    const name = placeName(t, row);
    const kindLine = `${sectionWords(t, plan!, row)} · ${kindWords(t, row)}`;
    const line = [kindLine, namesWords(t, row)].filter(Boolean).join('\n');
    const count = t('seating.listCount', { taken: row.taken, seats: row.seats });
    const picked = party != null;

    const openSheet = () => {
      setMessage(null);
      setChair(null);
      setRefused(null);
      setOpen({ kind: 'place', id: row.id });
    };

    const seats = (
      <RowButton
        label={t('seating.seats')}
        name={name}
        on={false}
        offline={offline}
        onPress={openSheet}
        testID={picked ? `seating.act.${row.id}.seats` : `seating.act.${row.id}`}
      />
    );

    const of = (
      <Text size={14.5} weight="semibold" accessible={false} style={styles.figures}>
        {count}
      </Text>
    );
    const buttons = picked ? (
      <View style={styles.rowButtons}>
        <RowButton
          label={t('seating.seatHere')}
          name={name}
          on
          offline={offline}
          onPress={() => seatAt(row, null)}
          testID={`seating.act.${row.id}`}
        />
        {seats}
      </View>
    ) : grown ? (
      <View style={styles.rowButtons}>{seats}</View>
    ) : undefined;

    return (
      <Row
        title={name}
        line={line}
        lead={<ShapeTile plan={plan!} item={row.item} />}
        selected={lit.includes(row.id)}
        accessibilityLabel={[name, line, count].join('. ')}
        testID={`seating.row.${row.id}`}
        below={
          grown ? (
            <View style={styles.under}>
              {of}
              {buttons}
            </View>
          ) : (
            buttons
          )
        }
        trail={
          grown ? undefined : (
            <View style={styles.trail}>
              {of}
              {!picked && seats}
            </View>
          )
        }
      />
    );
  };

  const numbers = load.kind === 'loaded' ? load.numbers : null;
  const openPrint = () => {
    setMessage(null);
    setPrinting(true);
  };

  const summary = (
    <>
      {asOf != null && <OfflineBand words={asOf} changes />}
      <View style={styles.summaryRow}>
        {numbers != null && (
          <Text size={15} weight="semibold" style={styles.grow} testID="seating.summary">
            {t('seating.summaryLine', {
              tables: t('seating.summaryTables', { count: numbers.plan.tables }),
              seated: t('seating.summarySeated', {
                count: numbers.people.coming,
                seated: numbers.people.comingAndSeated,
              }),
              free: t('seating.summaryFree', { count: numbers.plan.free }),
            })}
          </Text>
        )}
        <PrintButton raised={false} onPress={openPrint} opener={printOpener} />
      </View>
      {!manages && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('seating.readOnly')}
        </Text>
      )}
    </>
  );
  const phoneList = (
    <>
      <SeatingSegments
        items={TABS.map((one) => ({
          key: one,
          label: t('seating.listTab', { word: t(TAB_KEY[one]), n: tabRows(rows, one).length }),
        }))}
        on={shownTab}
        onPick={setTab}
        stacked={grown}
        testID="seating.tab"
      />
      {listed.length === 0 ? (
        <Text size={15} weight="medium" style={styles.secondary}>
          {t(shownTab === 'full' ? 'seating.nothingFull' : 'seating.everyFull')}
        </Text>
      ) : (
        <RowList
          items={listed.map((row) => ({
            key: row.id,
            inset: TILE_SIDE + tokens.spaceLg,
            selected: lit.includes(row.id),
            row: listRow(row),
          }))}
        />
      )}
    </>
  );

  const tabletList = (rings: Readonly<Record<string, readonly ColleagueRing[]>>, top: number) =>
    plan == null ? null : (
      <SeatingTabletList
        top={top}
        plan={plan}
        rows={rows}
        tab={shownTab}
        onTab={setTab}
        party={party}
        editable={editable}
        rings={rings}
        open={listOpen}
        onToggle={(id) => {
          setListOpen((was) => toggledRow(was, id));
          setChair(null);
          setRefused(null);
        }}
        onClosed={listClosed}
        chair={chair}
        onChair={(seat) => {
          setRefused(null);
          setChair(seat);
        }}
        refused={refused}
        short={open?.kind === 'short' && open.inPlace === true ? open : null}
        onSeatRow={(row) => seatAt(row, null, false, true)}
        onAct={listAct}
        onShortJust={(row) => {
          if (open?.kind !== 'short') return;
          const { seat } = open;

          close();
          seatAt(row, seat, true, true);
        }}
        onShortCancel={() => {
          close();
          setPicked(null);
        }}
      />
    );

  const counts = plan == null ? null : sharedCounts(plan);
  const shareCard = (place: SharePlace, onHeight?: (height: number) => void) =>
    plan == null || counts == null ? null : (
      <ShareTablesCard
        standing={standing}
        sharedOn={plan.sharing.sharedAt?.slice(0, 10) ?? null}
        by={plan.sharing.shareBy}
        today={today}
        unseated={counts.unseated}
        readOnly={!manages}
        offline={offline}
        place={place}
        arriving={sharing.arriving}
        onArrived={() => sharing.setArriving(false)}
        setAction={share.setAction}
        onAsk={(act) => stepShare({ type: 'ask', act })}
        onCheck={() => {
          stepShare({ type: 'check' });
          reload();
          setOnlyChecking(!refreshing);
        }}
        onHeight={onHeight}
      />
    );
  const shareAsk = counts != null && (
    <ShareTablesAsk
      standing={standing}
      seated={counts.seated}
      unseated={counts.unseated}
      offline={offline}
      opener={share.opener}
      onKeep={() => stepShare({ type: 'keep' })}
      onConfirm={(sendingSaid) => void share.send(sendingSaid)}
    />
  );

  const body = (() => {
    if (load.kind === 'loading')
      return (
        <Skeleton words={t('seating.loading')} shape="cards" cards={[{ lines: 6 }, { lines: 4 }]} />
      );
    if (load.kind === 'failed')
      return (
        <EventsFailed
          words={t('seating.failed')}
          onRetry={() => {
            setLoad({ kind: 'loading' });
            reload();
          }}
          testID="seating.retry"
        />
      );
    if (plan == null)
      return (
        <View style={styles.noPlan} testID="seating.noPlan">
          {asOf != null && <OfflineBand words={asOf} changes={false} />}
          <GlyphTile name="laptop" large />
          <Text size={NO_PLAN_SIZE} weight="semibold" style={styles.noPlanText}>
            {t('seating.noPlanPhone')}
          </Text>
        </View>
      );
    const { seating } = load;
    const side = (cm: number) => sideWords(t, dateLocale(), cm, seating.measurementSystem);
    const size = { width: side(plan.widthCm), roomLength: side(plan.lengthCm) };
    const room =
      plan.roomName == null
        ? t('seating.roomGroupUnnamed', size)
        : t('seating.roomGroup', { ...size, name: plan.roomName });
    const litNames = lit.map(nameOf);

    return (
      <>
        {summary}
        {shareCard('phone')}
        <SeatingRoomCard
          plan={plan}
          rows={rows}
          lit={lit}
          label={litNames.length === 0 ? room : `${room}. ${litNames.join(', ')}`}
        />
        <SeatingTray
          plan={plan}
          open={trayOpen}
          filter={filter}
          picked={party?.lead.id ?? null}
          readOnly={!editable}
          onOpen={setTrayOpen}
          onFilter={setFilter}
          onPick={(id) => {
            setMessage(null);
            setPicked(id);
          }}
        />
        {phoneList}
      </>
    );
  })();

  const offlineLine: Message | null =
    offline && kind !== 'phone'
      ? { tone: 'done', words: t('seating.changesNeedConnection'), mark: 'offline' }
      : null;
  const refusedWhileArranging = arrangeable && message?.tone === 'amber' ? message : null;
  const bar: Message | null =
    refusedWhileArranging ??
    offlineLine ??
    message ??
    (party == null || !pickBar(open).shown
      ? null
      : {
          tone: 'tint',
          words:
            party.companions.length === 0
              ? t('seating.pickOne', { name: seatingName(t, party.lead) })
              : t('seating.pickParty', {
                  name: seatingName(t, party.lead),
                  count: party.companions.length,
                }),
        });
  const sheetRow = open == null ? undefined : rowOf(open.id);
  const inRoom = (open?.kind === 'short' || open?.kind === 'swap') && open.inPlace === true;
  const there =
    plan == null || open == null || (open.kind !== 'move' && open.kind !== 'swap')
      ? null
      : seatedAt(plan, open.id, open.seat);

  const barPeople =
    kind === 'phone' && message == null && bar != null && party != null
      ? [party.lead, ...party.companions]
      : [];
  const barHasRequests = barPeople.some((guest) => guest.accessRequest);
  const barRequests = barHasRequests && plan != null && (
    <ScrollView
      style={[styles.barAsked, !barInPage && { maxHeight: height * 0.4 }]}
      scrollEnabled={!barInPage}
      contentContainerStyle={styles.barAskedWords}
      nestedScrollEnabled
    >
      <AccessRequests plan={plan} people={barPeople} />
    </ScrollView>
  );
  const barTone = [
    bar?.tone === 'done' && styles.barRaised,
    bar?.tone === 'amber' && styles.barAmber,
    bar?.tone === 'tint' && styles.barTint,
  ];
  const barInside =
    bar == null ? null : (
      <>
        <View style={styles.barMark}>
          {bar.mark === 'offline' ? (
            <SeatIcon name="cloudoff" size={17} ink={tokens.colorInkSecondary} />
          ) : bar.undo != null || bar.mark === 'tick' ? (
            <ShapeMark kind="yes" side={16} ink={BAR_INK[bar.tone]} />
          ) : (
            <Glyph
              name={bar.tone === 'amber' ? 'alert' : 'info'}
              size={17}
              ink={BAR_INK[bar.tone]}
              weight={2.2}
            />
          )}
        </View>
        <ReadOut
          words={bar.words}
          accessible
          accessibilityLabel={bar.words}
          style={styles.barWords}
          testID="seating.bar.words"
        >
          <Text size={14.5} weight="semibold">
            {bar.words}
          </Text>
        </ReadOut>
        {bar.undo != null && (
          <TextAction
            label={t('seating.undo')}
            off={offline}
            onPress={() => {
              if (!offline) undo(bar.undo!);
            }}
            testID="seating.bar.undo"
          />
        )}
        {message == null && party != null && (
          <TextAction
            label={t('seating.cancel')}
            onPress={() => {
              if (pickBar(open).cancelCloses) close();
              setPicked(null);
            }}
            testID="seating.bar.cancel"
          />
        )}
      </>
    );

  const sheetsWith = (rings: Readonly<Record<string, readonly ColleagueRing[]>>) => (
    <Sheet
      open={plan != null && sheetRow != null && !inRoom}
      onClose={closeSheet}
      scrimLabel={t('seating.close')}
      opener={opener}
      testID="seating.sheet"
    >
      {plan != null && sheetRow != null && open?.kind === 'place' && (
        <PlaceSheet
          plan={plan}
          row={sheetRow}
          rings={rings[sheetRow.id] ?? NO_RINGS}
          party={party}
          chair={chair}
          refused={refused}
          readOnly={!manages}
          offline={offline}
          onChair={(seat) => {
            setRefused(null);
            setChair(seat);
          }}
          onAct={(act, seat) => onAct(sheetRow, act, seat)}
          onClose={close}
        />
      )}
      {plan != null && sheetRow != null && open?.kind === 'move' && there != null && (
        <MoveSheet
          plan={plan}
          rows={rows}
          from={open.id}
          who={there.fullName ?? ''}
          offline={offline}
          onMove={(to) => moveOne(open.id, open.seat, to)}
          onClose={closeSheet}
        />
      )}
      {sheetRow != null && open?.kind === 'short' && open.inPlace !== true && party != null && (
        <ChoiceSheet
          title={t('seating.tableShort', { table: placeName(t, sheetRow), count: open.free })}
          line={t('seating.tableShortParty', {
            name: seatingName(t, party.lead),
            party: open.party,
          })}
          go={t('seating.seatJust', { name: seatingName(t, party.lead) })}
          offline={offline ? 'off' : null}
          onGo={() => {
            close();
            seatAt(sheetRow, open.seat, true);
          }}
          onCancel={() => {
            close();
            setPicked(null);
          }}
        />
      )}
      {plan != null && sheetRow != null && open?.kind === 'swap' && !inRoom && there != null && (
        <ChoiceSheet
          title={placeName(t, sheetRow)}
          line={t('seating.swapLine', {
            table: placeName(t, sheetRow),
            n: open.seat,
            name: there.fullName ?? '',
          })}
          go={t('seating.swapWith', { name: there.fullName ?? '' })}
          offline={offline ? 'gone' : null}
          onGo={() => swap(open.id, open.seat)}
          onCancel={close}
        />
      )}
    </Sheet>
  );

  const roomChoice = ((): RoomChoice | null => {
    if (!inRoom || sheetRow == null || party == null) return null;
    const name = seatingName(t, party.lead);

    if (open.kind === 'short')
      return {
        id: open.id,
        words: t('seating.listShortLine', {
          short: t('seating.tableShort', { table: placeName(t, sheetRow), count: open.free }),
          party: t('seating.tableShortParty', { name, party: open.party }),
        }),
        go: t('seating.seatJust', { name }),
        off: offline,
        onGo: () => {
          close();
          seatAt(sheetRow, open.seat, true, true);
        },
        onCancel: close,
      };
    if (there == null) return null;
    return {
      id: open.id,
      words: t('seating.swapLine', {
        table: placeName(t, sheetRow),
        n: open.seat,
        name: there.fullName ?? '',
      }),
      go: t('seating.swapWith', { name: there.fullName ?? '' }),
      off: offline,
      onGo: () => swap(open.id, open.seat),
      onCancel: close,
    };
  })();

  const printSheet = (
    <SeatingPrintSheet
      open={printing && plan != null}
      onClose={() => setPrinting(false)}
      opener={printOpener}
      eventId={event.id}
      eventName={event.name}
      organisation={{
        name: organisation?.name ?? '',
        countryCode: organisation?.countryCode ?? null,
      }}
      offline={offline}
      readOnly={!manages}
      onReady={(document) =>
        setMessage({ tone: 'done', words: t('seatingPrint.ready', { document }), mark: 'tick' })
      }
    />
  );
  if (kind !== 'phone' && shownSeating != null)
    return (
      <ProposedSeatsContext value={proposed}>
        <View style={styles.grow}>
          <SeatingTablet
            kind={kind}
            event={event}
            seating={shownSeating}
            rows={rows}
            lit={lit}
            party={party}
            tab={panel}
            onTab={(next) => setPick((was) => ({ ...was, panel: next }))}
            editable={editable}
            arrangeable={arrangeable}
            manages={manages}
            filter={filter}
            onFilter={setFilter}
            onPick={(id) => {
              setMessage(null);
              setChair(null);
              setPicked(id);
            }}
            onTapPlace={(row) => tap(row, null, true)}
            onTapChair={(row, seat) => tap(row, seat, true)}
            onMark={mark}
            opened={open?.kind === 'place' ? { id: open.id, chair } : null}
            setRefused={setRefused}
            refused={refused}
            adopt={adopt}
            reload={reload}
            tell={(said) => setMessage(said)}
            onSaving={() => setMessage(barOnSave)}
            list={tabletList}
            bar={
              bar == null ? null : (
                <SeatingMessageBar look={[styles.barBox, ...barTone]} testID="seating.bar">
                  {barInside}
                </SeatingMessageBar>
              )
            }
            summary={
              manages || plan == null ? null : (
                <View style={styles.tabletSummary}>
                  <Text size={14} weight="medium" style={styles.secondary}>
                    {t('seating.readOnly')}
                  </Text>
                </View>
              )
            }
            share={shareCard}
            titleRef={titleRef}
            sheets={sheetsWith}
            choice={roomChoice}
            onView={(was, now) => {
              if (was !== now && inRoom) close();
              if (openAfterView(listOpen, was, now) !== listOpen) listClosed();
            }}
            live={live}
            offlineAt={asOf}
            onPrint={openPrint}
            printOpener={printOpener}
            card={sidebarCardOf(event, phase)}
          />
          {printSheet}
          {shareAsk}
        </View>
      </ProposedSeatsContext>
    );

  return (
    <ProposedSeatsContext value={proposed}>
      <View style={styles.grow}>
        <Screen
          edges={bodyEdges('phone')}
          contentStyle={styles.page}
          refreshControl={load.kind === 'loaded' ? <RefreshControl {...pull} /> : undefined}
        >
          <View>
            <BodyTitle
              size={PAGE_TITLE}
              accessibilityRole="header"
              ref={titleRef}
              style={pageTitle}
            >
              {t('eventNav.seating')}
            </BodyTitle>
            <Text size={15} weight="medium" style={styles.secondary}>
              {event.name}
            </Text>
          </View>
          {refreshStatus}
          {barInPage && <SeatBar inPage />}
          {switched}
          {body}
          {bar != null && (
            <View
              style={[styles.barSpace, { height: Math.max(BAR_SPACE, barHeight + tokens.spaceSm) }]}
            />
          )}
          {!barInPage && seatBar.room > 0 && <View style={{ height: seatBar.room }} />}
        </Screen>
        <OverTabs>
          {bar != null && (
            <SeatingMessageBar
              place={[
                styles.barPlace,
                { bottom: phoneTabBarClearance(insets.bottom) + tokens.spaceSm },
              ]}
              look={[styles.barBox, ...barTone]}
              onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
              testID="seating.bar"
            >
              {barInPage && barHasRequests ? (
                <ScrollView style={{ maxHeight: height * 0.5 }}>
                  <View style={styles.barContents}>
                    {barInside}
                    {barRequests}
                  </View>
                </ScrollView>
              ) : (
                <>
                  {barInside}
                  {barRequests}
                </>
              )}
            </SeatingMessageBar>
          )}
          {!barInPage && (
            <SeatBar
              bottom={
                phoneTabBarClearance(insets.bottom) +
                tokens.spaceSm +
                (bar == null ? 0 : Math.max(BAR_SPACE, barHeight + tokens.spaceSm))
              }
              side={tokens.spaceXxl}
              measured={seatBar.measured}
            />
          )}
        </OverTabs>
        {sheetsWith(NO_ROOM_RINGS)}
        {printSheet}
        {shareAsk}
      </View>
    </ProposedSeatsContext>
  );
}

/** The phone's offline band; with no plan there is nothing to change, so it only says how old what it shows is (#154700). */
function OfflineBand({ words, changes }: { words: string; changes: boolean }) {
  const { t } = useTranslation();

  return (
    <View style={styles.band} testID="seating.offline">
      <View style={styles.bandHead}>
        <SeatIcon name="cloudoff" size={18} ink={tokens.colorInkSecondary} />
        <Text size={15} weight="semibold" style={styles.grow}>
          {words}
        </Text>
      </View>
      {changes && (
        <Text size={14} weight="medium" style={[styles.secondary, styles.bandLine]}>
          {t('seating.changesNeedConnection')}
        </Text>
      )}
    </View>
  );
}

function RowButton({
  label,
  name,
  on,
  offline,
  onPress,
  testID,
}: {
  label: string;
  name: string;
  on: boolean;
  offline: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={offline}
      style={({ pressed }) => [
        styles.button,
        on ? styles.buttonOn : styles.buttonQuiet,
        offline && styles.buttonOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: offline }}
      accessibilityLabel={`${label}, ${name}`}
      testID={testID}
    >
      <Text
        size={14}
        weight="semibold"
        accessible={false}
        style={offline ? styles.off : on ? styles.onDark : undefined}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  page: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space3xl,
  },
  onDark: { color: tokens.colorInkOnDark },
  off: { color: tokens.colorInkTertiary },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  trail: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  button: {
    minHeight: tokens.sizeHitPhonePrimary,
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: tokens.radiusPill,
    justifyContent: 'center',
  },
  under: { gap: tokens.spaceXxs, paddingTop: tokens.spaceXxs },
  rowButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
  },
  buttonOn: { backgroundColor: tokens.colorAccent },
  buttonQuiet: { backgroundColor: tokens.colorInset },
  buttonOff: { backgroundColor: tokens.colorNeutralFill },
  noPlan: { gap: tokens.spacePillEnd, paddingTop: tokens.spaceSm },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  band: {
    gap: 2,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorNeutralFill,
  },
  bandHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  bandLine: { paddingLeft: 26, lineHeight: 14 * 1.4 },
  noPlanText: { lineHeight: NO_PLAN_LINE_HEIGHT },
  barSpace: { height: BAR_SPACE },
  tabletSummary: { paddingHorizontal: tokens.space3xl, gap: tokens.spaceXs },
  barPlace: { position: 'absolute', left: tokens.spaceXl, right: tokens.spaceXl },
  barBox: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorCard,
  },
  barRaised: {
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  barAmber: { backgroundColor: tokens.colorAttentionTint },
  barTint: { backgroundColor: tokens.colorAccentTint },
  barContents: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  barAsked: { flexBasis: '100%', paddingStart: 30 },
  barAskedWords: { paddingTop: tokens.spaceXxs, paddingBottom: tokens.spaceXl },
  barMark: { width: BAR_MARK, alignItems: 'center' },
  barWords: { flex: 1, minWidth: BAR_WORDS_WRAP_WIDTH },
});
