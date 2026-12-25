import type { Answer } from './MessagesModel.ts';
import type { Where } from './MessagesSample.ts';
import { CHANNEL_IN_LINE, CHANNEL_WORD, W, say } from './MessagesWords.ts';
import { tellsOfAnswer } from './NoticeStates.ts';
import type { Bit } from './Stream.tsx';

/** How the notice of an answer went, as a mark and a word: told, held for credits, or held too long and not sent. */
export function noticeBit(answer: Pick<Answer, 'by' | 'notice' | 'refused' | 'waits'>): Bit {
  if (answer.refused != null)
    return {
      word: say.where(CHANNEL_WORD[answer.by], `${W.notSent} · ${answer.refused.reason}`),
      mark: answer.refused.mark,
    };
  if (answer.waits != null)
    return { word: say.where(CHANNEL_WORD[answer.by], answer.waits), mark: 'sending' };
  switch (answer.notice) {
    case 'held':
      return { word: say.where(CHANNEL_WORD[answer.by], W.heldForCredits), mark: 'sending' };
    case 'tooLate':
      return { word: say.where(CHANNEL_WORD[answer.by], W.tooLate), mark: 'notsent' };
    default:
      return { word: say.toldBy(CHANNEL_IN_LINE[answer.by]), mark: 'delivered' };
  }
}

/** The lines under an answer on the guest's page: the notice only when a channel told it, the page line always. */
export function answerBits(answer: Answer, reader: string): Bit[] {
  return [
    { word: W.onGuestPage, where: 'page' },
    { word: say.byAt(reader, answer.time) },
    ...(tellsOfAnswer(answer) ? [noticeBit(answer)] : []),
    { word: answer.seen == null ? W.notSeenYet : say.seenAt(answer.seen) },
  ];
}

/** Where a guest wrote from, as the line under their words and on their row says it. */
export function guestWhereWord(where: Where): string {
  return where === 'page' ? W.onGuestPage : CHANNEL_WORD[where];
}

/** A row's preview of a host's answer: where it went and its first line, with no sender added (sc-3976, 18 Dec). */
export function answerPreview(answer: Pick<Answer, 'text'>): string {
  return say.where(W.onGuestPage, answer.text.split('\n', 1)[0] ?? answer.text);
}
