import { closedOf, exportFileName, exportNarrowing, formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type Href, router } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { KeptRefreshing } from '../../components/Refreshing.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { recordOffered } from '../../kit/replyBy.ts';
import { tokens } from '../../theme/tokens.ts';
import { type AreaBadge, type Behind, EventFrame, backToEvents } from '../events/EventFrame.tsx';
import { backName } from '../events/opener.ts';
import { PinHost, PinProvider, useHoldsRow, usePinStore } from '../events/PanePin.tsx';
import { OfflineBand } from '../events/EventsList.tsx';
import { WindowWide } from '../events/WindowWide.tsx';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { useShell } from '../../components/settingsShell.ts';
import { Back } from '../../components/SettingsParts.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { useSideListWidth } from '../../layout/useLayout.ts';
import { Ask } from '../../components/Summary.tsx';
import { AddGuest, ChoosePeople, ReviewList } from './GuestAdd.tsx';
import { EditGuest, MarkInvited, RecordReply } from './GuestEdit.tsx';
import { MATCH_WORDS } from './AddMatch.ts';
import { type Leave, areaPress } from './HeldDraft.ts';
import { conversationRowOn } from './GuestConversation.ts';
import { GuestPage } from './GuestPage.tsx';
import { remindOffered } from './SendReminder.ts';
import {
  type Replacements,
  reopened,
  replacedNow,
  replacementShown,
  sendPressed,
} from './LinkReplaced.ts';
import { AgreeWhatsApp } from './GuestWhatsApp.tsx';
import {
  LIST_ARRIVES_MS,
  type Counts,
  type ListFilter,
  GROUPS,
  type GroupKey,
  type GuestsState,
  type Person,
  ADD_STATES,
  AGREE_STATES,
  EDIT_STATES,
  PASTE_STATES,
  RECORD_STATES,
  PASTED_STATES,
  REVIEW_STATES,
  cardWords,
  notCopiedLine,
  countsAt,
  guestsOpening,
  foldedGuests,
  groupRows,
  isIn,
  markedInvited,
  markedNotInvited,
  rowsOf,
  changedRows,
  filterCount,
  filterWord,
  inViewOf,
  refreshingAt,
  guestReloadOf,
  draftNoticeOf,
  guestsHeaderIn,
  titleActionsOf,
  titleRowOf,
  chooseChanged,
} from './GuestsModel.ts';
import { confirmedOf, withConfirmed } from './AddCheck.ts';
import {
  ANSWER_ARRIVES_MS,
  NDW,
  agreeTo,
  answeringOf,
  datesAsked,
  datesTally,
} from './NewDates.ts';
import { DATES_HEAD, YetToConfirm } from './YetToConfirm.tsx';
import { RefreshingWords } from './RefreshingWords.tsx';
import { changesSince, lastLooked, takeLook } from './ChangedSince.ts';
import { ExportButton, ExportPanel, ExportSheet, ShareStandIn } from './GuestExport.tsx';
import {
  ENGLISH_SHEET,
  exportDay,
  exportStart,
  exportWordsFor,
  exportedName,
  fileName,
  narrowing,
  sheetWordsIn,
} from './GuestExportModel.ts';
import { DraftNotice } from './DraftNotice.tsx';
import { GuestsFailed, GuestsRows } from './GuestsList.tsx';
import { pastedTextOf } from './PasteList.ts';
import { CARD_HEIGHT, GuestToast, GuestsCard, GuestsTitle, type Layout } from './GuestsParts.tsx';
import { GuestsLoading } from '../../components/GuestsLoading.tsx';
import { type SampleGuest, TODAY, WEDDING } from './GuestsSample.ts';
import { W, say } from './GuestsWords.ts';
import {
  PasteButton,
  PasteDemo,
  PasteNotice,
  PasteRow,
  WhoseReply,
  usePaste,
} from './PasteReply.tsx';
import {
  type PasteFlow,
  pasteShown,
  pasteStart,
  waitingCount,
  whoseRows,
} from './PasteReplyModel.ts';
import { useAssistant } from '../assistant/AssistantState.tsx';

/** The Portuguese catalogue's word for a filter, for the Export sheet's Filtro line (sc-72136). */
const PT_FILTER: Partial<Record<string, string>> = {
  all: 'guestList.all',
  invited: 'guestList.invited',
  coming: 'guestList.reply.coming',
  maybe: 'guestList.reply.maybe',
  notcoming: 'guestList.reply.notComing',
  held: 'guestList.reply.held',
  noreply: 'guestList.reply.noReply',
  notyet: 'guestList.reply.notYetInvited',
};
const SEARCH_PAUSE_MS = 300;
const FOCUS_AFTER_MS = 450;
// As the product's Guests list on a tablet on its side, widened at the accessibility sizes (sc-67659).
const LIST_WIDTH = 400;
/** Where focus goes as Add guest closes over the details it opened: their name. */
const VIEWED = 'viewed';

/** Where the door opens from each day state: before 16:00 it says when it opens; from then it checks in. */
function doorFrom(state: GuestsState | null): string {
  return state === 'staffDayBefore' ? 'beforeOpen' : 'door';
}

/** The event's Guests in A: the card and its one step, Find a guest and the filter, the groups; a guest's page pushed in its place. */
export function GuestsScreen({
  state: given,
  event,
  now,
  more,
  onMore,
  onArea,
  openArea = 'guests',
  badge,
  filterFrom,
  sinceFrom = null,
  behind,
  onWrite,
  onConversation,
  onRemind,
  onMakeLive,
  openOn = null,
  onShown,
  renderSeat,
  tell = null,
}: {
  state: GuestsState | null;
  event: Shown;
  now: Date;
  more: boolean;
  onMore: (open: boolean) => void;
  onArea: (area: AreaKey) => void;
  /** The area its host has open: Seating's, when it draws a guest's details here. */
  openArea?: AreaKey;
  badge: AreaBadge | null;
  /** A count on Overview opens the guests it counts; the bell's Guest replies item opens Changed since you looked (sc-4331). */
  filterFrom: ListFilter | null;
  /** sc-4331: the last look the bell's item counts from, taken before it marked the item read. */
  sinceFrom?: string | null;
  /** Upright, ‹ above the list names the screen the event was opened over, as at its other areas: Event over another event's page from the bell (sc-84453). */
  behind?: Behind | undefined;
  onWrite: () => void;
  onConversation: (guest: string) => void;
  /** sc-155983: Send reminder on a no-reply guest's details. */
  onRemind: (guest: SampleGuest) => void;
  onMakeLive: () => void;
  /** sc-4330: the event's Tell guests sheet, opened over the guest's details on confirming Replace link. */
  tell?: {
    sheet: ReactNode;
    onReplaced: (name: string, opener: ViewInstance | null) => void;
    /** Send was pressed on Tell {name}? for the last replace, queued or not. */
    sent: boolean;
    told: string | null;
    onToldClose: () => void;
  } | null;
  /** sc-145124: the guest whose details open first, from Seating's guest states on a tablet. */
  openOn?: string | null;
  /** sc-155983: the guest whose details are open, or null, each time that changes. */
  onShown?: ((open: string | null) => void) | undefined;
  /** sc-145124: a guest's Seat card (sc-4027), drawn by Seating's demo; its presses that leave this screen go through `leave`. */
  renderSeat?: (guest: SampleGuest, leave: Leave) => ReactNode;
}) {
  const shell = useShell();
  const layout: Layout = shell.layout;
  const listWidth = useSideListWidth(LIST_WIDTH);
  const insets = useSafeAreaInsets();
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const opening = useMemo(() => guestsOpening(given, event.id, locale), [given, event.id, locale]);
  const { state, start, role, replyBy, closedOn } = opening;
  const pasted = useMemo(() => pasteStart(state), [state]);
  const [paste, setPaste] = useState<PasteFlow | null>(pasted.flow);
  const { t, i18n } = useTranslation();
  const titleRow = titleRowOf(state);
  const inPortuguese = titleRow.locale === 'pt';
  const draftNotice = draftNoticeOf(state);
  const headerIn = guestsHeaderIn(
    useAssistant()?.titleIn ?? 'en',
    titleRow.locale,
    draftNotice?.locale ?? null,
  );
  const portuguese = useMemo(() => i18n.getFixedT('pt'), [i18n]);
  const exportWords = exportWordsFor(headerIn.header, (lng) => i18n.getFixedT(lng));
  // sc-71821: on the phone Refreshing… keeps main's place beside Back where the pill stays whole, else it takes its own line under the heading.
  const [besideBack, setBesideBack] = useState(false);
  const refreshing = refreshingAt(state) ? (
    <RefreshingWords
      words={inPortuguese ? portuguese('eventsScreen.refreshing') : t('eventsScreen.refreshing')}
      testID="guests.refreshing"
    />
  ) : null;
  const reload = layout === 'phone' ? guestReloadOf(state) : null;
  const reloadWord = reload?.locale === 'pt' ? portuguese : t;
  const [reloadBeside, setReloadBeside] = useState(false);
  const guestReload =
    reload == null ? null : (
      <KeptRefreshing
        words={reloadWord('eventsScreen.refreshing')}
        testID="guest.refreshing"
        showing={reload.showing}
      />
    );
  const confirmed = useMemo(() => confirmedOf(state), [state]);
  const [guests, setGuests] = useState(() => withConfirmed(opening.guests, confirmed));
  const [added, setAdded] = useState(opening.added);
  const [filter, setFilter] = useState<ListFilter>(filterFrom ?? start.filter);
  const [since, setSince] = useState(filterFrom === 'changed' ? sinceFrom : start.since);
  const [looked, setLooked] = useState(lastLooked);
  const changeFails = useRef(start.changeFails !== null);
  const [changeFailed, setChangeFailed] = useState(start.changeFails === 'failed');
  const [typed, setTyped] = useState(start.typed);
  const [searched, setSearched] = useState(start.typed);
  const [phase, setPhase] = useState(start.phase);
  useEffect(() => {
    if (state !== 'listArriving') return undefined;
    const arrives = setTimeout(() => setPhase('ok'), LIST_ARRIVES_MS);
    return () => clearTimeout(arrives);
  }, [state]);
  const answering = phase === 'ok' ? answeringOf(state) : null;
  useEffect(() => {
    if (answering == null) return undefined;
    const arrives = setTimeout(
      () => setGuests((all) => agreeTo(all, answering)),
      ANSWER_ARRIVES_MS,
    );
    return () => clearTimeout(arrives);
  }, [answering]);
  const [offline, setOffline] = useState(start.offline);
  const [open, setOpen] = useState<string | null>(openOn ?? start.open);
  useEffect(() => onShown?.(open), [open, onShown]);
  const [guestPhase, setGuestPhase] = useState(start.guestPhase);
  const [overlay, setOverlay] = useState(start.overlay);
  const [round, setRound] = useState(0);
  /** Add guest's own: Edit or Record a reply over the details must not start the held form again. */
  const [addRound, setAddRound] = useState(0);
  /** sc-202199: Add guest, closed with its draft while the matched guest's details are open. */
  const [held, setHeld] = useState<{ name: string; from: string; open: string | null } | null>(
    null,
  );
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [pastedList, setPastedList] = useState(() => ({ text: pastedTextOf(state), at: 0 }));
  const [empty, setEmpty] = useState(start.empty);
  const [expanded, setExpanded] = useState<GroupKey[]>([]);
  const [toast, setToast] = useState<{ words: string; mark?: boolean } | null>(
    pasted.recorded
      ? { words: W.recorded }
      : confirmed != null
        ? { words: say.added(confirmed.name) }
        : start.toast === 'copied'
          ? { words: W.linkCopied, mark: true }
          : start.toast === 'manyAdded'
            ? { words: say.manyAdded(start.added) }
            : null,
  );
  const [replies, setReplies] = useState(start.replies);
  const [replaced, setReplaced] = useState<Replacements>(() =>
    start.open == null || start.replaced == null ? {} : { [start.open]: start.replaced },
  );
  const telling = useRef<string | null>(null);
  const linkSent = tell?.sent === true;
  useEffect(() => {
    const key = telling.current;
    if (linkSent && key != null) setReplaced((all) => sendPressed(all, key));
  }, [linkSent]);
  const [notReplaced, setNotReplaced] = useState(start.notReplaced);
  const [flagged, setFlagged] = useState(start.flagged);
  const [copyFailed, setCopyFailed] = useState(start.copyFailed);
  const [unmarked, setUnmarked] = useState(start.unmarked);
  const [status, setStatus] = useState<string | null>(
    start.recorded ? W.recorded : start.saved ? W.saved : null,
  );
  const exported = useMemo(() => exportStart(state), [state]);
  const [exporting, setExporting] = useState(exported.open);
  const [exportRound, setExportRound] = useState(0);
  const day = exportDay(now, event.timeZone);
  const fileFor = (format: 'xlsx' | 'csv') =>
    inPortuguese
      ? exportFileName(portuguese, { ...event, name: exportedName(state, event.name) }, now, format)
      : fileName(exportedName(state, event.name), day, format);
  const [sharing, setSharing] = useState<string | null>(exported.share ? fileFor('xlsx') : null);
  const refs = useRef<Partial<Record<string, ViewInstance | null>>>({});
  const from = useRef<string>(start.focus ?? 'card');
  const nameRef = useRef<TextHandle>(null);
  const whoseRef = useRef<TextHandle>(null);
  const fieldRef = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const listTop = usePinStore();
  const holdsTop = useHoldsRow(listTop);
  const opener = useMemo(
    () => ({
      get current(): ScreenReaderTarget | null {
        return from.current === VIEWED ? nameRef.current : (refs.current[from.current] ?? null);
      },
    }),
    [],
  );
  const first = round === 0 ? state : null;
  const counts: Counts = countsAt(state, event.id, guests, added);
  const total = counts.list;
  const contacts = role === 'owner';
  const owner = role === 'owner';
  const guest = guests.find((g) => g.key === open) ?? null;
  const looking = filter !== 'all' || searched.trim() !== '';
  const listed = changesSince(since);
  const unseen = event.id === WEDDING ? changesSince(looked).length : 0;

  useEffect(() => {
    if (typed === searched) return;
    const wait = setTimeout(() => setSearched(typed), SEARCH_PAUSE_MS);
    return () => clearTimeout(wait);
  }, [typed, searched]);

  useEffect(() => {
    if (start.focus == null || start.overlay != null) return;
    const wait = setTimeout(
      () => moveScreenReaderFocus(refs.current[start.focus ?? ''] ?? null),
      FOCUS_AFTER_MS,
    );
    return () => clearTimeout(wait);
  }, [start.focus, start.overlay]);

  const refFor = useCallback(
    (key: string) => (node: ViewInstance | null) => {
      refs.current[key] = node;
    },
    [],
  );
  const openGuest = (key: string, row: string) => {
    from.current = row;
    setPaste(null);
    setStatus(null);
    setNotReplaced(null);
    setCopyFailed(false);
    setUnmarked(null);
    setReplies(null);
    setReplaced((all) => reopened(all, key));
    setGuestPhase('ok');
    setExporting(false);
    setOpen(key);
    if (layout !== 'landscape') scroll.current?.scrollTo({ y: 0, animated: false });
    setTimeout(() => moveScreenReaderFocus(nameRef.current), FOCUS_AFTER_MS);
  };
  const openWhose = (quote: string) => {
    setOpen(null);
    setExporting(false);
    setPaste({ step: 'whose', quote, all: false, typed: '', guest: null, start: null });
    if (layout !== 'landscape') scroll.current?.scrollTo({ y: 0, animated: false });
    setTimeout(() => moveScreenReaderFocus(whoseRef.current), FOCUS_AFTER_MS);
  };
  const { nothing, onText } = usePaste(openWhose, pasted.nothing);
  const closeWhose = () => {
    setPaste(null);
    setTimeout(() => moveScreenReaderFocus(fieldRef.current), FOCUS_AFTER_MS);
  };
  const pickWhose = (key: string) => {
    if (paste == null) return;
    from.current = `paste.${key}`;
    setRound((count) => count + 1);
    setPaste({ ...paste, step: 'record', guest: key, start: null });
  };
  const closeGuest = () => {
    const back = from.current;
    const orElse = back.startsWith(`${DATES_HEAD}.`) ? DATES_HEAD : back;
    setOpen(null);
    setTimeout(
      () => moveScreenReaderFocus(refs.current[back] ?? refs.current[orElse] ?? null),
      FOCUS_AFTER_MS,
    );
  };
  const viewMatch = (g: SampleGuest, name: string) => {
    setHeld({ name, from: from.current, open });
    setOverlay(null);
    openGuest(g.key, VIEWED);
    if (state !== 'addNameRemoved') return;
    setGuests((all) => all.filter((one) => one.key !== g.key));
    setGuestPhase('notFound');
  };
  const backToForm = () => {
    if (held == null) return;
    from.current = held.from;
    setLeaving(null);
    setPaste(null);
    setExporting(false);
    setGuestPhase('ok');
    setOpen(held.open);
    setHeld(null);
    setOverlay('add');
  };
  /** Anything that leaves Guests while a draft is held asks first, as Cancel on the form does. */
  const leave: Leave = (go) => (held == null ? go() : setLeaving({ go }));
  const leaveTo = areaPress(openArea, onArea, leave);
  useSystemBack(held != null && overlay == null && leaving == null, backToForm);
  const show = (next: typeof overlay, opened: string) => {
    if (next === 'add' && held != null) return backToForm();
    if (next === 'add') setAddRound((count) => count + 1);
    from.current = opened;
    setRound((count) => count + 1);
    setOverlay(next);
  };
  const close = () => setOverlay(null);
  const onStep = () => {
    const words = cardWords(state, role, counts, empty, locale, replyBy);
    if (words.step === 'addGuest') show('add', 'card');
    else if (words.step === 'write') leave(onWrite);
    else if (words.step === 'makeLive') onMakeLive();
    else if (words.step === 'openCheckIn')
      router.push(`/demo/guests/check-in?state=${doorFrom(state)}` as Href);
  };
  const chooseFilter = (key: ListFilter) => {
    if (key === filter) return;
    const choice = chooseChanged(key, changeFails.current);
    setChangeFailed(choice.failed);
    if (!choice.applies) return;
    if (key === 'changed') {
      setSince(takeLook(now));
      setLooked(lastLooked());
    }
    setFilter(key);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const replace = (g: SampleGuest) =>
    setGuests((all) => all.map((one) => (one.key === g.key ? g : one)));

  const tally = datesAsked(state) ? datesTally(guests) : null;
  const usual = cardWords(state, role, counts, empty, locale, replyBy);
  const words =
    tally == null ? usual : { ...usual, says: NDW.coming(counts.coming, counts.invited) };
  const stepLabel: Record<NonNullable<typeof words.step>, string> = {
    addGuest: W.addGuest,
    write: W.writeToThem,
    makeLive: W.makeLive,
    openCheckIn: W.openCheckIn,
  };
  const rows: Person[] =
    filter === 'changed'
      ? changedRows(guests, listed, searched, now, locale, contacts, owner)
      : looking
        ? rowsOf(guests, filter, searched, locale, replyBy, contacts, owner)
        : [];
  const groups: Partial<Record<GroupKey, Person[]>> = {};
  if (!looking)
    for (const group of GROUPS)
      groups[group] =
        event.id === WEDDING
          ? groupRows(guests, group, locale, replyBy, expanded.includes(group), owner)
          : groupRows(
              foldedGuests(guests, group, expanded.includes(group)),
              group,
              locale,
              replyBy,
              true,
              owner,
            );
  const showAll = (group: GroupKey) => {
    const before = new Set((groups[group] ?? []).map((p) => p.key));
    const next = groupRows(guests, group, locale, replyBy, true, owner).find(
      (p) => !before.has(p.key),
    );
    setExpanded((was) => [...was, group]);
    if (next != null)
      setTimeout(() => moveScreenReaderFocus(refs.current[next.key] ?? null), FOCUS_AFTER_MS);
  };

  const inView = inViewOf({
    filter,
    searched,
    rows: rows.length,
    filtered: filter === 'changed' ? rows.length : filterCount(filter, counts),
    total,
  });
  const openExport = () => {
    from.current = 'export';
    setExportRound((count) => count + 1);
    setExporting(true);
  };
  const choicePt = PT_FILTER[filter];
  const exportProps = {
    words: inPortuguese ? sheetWordsIn(portuguese) : ENGLISH_SHEET,
    file: fileFor,
    inView,
    everyone: total,
    narrowed: inPortuguese
      ? exportNarrowing(
          portuguese,
          choicePt == null ? filterWord(filter) : portuguese(choicePt),
          searched,
          [],
        )
      : narrowing(filterWord(filter), searched),
    needs: exported.needs,
    offline,
    format: exported.format,
    making: exportRound === 0 ? exported.making : ('ready' as const),
    refused: exportRound === 0 && exported.dropped,
    onClose: () => {
      setExporting(false);
      if (layout === 'landscape')
        setTimeout(() => moveScreenReaderFocus(refs.current.export ?? null), FOCUS_AFTER_MS);
    },
    onShare: (file: string) => {
      setExporting(false);
      setSharing(file);
    },
  };

  const showPaste = pasteShown({
    eventPhase: event.phase,
    phase,
    empty,
    role,
    replies,
    replyBy,
    today: TODAY,
    invited: counts.invited,
  });
  const demoPaste = isIn(PASTE_STATES, state);
  const pasteBelow = !showPaste ? null : layout === 'portrait' ? (
    nothing || demoPaste ? (
      <View style={styles.pasteBelow}>
        {nothing && <PasteNotice />}
        {demoPaste && <PasteDemo onText={onText} />}
      </View>
    ) : null
  ) : (
    <PasteRow nothing={nothing} onText={onText} demo={demoPaste} />
  );
  const pasteGuest = guests.find((g) => g.key === paste?.guest) ?? null;
  const whose =
    paste == null ? null : (
      <WhoseReply
        layout={layout}
        quote={paste.quote}
        all={paste.all}
        onShowAll={() => setPaste({ ...paste, all: true })}
        typed={paste.typed}
        onTyped={(typed) => setPaste({ ...paste, typed })}
        rows={whoseRows(guests, paste.typed, dateLocale(), t)}
        waiting={waitingCount(guests)}
        onPick={pickWhose}
        onBack={closeWhose}
        refFor={refFor}
        titleRef={whoseRef}
      />
    );

  const titleActions = titleActionsOf({ layout, phase, owner, empty });
  const exportShown = titleActions.exports && titleRow.export;
  const list = (
    <>
      <GuestsTitle
        layout={layout}
        title={
          headerIn.header === 'en' ? W.guests : i18n.getFixedT(headerIn.header)('eventNav.guests')
        }
        plusLabel={
          headerIn.plus === 'en' ? W.addGuest : i18n.getFixedT(headerIn.plus)('guestList.addGuest')
        }
        plus={titleActions.plus}
        held={titleActions.held}
        onPlus={() => show('add', 'plus')}
        extra={
          exportShown ? (
            <ExportButton
              ref={refFor('export')}
              layout={layout}
              offline={offline}
              words={exportWords}
              onPress={openExport}
            />
          ) : null
        }
        extraWidest={
          exportShown ? (
            <ExportButton
              layout={layout}
              offline={offline}
              words={exportWords}
              onPress={openExport}
              measured
            />
          ) : null
        }
        refreshing={
          refreshing == null || (layout === 'phone' && besideBack)
            ? null
            : { node: refreshing, row: layout !== 'phone' }
        }
      />
      {draftNotice != null && phase !== 'ok' && (
        <DraftNotice locale={draftNotice.locale} onMakeLive={onMakeLive} />
      )}
      {phase === 'loading' ? (
        <GuestsLoading cardHeight={CARD_HEIGHT[layout]} />
      ) : phase === 'failed' ? (
        <GuestsFailed
          onRetry={() => setPhase('ok')}
          locale={draftNotice?.locale === 'fr' ? 'fr' : undefined}
        />
      ) : (
        <>
          {searched.trim() === '' && (
            <GuestsCard
              event={event}
              words={words}
              agreed={tally == null ? null : NDW.agreed(tally.agreed, event)}
              layout={layout}
              onStep={onStep}
              stepLabel={words.step == null ? null : stepLabel[words.step]}
              also={words.also == null ? null : { label: W.makeLive, onPress: onMakeLive }}
            />
          )}
          {tally != null && (
            <YetToConfirm
              event={event}
              layout={layout}
              locale={locale}
              waiting={tally.waiting}
              lit={layout === 'landscape' ? open : null}
              onOpen={openGuest}
              onAll={(next) =>
                setTimeout(() => moveScreenReaderFocus(refs.current[next] ?? null), FOCUS_AFTER_MS)
              }
              refFor={refFor}
            />
          )}
          {!empty && (
            <GuestsRows
              layout={layout}
              counts={counts}
              total={total}
              filter={filter}
              changed={filter === 'changed' ? listed.length : unseen}
              onFilter={chooseFilter}
              changeFailed={changeFailed}
              onRetryChanged={() => {
                changeFails.current = false;
                chooseFilter('changed');
              }}
              typed={typed}
              onTyped={(text) => {
                setTyped(text);
                if (text === '') setSearched('');
              }}
              searched={searched}
              onSearch={() => setSearched(typed)}
              menu={start.menu}
              rows={rows}
              groups={groups}
              walkIns={
                looking ? [] : rowsOf(guests, 'walkin', '', locale, replyBy, contacts, owner)
              }
              expanded={expanded}
              onShowAll={showAll}
              lit={layout === 'landscape' ? open : null}
              onOpen={openGuest}
              refFor={refFor}
              fieldRef={fieldRef}
              pasteInRow={
                showPaste && layout === 'portrait' ? <PasteButton onText={onText} inRow /> : null
              }
              paste={pasteBelow}
            />
          )}
        </>
      )}
    </>
  );

  const page =
    guest != null || guestPhase !== 'ok' ? (
      <GuestPage
        replyBy={replyBy}
        closedOn={closedOn}
        event={event}
        guest={guest}
        phase={guestPhase}
        role={role === 'staff' ? 'viewer' : role}
        layout={layout}
        locale={locale}
        replies={replies}
        replaced={replacementShown(replaced[guest?.key ?? ''], owner)}
        notReplaced={notReplaced}
        flagged={guest != null && flagged.includes(guest.key)}
        copyFailed={copyFailed ? notCopiedLine(state) : null}
        unmarked={unmarked}
        seat={guest == null ? null : renderSeat?.(guest, leave)}
        remind={guest != null && remindOffered(guest.kind, owner, closedOf(event, now))}
        conversation={conversationRowOn(state, guest?.key ?? null)}
        status={status}
        nameRef={nameRef}
        refFor={refFor}
        actions={{
          onRecord: () => show('record', guest?.kind === 'notyet' ? 'recordNotYet' : 'record'),
          onEdit: () => show('edit', 'edit'),
          onCopy: () => {
            from.current = 'copy';
            setCopyFailed(false);
            setToast({ words: W.linkCopied, mark: guest?.kind === 'notyet' });
          },
          onReplace: () => show('replace', 'replace'),
          onReplaceFromNotice: () => show('replace', 'flagReplace'),
          onMark: () => show('mark', 'mark'),
          onUnmark: () => {
            if (guest == null) return;
            replace(markedNotInvited(guest));
            setUnmarked('done');
            setTimeout(() => moveScreenReaderFocus(nameRef.current), FOCUS_AFTER_MS);
          },
          onAgree: () => show('whatsApp', 'whatsApp'),
          onLetChange: () => {
            setReplies('reopened');
            if (!recordOffered(event.phase, owner))
              setTimeout(() => moveScreenReaderFocus(nameRef.current), FOCUS_AFTER_MS);
          },
          onConversation: () => leave(() => onConversation(open ?? '')),
          onRemind: () => {
            if (guest != null) leave(() => onRemind(guest));
          },
          onBack: held == null ? closeGuest : backToForm,
          backWord: held == null ? undefined : MATCH_WORDS.en.back,
        }}
      />
    ) : null;

  const sentToast = toast ?? (tell?.told == null ? null : { words: tell.told });
  const told =
    sentToast == null ? null : (
      <GuestToast
        words={sentToast.words}
        action={
          sentToast.mark === true
            ? {
                label: W.markAsInvited,
                onPress: () => {
                  setToast(null);
                  show('mark', 'copy');
                },
              }
            : null
        }
        onClose={() => {
          setToast(null);
          tell?.onToldClose();
        }}
        bottom={
          layout === 'phone'
            ? Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg) +
              PHONE_TAB_BAR +
              tokens.spaceXl
            : Math.max(insets.bottom, tokens.spaceLg)
        }
      />
    );

  const adding =
    overlay === 'add' ||
    overlay === 'picker' ||
    overlay === 'android' ||
    overlay === 'review' ||
    overlay === 'pasted';
  const addForm = (adding || round > 0 || held != null) && (
    <AddGuest
      key={`add:${addRound}`}
      start={addRound === 0 && state != null && isIn(ADD_STATES, state) ? state : null}
      onView={viewMatch}
      onAdded={(g) => {
        setEmpty(false);
        setGuests((all) => [...all, g].sort((a, b) => a.name.localeCompare(b.name)));
      }}
      open={overlay === 'add' || overlay === 'picker'}
      guests={guests}
      opener={opener}
      onClose={close}
      onConfirmed={(g) => {
        setEmpty(false);
        setGuests((all) => withConfirmed(all, g));
        close();
        setFilter('all');
        setToast({ words: say.added(g.name) });
      }}
      onFromContacts={() => setOverlay(Platform.OS === 'android' ? 'android' : 'picker')}
      onPasted={(text) => {
        setPastedList((was) => ({ text, at: was.at + 1 }));
        setOverlay('pasted');
      }}
      picking={overlay === 'picker'}
      onPicked={() => setOverlay('review')}
      onPickClose={() => setOverlay('add')}
    />
  );
  // Beside the frame, which is a new one each way round: inside it, turning the iPad would empty a form.
  const forms = (
    <>
      {addForm}
      {paste != null && pasteGuest != null && (
        <RecordReply
          locale={locale}
          key={`fromMessage:${pasteGuest.key}:${round}`}
          open={paste.step === 'record'}
          guest={pasteGuest}
          start={null}
          opener={opener}
          message={{ quote: paste.quote, offline, start: paste.start }}
          onClose={() => setPaste({ ...paste, step: 'whose', start: null })}
          onSaved={(next) => {
            replace(next);
            setPaste(null);
            setToast({ words: W.recorded });
          }}
        />
      )}
      {guest != null && (
        <>
          <EditGuest
            key={`edit:${round}`}
            open={overlay === 'edit'}
            guest={guest}
            guests={guests}
            start={first != null && isIn(EDIT_STATES, first) ? first : null}
            opener={opener}
            onClose={close}
            onSaved={(next) => {
              replace(next);
              close();
              setStatus(W.saved);
            }}
          />
          <RecordReply
            locale={locale}
            key={`record:${round}`}
            open={overlay === 'record'}
            guest={guest}
            start={first != null && isIn(RECORD_STATES, first) ? first : null}
            offline={offline}
            opener={opener}
            onClose={close}
            onSaved={(next) => {
              replace(next);
              from.current = 'record';
              close();
              setReplies(null);
              setStatus(W.recorded);
            }}
          />
          <AgreeWhatsApp
            key={`whatsApp:${round}`}
            open={overlay === 'whatsApp'}
            guest={guest}
            start={first != null && isIn(AGREE_STATES, first) ? first : null}
            opener={opener}
            onClose={close}
            onSaved={(next) => {
              replace(next);
              from.current = 'whatsAppRow';
              close();
              setStatus(W.saved);
            }}
          />
          <MarkInvited
            key={`mark:${round}`}
            open={overlay === 'mark'}
            start={
              first === 'markAsInvited' || first === 'markRefused' || first === 'markNotSaved'
                ? first
                : null
            }
            opener={opener}
            onClose={close}
            onMarked={(how) => {
              replace(markedInvited(guest, how, TODAY));
              setUnmarked(null);
              close();
            }}
          />
          <Ask
            open={overlay === 'replace'}
            opener={opener}
            title={say.replaceTitle(guest.name)}
            line={W.replaceLine}
            keep={{ label: W.replaceKeep, testID: 'guest.replace.keep' }}
            confirm={{ label: W.replaceDo, testID: 'guest.replace.do' }}
            onKeep={close}
            onConfirm={() => {
              from.current = 'replace';
              close();
              tell?.onReplaced(guest.name, refs.current.replace ?? null);
              setNotReplaced(null);
              telling.current = guest.key;
              setReplaced((all) => replacedNow(all, guest.key, TODAY));
              setFlagged((keys) => keys.filter((key) => key !== guest.key));
            }}
            width={340}
          />
        </>
      )}
      {(adding || round > 0 || held != null) && (
        <>
          <ChoosePeople
            key={`android:${round}`}
            open={overlay === 'android'}
            start={first != null && isIn(ADD_STATES, first) ? first : null}
            opener={opener}
            onClose={() => setOverlay('add')}
            onReview={() => setOverlay('review')}
          />
          <ReviewList
            key={`review:${round}`}
            open={overlay === 'review'}
            start={first != null && isIn(REVIEW_STATES, first) ? first : null}
            opener={opener}
            onClose={() => setOverlay('add')}
            onAdded={(count) => {
              setAdded((was) => was + count);
              setOverlay(null);
              setFilter('all');
              setToast({ words: say.manyAdded(count) });
            }}
            onPickAgain={() => setOverlay(Platform.OS === 'android' ? 'android' : 'picker')}
          />
          <ReviewList
            key={`pasted:${round}:${pastedList.at}`}
            open={overlay === 'pasted'}
            start={null}
            pasted={{
              text: pastedList.text,
              start:
                pastedList.at === 0 && first != null && isIn(PASTED_STATES, first) ? first : null,
            }}
            opener={opener}
            onClose={() => setOverlay('add')}
            onAdded={(count) => {
              setAdded((was) => was + count);
              setOverlay(null);
              setFilter('all');
              setToast({ words: say.manyAdded(count) });
            }}
            onPickAgain={() => setOverlay('add')}
          />
        </>
      )}
    </>
  );
  const overlays = (
    <>
      {tell?.sheet}
      <Ask
        open={leaving != null}
        opener={opener}
        title={W.discardTitle}
        line={say.discardLine(held?.name ?? '')}
        keep={{ label: W.keepEditing, testID: 'guests.held.keep' }}
        confirm={{ label: W.discardChanges, removes: true, testID: 'guests.held.discard' }}
        onKeep={backToForm}
        onConfirm={() => {
          setLeaving(null);
          setHeld(null);
          setAddRound((count) => count + 1);
          leaving?.go();
        }}
        width={340}
      />
      {layout !== 'landscape' && (
        <ExportSheet
          key={`export:${exportRound}`}
          open={exporting}
          opener={opener}
          {...exportProps}
        />
      )}
      <ShareStandIn file={sharing} opener={opener} onClose={() => setSharing(null)} />
      {told}
    </>
  );

  const pageReload = whose == null && guest != null && guestPhase === 'ok' ? guestReload : null;
  const band = offline && <OfflineBand onRetry={() => setOffline(false)} />;

  if (layout === 'landscape')
    return (
      <>
        <EventFrame
          event={event}
          now={now}
          area="guests"
          onArea={leaveTo}
          more={more}
          onMore={onMore}
          fill
          badge={badge}
          overlay={overlays}
        >
          {band}
          <View style={styles.panes}>
            <View style={[styles.listPane, { width: listWidth }]}>
              <PinHost store={listTop} style={styles.listTop} />
              <ScrollView
                ref={scroll}
                style={styles.grow}
                contentContainerStyle={[styles.listBody, holdsTop && styles.listUnder]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <PinProvider value={listTop}>{list}</PinProvider>
              </ScrollView>
            </View>
            {exporting ? (
              <ExportPanel key={`export:${exportRound}`} {...exportProps} />
            ) : (
              <ScrollView
                style={styles.grow}
                contentContainerStyle={styles.guestBody}
                showsVerticalScrollIndicator={false}
              >
                {held != null && (
                  <View style={styles.backToForm}>
                    <Back label={W.addGuest} onPress={backToForm} testID="guests.held.back" />
                  </View>
                )}
                {whose ?? page ?? <Nobody />}
              </ScrollView>
            )}
          </View>
        </EventFrame>
        {forms}
      </>
    );

  return (
    <>
      <EventFrame
        event={event}
        now={now}
        area="guests"
        onArea={leaveTo}
        more={more}
        onMore={onMore}
        badge={badge}
        scrollRef={scroll}
        back={
          whose != null
            ? { label: W.guests, onPress: closeWhose }
            : page != null
              ? held == null
                ? {
                    label: reload?.locale === 'pt' ? portuguese('eventNav.guests') : W.guests,
                    onPress: closeGuest,
                  }
                : { label: W.addGuest, onPress: backToForm }
              : null
        }
        behind={behind}
        phoneBack={
          refreshing != null && inPortuguese
            ? {
                label: backName(behind?.screen ?? 'events', portuguese) ?? portuguese('frame.back'),
                onPress: behind?.onPress ?? backToEvents,
              }
            : undefined
        }
        besideBack={
          refreshing != null && layout === 'phone' && whose == null && page == null
            ? { node: refreshing, onPlaced: setBesideBack }
            : pageReload != null
              ? { node: pageReload, onPlaced: setReloadBeside }
              : undefined
        }
        overlay={overlays}
      >
        {whose != null ? (
          <>
            {band && (
              <WindowWide side={layout === 'phone' ? tokens.spaceXxl : tokens.space5xl}>
                {band}
              </WindowWide>
            )}
            {whose}
          </>
        ) : (
          <>
            {pageReload != null && !reloadBeside && (
              <View testID="guest.refreshingLine">{pageReload}</View>
            )}
            {page ?? (
              <>
                {band && (
                  <WindowWide side={layout === 'phone' ? tokens.spaceXxl : tokens.space5xl}>
                    {band}
                  </WindowWide>
                )}
                {list}
              </>
            )}
          </>
        )}
      </EventFrame>
      {forms}
    </>
  );
}

function Nobody(): ReactNode {
  return (
    <View style={styles.nobody}>
      <Text size={15} weight="medium" style={styles.secondary}>
        {W.pickAGuest}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  panes: { flex: 1, flexDirection: 'row' },
  listPane: { flexGrow: 0, borderRightWidth: 1, borderRightColor: tokens.colorBorder },
  listBody: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: tokens.space6xl * 2, gap: 18 },
  listTop: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: 18 },
  listUnder: { paddingTop: 0 },
  guestBody: { paddingTop: 22, paddingHorizontal: 32, paddingBottom: tokens.space6xl * 2, gap: 18 },
  backToForm: { alignItems: 'flex-start' },
  nobody: { paddingTop: 120, alignItems: 'center' },
  pasteBelow: { gap: tokens.spaceSm },
});
