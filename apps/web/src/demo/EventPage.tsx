import { DemoBell } from './DemoBell.tsx';
import { AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { panelStateOf, startOf } from './assistantPanel.ts';
import { OverviewAside } from './OverviewAssistant.tsx';
import { type OverviewState, overviewStart, overviewStateOf } from './overviewAnswers.ts';
import { EventNotLoaded, KeptBox, KeptProvider } from './KeptOffline.tsx';
import { type Kept, type TabStart, clockWords, tabStartOf, useKept } from './tabKept.ts';
import { calledOff, currencyLabel, eventPhase, formatEventRange, hostsLine } from '@soirely/domain';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  useSearchParams,
} from 'react-router';

import {
  type Area,
  type CardDoes,
  type EventStateName,
  type Manage,
  type Part,
  type SampleEvent,
  AREAS,
  COMING,
  EVENT_WORDS as W,
  TYPE_WORDS,
  areaOf,
  clockOf,
  eventStateOf,
  keepChange,
  forget,
  lineOf,
  localDay,
  manageOf,
  needsName,
  partOf,
  readsOnly,
  resetSample,
  sampleEvent,
  shownOf,
  stateFits,
} from './events.ts';
import { HOST_CARD_WORDS as C, cardIsStale, isHostCardState, withHostCard } from './hostCard.ts';
import { StaleRow } from './HostCard.tsx';
import { EndNowAsk, ThankYouCard } from './ThankYou.tsx';
import { HowServiceWentRow } from './HowServiceWent.tsx';
import { eventWhile } from './messagesScheduled.ts';
import { isTapPaused } from './messagesTap.ts';
import { TY_WORDS, cardOf, cardShown, endFieldOf, type EndField } from './thankYou.ts';
import { type DuplicateStart, DeleteByName, DuplicateDialog, RefusedAsk } from './EventDialogs.tsx';
import {
  AT_READ,
  type Refusal,
  type RefusedVerb,
  invitedOf,
  refusalOf,
  refusedStartOf,
  usableManage,
} from './deleteRefusal.ts';
import {
  type PartProps,
  CoverPart,
  CurrencyPart,
  DatesPart,
  HostsPart,
  NamePart,
  TypePart,
  VenuePart,
} from './EventEdits.tsx';
import { ReplyByPart } from './EventReplyBy.tsx';
import { withNote } from './arrivalNote.ts';
import './arrivalNote.css';
import './overviewReflow.css';
import {
  REPLY_BY_WORDS,
  datesSaveSays,
  replyByAfterStart,
  replyBySays,
  rowDay,
} from './replyBy.ts';
import { EventNeedsYou } from './EventNeedsYou.tsx';
import { type NeedsState, readerOf } from './needsYou.ts';
import { EventCard, EventsShell, NotBuilt, Thumb } from './EventParts.tsx';
import { DINER_ID, comingUpShows, seedRunOfShow } from './liveOneDay.ts';
import { dateLocale } from '../i18n/index.ts';
import { ComingUpPart } from './LiveOneDayParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { AllDates } from './EventDates.tsx';
import {
  KITCHEN_EVENT,
  KW,
  cardMilestone,
  kitchenAt,
  seedFromEvent,
  timelineOf,
} from './kitchen.ts';
import { MW, menuAt } from './menuServed.ts';
import { Glyph } from '../components/Glyph.tsx';
import { BUDGET_EVENT } from './budget.ts';
import { BudgetEntry } from './BudgetRoutes.tsx';
import { LongCosts } from './LongAmounts.tsx';
import { LONG_COSTS, LONG_TABLE } from './longAmounts.ts';
import { WhatItCosts } from './WhatItCosts.tsx';
import { costsViewOf, showsCard } from './whatItCosts.ts';
import {
  type NumbersState,
  guestsAt,
  hasGuests,
  invitedOn,
  numbersStateOf,
  peopleOn,
  replyByOf,
} from './guests.ts';
import { GuestNumbers } from './GuestsParts.tsx';
import {
  type Out,
  type Told,
  MW as MESSAGE_WORDS,
  NEW_PLACE,
  ROSEWOOD,
  SAMPLE_EVENT,
  STARTS_LATER,
  TELL,
  keepInbox,
  keptInbox,
  madeLiveHere,
  messagesStateOf,
  resetInbox,
  toldOf,
  waitingLine,
} from './messages.ts';
import {
  type Figures,
  type Flow,
  type TellSeed,
  clockOfPage,
  dayStillToCome,
  keepSent,
  keepUntoldLater,
  kindOf,
  pageEvent,
  tellSeedOf,
  toldOfKind,
  withoutTold,
} from './messagesTell.ts';
import { TELL_ON_MESSAGES, isTellState } from './messagesTellStates.ts';
import { MessagesPage } from './Messages.tsx';
import {
  AUTO_DRAFTS,
  AUTO_VIEW_ONLY,
  type AutoStateName,
  autoStateOf,
} from './automaticMessages.ts';
import { isHeldState } from './messagesHeld.ts';
import { isCreditsWarningState } from './creditsWarning.ts';

/** Whether a Messages link, or the card's, opens the event as a draft. */
function opensDraft(asked: string | null): boolean {
  return (
    asked === 'closedDraft' ||
    asked === 'closedDraftAnswer' ||
    AUTO_DRAFTS.some((draft) => draft === asked)
  );
}

/** The Messages state the card's state stands in: a draft event, or reading without messages.manage. */
function autoInboxState(auto: AutoStateName): string | null {
  if (AUTO_DRAFTS.includes(auto)) return 'closedDraft';

  return AUTO_VIEW_ONLY.includes(auto) ? 'noManage' : null;
}
import { DOOR_EVENT_ID } from './doorCode.ts';
import { repliesOpen } from './replyClose.ts';
import { noOrgStateOf } from './noOrg.ts';
import { NoOrgEvent, OutsideEventPage } from './NoOrgEvent.tsx';
import { isOutsideId, outsidePageOf } from './outsideEvents.ts';
import { TellDialog, UntoldCard } from './MessagesTell.tsx';
import { Ask, Head, RowWords, TextAction } from '../components/SettingsParts.tsx';
import {
  Broken,
  Crumb,
  Lead,
  ManageItem,
  ManageList,
  PartRow,
} from '../components/EventPageParts.tsx';
import { JustForYou } from '../components/JustForYou.tsx';
import { GuestsCanWrite } from './GuestsCanWrite.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { useSwitcherStart } from './switcher.ts';
import { Switched } from './OrgSwitcher.tsx';
import { EventLoading, EventUnavailable } from './EventLinkStates.tsx';
import { MessagesEventLoad, MessagesWaiting } from './MessagesEventLoad.tsx';
import { MessagesRefused } from './MessagesLinkStates.tsx';
import { useLinkLoad } from './useLinkLoad.ts';
import { eventLoadOf } from './messagesEventLoad.ts';
import { type AreaLinkState, type LinkState, areaLinkStateOf, linkStateOf } from './eventLink.ts';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { MakeLiveAsk } from './EventMakeLive.tsx';
import { FromEnquiryRow } from './EventFromEnquiry.tsx';
import { withEnquiry } from './enquiryToEvent.ts';
import type { Told as ShellTold } from './ActionToast.tsx';
import {
  type MakeLiveState,
  type Offer,
  type Phase,
  ASK,
  INVITED_AT,
  LW,
  isMakeLive,
  lw,
  maySend,
  offerOf,
  closedOfferOf,
  phaseOf,
  seededEvent,
} from './makeLive.ts';

const LOCALE = 'en-US';

interface Arrival {
  open?: Part;
  told?: string;
  noPhoto?: string;
}

type Asking = 'pause' | 'callOff' | 'endNow' | 'deleteDraft' | 'delete' | 'refused' | 'duplicate';

const PARTS: Record<Exclude<Part, 'replyBy'>, ComponentType<PartProps>> = {
  dates: DatesPart,
  venue: VenuePart,
  hosts: HostsPart,
  type: TypePart,
  currency: CurrencyPart,
  name: NamePart,
  cover: CoverPart,
};

/** Reply by as each state opens it: the sample's, or what was just saved (sc-3780). */
function replyByStart(state: EventStateName | null, id: string): string | null {
  if (state === 'replyBySaved') return '2026-11-03';
  if (state === 'replyByRemoved') return null;

  return replyByOf(id);
}

function needsStateOf(state: EventStateName | null): NeedsState | null {
  return state != null && state.startsWith('needsYou') ? (state as NeedsState) : null;
}

function askingOf(state: EventStateName | null): Asking | null {
  switch (state) {
    case 'endNowThankYou':
    case 'endNowLong':
    case 'endNowOver':
    case 'endNowEnding':
    case 'endNowNotEnded':
      return 'endNow';
    case 'pause':
    case 'callOff':
    case 'endNow':
    case 'deleteDraft':
    case 'duplicate':
      return state;
    case 'duplicateTicked':
    case 'duplicateNoGuests':
    case 'duplicateNoManage':
    case 'duplicateCreating':
    case 'duplicateNotCreated':
    case 'duplicateOverPlan':
    case 'duplicateOverPlanAsk':
    case 'duplicateOverPlanRaised':
    case 'duplicateOverCeiling':
    case 'duplicateNoStart':
      return 'duplicate';
    case 'delete':
    case 'deleteDraftGuests':
    case 'deleteMismatch':
    case 'deleteTyped':
    case 'deleteRace':
    case 'deleteRaceRead':
      return 'delete';
    case 'deleteRefused':
    case 'deleteRefusedStarted':
    case 'deleteRefusedRead':
    case 'deleteRefusedStartedRead':
    case 'deleteRefusedPaused':
      return 'refused';
    default:
      return null;
  }
}

/** An event at a desk in A · Summary first (Events-A-Desk, page 29): its own sidebar, the card, Details and the rest in two columns, each part edited in place. */
export function EventPage({
  dates = false,
  messages = false,
  automatic = false,
}: {
  dates?: boolean;
  messages?: boolean;
  /** /messages/automatic (sc-3974, #107681): Messages with the Automatic messages card in the pane, `?state=` being the card's. */
  automatic?: boolean;
}) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const cameBack = useNavigationType() === 'POP';
  const linkedState = params.get('state');
  const asked =
    messages && cameBack && madeLiveHere() && opensDraft(linkedState) ? null : linkedState;
  const heldBeside = automatic && (isHeldState(asked) || isCreditsWarningState(asked));
  const auto = automatic ? autoStateOf(heldBeside ? null : asked) : null;
  const raw = auto == null || heldBeside ? asked : autoInboxState(auto);
  const tabStart = params.get('tab');
  /** sc-3992: ?assistant=<state> opens sc-3982's panel beside Overview with its two questions. */
  const assistant = dates || messages ? null : overviewStateOf(params.get('assistant'));
  useSwitcherStart();
  const noOrg = noOrgStateOf(raw);
  const outside = outsidePageOf(raw);
  const link = dates || messages ? null : linkStateOf(params.get('link'));

  if (link != null && id != null) return <EventLink key={`${id}|${link}`} id={id} state={link} />;

  const areaLink = messages && !automatic ? areaLinkStateOf(params.get('link')) : null;

  if (areaLink != null && id != null)
    return <MessagesLink key={`${id}|${areaLink}`} id={id} state={areaLink} />;

  if (outside != null && id != null && isOutsideId(id))
    return (
      <OutsideEventPage
        key={`${id}|${raw ?? ''}`}
        id={id}
        page={outside}
        from={params.get('from')}
        menu={params.get('menu') === 'open'}
      />
    );

  if (noOrg != null && id === DOOR_EVENT_ID) return <NoOrgEvent key={noOrg} state={noOrg} />;

  const page = (
    <EventAt
      key={`${id ?? ''}|${raw ?? ''}|${messages}|${asked != null && !heldBeside ? (auto ?? '') : ''}|${tabStart ?? ''}|${assistant ?? ''}`}
      id={id}
      raw={raw}
      keptStart={tabStartOf(raw, tabStart)}
      area={dates ? 'dates' : messages ? 'messages' : areaOf(params.get('area'))}
      dates={dates}
      messages={messages}
      auto={auto}
      assistant={assistant}
      seeded={asked != null}
    />
  );
  const eventLoad = messages ? eventLoadOf(params.get('event')) : null;

  if (eventLoad != null && id != null)
    return (
      <MessagesEventLoad
        key={`${id}|${eventLoad}|${automatic}`}
        id={id}
        state={eventLoad}
        automatic={automatic}
      >
        {page}
      </MessagesEventLoad>
    );

  if (assistant != null)
    return <AssistantProvider start={startOf(panelStateOf('empty'))}>{page}</AssistantProvider>;

  return page;
}

/** /demo/events/:id?link= for an event's link opened while working in Ire Events: the account moves only once the event has loaded (sc-80863). */
function EventLink({ id, state }: { id: string; state: LinkState }) {
  const { load, retry } = useLinkLoad(state);

  if (load === 'loading') return <EventLoading id={id} />;
  if (load === 'unavailable') return <EventUnavailable id={id} />;
  if (load === 'failed') return <EventNotLoaded id={id} onRetry={retry} />;

  return (
    <EventAt
      id={id}
      raw={null}
      keptStart={tabStartOf(null, null)}
      area="overview"
      dates={false}
      messages={false}
      linked
    />
  );
}

/** /demo/events/:id/messages?link= for a link to the event's Messages opened while working in Ire Events: Messages' own panes while it loads, then the move and Messages, or Messages' own refusal for a role there that may not open it (sc-133431). */
function MessagesLink({ id, state }: { id: string; state: AreaLinkState }) {
  const { load, retry } = useLinkLoad(state);

  if (load === 'loading') return <MessagesWaiting id={id} automatic={false} />;
  if (load === 'unavailable') return <EventUnavailable id={id} />;
  if (load === 'failed') return <EventNotLoaded id={id} onRetry={retry} />;
  if (state === 'refused') return <MessagesRefused id={id} />;

  return (
    <EventAt
      id={id}
      raw={null}
      keptStart={tabStartOf(null, null)}
      area="messages"
      dates={false}
      messages
      linked={state !== 'same'}
    />
  );
}

function EventAt({
  id,
  raw,
  keptStart,
  area,
  dates,
  messages,
  auto = null,
  linked = false,
  assistant = null,
  seeded = false,
}: {
  id: string | undefined;
  raw: string | null;
  keptStart: TabStart;
  area: string;
  dates: boolean;
  messages: boolean;
  auto?: AutoStateName | null;
  assistant?: OverviewState | null;
  /** Opened by a state's link, so the sample starts as that state draws it. */
  seeded?: boolean;
  /** Opened from its link (sc-80863): a move is said under the crumb, or across Messages' panes (sc-133431). */
  linked?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [arrival] = useState<Arrival>(() => (location.state as Arrival | null) ?? {});
  const [first] = useState(() => {
    if (raw != null || seeded) resetSample();
    if (raw != null) seedRunOfShow(raw);
    if (seeded && messages) resetInbox();
    seedFromEvent(raw);

    const said = messages ? messagesStateOf(raw) : null;
    const tellState = isTellState(said) && !TELL_ON_MESSAGES.includes(said) ? said : null;
    const seed = tellState == null ? null : tellSeedOf(tellState);
    const base = sampleEvent(id);

    if (messages && base != null && opensDraft(raw)) keepChange({ ...base, status: 'draft' });
    if (seed?.untold != null && base != null)
      keepInbox({ ...keptInbox(), untold: seed.untold, toldAs: base });
    if (isTapPaused(said) && base != null) keepChange({ ...base, status: 'paused' });

    const event = withEnquiry(raw, sampleEvent(id));
    const named = messages ? null : eventStateOf(raw);
    const state = event != null && named != null && stateFits(named, event) ? named : null;

    const shown =
      event == null || state == null
        ? event
        : state === 'photo' ||
            state === 'coverPhoto' ||
            state === 'coverPhotoUploading' ||
            state === 'coverChangeRefused'
          ? { ...event, photo: true }
          : isHostCardState(state)
            ? withHostCard(event, state)
            : state === 'noteNoVenue' || state === 'noteWide' || state === 'noteMarkup'
              ? withNote(event, state)
              : isMakeLive(state)
                ? seededEvent(event, state)
                : event;

    return { event: shown, state, seed };
  });
  const kept = useKept(
    id ?? '',
    area,
    clockWords(clockOf(first.state), first.event?.timeZone ?? 'UTC'),
    keptStart,
  );

  useEffect(() => {
    if (location.state == null) return;

    void navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  if (first.event == null) return <Navigate to="/demo/events" replace />;
  if (kept.offline && kept.asOf == null)
    return <EventNotLoaded id={first.event.id} onRetry={kept.retry} />;

  const said = messages ? messagesStateOf(raw) : null;
  const seed = first.seed;

  if (said === 'tellLink')
    return <Navigate to={guestsAt(SAMPLE_EVENT, { state: 'replaced', tell: 'link' })} replace />;

  const telling = said === 'tell' || said === 'tellPlace' || seed != null;

  if (messages && first.event.id === SAMPLE_EVENT && !telling)
    return (
      <KeptProvider kept={kept}>
        <MessagesPage
          event={eventWhile(said, first.event)}
          state={said}
          now={clockOf(null)}
          auto={auto}
          linked={linked}
          seeded={seeded}
        />
      </KeptProvider>
    );

  return (
    <EventView
      initial={
        said === 'tell'
          ? { ...first.event, startsAt: TELL.movedTo }
          : said === 'tellPlace'
            ? { ...first.event, venue: ROSEWOOD }
            : seed != null
              ? pageEvent(seed.page, first.event)
              : assistant === 'overviewPaused'
                ? { ...first.event, status: 'paused' }
                : first.event
      }
      state={first.state}
      numbers={messages ? null : numbersStateOf(raw)}
      arrival={arrival}
      dates={dates}
      fixedArea={messages && !telling ? 'messages' : null}
      telling={
        said === 'tell'
          ? { changes: [STARTS_LATER] }
          : said === 'tellPlace'
            ? { changes: [NEW_PLACE] }
            : tellingOf(seed)
      }
      clock={seed == null ? null : clockOfPage(seed.page)}
      said={seed?.said ?? null}
      tab={kept}
      linked={linked}
      assistant={assistant}
    />
  );
}

interface Telling {
  changes: readonly Told[];
  figures?: Figures;
  flow?: Flow;
  note?: string;
  from?: SampleEvent | null;
}

function tellingOf(seed: TellSeed | null): Telling | null {
  if (seed?.changes == null) return null;

  return {
    changes: seed.changes,
    ...(seed.figures == null ? {} : { figures: seed.figures }),
    ...(seed.flow == null ? {} : { flow: seed.flow }),
    ...(seed.note == null ? {} : { note: seed.note }),
  };
}

function EventView({
  initial,
  state,
  numbers,
  arrival,
  dates,
  fixedArea = null,
  telling: tellingFirst = null,
  clock = null,
  said = null,
  tab,
  linked = false,
  assistant = null,
}: {
  initial: SampleEvent;
  state: EventStateName | null;
  numbers: NumbersState | null;
  arrival: Arrival;
  dates: boolean;
  fixedArea?: Area | null;
  telling?: Telling | null;
  clock?: Date | null;
  said?: string | null;
  tab: Kept;
  linked?: boolean;
  assistant?: OverviewState | null;
}) {
  useTranslation();
  const [params] = useSearchParams();
  const longTable = LONG_TABLE[params.get('state') ?? ''];
  const longCost = longTable ?? LONG_COSTS[params.get('state') ?? ''];
  const navigate = useNavigate();
  const now = clock ?? clockOf(state);
  const area = fixedArea ?? areaOf(params.get('area'));
  const [telling, setTelling] = useState<Telling | null>(tellingFirst);
  const [untold, setUntold] = useState<readonly Told[]>(() =>
    initial.id === SAMPLE_EVENT ? keptInbox().untold : [],
  );
  const [event, setEvent] = useState(initial);
  const [replyBy, setReplyBy] = useState(() => replyByStart(state, initial.id));
  const [tellMoved, setTellMoved] = useState<string | null>(null);
  const opening = partOf(state) ?? arrival.open ?? null;
  const [part, setPart] = useState<Part | null>(opening);
  const [cardStarted, setCardStarted] = useState(false);
  if (!cardStarted && part !== opening) setCardStarted(true);
  const [dirty, setDirty] = useState(false);
  const [noPhoto, setNoPhoto] = useState(arrival.noPhoto ?? null);
  const [leaving, setLeaving] = useState<{ to: Part | null } | null>(null);
  const [asking, setAsking] = useState<Asking | null>(askingOf(state));
  const [ending, setEnding] = useState(0);
  const refusedStart = refusedStartOf(state);
  const reads = readsOnly(state);
  const canChange = (refusedStart?.canChange ?? true) && !reads;
  const [pressed, setPressed] = useState(false);
  const [turned, setTurned] = useState(false);
  const refusal = refusalOf(
    event,
    now,
    invitedOf(state, refusedStart, invitedOn(event.id), pressed),
    canChange,
  );
  const [card, setCard] = useState(() => cardOf(state));
  const [muted, setMuted] = useState(state === 'muted');
  const [muteLoaded, setMuteLoaded] = useState(state !== 'muteNotLoaded');
  const [muteFailed, setMuteFailed] = useState(state === 'muteNotSaved');
  const away = useLeaveAsk(dirty);
  const live = isMakeLive(state) ? state : null;
  const [making, setMaking] = useState<Phase | null>(() => phaseOf(live));
  const [sent, setSent] = useState(live === 'makeLiveOfferSent');

  if (area === 'people') return <Navigate to="/demo/people" replace />;
  if (area === 'budget' && initial.id === BUDGET_EVENT) return <BudgetEntry event={initial} />;
  if (area === 'guests' && hasGuests(initial.id))
    return <Navigate to={guestsAt(initial.id)} replace />;
  if (area === 'messages' && fixedArea == null)
    return <Navigate to={`/demo/events/${initial.id}/messages`} replace />;
  if (area === 'seating') return <Navigate to={`/demo/events/${initial.id}/seating`} replace />;

  function kept(next: SampleEvent): void {
    keepChange(next);
    setEvent(next);
  }

  function keepUntold(next: readonly Told[], toldAs: SampleEvent | null, out: Out | null = null) {
    const was = keptInbox();

    keepInbox({ ...was, untold: next, toldAs, outs: out == null ? was.outs : [...was.outs, out] });
    setUntold(next);
  }

  function keepToldAs(toldAs: SampleEvent | null): void {
    const was = keptInbox();

    keepInbox({ ...was, toldAs });
    setUntold(was.untold);
  }

  function tellOf(kind: 'pause' | 'callOff' | 'resume' | 'endNow'): void {
    if (event.id === SAMPLE_EVENT) setTelling({ changes: [toldOfKind(kind)] });
  }

  function open(next: Part): void {
    const to = next === part ? null : next;

    if (part != null && dirty) setLeaving({ to });
    else {
      setPart(to);
      setDirty(false);
    }
  }

  return (
    <EventsShell
      told={
        arrival.told ??
        said ??
        (state === 'replyBySaved' || state === 'replyByRemoved'
          ? replyBySays(replyBy, now, event.timeZone).toast
          : liveToldOf(event, live))
      }
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area={area}
          now={now}
          tell={tell}
          inert={covered}
          waiting={event.id === SAMPLE_EVENT ? waitingLine(keptInbox()) : null}
          without={assistant === 'overviewNoBudget' ? ['budget'] : []}
          {...(reads || assistant === 'overviewEmpty' || assistant === 'overviewNoBudget'
            ? { reader: { ...AT_READ, role: 'Member' } }
            : canChange && maySend(live)
              ? {}
              : { reader: AT_READ })}
        />
      )}
      renderAside={
        assistant == null || dates || area !== 'overview'
          ? undefined
          : (tell, covered) => (
              <OverviewAside
                start={overviewStart(assistant)}
                eventId={event.id}
                eventName={event.name}
                tell={tell}
                inert={covered}
              />
            )
      }
    >
      {(tell, show) => (
        <div
          className={
            !dates && area === 'overview' ? 'desk-page ev-page ev-overview' : 'desk-page ev-page'
          }
        >
          <div className="ev-wide">
            <KeptBox kept={tab} />
            <Crumb to="/demo/events" back={W.back} name={event.name}>
              <AssistantButton />
              <DemoBell tell={tell} />
            </Crumb>
            {linked && !dates && area === 'overview' && <Switched />}
            {dates ? (
              <AllDates event={event} now={now} />
            ) : area === 'overview' ? (
              <>
                <EventCard
                  event={event}
                  now={now}
                  level={1}
                  milestone={cardMilestone(event, now)}
                  dates={event.id === DINER_ID ? timelineOf(event, now) : null}
                  reads={reads}
                  onStep={(does: CardDoes) => {
                    if (does === 'makeLive') setMaking(ASK);
                    else if (does === 'changeDates') {
                      if (part !== 'dates') open('dates');
                    } else if (does === 'resume') {
                      kept({ ...event, status: 'live' });
                      tell(W.resumed(event.name));
                      if (untold.some((told) => kindOf(told) === 'pause'))
                        keepUntold(
                          withoutTold(untold, [toldOfKind('resume')]),
                          keptInbox().toldAs ?? null,
                        );
                      else tellOf('resume');
                    } else setAsking('duplicate');
                  }}
                />
                {sent && <p className="ml-demo-only">{LW.demoMessages}</p>}
                <div className="ev-columns">
                  <div className="ev-left">
                    {noPhoto != null && (
                      <Broken
                        action={
                          <TextAction
                            label={W.upload}
                            onClick={() => {
                              setNoPhoto(null);
                              open('cover');
                            }}
                          />
                        }
                      >
                        {noPhoto}
                      </Broken>
                    )}
                    {untold.length > 0 && (
                      <UntoldCard
                        items={untold}
                        onTell={() => setTelling({ changes: untold })}
                        onDismiss={() => {
                          keepUntold([], null);
                          tell(MESSAGE_WORDS.dismissed);
                          document.querySelector<HTMLElement>('.desk-main h1')?.focus();
                        }}
                      />
                    )}
                    {shownOf(event, now) === 'finished' && cardShown(card) && (
                      <ThankYouCard event={event} card={card} onCard={setCard} onSaid={tell} />
                    )}
                    <Details
                      event={event}
                      now={now}
                      part={part}
                      state={cardStarted && isHostCardState(state) ? null : state}
                      onOpen={open}
                      onDirty={setDirty}
                      onClose={() => {
                        setPart(null);
                        setDirty(false);
                      }}
                      onSave={(next) => {
                        const from = keptInbox().toldAs ?? event;
                        const tells = event.id === SAMPLE_EVENT && event.status === 'live';
                        const changes = tells ? toldOf(from, next) : [];

                        const moved = replyByAfterStart(replyBy, next.startsAt, next.timeZone);

                        const says = datesSaveSays(moved, changes.length > 0);
                        const said = replyBySays(moved, now, next.timeZone);

                        kept(next);
                        setPart(null);
                        setDirty(false);
                        if (moved != null) setReplyBy(moved);
                        if (changes.length > 0) {
                          setTellMoved(says.inTell ? said.line : null);
                          setTelling({ changes, from });
                        } else if (tells && untold.some((told) => kindOf(told) === 'fields'))
                          keepUntold(
                            untold.filter((told) => kindOf(told) !== 'fields'),
                            null,
                          );
                        if (says.toast === 'moved') tell(said.toast);
                        if (says.toast === 'saved') tell(W.saved);
                      }}
                      onLatest={kept}
                      replyBy={replyBy}
                      onReplyBy={(next) => {
                        setReplyBy(next);
                        setPart(null);
                        setDirty(false);
                        tell(replyBySays(next, now, event.timeZone).toast);
                      }}
                      needs={
                        <>
                          <EventNeedsYou
                            timeline={timelineOf(event, now)}
                            permissions={readerOf(needsStateOf(state))}
                            state={needsStateOf(state)}
                            now={now}
                            timeZone={event.timeZone}
                          />
                          {event.id === DINER_ID && (
                            <ComingUpPart
                              eventId={event.id}
                              shows={comingUpShows(
                                event,
                                eventPhase(event, now),
                                timelineOf(event, now),
                                now,
                                event.status === 'ended',
                                dateLocale(),
                              )}
                              timeZone={event.timeZone}
                              now={now}
                            />
                          )}
                        </>
                      }
                    />
                  </div>
                  <div className="ev-right">
                    {params.get('state') === 'serviceEnded' && <HowServiceWentRow />}
                    {hasGuests(event.id) && <GuestNumbers eventId={event.id} state={numbers} />}
                    <GuestsPage state={state} />
                    <JustForYou
                      muted={muted}
                      loaded={muteLoaded}
                      failed={muteFailed}
                      settings="/demo/settings/notifications"
                      onRetry={() => setMuteLoaded(true)}
                      onChange={(next) => {
                        if (muteFailed) setMuteFailed(false);
                        setMuted(next);
                      }}
                    />
                    <ManageBlock
                      manage={usableManage(manageOf(event, now), canChange)}
                      onPick={(one) => {
                        if (one !== 'delete') setAsking(one);
                        else if (refusal != null) setAsking('refused');
                        else
                          setAsking(
                            needsName(event, peopleOn(event.id)) ? 'delete' : 'deleteDraft',
                          );
                      }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <AreaPage
                  event={event}
                  now={now}
                  name={AREAS.find((one) => one.area === area)?.name ?? ''}
                  line={COMING[area]}
                  panel={
                    area === 'reports' &&
                    event.id === BUDGET_EVENT &&
                    showsCard(params.get('as')) ? (
                      longCost == null ? (
                        <WhatItCosts event={event} view={costsViewOf(params.get('state'))} />
                      ) : (
                        <LongCosts event={event} cost={longCost} table={longTable != null} />
                      )
                    ) : null
                  }
                />
                {area === 'menu' && event.id === KITCHEN_EVENT && (
                  <>
                    <Link className="desk-text" to={menuAt(event.id)}>
                      {MW.title}
                      <Glyph name="chevron" size={16} weight={2.4} />
                    </Link>
                    <Link className="desk-text" to={kitchenAt(event.id)}>
                      {KW.title}
                      <Glyph name="chevron" size={16} weight={2.4} />
                    </Link>
                  </>
                )}
              </>
            )}
          </div>
          {leaving != null && (
            <Ask
              title={W.discardTitle}
              line={W.discardLine}
              keep={W.keepEditing}
              go={W.discard}
              onKeep={() => setLeaving(null)}
              onGo={() => {
                setPart(leaving.to);
                setDirty(false);
                setLeaving(null);
              }}
            />
          )}
          {away.blocked && (
            <Ask
              title={W.discardTitle}
              line={W.discardLine}
              keep={W.keepEditing}
              go={W.discard}
              onKeep={away.stay}
              onGo={() => {
                setPart(null);
                setDirty(false);
                away.go();
              }}
            />
          )}
          <Asks
            asking={asking}
            event={event}
            now={now}
            state={state}
            endStart={endFieldOf(ending === 0 ? state : null)}
            refusal={refusal}
            turned={turned}
            onKeep={() => {
              if (asking === 'endNow') setEnding((count) => count + 1);
              setAsking(null);
              setTurned(false);
            }}
            onVerb={(verb) => {
              setTurned(false);
              setAsking(verb);
            }}
            onDone={(next, words) => {
              setAsking(null);
              kept(next);
              if (words != null) tell(words);
              if (next.status === 'paused') tellOf('pause');
              if (next.status === 'ended') tellOf('callOff');
            }}
            onEnded={(line) => {
              setEnding((count) => count + 1);
              setAsking(null);
              kept({ ...event, status: 'ended', concludedAt: now.toISOString() });
              setCard(cardOf(null, line));
              if (line !== '') tell(TY_WORDS.done);
              if (dayStillToCome(event, now)) tellOf('endNow');
            }}
            onDelete={() => {
              const answer = refusalOf(
                event,
                now,
                invitedOf(state, refusedStart, invitedOn(event.id), true),
                canChange,
              );

              if (answer != null) {
                setPressed(true);
                setTurned(true);
                return;
              }
              away.release();
              forget(event.id);
              void navigate('/demo/events', { state: { told: W.deleted(event.name) } });
            }}
            onCreated={(words) => {
              away.release();
              tell(words);
            }}
          />
          {making != null && (
            <MakeLiveAsk
              event={event}
              phase={making}
              offer={maySend(live) ? offerOf(event, live) : null}
              closedOffer={closedOfferOf(event, live)}
              stopped={live === 'makeLiveOfferStopped'}
              onLive={(host) =>
                kept({ ...event, status: 'live', hosts: host == null ? event.hosts : [host] })
              }
              onClose={() => setMaking(null)}
              onMadeLive={() => {
                setMaking(null);
                tell(LW.madeLive);
              }}
              onSent={(offer) => {
                setMaking(null);
                setSent(true);
                show(sentTold(offer));
              }}
              onChangeDates={() => {
                setMaking(null);
                if (part !== 'dates') open('dates');
              }}
            />
          )}
          {telling != null && (
            <TellDialog
              event={event.name}
              tell={tell}
              changes={telling.changes}
              figures={telling.figures ?? null}
              {...(telling.flow == null ? {} : { flow: telling.flow })}
              note={telling.note ?? ''}
              before={tellMoved}
              onNotNow={() => {
                setTelling(null);
                const toldAs = telling.from ?? keptInbox().toldAs ?? null;

                keepUntoldLater(telling.changes);
                keepToldAs(toldAs);
              }}
              onSent={(sent) => {
                setTelling(null);
                if (event.id !== SAMPLE_EVENT) return;
                keepSent(telling.changes, sent);
                keepToldAs(null);
              }}
            />
          )}
        </div>
      )}
    </EventsShell>
  );
}

function sentTold(offer: Offer): ShellTold {
  return { words: lw.many('queued', offer.reached), action: { word: LW.messages, to: INVITED_AT } };
}

/** What a Make live state's page says as it opens: the toast after Send them, or ✓ Live. */
function liveToldOf(event: SampleEvent, state: MakeLiveState | null): ShellTold | string | null {
  if (state === 'madeLive') return LW.madeLive;
  if (state !== 'makeLiveOfferSent') return null;

  const offer = offerOf(event, state);

  return offer == null ? null : sentTold(offer);
}

function Asks({
  asking,
  event,
  now,
  state,
  endStart,
  refusal,
  turned,
  onKeep,
  onVerb,
  onDone,
  onEnded,
  onDelete,
  onCreated,
}: {
  asking: Asking | null;
  event: SampleEvent;
  now: Date;
  state: EventStateName | null;
  endStart: EndField;
  refusal: Refusal | null;
  turned: boolean;
  onKeep: () => void;
  onVerb: (verb: RefusedVerb) => void;
  onDone: (next: SampleEvent, words: string | null) => void;
  onEnded: (line: string) => void;
  onDelete: () => void;
  onCreated: Tell;
}) {
  switch (asking) {
    case 'pause':
      return (
        <Ask
          title={W.pauseTitle(event.name)}
          line={W.pauseLine}
          keep={W.keepItLive}
          go={W.pause}
          red={false}
          onKeep={onKeep}
          onGo={() => onDone({ ...event, status: 'paused' }, W.paused(event.name))}
        />
      );
    case 'callOff':
      return (
        <Ask
          title={W.callOffTitle(event.name)}
          line={W.callOffLine}
          keep={W.keepItOn}
          go={W.callOff}
          onKeep={onKeep}
          onGo={() => onDone({ ...event, status: 'ended', concludedAt: now.toISOString() }, null)}
        />
      );
    case 'endNow':
      return <EndNowAsk event={event} start={endStart} onKeep={onKeep} onEnded={onEnded} />;
    case 'deleteDraft':
      return (
        <Ask
          title={W.deleteTitle(event.name)}
          line={W.draftBody}
          keep={W.keepIt}
          go={W.delete}
          onKeep={onKeep}
          onGo={onDelete}
        />
      );
    case 'delete':
      return (
        <DeleteByName
          event={event}
          people={peopleOn(event.id)}
          typed={
            state === 'deleteTyped' || state === 'deleteRace' || state === 'deleteRaceRead'
              ? event.name
              : state === 'deleteMismatch'
                ? 'Adaeze and Tunde'
                : ''
          }
          mismatch={state === 'deleteMismatch'}
          refused={turned ? refusal : null}
          onKeep={onKeep}
          onDelete={onDelete}
          onVerb={onVerb}
        />
      );
    case 'refused':
      return (
        refusal != null && (
          <RefusedAsk event={event} refusal={refusal} onKeep={onKeep} onVerb={onVerb} />
        )
      );
    case 'duplicate':
      return (
        <DuplicateDialog
          event={event}
          begin={duplicateStartOf(state)}
          cleared={state === 'duplicateNoStart'}
          onDismiss={onKeep}
          onCreated={onCreated}
        />
      );
    default:
      return null;
  }
}

function duplicateStartOf(state: EventStateName | null): DuplicateStart {
  switch (state) {
    case 'duplicateTicked':
      return 'ticked';
    case 'duplicateNoManage':
      return 'noManage';
    case 'duplicateCreating':
      return 'creating';
    case 'duplicateNotCreated':
      return 'notCreated';
    case 'duplicateOverPlan':
      return 'overPlan';
    case 'duplicateOverPlanAsk':
      return 'overPlanAsk';
    case 'duplicateOverPlanRaised':
      return 'overPlanRaised';
    case 'duplicateOverCeiling':
      return 'overCeiling';
    default:
      return 'form';
  }
}

function dayCount(event: SampleEvent): number {
  const first = Date.parse(`${localDay(event.startsAt, event.timeZone)}T00:00:00Z`);
  const last = Date.parse(`${localDay(event.endsAt, event.timeZone)}T00:00:00Z`);

  return Math.round((last - first) / 86_400_000) + 1;
}

function mapsLink(event: SampleEvent): string | null {
  const venue = event.venue;

  if (venue?.address == null) return null;

  const query = [venue.name, venue.address].join(', ');

  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
}

function Details({
  event,
  now,
  part,
  state,
  onOpen,
  onDirty,
  onClose,
  onSave,
  onLatest,
  replyBy,
  onReplyBy,
  needs,
}: {
  event: SampleEvent;
  now: Date;
  part: Part | null;
  state: EventStateName | null;
  onOpen: (part: Part) => void;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  onSave: (next: SampleEvent) => void;
  onLatest: (latest: SampleEvent) => void;
  replyBy: string | null;
  onReplyBy: (next: string | null) => void;
  needs: ReactNode;
}) {
  const locked = eventPhase(event, now) === 'finished';
  const days = dayCount(event);
  const maps = mapsLink(event);
  const editing = (one: Part) => {
    if (part !== one) return null;
    if (one === 'replyBy')
      return (
        <ReplyByPart
          event={event}
          state={partOf(state) === one ? (state as PartProps['state']) : null}
          replyBy={replyBy}
          now={now}
          onDirty={onDirty}
          onClose={onClose}
          onSave={onReplyBy}
        />
      );

    const Editor = PARTS[one];

    return (
      <Editor
        event={event}
        state={partOf(state) === one ? (state as PartProps['state']) : null}
        onDirty={onDirty}
        onClose={onClose}
        onSave={onSave}
        onLatest={onLatest}
        replyBy={replyBy}
      />
    );
  };
  const row = (
    one: Part,
    lead: ReactNode,
    title: string,
    line: string,
    after?: ReactNode,
    plain = false,
  ) => (
    <PartRow
      key={one}
      lead={lead}
      title={title}
      line={line}
      open={part === one}
      locked={((one === 'dates' || one === 'replyBy') && locked) || plain}
      after={after}
      onOpen={() => onOpen(one)}
    >
      {editing(one)}
    </PartRow>
  );

  return (
    <>
      <section className="desk-block" aria-labelledby="ev-details">
        <Head title={<span id="ev-details">{W.details}</span>} />
        <ul className="desk-rows ev-details">
          {row(
            'dates',
            <Lead name="calendar" />,
            formatEventRange(event.startsAt, event.endsAt, event.timeZone, LOCALE),
            locked
              ? `${W.dates} · ${calledOff(event) ? W.scheduleCalledOff : W.scheduleLocked}`
              : [W.dates, ...(days > 1 ? [W.dayCount(days)] : []), event.timeZone].join(' · '),
          )}
          {row(
            'replyBy',
            <Lead name="clock" />,
            replyBy == null ? REPLY_BY_WORDS.rowNone : rowDay(replyBy),
            replyBy == null
              ? REPLY_BY_WORDS.replyBy
              : `${REPLY_BY_WORDS.replyBy} · ${
                  repliesOpen(now, replyBy, event.timeZone)
                    ? REPLY_BY_WORDS.rowCloses(event.timeZone)
                    : REPLY_BY_WORDS.rowClosed
                }`,
          )}
          {row(
            'venue',
            <Lead name="pin" />,
            event.venue?.name ?? W.venueToBeConfirmed,
            event.venue?.address == null ? W.venue : `${W.venue} · ${event.venue.address}`,
            maps == null && event.arrivalNote == null ? undefined : (
              <>
                {event.arrivalNote != null && <p className="ev-note">{event.arrivalNote}</p>}
                {maps != null && (
                  <a
                    className="desk-text ev-maps"
                    href={maps}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Glyph name="globe" size={17} weight={2.3} />
                    {W.openInMaps}
                  </a>
                )}
                {event.venue == null && (
                  <button type="button" className="desk-text" onClick={() => onOpen('venue')}>
                    {W.addVenue}
                  </button>
                )}
              </>
            ),
            event.venue == null && event.arrivalNote != null,
          )}
          {row(
            'hosts',
            <Lead name="users" />,
            event.hosts.length === 0 ? W.noHosts : hostsLine(event.hosts, LOCALE),
            event.hosts.length === 0 ? `${W.hostedBy} · ${W.noHostsLine}` : W.hostedBy,
          )}
          {row('type', <Lead name="events" />, TYPE_WORDS[event.type], W.type)}
          {row('currency', <Lead name="wallet" />, currencyLabel(event.currency, 'en'), W.currency)}
          <FromEnquiryRow eventId={event.id} />
        </ul>
      </section>
      {needs}
      <section className="desk-block" aria-labelledby="ev-name-cover">
        <Head title={<span id="ev-name-cover">{W.nameAndCover}</span>} />
        <ul className="desk-rows ev-details">
          {row('name', <Lead name="pen" />, event.name, W.eventName)}
          {row(
            'cover',
            <span className="ev-lead">
              <Thumb event={event} size={28} />
            </span>,
            event.photo ? W.yourPhoto : W.defaultCover,
            event.card?.guests === true ? C.rowOn : event.photo ? W.coverMiddle : W.cover,
            event.card != null && cardIsStale(event.card, event) && <StaleRow />,
          )}
        </ul>
      </section>
    </>
  );
}

function GuestsPage({ state }: { state: EventStateName | null }) {
  return (
    <section className="desk-block" aria-labelledby="ev-guests-page">
      <Head title={<span id="ev-guests-page">{W.guestsPage}</span>} />
      <div className="ev-dashed">
        <div className="desk-row ev-detail is-coming">
          <Lead name="eye" />
          <RowWords title={W.preview} lines={[W.previewLine]} />
        </div>
        <div className="ev-dashed-pill">
          <NotBuilt words={W.notBuilt('sc-1439')} />
        </div>
      </div>
      <GuestsCanWrite state={state} />
    </section>
  );
}

const MANAGE_WORDS: Record<Manage, readonly [string, string, boolean]> = {
  duplicate: [W.duplicate, W.duplicateLine, false],
  pause: [W.pause, W.pauseLine, false],
  callOff: [W.callOffOpen, W.callOffLine, true],
  endNow: [W.endNowOpen, W.endLine, true],
  delete: [W.deleteOpen, W.deleteLine, true],
};

function ManageBlock({
  manage,
  onPick,
}: {
  manage: readonly Manage[];
  onPick: (one: Manage) => void;
}) {
  return (
    <ManageList title={W.manage}>
      {manage.map((one) => {
        const [label, line, red] = MANAGE_WORDS[one];

        return (
          <ManageItem key={one} line={line} red={red}>
            {({ className, describedBy }) => (
              <button
                type="button"
                className={className}
                aria-describedby={describedBy}
                onClick={() => onPick(one)}
              >
                {label}
              </button>
            )}
          </ManageItem>
        );
      })}
    </ManageList>
  );
}

/** An area main has not built: its name, the event, and that it is coming. */
function AreaPage({
  event,
  now,
  name,
  line,
  panel = null,
}: {
  event: SampleEvent;
  now: Date;
  name: string;
  line: string;
  panel?: ReactNode;
}) {
  return (
    <>
      <h1 className="ev-area-title" tabIndex={-1}>
        {name}
      </h1>
      <div className="ev-strip">
        <Thumb event={event} size={40} />
        <RowWords title={event.name} lines={[lineOf(event, now)]} />
      </div>
      {panel ?? (
        <div className="ev-coming">
          <h2>{name}</h2>
          <p className="desk-line">{line}</p>
        </div>
      )}
    </>
  );
}
