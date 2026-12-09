import type { GuestDataPeriod, GuestDataRetentionPage, RunEvent } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export const REASON_MOST = 500;

/** A day in the reader's own zone, as the page writes when an event ended. */
export type DayWords = (at: string) => string;

export function periodWords(t: TFunction, period: GuestDataPeriod | null): string {
  return period == null ? t('guestData.off') : t('guestData.days', { count: period });
}

export function reasonFault(reason: string): 'blank' | 'long' | null {
  const trimmed = reason.trim();

  if (trimmed === '') return 'blank';

  return [...trimmed].length > REASON_MOST ? 'long' : null;
}

/** A release does not move the next run: the event is named in that run's notice and erased in the run it announces, a week later. */
export function releasedWords(t: TFunction, page: GuestDataRetentionPage, event: string): string {
  return page.nextRun == null
    ? t('guestData.releasedOff', { event })
    : t('guestData.released', {
        event,
        notice: page.nextRun.written,
        run: page.nextRun.following,
      });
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
  if (page.plan === 'free') return { line: t('guestData.rowLocked'), locked: true };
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
