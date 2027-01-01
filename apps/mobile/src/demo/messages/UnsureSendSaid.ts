import { type Draft, dayWords, resultOf } from './MessagesModel.ts';
import { W, say } from './MessagesWords.ts';
import { SW, sayNobody } from './ScheduledSave.ts';

/** What Check status found, said in the words already on the screen it opens. */
export function foundSaid(draft: Draft, locale = 'en-US'): string | null {
  if (draft.outcome === 'nobody') return sayNobody.line(draft.at?.time ?? '');
  if (draft.outcome === 'tooLate') return `${W.tooLate}. ${SW.tooLateWhy}`;
  if (draft.step === 'cancelled') {
    const line = say.cancelledBy(draft.cancelledBy ?? '', draft.cancelledAt ?? '');

    return draft.finished === true ? `${line} ${SW.finishedWhy}` : line;
  }
  if (draft.step === 'scheduled' && draft.at != null)
    return say.scheduledSaid(dayWords(draft.at.date, locale), draft.at.time);
  if (draft.step === 'countdown') return say.sendingIn(draft.seconds);
  const result = resultOf(draft);
  if (draft.step === 'sending') return say.queued(result.count);
  if (draft.step !== 'sent') return null;

  return say.reached(result.reached, result.count);
}
