import { ApiError, type GuestMessageCheck, type OrganisationEvent } from '@soirely/api-client';
import type { AskConfirm } from '../components/AskLayer.tsx';
import {
  type EventPhase,
  type InvitationRefusedGuest,
  onlyEmailHelps,
  type MakeLiveRow,
  type Translate,
  makeLiveRow,
  needsHost,
  rereadOf,
} from '@soirely/domain';

/** The word each phase shows, never the stored state and never its colour alone (WCAG 2.2 §1.4.1). */
export const PHASE_WORD = {
  draft: 'eventsScreen.draft',
  live: 'eventsScreen.live',
  happening_now: 'eventsScreen.happeningNow',
  paused: 'eventsScreen.paused',
  finished: 'eventsScreen.finished',
} as const satisfies Record<EventPhase, string>;

export type DraftLine = MakeLiveRow['line'] | 'endPassedReader';

export interface DraftRow {
  line: DraftLine;
  offersMakeLive: boolean;
}

/** Someone who cannot change the dates is told who can, not to change them (sc-111057). */
export const DRAFT_LINE = {
  guestsBlocked: 'eventLive.guestsBlocked',
  endPassed: 'eventLive.endPassed',
  endPassedReader: 'eventLive.endPassedReader',
} as const satisfies Record<DraftLine, string>;

/** The row `/event-states.json` gives the event (sc-3584); Make live only to someone who manages it. `now` is the corrected clock's. */
export function draftRowOf(
  event: Pick<OrganisationEvent, 'status' | 'startsAt' | 'endsAt'>,
  now: Date,
  manages: boolean,
): DraftRow | null {
  const row = makeLiveRow(event, now, true);

  if (row == null) return null;

  return {
    line: row.line === 'endPassed' && !manages ? 'endPassedReader' : row.line,
    offersMakeLive: manages && row.makeLive,
  };
}

/** The read as the sheet opened already differs from the page, so the sheet says what it found instead of saving (sc-22143). Once this sheet's own save has gone through the page has its host, and a retry only goes live. */
export function changedSinceOpening(
  shown: Pick<OrganisationEvent, 'status' | 'hosts'>,
  opened: Pick<OrganisationEvent, 'status' | 'hosts'>,
): boolean {
  return needsHost(shown) && rereadOf(opened) !== 'noHost';
}

export type MakeLiveRefusal = { kind: 'concluded' } | { kind: 'failed' };

/** Going live refused once any host is saved; somebody else's change is the shared step's `stale` (sc-22143). `concluded` reads the event again. */
export function refusalOf(error: unknown): MakeLiveRefusal {
  if (!(error instanceof ApiError)) return { kind: 'failed' };
  if (error.is('event_concluded')) return { kind: 'concluded' };
  return { kind: 'failed' };
}

/** Make live's alert in words: the question, a refusal in its place, or what the demo offers after it (sc-3971). */
export interface LiveAlert {
  /** Which alert it is; a new one takes focus on its title. */
  turn: string;
  title: string;
  line: string;
  alert: boolean;
  failed: string | null;
  host: { label: string; help: string; error: string | null } | null;
  /** Who hosts it now, one per line, when somebody else gave it a host meanwhile. */
  hostsNow: { line: string; names: readonly string[] } | null;
  reason: string | null;
  later: string | null;
  failedLast: string | null;
  keep: { label: string; off: boolean };
  confirm: AskConfirm | null;
}

/** `askHost` while the draft had no host when it opened; `notice` is what a reread found (sc-22143). */
export interface LiveQuestion {
  kind: 'confirm';
  askHost: boolean;
  typed: string;
  error: string | null;
  notice: 'stillNoHost' | 'nowHosted' | null;
  pending: boolean;
  failed: boolean;
}

/** A refusal, or somebody else's change, said in the question's place with Close. */
export interface LiveTold {
  kind: 'told';
  title: string;
  line: string;
  changeDates: boolean;
}

/** Once the event is live, the alert turned into the offer to send the invitations (sc-3971): `count` is every guest Not yet invited, `reached` those a channel reaches; `key` is the send's, kept for a retry. */
export interface LiveOffer {
  kind: 'offer';
  check: GuestMessageCheck;
  count: number;
  reached: number;
  key: string;
  sending: boolean;
  failed: boolean;
  /** Also send Reminders to answer by SMS (sc-163997). */
  ticked: boolean;
  /** Also send Reminders to answer by WhatsApp (sc-181859). */
  whatsAppTicked: boolean;
}

/** The offer's place taken by why nothing can be sent. */
export interface LiveStopped {
  kind: 'stopped';
  why: 'nobody' | 'forbidden' | 'notAvailable';
  count: number;
  guests?: InvitationRefusedGuest[];
}

export type LiveAsking = LiveQuestion | LiveTold | LiveOffer | LiveStopped;

/** What a refusal says in the question's place; a plain failure is null, said under the question. */
export function toldOf(refusal: MakeLiveRefusal, t: Translate): LiveTold | null {
  switch (refusal.kind) {
    case 'concluded':
      return {
        kind: 'told',
        title: t('eventLive.notMadeLive'),
        line: t('eventLive.endPassed'),
        changeDates: true,
      };
    case 'failed':
      return null;
  }
}

const PLAIN = { reason: null, later: null, failedLast: null } as const;

/** The demo's alert for where Make live is: `makeLive` and its host states, or `makeLiveEndPassed`, `makeLivePlanLimit` and `makeLiveChanged`. */
export function liveAlertOf(
  asking: LiveAsking | null,
  event: Pick<OrganisationEvent, 'name' | 'hosts'>,
  t: Translate,
  changesDates: boolean,
): LiveAlert | null {
  if (asking == null) return null;
  if (asking.kind === 'offer')
    return {
      ...PLAIN,
      turn: 'offer',
      title: t('eventLive.offerTitle', { count: asking.count }),
      line: t('eventLive.isLive', { name: event.name }),
      alert: false,
      failed: null,
      host: null,
      hostsNow: null,
      later: t('eventLive.later', { count: asking.count }),
      failedLast: asking.failed ? t('eventLive.notSent') : null,
      keep: { label: t('eventLive.notYet'), off: asking.sending },
      confirm: {
        label: t('eventLive.sendThem', { count: asking.count }),
        busy: asking.sending ? t('eventLive.sending') : undefined,
        busyWords: t('eventLive.sending'),
      },
    };
  if (asking.kind === 'stopped')
    return {
      ...PLAIN,
      turn: 'stopped',
      title: t('eventLive.cannotTitle', { count: asking.count }),
      line: t('eventLive.isLive', { name: event.name }),
      alert: false,
      failed: null,
      host: null,
      hostsNow: null,
      reason:
        asking.why === 'forbidden'
          ? t('eventLive.forbidden')
          : asking.why === 'notAvailable'
            ? t('eventMessages.failDeleted')
            : t(
                onlyEmailHelps(asking.guests ?? [])
                  ? 'eventMessages.inviteEmailOnly'
                  : 'eventLive.nobody',
                { count: asking.count },
              ),
      later: asking.why === 'nobody' ? t('eventLive.later', { count: asking.count }) : null,
      keep: { label: t('eventLive.close'), off: false },
      confirm: null,
    };
  if (asking.kind === 'told')
    return {
      ...PLAIN,
      turn: 'told',
      title: asking.title,
      line: asking.line,
      alert: true,
      failed: null,
      host: null,
      hostsNow: null,
      keep: { label: t('eventLive.close'), off: false },
      confirm: asking.changeDates && changesDates ? { label: t('eventLive.changeDates') } : null,
    };

  const hostLabel = t('eventHosts.label', { position: 1 });

  return {
    ...PLAIN,
    turn: 'question',
    title: t('eventLive.confirmTitle', { name: event.name }),
    line: t('eventLive.confirmLine'),
    alert: false,
    failed: asking.failed
      ? t('eventLive.failed')
      : asking.notice === 'stillNoHost'
        ? t('eventEdit.changedElsewhere')
        : asking.notice === 'nowHosted'
          ? t('eventLive.notSavedChanged')
          : null,
    host: asking.askHost
      ? { label: hostLabel, help: t('eventLive.hostExplainer'), error: asking.error }
      : null,
    hostsNow:
      asking.notice === 'nowHosted' ? { line: t('eventLive.hostsNow'), names: event.hosts } : null,
    keep: { label: t('eventLive.notYet'), off: asking.pending },
    confirm: {
      label: t('eventLive.makeLive'),
      busy: asking.pending ? t('eventLive.making') : undefined,
      busyWords: t('eventLive.making'),
    },
  };
}

export type EndRefusal = { kind: 'changed' } | { kind: 'concluded' } | { kind: 'failed' };

/** End now's refusals (sc-3585): `changed` and `concluded` read the event again. */
export function endRefusalOf(error: unknown): EndRefusal {
  if (error instanceof ApiError && error.is('event_state_invalid')) return { kind: 'changed' };
  if (error instanceof ApiError && error.is('event_concluded')) return { kind: 'concluded' };

  return { kind: 'failed' };
}

export type PauseRefusal = { kind: 'changed' } | { kind: 'failed' };

/** Pause's and Resume's refusals (sc-3586): only `changed`, which reads the event again; past the end the phase is Finished, so neither meets `event_concluded`. */
export function pauseRefusalOf(error: unknown): PauseRefusal {
  if (error instanceof ApiError && error.is('event_state_invalid')) return { kind: 'changed' };

  return { kind: 'failed' };
}
