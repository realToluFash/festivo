import { listFormat } from '@soirely/domain';

import { GW } from './guestsWords.ts';
import { channelWord } from './messages.ts';
import { MW } from './messagesWords.ts';
import type { Channel } from './messages.ts';
import type { Latest, TheirConversation } from './theirConversationSample.ts';

export {
  THEIR_CONVERSATIONS,
  type Latest,
  type TheirConversation,
} from './theirConversationSample.ts';

const GOT = {
  notSent: MW.notSent,
  sending: MW.sending,
  sent: MW.sent,
  delivered: MW.delivered,
  read: MW.read,
} as const;

/** The channels the row names: those that got through, or every one when all failed. */
function toldOf(latest: Extract<Latest, { from: 'hosts' }>): Channel[] {
  const through = latest.told.filter((one) => !(latest.failed ?? []).includes(one));

  return through.length === 0 ? [...latest.told] : through;
}

export function conversationRowOf(conversation: TheirConversation): {
  title: string;
  line: string;
} {
  const { latest } = conversation;
  const first = latest.text.split('\n')[0] ?? '';
  const parts =
    latest.from === 'guest'
      ? [
          first,
          latest.where === 'page' ? MW.theirPage : channelWord(latest.where),
          latest.done === true ? GW.conversationDone : GW.conversationWaiting,
        ]
      : latest.told.length === 0
        ? [first, MW.onTheirPage]
        : [
            first,
            listFormat('en', { style: 'long', type: 'conjunction' }).format(
              toldOf(latest).map(channelWord),
            ),
            GOT[latest.got],
          ];

  return { title: GW.messages(conversation.messages), line: parts.join(' · ') };
}
