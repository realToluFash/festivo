import { ApiError, type FinalNumbers, type KitchenCopy } from '@soirely/api-client';
import { formatEventClock } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The last press of Give final numbers…. `checking` and `unknown` outlive the question: Kitchen sheet carries them on, and nothing is given until a check says which. `nothing` is final, as the check closes the press's key. */
export type Attempt = 'none' | 'making' | 'failed' | 'checking' | 'unknown' | 'nothing' | 'given';

/** Where Kitchen sheet was opened from, and so where its Back goes. */
export type KitchenWayIn = 'overview' | 'menu';

export interface Kitchen {
  load: 'loading' | 'failed' | 'ready';
  final: FinalNumbers | null;
  download: 'idle' | 'busy' | 'failed';
  copyDownload: { id: string; stage: 'busy' | 'failed' } | null;
  asking: boolean;
  attempt: Attempt;
  /** The copy another session gave meanwhile, beside a press that saved nothing. */
  other: KitchenCopy | null;
}

export type KitchenAction =
  | { type: 'enter' }
  | { type: 'reload' }
  | { type: 'loaded'; final: FinalNumbers; unresolved: boolean }
  | { type: 'loadFailed' }
  | { type: 'download'; stage: Kitchen['download'] }
  | { type: 'downloadCopy'; copy: Kitchen['copyDownload'] }
  | { type: 'ask' }
  | { type: 'keep' }
  | { type: 'press' }
  | { type: 'recorded' }
  | { type: 'notMade' }
  | { type: 'lost' }
  | { type: 'check' }
  | { type: 'checkFailed' }
  | { type: 'found'; final: FinalNumbers }
  | { type: 'notSaved'; final: FinalNumbers | null; after: string | null };

export const KITCHEN_START: Kitchen = {
  load: 'loading',
  final: null,
  download: 'idle',
  copyDownload: null,
  asking: false,
  attempt: 'none',
  other: null,
};

export function isUnresolved({ attempt }: Pick<Kitchen, 'attempt'>): boolean {
  return attempt === 'checking' || attempt === 'unknown';
}

/** Give final numbers… waits for the page to load, and for a press to be resolved. */
export function canGive(s: Kitchen): boolean {
  return s.load === 'ready' && s.attempt !== 'making' && !isUnresolved(s);
}

export function reduceKitchen(s: Kitchen, action: KitchenAction): Kitchen {
  switch (action.type) {
    case 'enter':
      return s.attempt === 'making'
        ? s
        : { ...KITCHEN_START, attempt: isUnresolved(s) ? s.attempt : 'none' };
    case 'reload':
      return { ...s, load: 'loading' };
    case 'loaded':
      return {
        ...s,
        load: 'ready',
        final: action.final,
        attempt: action.unresolved && s.attempt === 'none' ? 'checking' : s.attempt,
      };
    case 'loadFailed':
      return { ...s, load: 'failed' };
    case 'download':
      return { ...s, download: action.stage };
    case 'downloadCopy':
      return { ...s, copyDownload: action.copy };
    case 'ask':
      return canGive(s) ? { ...s, asking: true, attempt: 'none', other: null } : s;
    case 'keep':
      if (s.attempt === 'making') return s;
      return {
        ...s,
        asking: false,
        attempt: isUnresolved(s) ? s.attempt : 'none',
        other: null,
      };
    case 'press':
      return s.asking && canGive(s) ? { ...s, attempt: 'making', other: null } : s;
    case 'recorded':
      return s.attempt === 'making' ? { ...s, asking: false, attempt: 'given' } : s;
    case 'notMade':
      return s.attempt === 'making' ? { ...s, attempt: 'failed' } : s;
    case 'lost':
      return s.attempt === 'making' ? { ...s, attempt: 'checking' } : s;
    case 'check':
      return s.attempt === 'unknown' ? { ...s, attempt: 'checking' } : s;
    case 'checkFailed':
      return s.attempt === 'checking' ? { ...s, attempt: 'unknown' } : s;
    case 'found':
      return {
        ...s,
        load: 'ready',
        final: action.final,
        asking: false,
        attempt: 'given',
        other: null,
      };
    case 'notSaved': {
      const [latest] = action.final?.copies ?? [];

      return {
        ...s,
        ...(action.final == null ? {} : { load: 'ready' as const, final: action.final }),
        attempt: 'nothing',
        other: latest != null && latest.id !== action.after ? latest : null,
      };
    }
  }
}

/** The question's verb: a retry after a confirmed failure, a check after a failed one, and none while the app checks. */
export function verbOf({
  attempt,
}: Pick<Kitchen, 'attempt'>): 'download' | 'tryAgain' | 'checkAgain' | null {
  switch (attempt) {
    case 'checking':
      return null;
    case 'unknown':
      return 'checkAgain';
    case 'failed':
    case 'nothing':
      return 'tryAgain';
    default:
      return 'download';
  }
}

/** What a press that did not answer with its PDF came to. Only the API's own refusal, sent before it records anything, says nothing was saved: a proxy's 502, 503 or 504, a crash and no answer at all can each hide a saved copy. */
export function pressOutcome(error: unknown): 'notMade' | 'closed' | 'lost' {
  if (!(error instanceof ApiError)) return 'lost';
  if (error.status === 409) return 'closed';
  if (error.is('service_unavailable')) return 'notMade';

  return error.status < 500 && error.status !== 408 ? 'notMade' : 'lost';
}

export function dueDay(due: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${due}T12:00:00Z`));
}

function copyMoment(copy: KitchenCopy, timeZone: string, locale: string) {
  return {
    date: new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone,
    }).format(new Date(copy.recordedAt)),
    time: formatEventClock(copy.recordedAt, timeZone, locale),
    name: copy.by,
  };
}

export function copyLine(
  t: TFunction,
  copy: KitchenCopy,
  timeZone: string,
  locale: string,
): string {
  return t('kitchenSheet.copy', copyMoment(copy, timeZone, locale));
}

/** What the last press came to, in the question while it is open and on the page after. */
export function attemptWords(
  t: TFunction,
  s: Pick<Kitchen, 'attempt' | 'other'>,
  timeZone: string,
  locale: string,
): string | null {
  switch (s.attempt) {
    case 'given':
      return t('kitchenSheet.givenKitchen');
    case 'failed':
      return t('kitchenSheet.giveFailed');
    case 'checking':
      return t('kitchenSheet.checking');
    case 'unknown':
      return t('kitchenSheet.checkFailed');
    case 'nothing':
      return s.other == null
        ? t('kitchenSheet.notSaved')
        : t('kitchenSheet.notSavedOther', copyMoment(s.other, timeZone, locale));
    default:
      return null;
  }
}
