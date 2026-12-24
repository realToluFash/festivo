import { type Draft, resultOf } from './MessagesModel.ts';
import { say } from './MessagesWords.ts';
import { sayNobody } from './ScheduledSave.ts';
import type { UnsureSend } from './UnsureSend.ts';

/** The unconfirmed send in `message`, and whether its check is on screen. */
export interface UnsureSeen {
  message: string | null;
  shown: boolean;
  unsure: UnsureSend | undefined;
}

/** What just happened to it for the host: opening its row is the status appearing, whenever the wait ran out. */
export function unsureMoment(
  before: UnsureSeen | undefined,
  now: UnsureSeen,
): 'appeared' | 'changed' | 'settled' | null {
  const same = before?.message === now.message && before.shown;
  if (!now.shown) return null;
  if (now.unsure != null) return same && before.unsure != null ? 'changed' : 'appeared';

  return same && before.unsure != null ? 'settled' : null;
}

/** What Check status found, said in the words already on the screen it opens. */
export function foundSaid(draft: Draft): string | null {
  if (draft.outcome === 'nobody') return sayNobody.line(draft.at?.time ?? '');
  if (draft.step === 'countdown') return say.sendingIn(draft.seconds);
  if (draft.step !== 'sent') return null;
  const result = resultOf(draft);

  return say.reached(result.reached, result.count);
}
