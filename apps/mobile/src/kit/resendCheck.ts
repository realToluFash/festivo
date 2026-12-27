import type { ResendCheck } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { cantBeTold } from './guestMessages.ts';

export type ResendFound = ResendCheck | 'none' | 'failed' | null;

export type ResendShown =
  | { kind: 'counting' }
  | { kind: 'failed' }
  | {
      kind: 'none';
      head: string;
      names: string[];
      /** How many are still unreachable on the ticked channels: every one of them with nothing ticked, though none is named then. */
      still: number;
      ticks: boolean;
      leftOut: { inProgress: number; held: number } | null;
    }
  | { kind: 'send'; check: ResendCheck };

/** Resend to the {n} not reached's check as Soirely answered it (sc-3966): with nobody on the ticked channels to tell, None of the {n} can be told yet, its ticks kept and no Send, until a tick finds somebody. */
export function resendShown(t: TFunction, found: ResendFound): ResendShown {
  if (found == null) return { kind: 'counting' };
  if (found === 'failed') return { kind: 'failed' };
  if (found !== 'none' && found.people > 0) return { kind: 'send', check: found };

  const names = found === 'none' ? [] : cantBeTold(found, t);

  return {
    kind: 'none',
    head: t('eventMessages.who.noneTellable', { count: found === 'none' ? 0 : found.of }),
    names,
    still: found === 'none' ? 0 : found.of - found.people,
    ticks: found !== 'none',
    leftOut:
      found === 'none' ? null : { inProgress: found.leftOutInProgress, held: found.leftOutHeld },
  };
}
