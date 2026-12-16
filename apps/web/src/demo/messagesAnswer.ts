import { type Answer, type Channel, MW, READER, channelWord, filled } from './messages.ts';
import type { Bit } from './messagesContext.ts';

export function answerBits(answer: Answer, toldBy: Channel, reader = READER): Bit[] {
  const base: Bit[] = [{ words: MW.onTheirPage }, { words: `${reader} · ${answer.at}` }];
  const by = answer.by ?? toldBy;
  const seen: Bit = {
    words: answer.seen == null ? MW.notSeenYet : filled(MW.seen, { time: answer.seen }),
  };

  if (answer.stage === 'sending') return [...base, { words: MW.sending, mark: 'sending' }];
  if (answer.untold === true) return [...base, seen];
  if (answer.refused != null)
    return [
      ...base,
      {
        words: `${channelWord(by)} · ${MW.notSent} · ${answer.refused.reason}`,
        mark: answer.refused.mark,
      },
      seen,
    ];
  if (answer.waits != null)
    return [...base, { words: `${channelWord(by)} · ${answer.waits}`, mark: 'held' }, seen];
  if (answer.notice === 'held')
    return [...base, { words: `${channelWord(by)} · ${MW.heldForCredits}`, mark: 'held' }, seen];
  if (answer.notice === 'tooLate')
    return [...base, { words: `${channelWord(by)} · ${MW.notSentTooLate}`, mark: 'notsent' }, seen];

  return [...base, { words: TOLD_BY[by], mark: 'delivered' }, seen];
}

/** What the status region says of an answer, once as it goes and once at its outcome: the stream is not live (sc-144027). */
export function answerSaid(answer: Answer, name: string, toldBy: Channel): string {
  if (answer.stage === 'sending') return filled(MW.answerSendingSaid, { name });
  const outcome =
    answerBits(answer, toldBy).find((bit) => bit.mark != null)?.words ?? MW.onTheirPage;

  return filled(MW.answerSaid, { name, outcome: outcome.replace(/\.$/u, '') });
}

const TOLD_BY = { email: MW.toldByEmail, sms: MW.toldBySms, whatsApp: MW.toldByWhatsApp } as const;
