import { ApiError } from '@soirely/api-client';

export type ShareAct = 'share' | 'stop';

export type ShareSaid = 'shared' | 'stopped' | 'notShared' | 'refused';

/** Where the app stands with sharing an event's tables (sc-209020). Whether they are shared is the plan's to say, never this. */
export interface ShareStanding {
  asking: ShareAct | null;
  /** `unsure` once an answer is lost: neither state is claimed, and neither act is offered, until a read of the plan says which. */
  stage: 'known' | 'sending' | 'unsure' | 'checking';
  /** Checks that failed since the answer was lost. */
  missed: number;
  failed: boolean;
  refused: boolean;
  said: ShareSaid | null;
}

export const SHARING_KNOWN: ShareStanding = {
  asking: null,
  stage: 'known',
  missed: 0,
  failed: false,
  refused: false,
  said: null,
};

export type ShareStep =
  | { type: 'ask'; act: ShareAct }
  | { type: 'keep' }
  | { type: 'send' }
  | { type: 'done' }
  | { type: 'failed' }
  | { type: 'refused' }
  | { type: 'lost' }
  | { type: 'check' }
  /** The plan was read: what the server has, null when there is no plan any more. */
  | { type: 'read'; shared: boolean | null }
  | { type: 'readFailed' };

export function stepSharing<S extends ShareStanding>(s: S, step: ShareStep): S {
  switch (step.type) {
    case 'ask':
      return s.stage === 'known'
        ? { ...s, asking: step.act, failed: false, refused: false, said: null }
        : s;
    case 'keep':
      return s.stage === 'sending' || s.asking == null ? s : { ...s, asking: null, failed: false };
    case 'send':
      return s.stage === 'known' && s.asking != null
        ? { ...s, stage: 'sending', failed: false }
        : s;
    case 'done':
      return s.stage === 'sending'
        ? {
            ...s,
            asking: null,
            stage: 'known',
            said: s.asking === 'stop' ? 'stopped' : 'shared',
          }
        : s;
    case 'failed':
      return s.stage === 'sending' ? { ...s, stage: 'known', failed: true } : s;
    case 'refused':
      return s.stage === 'sending'
        ? { ...s, stage: 'known', asking: null, refused: true, said: 'refused' }
        : s;
    case 'lost':
      return s.stage === 'sending'
        ? { ...s, stage: 'unsure', asking: null, missed: 0, said: null }
        : s;
    case 'check':
      return s.stage === 'unsure' ? { ...s, stage: 'checking' } : s;
    case 'read':
      return s.stage === 'unsure' || s.stage === 'checking'
        ? {
            ...s,
            stage: 'known',
            missed: 0,
            said: step.shared == null ? null : step.shared ? 'shared' : 'notShared',
          }
        : s;
    case 'readFailed':
      return s.stage === 'checking' ? { ...s, stage: 'unsure', missed: s.missed + 1 } : s;
  }
}

/** Only an answer that says the change was not made is a failure. A timeout, a dropped connection or a 5xx leaves it unknown, as Send's does (sc-4330). */
export function shareRefusal(error: unknown): 'failed' | 'refused' | 'lost' {
  if (!(error instanceof ApiError) || error.status >= 500 || error.status === 408) return 'lost';

  return error.status === 403 ? 'refused' : 'failed';
}

/** A day before today, in the event's zone, with nothing shared. */
export function shareByPassed(
  { by, sharedOn }: { by: string | null; sharedOn: string | null },
  today: string,
): boolean {
  return sharedOn == null && by != null && by < today;
}

export interface EventSharing {
  eventId: string;
  standing: ShareStanding;
}

/** One screen can move to another event: a step for an event replaced since is dropped, and only a question starts another's. */
export function stepEventSharing(
  was: EventSharing,
  { eventId, step }: { eventId: string; step: ShareStep },
): EventSharing {
  if (was.eventId !== eventId && step.type !== 'ask') return was;
  const from = was.eventId === eventId ? was.standing : SHARING_KNOWN;
  const standing = stepSharing(from, step);

  return standing === was.standing ? was : { eventId, standing };
}
