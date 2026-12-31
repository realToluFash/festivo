import type {
  GuestDataHold,
  GuestDataPeriod,
  GuestDataRetentionPage,
  RunEvent,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';

export const REASON_MOST = 500;

/** A day in the reader's own zone, as the page writes when an event ended. */
export type DayWords = (at: string, year?: boolean) => string;

/** Never on Enterprise (sc-150569): its guests go at the fixed 365 days, read only, and nothing is held back. One that left Enterprise with it Off reads `free` with no period. */
export function isFixed(page: Pick<GuestDataRetentionPage, 'plan' | 'periodDays'>): boolean {
  return page.plan === 'free' && page.periodDays != null;
}

/** What the fixed run takes from an event, in the words its row in the notice uses (sc-206777). */
export function dueWords(
  t: TFunction,
  event: Pick<RunEvent, 'guests' | 'staffing' | 'service' | 'door'>,
): string {
  const staff = event.staffing || event.service || event.door;
  if (event.guests && staff) return t('guestData.dueBoth');

  return staff ? t('guestData.dueStaff') : t('guestData.dueGuests');
}

/** That who recorded its arrivals goes, on the event's own row, since no other event's need be due (sc-210692). */
export function doorWords(t: TFunction, event: Pick<RunEvent, 'door'>): string[] {
  return event.door ? [t('guestData.doorGone')] : [];
}

/** How to keep the names in an event's service report, on its own row, or that it has no report (sc-207713). */
export function reportWords(
  t: TFunction,
  event: Pick<RunEvent, 'service' | 'serviceReport'>,
): string[] {
  if (!event.service) return [];

  return [t(event.serviceReport ? 'guestData.serviceReport' : 'guestData.noServiceReport')];
}

export function periodWords(t: TFunction, period: GuestDataPeriod | null): string {
  return period == null ? t('guestData.off') : t('guestData.days', { count: period });
}

export function reasonFault(reason: string): 'blank' | 'long' | null {
  const trimmed = reason.trim();

  if (trimmed === '') return 'blank';

  return [...trimmed].length > REASON_MOST ? 'long' : null;
}

/** Read from the page the release returned: an event held from the next run's list is still in that run, so it goes in it; otherwise the next notice names it and the run a week later erases it. */
export function releasedWords(
  t: TFunction,
  page: GuestDataRetentionPage,
  hold: Pick<GuestDataHold, 'eventId' | 'name'>,
): string {
  const event = hold.name;

  if (page.nextRun == null) return t('guestData.releasedOff', { event });
  if (page.nextRun.events.some((one) => one.id === hold.eventId))
    return t('guestData.releasedInRun', { event, run: page.nextRun.written });

  return t('guestData.released', {
    event,
    notice: page.nextRun.written,
    run: page.nextRun.following,
  });
}

export type PageRefusal = 'owner_required' | 'plan_required' | 'not_held';

export type HoldRefusal = 'plan_required' | 'not_in_next_run';

export interface RefusalWords {
  title: string;
  line: string;
}

/** Turn off and Release have no dialog, and the redrawn page may no longer show the control, so their refusal is said on the card. */
export function pageRefusalWords(t: TFunction, refusal: PageRefusal, event: string): RefusalWords {
  if (refusal === 'not_held')
    return { title: t('guestData.releaseGone'), line: t('guestData.releaseGoneLine', { event }) };

  return {
    title: refusal === 'owner_required' ? t('guestData.refusedOwner') : t('guestData.refusedPlan'),
    line: t('guestData.nothingChanged'),
  };
}

export function holdRefusalWords(t: TFunction, refusal: HoldRefusal, event: string): RefusalWords {
  return refusal === 'plan_required'
    ? { title: t('guestData.refusedPlan'), line: t('guestData.nothingHeld') }
    : { title: t('guestData.holdGone'), line: t('guestData.holdGoneLine', { event }) };
}

export interface Question {
  line: string;
  events: readonly RunEvent[];
  emailed: string;
  replaces: string | null;
  verb: string;
}

/** The question's sentence, true as of the run: an event can cross the period in the notice's week (pm, 8 Nov). A first run with no events sends no notice. */
export function questionOf(
  t: TFunction,
  page: GuestDataRetentionPage,
  picked: GuestDataPeriod,
): Question | null {
  if (page.firstRun == null) return null;
  const events = page.firstRun.events[picked];

  return {
    line: t('guestData.firstRun', {
      count: events.length,
      period: periodWords(t, picked),
      when: page.firstRun.written,
    }),
    events,
    emailed: events.length === 0 ? t('guestData.emailedLater') : t('guestData.emailedNow'),
    replaces: page.nextRun == null ? null : t('guestData.replaces', { when: page.nextRun.written }),
    verb: page.periodDays == null ? t('guestData.turnOn') : t('guestData.change'),
  };
}

export interface CardWords {
  says: string;
  line: string;
  step: 'choose' | 'contact' | null;
}

export function cardOf(
  t: TFunction,
  page: GuestDataRetentionPage,
  organisation: string,
  day: DayWords,
  said: string | null,
): CardWords {
  if (page.plan === 'left')
    return {
      says: t('guestData.offSays'),
      line: t('guestData.leftLine', {
        day: page.leftEnterpriseAt == null ? '' : day(page.leftEnterpriseAt),
        organisation,
      }),
      step: null,
    };
  if (isFixed(page))
    return {
      says: t('guestData.fixedSays', { period: periodWords(t, page.periodDays) }),
      line: said ?? t('guestData.emailedLater'),
      step: null,
    };
  if (page.plan === 'free')
    return { says: t('guestData.lockedSays'), line: t('guestData.lockedLine'), step: 'contact' };
  if (page.periodDays == null)
    return {
      says: t('guestData.offSays'),
      line: said ?? (page.ownerChanges ? t('guestData.offOwnerLine') : t('guestData.offAdminLine')),
      step: page.ownerChanges ? 'choose' : null,
    };

  return {
    says: t('guestData.onSays', { period: periodWords(t, page.periodDays) }),
    line: said ?? t('guestData.runCount', { count: page.nextRun?.events.length ?? 0 }),
    step: null,
  };
}

/** Data and control's row: the period and the next run's count, or what is kept off Enterprise. */
export function guestDataRow(
  t: TFunction,
  page: GuestDataRetentionPage,
): { line: string; locked: boolean } {
  if (page.plan === 'free' && !isFixed(page))
    return { line: t('guestData.rowLocked'), locked: true };
  if (page.plan === 'left') {
    const period = periodWords(t, page.periodDays);

    return {
      line:
        page.held.length === 0
          ? t('guestData.rowLeftNoHolds', { period })
          : t('guestData.rowLeft', { count: page.held.length, period }),
      locked: true,
    };
  }
  if (page.periodDays == null) return { line: t('guestData.rowOff'), locked: false };
  const period = periodWords(t, page.periodDays);

  return {
    line:
      page.nextRun == null
        ? t('guestData.rowOnNoRun', { period })
        : t('guestData.rowOn', {
            count: page.nextRun.events.length,
            period,
            when: page.nextRun.written,
          }),
    locked: false,
  };
}
