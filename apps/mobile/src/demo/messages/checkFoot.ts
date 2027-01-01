import { type Draft, sendWaits } from './MessagesModel.ts';
import { scheduleWaits } from './UnsureSchedule.ts';

export type CheckFoot = 'waiting' | 'unsure' | 'notSent';

/** What holds the check at its foot; each new one brings the foot back after a drag. */
export function checkFootOf(draft: Draft): CheckFoot | null {
  if (draft.unsure != null) return 'unsure';
  if (sendWaits(draft) || scheduleWaits(draft)) return 'waiting';
  if (draft.going === 'refused' || (draft.going === 'offline' && draft.chosen != null))
    return 'notSent';

  return null;
}
