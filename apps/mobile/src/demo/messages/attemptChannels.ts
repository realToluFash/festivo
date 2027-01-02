import type { Draft } from './MessagesModel.ts';
import type { ChannelKey } from './MessagesWords.ts';

/** The channels the attempt itself goes by: those ticked, less any its Send without left out. */
export function attemptChannels(draft: Draft): Record<ChannelKey, boolean> {
  const drops = draft.without ?? [];
  const { email, sms, wa } = draft.channels;

  return {
    email: email && !drops.includes('email'),
    sms: sms && !drops.includes('sms'),
    wa: wa && !drops.includes('wa'),
  };
}
