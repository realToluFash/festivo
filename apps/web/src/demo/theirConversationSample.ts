import type { Channel, Where } from './messages.ts';

/** The latest message in a guest's conversation: a stop or start line, or Done by, is never one. */
export type Latest =
  | { from: 'guest'; text: string; where: Where; done?: boolean }
  | {
      from: 'hosts';
      text: string;
      told: readonly Channel[];
      /** Channels in `told` that failed: named only when every channel failed. */
      failed?: readonly Channel[];
      got: 'notSent' | 'sending' | 'sent' | 'delivered' | 'read';
    };

/** Guests A's Their conversation row, as sc-3976 counts it: every message they wrote and every one sent to them, an answer once however many channels told them. */
export interface TheirConversation {
  messages: number;
  latest: Latest;
}

/** The three rows dev5 asked for (#172495), each from its guest's conversation in the Messages demo. */
export const THEIR_CONVERSATIONS = {
  conversationWaiting: {
    messages: 3,
    latest: {
      from: 'guest',
      text: 'Can we bring our son? Our sitter cancelled for Thursday.',
      where: 'page',
    },
  },
  conversationStopped: {
    messages: 2,
    latest: { from: 'guest', text: 'What is the dress code?', where: 'sms' },
  },
  conversationTold: {
    messages: 2,
    latest: {
      from: 'hosts',
      text: 'Yes: free parking under the hotel, entrance on Calle Mayor.',
      told: ['email', 'whatsApp'],
      got: 'delivered',
    },
  },
  conversationMixed: {
    messages: 2,
    latest: {
      from: 'hosts',
      text: 'Yes: free parking under the hotel, entrance on Calle Mayor.',
      told: ['email', 'whatsApp'],
      failed: ['email'],
      got: 'delivered',
    },
  },
  /** sc-46343: a first tap starts the conversation: the WhatsApp invitation, then Soirely's one message, which counts as one sent to them. */
  conversationTapFirst: {
    messages: 2,
    latest: {
      from: 'hosts',
      text: 'Thank you. We have told Adaeze Obi and Tunde Bakare that you are not coming.',
      told: ['whatsApp'],
      got: 'read',
    },
  },
} as const satisfies Record<string, TheirConversation>;
