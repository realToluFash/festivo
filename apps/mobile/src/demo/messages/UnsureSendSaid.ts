import { type Draft, resultOf } from './MessagesModel.ts';
import { say } from './MessagesWords.ts';
import { sayNobody } from './ScheduledSave.ts';

/** What Check status found, said in the words already on the screen it opens. */
export function foundSaid(draft: Draft): string | null {
  if (draft.outcome === 'nobody') return sayNobody.line(draft.at?.time ?? '');
  if (draft.step === 'countdown') return say.sendingIn(draft.seconds);
  if (draft.step !== 'sent') return null;
  const result = resultOf(draft);

  return say.reached(result.reached, result.count);
}
