import {
  ApiError,
  type OrganisationEvent,
  STAFF_NAME_MAXIMUM,
  type StaffEntry,
  type StaffLink,
  type StaffPlan,
  type StaffTextCheck,
  type StaffTextResult,
  asStaffPlan,
  realtimeTopic,
} from '@soirely/api-client';
import {
  callingCode,
  countryChoices,
  emailProblem,
  firstName,
  formatPhone,
  type NoticeClock,
  noticeClock,
  phoneFields,
  phoneLengthProblem,
  slotWords,
  staffLinkOwed,
  staffLinkTextSummary,
} from '@soirely/domain';
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TFunction } from 'i18next';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { ConfirmDialog } from '../../../components/ConfirmDialog.tsx';
import { Dialog } from '../../../components/SettingsParts.tsx';
import { LayersContext, focusWhenFree, useDeskLayers, useHandOver } from '../../../layers.ts';
import { type CopyOutcome, copyIssued, plainItem } from '../../../copyIssued.ts';
import { keptKeys, keptLoad, useAnsweredAgain, useKeptAsShown } from '../../../tabKept.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { StoppedNotice, StoppedRefusal } from '../../../components/MessagesStopped.tsx';
import { Skeleton } from '../../../components/Skeleton.tsx';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import {
  refusalWords as stoppedRefusalWords,
  stoppedWhen,
  useMessagesStop,
} from '../../../messagesStopped.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { codeChoice, phoneProblemMessage } from '../../../phoneProblem.ts';
import { canOn, useSession } from '../../../session.ts';
import { FieldWrong } from './GuestFields.tsx';
import { useHubTopics } from './useHubTopics.ts';
import { rosterArrival } from './rosterArrival.ts';
import { useStartingCountry } from './useStartingCountry.ts';
import { SmsWait } from './MessagesChannels.tsx';
import { WaysPast } from './MessagesWaysPast.tsx';
import { EventCrumb } from './EventOverview.tsx';
import { RefusedPanel, SAVE_REFUSED } from './SaveRefused.tsx';
import { HoursLink, STAFFING_ERASED, StaffingErased } from './StaffingErased.tsx';
import { StaffTabs } from './StaffTabs.tsx';
import { useBriefing } from './Briefing.tsx';
import { removalLine } from './notices.ts';
import { StationSelect } from './StationSelect.tsx';
import { stationGroups } from './stationWords.ts';
import { type StaffTimes, clockWords, rangeWords, shiftBreaks, staffTimes } from './staffTimes.ts';
import { MovedHere } from './MovedHere.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { DESK_WIDTH, useMatches } from '../../../phoneWidth.ts';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './guests.css';
import './roster.css';
import './jobsShifts.css';
import './stations.css';
import './messages.css';

const FIELD_IDS = {
  name: 'rs-f-name',
  number: 'rs-f-number',
  email: 'rs-f-email',
  job: 'rs-f-job',
} as const;
const TITLE = 'rs-title';
const BAR_MS = 10_000;

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; plan: StaffPlan };

type Panel =
  | { kind: 'details'; id: string }
  | { kind: 'add' }
  | { kind: 'edit'; id: string }
  | { kind: 'remove'; id: string }
  | null;

interface Draft {
  name: string;
  country: string;
  number: string;
  email: string;
  job: string;
  shift: string;
}

type FormTitle = 'roster.add' | 'roster.edit';

interface Unsaved {
  title: FormTitle;
  refused: boolean;
}

type Problems = { name?: string; number?: string; email?: string; job?: string };

type Field = keyof Problems;

const LINK_KEYS: Record<StaffLink, string> = {
  none: 'roster.linkNone',
  copied: 'roster.linkCopied',
  shared: 'roster.linkShared',
  sent: 'roster.linkSent',
  opened: 'roster.linkOpened',
  no_mobile: 'roster.linkNoMobile',
  erased: 'roster.linkErased',
};

const LINK_MARKS: Record<StaffLink, string> = {
  none: 'is-none',
  copied: 'is-copied',
  shared: 'is-shared',
  sent: 'is-sent',
  opened: 'is-opened',
  no_mobile: 'is-no-mobile',
  erased: 'is-erased',
};

const NOT_SENT = <span className="bf-mark is-none" aria-hidden="true" />;

function stoppedId(at: string): string {
  return `rs-stopped-${at}`;
}

/** Copied or Shared: given out, and not yet marked as sent. */
function unmarked(link: StaffLink): boolean {
  return link === 'copied' || link === 'shared';
}

/** Text the link: a number that has not stopped texts, with no text sending or waiting. */
function textable(entry: StaffEntry): boolean {
  return entry.mobile != null && !entry.textsStopped && entry.linkText == null;
}

function owed(entry: StaffEntry): boolean {
  return (
    textable(entry) &&
    entry.linkTextNotDeliveredReason !== 'no_country_price' &&
    staffLinkOwed(entry.link)
  );
}

function textedLines(result: StaffTextResult, t: TFunction): string[] {
  const time = result.until ?? '';

  return [
    ...(result.sending > 0 ? [t('roster.textSendingTo', { count: result.sending })] : []),
    ...(result.noMobile > 0 ? [t('roster.textNoMobile', { count: result.noMobile })] : []),
    ...(result.stopped > 0 ? [t('roster.textStoppedCount', { count: result.stopped })] : []),
    ...(result.held > 0 ? [t('roster.textHeldCount', { count: result.held })] : []),
    ...(result.waits > 0 ? [t('roster.textWaitCount', { count: result.waits, time })] : []),
  ];
}

/** Null when nothing went and the row has no line to say. */
function textedLine(
  result: StaffTextResult,
  entry: StaffEntry,
  times: StaffTimes,
  t: TFunction,
): string | null {
  if (result.held > 0) return t('roster.textHeldSaid');
  if (result.waits > 0) return t('roster.textWaitsSaid', { time: result.until ?? '' });
  if (result.sending > 0) return t('roster.textSendingToName', { name: entry.fullName });

  return textLine(entry, times, t);
}

function draftOf(entry: StaffEntry | null, country: string): Draft {
  const fields = entry?.mobile == null ? null : phoneFields(entry.mobile);

  return {
    name: entry?.fullName ?? '',
    country: fields?.country ?? country,
    number: fields?.number ?? '',
    email: entry?.email ?? '',
    job: entry?.job?.id ?? '',
    shift: '',
  };
}

function draftChanged(draft: Draft, opened: Draft): boolean {
  return (Object.keys(opened) as (keyof Draft)[]).some((field) => draft[field] !== opened[field]);
}

function firstWrong(problems: Problems): Field | null {
  return (['name', 'number', 'email', 'job'] as const).find((one) => problems[one] != null) ?? null;
}

/** Without staff.read, as the briefing's demo draws it: the refusal in place of the Roster. */
export function StaffRefused({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  usePageTitle(pageTitle(t, [t('briefing.refused'), event.name]));

  return (
    <div className="desk ev desk-page ev-page gs mn sn rs">
      <div className="ev-wide mn-page">
        <EventCrumb name={event.name} />
        <MovedHere />
        <div className="rs-refused" role="alert">
          <Glyph name="lock" size={28} weight={2} />
          <p className="rs-empty-title">{t('briefing.refused')}</p>
          <Link className="gs-pill is-secondary" to={`/app/events/${encodeURIComponent(event.id)}`}>
            {t('briefing.backToEvent')}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** The caret a refused form's field leaves in the Roster would land on the heading as Close takes the Roster away, and Orca then says nothing of the focus that follows (sc-221243). */
function dropCaret(): void {
  window.getSelection()?.removeAllRanges();
}

/** /app/events/:id/staff (sc-3906): the Roster on the event's Staff page, as its demo draws it at a desk. */
export function RosterArea({
  event,
  onChange,
}: {
  event: OrganisationEvent;
  onChange: (event: OrganisationEvent, tag: string) => void;
}) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const { layers, covered, setHost } = useDeskLayers();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const answeredAgain = useAnsweredAgain();
  const erased = load.kind === 'loaded' && load.plan.erased === true;
  const unsaved = useRef<Unsaved | null>(null);
  const [lost, setLost] = useState<Unsaved | null>(null);
  const [saveRefused, setSaveRefused] = useState(false);
  const [refusalsClosed, setRefusalsClosed] = useState(0);
  const refusalStays = erased && lost?.refused === true;
  const handOver = useHandOver();
  const location = useLocation();
  const navigate = useNavigate();

  usePageTitle(pageTitle(t, [t('roster.title'), event.name]));

  /** An erased plan takes the Roster away: a form's unsaved draft is said to be lost (sc-213640), and focus moves only if what held it went. */
  const receive = useCallback(
    (plan: StaffPlan) => {
      const losing = unsaved.current;
      const holder = document.activeElement;
      setLoad({ kind: 'loaded', plan });
      if (plan.erased !== true) {
        setLost(null);
        return;
      }
      if (losing != null) setLost(losing);
      handOver(() =>
        holder?.isConnected === false
          ? document.getElementById(losing == null ? STAFFING_ERASED : SAVE_REFUSED)
          : null,
      );
    },
    [handOver],
  );

  /** An answer to something pressed before the erasure arrived never draws the people back. */
  function answered(plan: StaffPlan) {
    setLoad((was) =>
      was.kind === 'loaded' && was.plan.erased === true ? was : { kind: 'loaded', plan },
    );
  }

  useEffect(() => {
    let current = true;

    keptLoad(keptKeys.staff(event.id), api.staffPlan(event.id)).then(
      (plan) => current && receive(plan),
      () => current && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain, receive]);
  useKeptAsShown(keptKeys.staff(event.id), load.kind === 'loaded' ? load.plan : null);

  useEffect(() => {
    if (!erased || rosterArrival(location.state) == null) return;
    focusWhenFree(() => document.getElementById(STAFFING_ERASED));
    void navigate({ pathname: location.pathname }, { replace: true, state: null });
  }, [erased, location, navigate]);

  /** The page behind a refused save is out of date: what stands now takes its place. */
  async function closeRefused() {
    const latest = await api.staffPlan(event.id).catch(() => null);
    dropCaret();
    setLost(null);
    setSaveRefused(false);
    setRefusalsClosed((n) => n + 1);
    setLoad(latest == null ? { kind: 'failed' } : { kind: 'loaded', plan: latest });
    focusWhenFree(() => document.getElementById(latest?.erased === true ? STAFFING_ERASED : TITLE));
  }

  function closeLost() {
    dropCaret();
    setLost(null);
    setSaveRefused(false);
    handOver(() => document.getElementById(STAFFING_ERASED));
  }

  const topics = useMemo(() => [realtimeTopic('EventStaff', event.id)], [event.id]);
  useHubTopics(
    topics,
    () => api.staffSubscription(event.id),
    (data) => {
      const plan = asStaffPlan(data);
      if (plan == null) setAttempt((n) => n + 1);
      else receive(plan);
    },
    () => setAttempt((n) => n + 1),
  );

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-page gs mn sn rs">
        <div className="ev-wide mn-page" inert={covered}>
          <div className="ev-crumb-row">
            <nav className="ev-crumb" aria-label={t('roster.crumb')}>
              <ol>
                <li className="ev-crumb-part">
                  <Link to="/app/events">{t('roster.events')}</Link>
                </li>
                <li className="ev-crumb-part">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <Link
                    className="ev-crumb-name"
                    to={`/app/events/${encodeURIComponent(event.id)}`}
                  >
                    {event.name}
                  </Link>
                </li>
                <li className="ev-crumb-part" aria-current="page">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <span className="ev-crumb-name">{t('roster.title')}</span>
                </li>
              </ol>
            </nav>
            {desk.bell}
          </div>
          <MovedHere />
          <header className="gs-top">
            <div className="mn-head">
              <h1 id={TITLE} className="gs-title" tabIndex={-1}>
                {t('roster.title')}
              </h1>
              {!erased && <p className="mn-sub">{t('roster.sub')}</p>}
            </div>
          </header>
          <StaffTabs on="roster" eventId={event.id} />
          {load.kind === 'loading' && (
            <Skeleton words={t('roster.loading')} shape="rows" rowHeight={56} />
          )}
          {load.kind === 'failed' && (
            <div className="sn-card" role="alert">
              <p className="mn-failed">
                <Glyph name="alert" size={17} weight={2.2} />
                {t('roster.failed')}
              </p>
              <div>
                <button
                  type="button"
                  className="gs-pill is-secondary"
                  onClick={() => {
                    setLoad({ kind: 'loading' });
                    setAttempt((n) => n + 1);
                  }}
                >
                  {t('roster.tryAgain')}
                </button>
              </div>
            </div>
          )}
          {erased && lost != null && !lost.refused && (
            <div className="mn-split">
              <RefusedPanel title={t(lost.title)} takesFocus={false} onClose={closeLost} />
            </div>
          )}
          {(erased || saveRefused) && (
            <StaffingErased waiting={!erased || lost != null}>
              <HoursLink eventId={event.id} />
            </StaffingErased>
          )}
          {load.kind === 'loaded' && (!erased || refusalStays) && (
            <Roster
              key={refusalsClosed}
              event={event}
              plan={load.plan}
              unsaved={unsaved}
              onStaff={(staff) => answered({ ...load.plan, staff })}
              onPlan={answered}
              reload={() => setAttempt((n) => n + 1)}
              saveRefused={saveRefused}
              onRefused={() => setSaveRefused(true)}
              onRefusedClose={() => (erased ? closeLost() : void closeRefused())}
              onConcluded={() => {
                setAttempt((n) => n + 1);
                void api.taggedEvent(event.id).then(
                  (latest) => onChange(latest.event, latest.tag),
                  () => undefined,
                );
              }}
            />
          )}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

function Roster({
  event,
  plan,
  unsaved,
  onStaff,
  onPlan,
  reload,
  saveRefused,
  onRefused,
  onRefusedClose,
  onConcluded,
}: {
  event: OrganisationEvent;
  plan: StaffPlan;
  /** What an erasure would take now: a form's changed draft, or a refused save. */
  unsaved: RefObject<Unsaved | null>;
  onStaff: (staff: StaffEntry[]) => void;
  onPlan: (plan: StaffPlan) => void;
  reload: () => void;
  saveRefused: boolean;
  onRefused: () => void;
  onRefusedClose: () => void;
  /** The API said the event is over on a page that did not know: the event and the roster are read again, so the page shows the Finished state. */
  onConcluded: () => void;
}) {
  const { t } = useTranslation();
  const { staff } = plan;
  // Only a refusal is drawn over an erased plan, in the element it was first drawn in: a new one would be read out again (sc-219329).
  const gone = plan.erased === true;
  const times = staffTimes(event, plan.shifts, dateLocale());
  const clock = noticeClock(event, dateLocale());
  const session = useSession();
  const manage = canOn(event, 'staff.manage');
  const finished = event.phase === 'finished';
  const country = useStartingCountry(manage);
  const [panel, setPanel] = useState<Panel>(null);
  const [draft, setDraft] = useState<Draft>(() => draftOf(null, country));
  const [opening, setOpening] = useState(draft);
  const [problems, setProblems] = useState<Problems>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bar, setBar] = useState<string[] | null>(null);
  const [live, setLive] = useState({ text: '', said: 0 });
  const [copying, setCopying] = useState<string | null>(null);
  const [missed, setMissed] = useState<string | null>(null);
  const [held, setHeld] = useState<{ id: string; url: string } | null>(null);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [checking, setChecking] = useState<{
    entry: StaffEntry | null;
    check: StaffTextCheck;
  } | null>(null);
  const [pressing, setPressing] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const halt = useMessagesStop();
  const [stopRefused, setStopRefused] = useState<{ at: string; presses: number } | null>(null);
  const focusAfter = useRef<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  function say(lines: string[]) {
    setBar(lines);
    announce(lines.join(' '));
  }

  function announce(text: string) {
    setLive((was) => ({ text, said: was.said + 1 }));
  }

  useEffect(() => {
    const pasted = rosterArrival(location.state);
    if (pasted == null) return;
    focusAfter.current = 'rs-paste';
    if (pasted > 0) window.setTimeout(() => say([t('rosterPaste.added', { count: pasted })]), 0);
    void navigate({ pathname: location.pathname }, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each arrival, which its own navigation clears.
  }, [location]);

  useEffect(() => {
    if (focusAfter.current == null) return;
    const there = document.getElementById(focusAfter.current);
    // A Briefing action whose column has given way is focused where it went: in the open person's details.
    (there?.checkVisibility?.() === false
      ? document.getElementById(focusAfter.current.replace(/^bf-(row-)?/, 'bf-fact-'))
      : there
    )?.focus();
    focusAfter.current = null;
  });

  useEffect(() => {
    if (bar == null) return;
    const timer = window.setTimeout(() => setBar(null), BAR_MS);

    return () => window.clearTimeout(timer);
  }, [bar]);

  const briefing = useBriefing({
    event,
    people: staff,
    rules: plan.rules,
    times,
    manage: manage && !saveRefused,
    finished,
    onEntry: (entry) => relinked(entry),
    onRoster: onStaff,
    onRules: (rules) => onPlan({ ...plan, rules }),
    reload: onConcluded,
    focus: (id) => {
      focusAfter.current = id;
    },
    announce,
    onSide: () => setPanel(null),
  });

  const shown = (id: string) => staff.find((one) => one.id === id) ?? null;
  const opened = panel != null && panel.kind !== 'add' ? shown(panel.id) : null;

  // roster.css docks at the same width: from 1280 px Station and Briefing give way beside the Roster's own panels, and Job, Station and Shift beside the Briefing's, so a full-width row spans the columns in view.
  const desk = useMatches(DESK_WIDTH);
  const docked =
    desk &&
    panel != null &&
    (manage || panel.kind === 'details') &&
    (panel.kind === 'add' || opened != null);
  const span = docked ? 4 : desk && briefing.side ? 3 : 6;

  const editing = panel?.kind === 'edit' ? opened : null;
  const contact = editing == null || !editing.contactsErased;
  const lit = opened?.id ?? null;
  const formTitle: FormTitle = panel?.kind === 'edit' ? 'roster.edit' : 'roster.add';
  const drafting = manage && (panel?.kind === 'add' || editing != null);
  const losing = saveRefused || (drafting && draftChanged(draft, opening));
  useImperativeHandle<Unsaved | null, Unsaved | null>(
    unsaved,
    () => (losing ? { title: formTitle, refused: saveRefused } : null),
    [losing, formTitle, saveRefused],
  );

  function pasteList() {
    void navigate(`/app/events/${encodeURIComponent(event.id)}/staff/roster/paste`);
  }

  function relinked(entry: StaffEntry) {
    onStaff(staff.map((one) => (one.id === entry.id ? entry : one)));
  }

  async function copy(entry: StaffEntry) {
    if (copying != null) return;
    setCopying(entry.id);
    setMissed(null);
    if (held?.id === entry.id) setHeld(null);
    let answered: StaffEntry | null = null;
    const issue = () =>
      api.deliverStaffLink(event.id, entry.id).then((answer) => {
        answered = answer.staff;
        return answer.url;
      });
    const outcome: CopyOutcome = await copyIssued(
      issue,
      navigator.clipboard ?? null,
      typeof ClipboardItem === 'undefined' ? null : plainItem,
    );
    setCopying(null);
    if (outcome.kind === 'notIssued' || answered == null) {
      setMissed(entry.id);
      announce(t('roster.linkNotIssued'));
      return;
    }
    relinked(answered);
    if (outcome.kind === 'copied') {
      say([t('roster.linkCopiedSaid')]);
      return;
    }
    setHeld({ id: entry.id, url: outcome.url });
    announce(t('roster.linkRefused'));
    focusAfter.current = `rs-held-${entry.id}`;
  }

  async function markSent(entry: StaffEntry) {
    setFailed(null);
    try {
      relinked(await api.markStaffLinkSent(event.id, entry.id));
      if (held?.id === entry.id) setHeld(null);
      say([t('roster.markedSent', { name: entry.fullName })]);
      focusAfter.current = `rs-copy-${entry.id}`;
    } catch {
      setMissed(entry.id);
      announce(t('roster.linkNotIssued'));
    }
  }

  async function replaceLink(entry: StaffEntry) {
    setBusy(true);
    setFailed(null);
    try {
      relinked(await api.replaceStaffLink(event.id, entry.id));
      if (held?.id === entry.id) setHeld(null);
      if (missed === entry.id) setMissed(null);
      setReplacing(null);
      say([t('roster.linkReplaced', { name: entry.fullName })]);
      focusAfter.current = 'sn-panel-title';
    } catch {
      setReplacing(null);
      setFailed(t('roster.linkNotIssued'));
      focusAfter.current = 'rs-failed';
    } finally {
      setBusy(false);
    }
  }

  function refuseForStop(entry: StaffEntry | null) {
    const at = entry?.id ?? 'all';
    setStopRefused((was) => ({ at, presses: was?.at === at ? was.presses + 1 : 1 }));
    focusAfter.current = stoppedId(at);
  }

  async function askText(entry: StaffEntry | null) {
    if (asking != null) return;
    if (halt.stop != null) {
      refuseForStop(entry);
      return;
    }
    setStopRefused(null);
    setAsking(entry == null ? 'rs-bulk' : `rs-text-${entry.id}`);
    setMissed(null);
    try {
      const check =
        entry == null
          ? await api.checkStaffLinkTexts(event.id)
          : await api.checkStaffLinkText(event.id, entry.id);
      setCheckFailed(false);
      if (entry == null && check.people === 0 && check.unpriced > 0) {
        onStaff((await api.textStaffLinks(event.id, null, true)).staff);
        focusAfter.current = 'rs-roster';
        return;
      }
      setChecking({ entry, check });
    } catch {
      if (entry != null) setMissed(entry.id);
      announce(t('roster.linkNotIssued'));
    } finally {
      setAsking(null);
    }
  }

  function closeCheck() {
    focusAfter.current = checking?.entry == null ? 'rs-bulk' : `rs-text-${checking.entry.id}`;
    setChecking(null);
    setCheckFailed(false);
  }

  async function textNow() {
    if (checking == null || pressing) return;
    const { entry, check } = checking;
    setPressing(true);
    try {
      if (entry == null) {
        const answer = await api.textStaffLinks(event.id, check.rates);
        onStaff(answer.staff);
        setChecking(null);
        const lines = textedLines(answer.result, t);
        if (lines.length > 0) say(lines);
        focusAfter.current = 'rs-roster';
      } else {
        const answer = await api.textStaffLink(event.id, entry.id, check.rates);
        relinked(answer.staff);
        setChecking(null);
        const line = textedLine(answer.result, answer.staff, times, t);
        if (line != null) say([line]);
        focusAfter.current = `rs-copy-${entry.id}`;
      }
    } catch (error) {
      if (halt.learn(error)) {
        setChecking(null);
        setCheckFailed(false);
        refuseForStop(entry);
        return;
      }
      setCheckFailed(true);
      announce(t('roster.linkNotIssued'));
    } finally {
      setPressing(false);
    }
  }

  function open(next: Panel) {
    briefing.dismiss();
    setProblems({});
    setWarning(null);
    setFailed(null);
    if (next?.kind === 'add' || next?.kind === 'edit') {
      const fields = draftOf(next.kind === 'edit' ? shown(next.id) : null, country);
      setDraft(fields);
      setOpening(fields);
    }
    setPanel(next);
    focusAfter.current = 'sn-panel-title';
  }

  function close() {
    const back = panel == null || panel.kind === 'add' ? 'rs-add' : `rs-name-${panel.id}`;
    setPanel(null);
    setWarning(null);
    setFailed(null);
    focusAfter.current = back;
  }

  function change(next: Partial<Draft>) {
    if (next.number != null || next.country != null) setWarning(null);
    setDraft({ ...draft, ...next });
  }

  function checked(): Problems {
    const found: Problems = {};
    if (draft.name.trim() === '') found.name = t('roster.blank');
    const locked = jobLocked();
    if (locked != null) found.job = locked;
    if (!contact) return found;

    const length = phoneLengthProblem(draft.number, draft.country);
    const number =
      length === 'tooShort' || length === 'tooLong'
        ? phoneProblemMessage(length, draft.country, t)
        : null;
    if (number != null) found.number = number;
    if (draft.email.trim() !== '' && emailProblem(draft.email) === 'shape')
      found.email = t('forms.emailShape');

    return found;
  }

  function jobLocked(): string | null {
    if (editing == null || editing.shifts.length === 0) return null;
    if (draft.job === (editing.job?.id ?? '')) return null;

    return t('roster.onShifts', { name: editing.fullName });
  }

  function refused(found: Problems) {
    setProblems(found);
    setWarning(null);
    const wrong = firstWrong(found);
    if (wrong != null) focusAfter.current = FIELD_IDS[wrong];
  }

  async function submit(anyway: boolean) {
    const found = checked();
    if (firstWrong(found) != null) {
      refused(found);
      return;
    }

    const name = draft.name.trim();
    const details = {
      fullName: name,
      ...(contact
        ? {
            mobile:
              draft.number.trim() === ''
                ? null
                : { countryCode: draft.country, number: draft.number },
            email: draft.email.trim() === '' ? null : draft.email.trim(),
          }
        : {}),
      job: draft.job === '' ? null : draft.job,
      ...(editing == null && draft.shift !== '' ? { shift: draft.shift } : {}),
      allowShared: anyway,
    };

    setBusy(true);
    setProblems({});
    setFailed(null);
    try {
      const answer =
        editing == null
          ? await api.addStaff(event.id, details)
          : await api.editStaff(event.id, editing.id, details);
      setWarning(null);
      reload();
      if (editing == null) {
        const organisation = session.organisation?.name ?? '';
        setPanel(null);
        say(
          answer.member == null
            ? [t('roster.added', { name })]
            : [
                t('roster.added', { name }),
                t('roster.member', { name: answer.member, organisation }),
              ],
        );
        focusAfter.current = 'rs-add';
        onStaff([...staff.filter((one) => one.id !== answer.staff.id), answer.staff]);
      } else {
        onStaff(staff.map((one) => (one.id === answer.staff.id ? answer.staff : one)));
        setPanel({ kind: 'details', id: answer.staff.id });
        say([t('roster.saved')]);
        focusAfter.current = 'sn-panel-title';
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'staff_on_shifts') {
        refused({ job: error.problem.detail ?? t('roster.onShifts', { name }) });
      } else if (error instanceof ApiError && error.code === 'staff_number_shared') {
        setWarning(error.problem.sharedWith ?? '');
        focusAfter.current = 'rs-warning';
      } else if (error instanceof ApiError && error.code === 'staffing_erased') {
        onRefused();
        setWarning(null);
        setDraft(draftOf(null, country));
      } else if (error instanceof ApiError && error.code === 'validation_failed') {
        const fields = error.fieldErrors();
        refused({
          ...(fields.fullName == null ? {} : { name: fields.fullName }),
          ...(fields.mobile == null ? {} : { number: fields.mobile }),
          ...(fields.email == null ? {} : { email: fields.email }),
        });
      } else {
        setWarning(null);
        setFailed(
          editing == null ? t('roster.notAdded', { name }) : t('roster.notSaved', { name }),
        );
        focusAfter.current = 'rs-failed';
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: StaffEntry) {
    setBusy(true);
    setFailed(null);
    try {
      await api.removeStaff(event.id, entry.id);
      onStaff(staff.filter((one) => one.id !== entry.id));
      setPanel(null);
      say([t('roster.removed', { name: entry.fullName })]);
      focusAfter.current = 'rs-roster';
      reload();
    } catch {
      setFailed(t('roster.notRemoved', { name: entry.fullName }));
      focusAfter.current = 'rs-failed';
    } finally {
      setBusy(false);
    }
  }

  async function restation(entry: StaffEntry, station: string) {
    setBusy(true);
    setFailed(null);
    try {
      const next = await api.putOnStation(event.id, entry.id, station === '' ? null : station);
      onPlan(next);
      const now = next.staff.find((one) => one.id === entry.id)?.station ?? null;
      say([
        now == null
          ? t('stations.saidOff', { name: entry.fullName })
          : t('stations.saidOn', { name: entry.fullName, station: now.name }),
      ]);
    } catch {
      setFailed(t('stations.notSaved'));
      focusAfter.current = 'rs-failed';
    } finally {
      setBusy(false);
    }
  }

  const unsent = staff.some((one) => one.mobile != null && staffLinkOwed(one.link));
  const acts = manage && !finished && !saveRefused;
  const owing = acts ? staff.filter(owed).length : 0;
  const summary = acts && owing === 0 ? staffLinkTextSummary(staff) : null;
  const next =
    summary === 'pending'
      ? t('roster.textPending')
      : summary === 'allSent'
        ? t('roster.textAllSent')
        : finished
          ? t('roster.nextHours')
          : unsent
            ? t('roster.nextSend')
            : null;
  const check = checking?.check ?? null;
  const stopWords =
    halt.stop == null ? null : stoppedRefusalWords('link', halt.stop.organisation, t);

  return (
    <>
      {!manage && (
        <p className="mn-lock">
          <Glyph name="lock" size={16} weight={2.2} />
          {t('roster.lock')}
        </p>
      )}
      <p className="visually-hidden" role="status">
        {!gone && <span key={live.said}>{live.text}</span>}
      </p>
      <div className={briefing.side ? 'bf is-side' : 'bf'}>
        <div className="mn-split">
          {!gone && (
            <div className="mn-list">
              {halt.stop != null && (
                <StoppedNotice
                  organisation={halt.stop.organisation}
                  when={stoppedWhen(halt.stop.stoppedAt, event.timeZone, t)}
                />
              )}
              {staff.length > 0 && !saveRefused && briefing.card}
              <section className="sn-card">
                <div className="sn-card-top">
                  <div className="sn-card-names">
                    <h2 id="rs-roster" tabIndex={-1}>
                      {t('roster.roster')}
                    </h2>
                    {next != null && staff.length > 0 && <p className="mn-sub">{next}</p>}
                  </div>
                  {owing > 0 && (
                    <button
                      id="rs-bulk"
                      type="button"
                      className={asking === 'rs-bulk' ? 'desk-text is-busy' : 'desk-text'}
                      aria-haspopup="dialog"
                      aria-disabled={asking === 'rs-bulk' || undefined}
                      aria-busy={asking === 'rs-bulk' || undefined}
                      onClick={() => void askText(null)}
                    >
                      {asking === 'rs-bulk' ? (
                        <span className="pending-spinner desk-turning" aria-hidden="true" />
                      ) : (
                        <Glyph name="sms" size={17} weight={2.3} />
                      )}
                      {t('roster.textLinks', { count: owing })}
                    </button>
                  )}
                  {manage && !saveRefused && staff.length > 0 && (
                    <button
                      id="rs-add"
                      type="button"
                      className="desk-text"
                      onClick={() => open({ kind: 'add' })}
                    >
                      <Glyph name="plus" size={17} weight={2.3} />
                      {t('roster.add')}
                    </button>
                  )}
                  {manage && !saveRefused && staff.length > 0 && (
                    <button id="rs-paste" type="button" className="desk-text" onClick={pasteList}>
                      <Glyph name="clipboard" size={17} weight={2.3} />
                      {t('rosterPaste.title')}
                    </button>
                  )}
                </div>
                {stopRefused?.at === 'all' && stopWords != null && (
                  <StoppedRefusal
                    key={stopRefused.presses}
                    id={stoppedId('all')}
                    words={stopWords}
                    mark={NOT_SENT}
                  />
                )}
                {staff.length === 0 ? (
                  <div className="rs-empty">
                    <Glyph name="staff" size={28} weight={2} />
                    <p className="rs-empty-title">{t('roster.empty')}</p>
                    <p className="mn-sub">{t('roster.emptySub')}</p>
                    {manage && !saveRefused && (
                      <div className="rs-empty-acts">
                        <button
                          id="rs-add"
                          type="button"
                          className="gs-pill is-primary"
                          onClick={() => open({ kind: 'add' })}
                        >
                          {t('roster.add')}
                        </button>
                        <button
                          id="rs-paste"
                          type="button"
                          className="gs-pill is-secondary"
                          onClick={pasteList}
                        >
                          {t('rosterPaste.title')}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls sideways, so a keyboard has to reach it (WCAG 2.2 §2.1.1).
                  <div className="rs-frame" tabIndex={0} role="region" aria-labelledby="rs-roster">
                    <table className="rs-table bf-table" aria-labelledby="rs-roster">
                      <thead>
                        <tr>
                          <th scope="col">{t('roster.name')}</th>
                          <th scope="col" className="rs-beside">
                            {t('roster.job')}
                          </th>
                          <th scope="col" className="rs-gives rs-beside">
                            {t('roster.station')}
                          </th>
                          <th scope="col" className="rs-beside">
                            {t('roster.shift')}
                          </th>
                          <th scope="col" className="rs-gives">
                            {t('briefing.card')}
                          </th>
                          <th scope="col" className="rs-link-col">
                            {t('roster.link')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {staff.map((one) => (
                          <Fragment key={one.id}>
                            <tr className={lit === one.id ? 'is-lit' : undefined}>
                              <th scope="row">
                                <button
                                  id={`rs-name-${one.id}`}
                                  type="button"
                                  className="rs-name"
                                  aria-current={lit === one.id || undefined}
                                  disabled={saveRefused}
                                  onClick={() => open({ kind: 'details', id: one.id })}
                                >
                                  {one.fullName}
                                </button>
                                {cantLines(one, clock, t).map((line) => (
                                  <span key={line} className="rs-note rs-cant">
                                    <Glyph name="slash" size={15} weight={2.2} />
                                    {line}
                                  </span>
                                ))}
                              </th>
                              <td className={one.job == null ? 'rs-quiet rs-beside' : 'rs-beside'}>
                                {one.job?.name ?? t('roster.noJob')}
                              </td>
                              <td
                                className={
                                  one.station == null
                                    ? 'rs-gives rs-quiet rs-beside'
                                    : 'rs-gives rs-beside'
                                }
                              >
                                <StationWords entry={one} />
                              </td>
                              <td
                                className={
                                  one.shifts.length === 0
                                    ? 'rs-no-shift rs-quiet rs-beside'
                                    : 'rs-shift rs-beside'
                                }
                              >
                                <ShiftCell entry={one} times={times} />
                              </td>
                              <td className="rs-gives">{briefing.cell(one)}</td>
                              <td>
                                <LinkCell
                                  entry={one}
                                  times={times}
                                  acts={acts}
                                  busy={copying === one.id}
                                  missed={missed === one.id}
                                  onCopy={() => void copy(one)}
                                  onMark={() => void markSent(one)}
                                  asking={asking === `rs-text-${one.id}`}
                                  onText={() => void askText(one)}
                                />
                              </td>
                            </tr>
                            {stopRefused?.at === one.id && stopWords != null && (
                              <tr className="rs-held-row">
                                <td colSpan={span}>
                                  <StoppedRefusal
                                    key={stopRefused.presses}
                                    id={stoppedId(one.id)}
                                    words={stopWords}
                                    mark={NOT_SENT}
                                  />
                                </td>
                              </tr>
                            )}
                            {held?.id === one.id && (
                              <tr className="rs-held-row">
                                <td colSpan={span}>
                                  <HeldLink entry={one} url={held.url} />
                                </td>
                              </tr>
                            )}
                            {briefing.held(one, span)}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                    {!finished && <p className="sv-footnote">{t('notices.footnote')}</p>}
                  </div>
                )}
              </section>
            </div>
          )}
          {saveRefused && <RefusedPanel title={t(formTitle)} onClose={onRefusedClose} />}
          {!saveRefused &&
            panel != null &&
            (panel.kind === 'add' || opened != null) &&
            (manage || panel.kind === 'details') && (
              <aside className="mn-panel" aria-labelledby="sn-panel-title">
                {panel.kind === 'details' && opened != null && (
                  <Details
                    entry={opened}
                    plan={plan}
                    times={times}
                    manage={manage}
                    finished={finished}
                    failed={failed}
                    onStation={(station) => void restation(opened, station)}
                    onClose={close}
                    onEdit={() => open({ kind: 'edit', id: opened.id })}
                    onRemove={() => open({ kind: 'remove', id: opened.id })}
                    onReplace={acts ? () => setReplacing(opened.id) : null}
                    brief={briefing.fact(opened)}
                  />
                )}
                {panel.kind === 'remove' && opened != null && (
                  <RemoveAsk
                    entry={opened}
                    told={removalLine(opened, finished, t)}
                    times={times}
                    busy={busy}
                    failed={failed}
                    onKeep={() => {
                      setFailed(null);
                      setPanel({ kind: 'details', id: opened.id });
                      focusAfter.current = 'rs-remove';
                    }}
                    onRemove={() => void remove(opened)}
                  />
                )}
                {(panel.kind === 'add' || (panel.kind === 'edit' && editing != null)) && (
                  <PersonForm
                    title={
                      editing == null
                        ? t('roster.add')
                        : t('roster.editTitle', { name: editing.fullName })
                    }
                    draft={draft}
                    plan={plan}
                    times={times}
                    problems={problems}
                    contact={contact}
                    warning={warning}
                    failed={failed}
                    busy={busy}
                    editing={editing != null}
                    onChange={change}
                    onSubmit={() => void submit(false)}
                    onAnyway={() => void submit(true)}
                    onCancelWarning={() => {
                      setWarning(null);
                      focusAfter.current = FIELD_IDS.number;
                    }}
                    onCancel={() => {
                      if (editing == null) close();
                      else open({ kind: 'details', id: editing.id });
                    }}
                  />
                )}
              </aside>
            )}
          {!gone && briefing.panel}
        </div>
      </div>
      {!gone && briefing.check}
      {acts && checking != null && check != null && (
        <Dialog
          title={
            checking.entry == null
              ? t('roster.textCheckMany', { count: check.people })
              : t('roster.textCheckOne', { name: checking.entry.fullName })
          }
          verb={
            checking.entry == null
              ? t('roster.textLinks', { count: check.people })
              : t('roster.textLink')
          }
          on={!pressing}
          locked={pressing}
          onDismiss={closeCheck}
          onConfirm={() => void textNow()}
        >
          <div className="rs-check" aria-busy={pressing || undefined}>
            {checking.entry == null && <p>{t('roster.textCheckLine')}</p>}
            {check.noMobile > 0 && (
              <p className="rs-check-hint">{t('roster.textNoMobile', { count: check.noMobile })}</p>
            )}
            {check.stopped > 0 && (
              <p className="rs-check-hint">
                {t('roster.textStoppedCount', { count: check.stopped })}
              </p>
            )}
            <div className="rs-check-cost">
              {check.credits.used > 0 && (
                <p className="rs-check-credits">
                  {checking.entry == null
                    ? t('eventMessages.textsUse', { count: check.credits.used })
                    : t('roster.textThisUses', { count: check.credits.used })}
                  {check.waitForCredits === 0 && (
                    <>
                      <br />
                      {t('eventMessages.creditsAfter', { count: check.credits.after })}
                    </>
                  )}
                </p>
              )}
              {check.waitForCredits > 0 && (
                <div className="rs-check-short">
                  <p className="rs-check-wait">
                    <Glyph name="clock" size={15} weight={2.2} />
                    {t('eventMessages.smsHeld', { count: check.waitForCredits })}
                  </p>
                  <WaysPast
                    check={{ textsHeld: check.waitForCredits, whatsAppHeld: 0 }}
                    channels={['sms']}
                    event={event}
                    sending={pressing}
                    onWithout={() => undefined}
                  />
                </div>
              )}
              {check.quiet != null && (
                <SmsWait
                  check={{
                    textsWaiting: check.quiet.people,
                    whatsAppWaiting: 0,
                    peopleWaiting: check.quiet.people,
                  }}
                  sms
                  whatsApp={false}
                />
              )}
            </div>
            {checkFailed && (
              <p className="rs-missed" role="alert">
                <Glyph name="alert" size={15} weight={2.2} />
                {t('roster.linkNotIssued')}
              </p>
            )}
          </div>
        </Dialog>
      )}
      {replacing != null && shown(replacing) != null && (
        <ConfirmDialog
          id="rs-replace"
          title={t('roster.replaceTitle', { name: firstName(shown(replacing)?.fullName ?? '') })}
          keep={t('roster.keepLink')}
          go={t('roster.replace')}
          pending={busy}
          onKeep={() => {
            setReplacing(null);
            focusAfter.current = 'rs-replace-open';
          }}
          onGo={() => {
            const entry = shown(replacing);
            if (entry != null) void replaceLink(entry);
          }}
        >
          <p>{t('roster.replaceLine')}</p>
        </ConfirmDialog>
      )}
      {bar != null && !gone && (
        <div className="rs-bar">
          <Glyph name="tick" size={18} weight={2.6} />
          <div className="rs-bar-lines">
            {bar.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <button type="button" className="desk-text rs-bar-dismiss" onClick={() => setBar(null)}>
            {t('roster.dismiss')}
          </button>
        </div>
      )}
    </>
  );
}

/** One line per shift the person can't make (sc-112434), on sc-4333's shift line. */
function cantLines(entry: StaffEntry, clock: NoticeClock, t: TFunction): string[] {
  return entry.shifts
    .filter((one) => one.cantMakeIt)
    .map((one) =>
      t('roster.cantMakeIt', {
        job: entry.job?.name ?? '',
        start: slotWords(one.startsAt, null, clock),
        end: slotWords(one.endsAt, one.startsAt, clock),
      }),
    );
}

function shiftLines(entry: StaffEntry, times: StaffTimes, t: TFunction): string[] {
  return entry.shifts.map((one) =>
    t('jobs.jobAndShift', {
      job: entry.job?.name ?? '',
      when: rangeWords(one.startsAt, one.endsAt, times, t),
    }),
  );
}

function ShiftCell({ entry, times }: { entry: StaffEntry; times: StaffTimes }) {
  const { t } = useTranslation();
  const [first, ...more] = entry.shifts;
  if (first == null) return <>{t('roster.noShift')}</>;

  return (
    <>
      {more.length > 0 ? (
        <Trans
          i18nKey="roster.moreShifts"
          values={{ first: shiftBreaks(rangeWords(first.startsAt, first.endsAt, times, t)) }}
          count={more.length}
          components={{ more: <span className="rs-more" /> }}
        />
      ) : (
        shiftBreaks(rangeWords(first.startsAt, first.endsAt, times, t))
      )}
    </>
  );
}

function ShiftList({
  entry,
  times,
  ask = false,
}: {
  entry: StaffEntry;
  times: StaffTimes;
  ask?: boolean;
}) {
  const { t } = useTranslation();
  const lines = shiftLines(entry, times, t);

  return (
    <ul className="rs-shifts">
      {(lines.length === 0 ? [t('roster.noShift')] : lines).map((line) => (
        <li key={line} className={ask ? 'rs-ask-shift' : undefined}>
          {line}
        </li>
      ))}
    </ul>
  );
}

function LinkWord({ link }: { link: StaffLink }) {
  const { t } = useTranslation();

  return (
    <span className="rs-link">
      <span className={`rs-mark ${LINK_MARKS[link]}`} aria-hidden="true" />
      {t(LINK_KEYS[link])}
    </span>
  );
}

/** Who moved the link and when: "Copied by Amara Nwosu · 19:12 · not marked as sent". */
function trailLine(entry: StaffEntry, times: StaffTimes, t: TFunction): string | null {
  if (entry.linkAt == null) return null;
  const time = clockWords(entry.linkAt, times);
  const name = entry.linkBy ?? '';
  switch (entry.link) {
    case 'copied':
      return t('roster.trailCopied', { name, time });
    case 'shared':
      return t('roster.trailShared', { name, time });
    case 'sent':
      return t(entry.linkVia === 'text' ? 'roster.trailTexted' : 'roster.trailSent', {
        name,
        time,
      });
    case 'opened':
      return t('roster.trailOpened', { time });
    default:
      return null;
  }
}

/** A text of the link sending, waiting or not delivered, under the row's Link. */
function textLine(entry: StaffEntry, times: StaffTimes, t: TFunction): string | null {
  if (entry.mobile == null) return null;
  if (entry.linkText?.state === 'sending') return t('roster.textSending');
  if (entry.linkText?.state === 'held') return t('roster.textHeld');
  if (entry.linkText?.state === 'waits')
    return t('roster.textWaits', { time: entry.linkText.until ?? '' });
  if (entry.linkTextNotDeliveredReason != null)
    return t('notices.failed', {
      reason: t(`notices.reason.${entry.linkTextNotDeliveredReason}`),
    });
  if (entry.linkTextNotDeliveredAt != null)
    return t('roster.textNotDelivered', {
      time: clockWords(entry.linkTextNotDeliveredAt, times),
    });

  return null;
}

/** The row's Link: its word with a mark, who and when, and Text the link, Copy link, then Mark as sent once copied. */
function LinkCell({
  entry,
  times,
  acts,
  busy,
  missed,
  onCopy,
  onMark,
  asking,
  onText,
}: {
  entry: StaffEntry;
  times: StaffTimes;
  acts: boolean;
  busy: boolean;
  missed: boolean;
  onCopy: () => void;
  onMark: () => void;
  asking: boolean;
  onText: () => void;
}) {
  const { t } = useTranslation();
  const trail = trailLine(entry, times, t);
  const offered = acts && entry.mobile != null && !entry.contactsErased;
  const texted = acts ? textLine(entry, times, t) : null;

  return (
    <div className="rs-link-cell">
      <LinkWord link={entry.link} />
      {trail != null && <span className="rs-trail">{trail}</span>}
      {texted != null && (
        <span className={entry.linkText == null ? 'rs-note is-broken' : 'rs-note'}>
          {entry.linkText?.state === 'sending' ? (
            <span className="pending-spinner desk-turning" aria-hidden="true" />
          ) : (
            <Glyph name={entry.linkText == null ? 'alert' : 'clock'} size={15} weight={2.2} />
          )}
          {texted}
        </span>
      )}
      {missed && (
        <span className="rs-missed">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('roster.linkNotIssued')}
        </span>
      )}
      {offered && (
        <span className="rs-link-acts">
          {textable(entry) && (
            <button
              id={`rs-text-${entry.id}`}
              type="button"
              className={asking ? 'desk-text is-busy' : 'desk-text'}
              aria-label={t('roster.textLinkFor', { name: entry.fullName })}
              aria-haspopup="dialog"
              aria-disabled={asking || undefined}
              aria-busy={asking || undefined}
              onClick={onText}
            >
              {asking && <span className="pending-spinner desk-turning" aria-hidden="true" />}
              {t('roster.textLink')}
            </button>
          )}
          {entry.textsStopped && (
            <span className="rs-note is-stopped">
              <Glyph name="slash" size={15} weight={2.2} />
              {t('roster.textsStopped')}
            </span>
          )}
          <button
            id={`rs-copy-${entry.id}`}
            type="button"
            className={busy ? 'desk-text is-busy' : 'desk-text'}
            aria-label={t('roster.copyLinkFor', { name: entry.fullName })}
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            onClick={onCopy}
          >
            {busy && <span className="pending-spinner desk-turning" aria-hidden="true" />}
            {t('roster.copyLink')}
          </button>
          {unmarked(entry.link) && (
            <button
              type="button"
              className="desk-text"
              aria-label={t('roster.markSentFor', { name: entry.fullName })}
              onClick={onMark}
            >
              {t('roster.markSent')}
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** A link the browser would not copy, shown to copy by hand; the field is named for whose link it is. */
function HeldLink({ entry, url }: { entry: StaffEntry; url: string }) {
  const { t } = useTranslation();
  const id = `rs-held-${entry.id}`;

  return (
    <div className="rs-held">
      <p className="rs-held-says">
        <Glyph name="alert" size={16} weight={2.2} />
        {t('roster.linkRefused')}
      </p>
      <label htmlFor={id} className="rs-held-label">
        {t('roster.linkFor', { name: entry.fullName })}
      </label>
      <input
        id={id}
        className="rs-held-field"
        type="text"
        readOnly
        value={url}
        onFocus={(focused) => focused.currentTarget.select()}
      />
    </div>
  );
}

function PanelTop({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="mn-panel-top">
      <div className="mn-panel-names">
        <h2 id="sn-panel-title" tabIndex={-1}>
          {title}
        </h2>
      </div>
      <button
        type="button"
        className="ev-round mn-close"
        aria-label={t('roster.close')}
        onClick={onClose}
      >
        <Glyph name="clear" size={16} weight={2.4} />
      </button>
    </div>
  );
}

function StationWords({ entry }: { entry: StaffEntry }) {
  const { t } = useTranslation();
  if (entry.station == null && entry.stationRemoved != null)
    return <Gone section={entry.stationRemoved} />;
  if (entry.station == null) return <>{t('roster.noStation')}</>;

  return (
    <>
      {entry.station.name}
      {entry.leads && (
        <>
          {' '}
          <span className="sn-lead">{t('stations.lead')}</span>
        </>
      )}
    </>
  );
}

function Gone({ section }: { section: string }) {
  const { t } = useTranslation();

  return (
    <span className="rs-gone">
      <span className="rs-gone-now">{t('stations.noStation')}</span>
      <GoneWhy section={section} />
    </span>
  );
}

function GoneWhy({ section, id }: { section: string; id?: string }) {
  const { t } = useTranslation();

  return (
    <span className="rs-gone-why" id={id}>
      <Glyph name="alert" size={14} weight={2.4} />
      {t('stations.removedTitle', { name: section })}
    </span>
  );
}

function Details({
  entry,
  plan,
  times,
  manage,
  finished,
  failed,
  onStation,
  onClose,
  onEdit,
  onRemove,
  onReplace,
  brief,
}: {
  entry: StaffEntry;
  plan: StaffPlan;
  times: StaffTimes;
  manage: boolean;
  finished: boolean;
  failed: string | null;
  onStation: (station: string) => void;
  onClose: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onReplace: (() => void) | null;
  brief: ReactNode;
}) {
  const { t } = useTranslation();
  const next = entry.contactsErased
    ? null
    : finished
      ? t('roster.nextErasing')
      : entry.link === 'copied'
        ? t('roster.nextCopied')
        : entry.link === 'shared'
          ? t('roster.nextShared')
          : null;
  const trail = trailLine(entry, times, t);

  return (
    <>
      <div className="mn-panel-top">
        <div className="mn-panel-names">
          <p className="mn-eyebrow">{t('roster.roster')}</p>
          <h2 id="sn-panel-title" tabIndex={-1}>
            {entry.fullName}
          </h2>
        </div>
        <button
          type="button"
          className="ev-round mn-close"
          aria-label={t('roster.close')}
          onClick={onClose}
        >
          <Glyph name="clear" size={16} weight={2.4} />
        </button>
      </div>
      <div className="mn-panel-body">
        {failed != null && <Failed words={failed} />}
        <dl className="rs-facts">
          <div>
            <dt>{t('roster.shift')}</dt>
            <dd>
              <ShiftList entry={entry} times={times} />
            </dd>
          </div>
          <div>
            <dt>{t('roster.station')}</dt>
            <dd>
              {manage ? (
                <StationSelect
                  id="rs-station"
                  label={t('stations.stationChange', { name: entry.fullName })}
                  value={entry.station?.id ?? ''}
                  shown={
                    entry.station != null
                      ? entry.station.name
                      : entry.stationRemoved != null
                        ? t('stations.noStation')
                        : t('roster.noStation')
                  }
                  {...(entry.station == null &&
                    entry.stationRemoved != null && { describedBy: 'rs-gone' })}
                  dense
                  onChange={onStation}
                  options={[{ value: '', label: t('roster.noStation') }]}
                  groups={stationGroups(plan.stations, t)}
                />
              ) : (
                <StationWords entry={entry} />
              )}
              {manage && entry.station == null && entry.stationRemoved != null && (
                <GoneWhy section={entry.stationRemoved} id="rs-gone" />
              )}
            </dd>
          </div>
          <div>
            <dt>{t('briefing.card')}</dt>
            <dd>{brief}</dd>
          </div>
          {entry.mobile != null && (
            <div>
              <dt>{t('roster.mobile')}</dt>
              <dd>{formatPhone(entry.mobile)}</dd>
            </div>
          )}
          {entry.email != null && (
            <div>
              <dt>{t('roster.email')}</dt>
              <dd>{entry.email}</dd>
            </div>
          )}
          <div>
            <dt>{t('roster.link')}</dt>
            <dd className="rs-link-fact">
              <LinkWord link={entry.link} />
              {trail != null && <span className="rs-trail">{trail}</span>}
              {onReplace != null && entry.mobile != null && entry.link !== 'none' && (
                <button
                  id="rs-replace-open"
                  type="button"
                  className="gs-pill is-secondary"
                  onClick={onReplace}
                >
                  {t('roster.replaceOpen')}
                </button>
              )}
            </dd>
          </div>
        </dl>
        {next != null && <p className="rs-next">{next}</p>}
      </div>
      {manage && (
        <div className="mn-panel-foot">
          <div className="mn-panel-acts">
            {!finished && (
              <button
                id="rs-remove"
                type="button"
                className="desk-text rs-danger"
                onClick={onRemove}
              >
                {t('roster.remove')}
              </button>
            )}
            <button type="button" className="gs-pill is-secondary" onClick={onEdit}>
              {t('roster.edit')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function RemoveAsk({
  entry,
  told,
  times,
  busy,
  failed,
  onKeep,
  onRemove,
}: {
  entry: StaffEntry;
  /** The added line once a push will tell them (sc-4333). */
  told: string | null;
  times: StaffTimes;
  busy: boolean;
  failed: string | null;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="mn-panel-top">
        <div className="mn-panel-names">
          <h2 id="sn-panel-title" tabIndex={-1}>
            {t('roster.removeAsk', { name: entry.fullName })}
          </h2>
        </div>
      </div>
      <div className="mn-panel-body">
        {failed != null && <Failed words={failed} />}
        <ShiftList entry={entry} times={times} ask />
        <p className="mn-quiet">{t('roster.stopsWorking')}</p>
        {told != null && <p className="mn-quiet">{told}</p>}
      </div>
      <div className="mn-panel-foot">
        <div className="mn-panel-acts">
          <button type="button" className="desk-text" onClick={onKeep}>
            {t('roster.keep')}
          </button>
          <button
            type="button"
            className="gs-pill is-primary rs-remove-go"
            aria-busy={busy || undefined}
            onClick={() => !busy && onRemove()}
          >
            {t('roster.remove')}
          </button>
        </div>
      </div>
    </>
  );
}

function Failed({ words }: { words: string }) {
  return (
    <p id="rs-failed" className="mn-failed" role="alert" tabIndex={-1}>
      <Glyph name="alert" size={17} weight={2.2} />
      {words}
    </p>
  );
}

function PersonForm({
  title,
  draft,
  plan,
  times,
  problems,
  contact,
  warning,
  failed,
  busy,
  editing,
  onChange,
  onSubmit,
  onAnyway,
  onCancelWarning,
  onCancel,
}: {
  title: string;
  draft: Draft;
  plan: StaffPlan;
  times: StaffTimes;
  problems: Problems;
  contact: boolean;
  warning: string | null;
  failed: string | null;
  busy: boolean;
  editing: boolean;
  onChange: (next: Partial<Draft>) => void;
  onSubmit: () => void;
  onAnyway: () => void;
  onCancelWarning: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );
  const openShifts = plan.shifts
    .filter((one) => one.job === draft.job && one.people.length < one.needed)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((one) => ({ id: one.id, words: rangeWords(one.startsAt, one.endsAt, times, t) }));
  const told = (id: string, error: string | undefined, help?: boolean) =>
    [error == null ? null : `${id}-error`, help === true ? `${id}-help` : null]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <>
      <PanelTop title={title} onClose={onCancel} />
      <div className="mn-panel-body">
        {failed != null && <Failed words={failed} />}
        {!editing && <p className="desk-line is-ink">{t('staffAge.guidance')}</p>}
        <div className="desk-field">
          <label htmlFor={FIELD_IDS.name} className="desk-label">
            {t('roster.name')}
          </label>
          <div className={problems.name == null ? 'desk-box' : 'desk-box is-wrong'}>
            <input
              id={FIELD_IDS.name}
              type="text"
              value={draft.name}
              autoComplete="off"
              aria-invalid={problems.name != null}
              aria-describedby={told(FIELD_IDS.name, problems.name, true)}
              onChange={(change) => onChange({ name: change.target.value })}
            />
          </div>
          {problems.name != null && (
            <FieldWrong id={`${FIELD_IDS.name}-error`}>{problems.name}</FieldWrong>
          )}
          <p id={`${FIELD_IDS.name}-help`} className="desk-help">
            {t('roster.nameHelp', { max: STAFF_NAME_MAXIMUM })}
          </p>
        </div>
        {contact && (
          <div className="desk-field">
            <label htmlFor={FIELD_IDS.number} className="desk-label gs-label">
              {t('roster.mobile')}
              <span className="gs-optional">{t('roster.optional')}</span>
            </label>
            <div className="gs-phone">
              <div className="desk-box gs-country">
                <span aria-hidden="true">{`${draft.country} ${callingCode(draft.country) ?? ''}`}</span>
                <Glyph name="chevdown" size={15} weight={2.4} />
                <select
                  aria-label={t('roster.country')}
                  value={draft.country}
                  onChange={(change) => onChange({ country: change.target.value })}
                >
                  {countries.map(({ code, name }) => (
                    <option key={code} value={code}>
                      {codeChoice(code, name)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={problems.number == null ? 'desk-box' : 'desk-box is-wrong'}>
                <input
                  id={FIELD_IDS.number}
                  type="tel"
                  value={draft.number}
                  autoComplete="off"
                  aria-invalid={problems.number != null}
                  aria-describedby={told(FIELD_IDS.number, problems.number, true)}
                  onChange={(change) => onChange({ number: change.target.value })}
                />
              </div>
            </div>
            {problems.number != null && (
              <FieldWrong id={`${FIELD_IDS.number}-error`}>{problems.number}</FieldWrong>
            )}
            {warning != null && (
              <div
                id="rs-warning"
                className="rs-warning"
                tabIndex={-1}
                role="group"
                aria-labelledby="rs-warning-words"
              >
                <p id="rs-warning-words">
                  <Glyph name="warn" size={17} weight={2.2} />
                  {t('roster.uses', { name: warning })}
                </p>
                <div className="rs-warning-acts">
                  <button type="button" className="desk-text" onClick={onCancelWarning}>
                    {t('roster.cancel')}
                  </button>
                  <button
                    type="button"
                    className="gs-pill is-primary"
                    aria-busy={busy || undefined}
                    onClick={() => !busy && onAnyway()}
                  >
                    {editing ? t('roster.saveAnyway') : t('roster.addAnyway')}
                  </button>
                </div>
              </div>
            )}
            <p id={`${FIELD_IDS.number}-help`} className="desk-help">
              {t('roster.mobileHelp')}
            </p>
          </div>
        )}
        {contact && (
          <div className="desk-field">
            <label htmlFor={FIELD_IDS.email} className="desk-label gs-label">
              {t('roster.email')}
              <span className="gs-optional">{t('roster.optional')}</span>
            </label>
            <div className={problems.email == null ? 'desk-box' : 'desk-box is-wrong'}>
              <input
                id={FIELD_IDS.email}
                type="email"
                value={draft.email}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={problems.email != null}
                aria-describedby={told(FIELD_IDS.email, problems.email)}
                onChange={(change) => onChange({ email: change.target.value })}
              />
            </div>
            {problems.email != null && (
              <FieldWrong id={`${FIELD_IDS.email}-error`}>{problems.email}</FieldWrong>
            )}
          </div>
        )}
        <div className="desk-field">
          <label htmlFor={FIELD_IDS.job} className="desk-label">
            {t('roster.job')}
          </label>
          <div
            className={
              problems.job == null
                ? 'desk-box gs-select sn-select'
                : 'desk-box gs-select sn-select is-wrong'
            }
          >
            <span aria-hidden="true">
              {plan.jobs.find((one) => one.id === draft.job)?.name ?? t('roster.noJobOption')}
            </span>
            <Glyph name="chevdown" size={15} weight={2.4} />
            <select
              id={FIELD_IDS.job}
              value={draft.job}
              aria-invalid={problems.job != null || undefined}
              aria-describedby={
                problems.job == null ? undefined : `${FIELD_IDS.job}-error ${FIELD_IDS.job}-help`
              }
              onChange={(change) => onChange({ job: change.target.value, shift: '' })}
            >
              <option value="">{t('roster.noJobOption')}</option>
              {plan.jobs.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          </div>
          {problems.job != null && (
            <>
              <FieldWrong id={`${FIELD_IDS.job}-error`}>{problems.job}</FieldWrong>
              <p id={`${FIELD_IDS.job}-help`} className="desk-help">
                {t('roster.onShiftsHint')}
              </p>
            </>
          )}
        </div>
        {!editing && draft.job !== '' && (
          <div className="desk-field">
            <label htmlFor="rs-f-shift" className="desk-label">
              {t('roster.shift')}
            </label>
            <div className="desk-box gs-select sn-select">
              <span aria-hidden="true">
                {openShifts.find((one) => one.id === draft.shift)?.words ??
                  t('roster.noShiftOption')}
              </span>
              <Glyph name="chevdown" size={15} weight={2.4} />
              <select
                id="rs-f-shift"
                value={draft.shift}
                onChange={(change) => onChange({ shift: change.target.value })}
              >
                <option value="">{t('roster.noShiftOption')}</option>
                {openShifts.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.words}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
      <div className="mn-panel-foot">
        <div className="mn-panel-acts">
          <button type="button" className="desk-text" onClick={onCancel}>
            {t('roster.cancel')}
          </button>
          <button
            type="button"
            className="gs-pill is-primary"
            aria-busy={busy || undefined}
            onClick={() => !busy && onSubmit()}
          >
            {editing ? t('roster.saveChanges') : t('roster.addCta')}
          </button>
        </div>
      </div>
    </>
  );
}
