import {
  PAGE_LINE,
  PARKING_GROUPS,
  PARKING_REACHED,
  type NotReached,
  type PersonKey,
  type ReachGroup,
  type ReachLine,
  SENDING_GROUPS,
} from './MessagesSample.ts';
import type { Results } from './MessagesModel.ts';
import { CHANNEL_WORD, W, say } from './MessagesWords.ts';

export const RECEIPT_STATES = ['twoReceipts', 'twoReceiptsFirst', 'twoReceiptsFollowUp'] as const;

export type ReceiptState = (typeof RECEIPT_STATES)[number];

export function isReceiptState(state: string | null): state is ReceiptState {
  return state != null && (RECEIPT_STATES as readonly string[]).includes(state);
}

function missedIn(...keys: readonly PersonKey[]): readonly ReachGroup[] {
  return PARKING_GROUPS.map((group) => ({
    ...group,
    people: group.people.filter((person) => keys.includes(person.key)),
  })).filter((group) => group.people.length > 0);
}

export const FIRST_RESULTS: Results = {
  groups: missedIn('tomas', 'priyanka', 'sophie'),
  reachedRows: PARKING_REACHED,
};

export function followUpResults(emailAt: string, textAt: string): Results {
  return {
    groups: missedIn('tomas', 'yuki', 'amaka', 'sophie', 'joaquin'),
    reachedRows: [
      {
        key: 'marta',
        initials: 'MS',
        name: 'Marta Silva',
        lines: [
          {
            mark: 'delivered',
            word: say.where(CHANNEL_WORD.email, W.delivered),
            reason: emailAt,
          },
          PAGE_LINE,
        ],
        fixes: [],
      },
      {
        key: 'priyanka',
        initials: 'PN',
        name: 'Priyanka Nair',
        lines: [
          { mark: 'delivered', word: say.where(CHANNEL_WORD.sms, W.delivered), reason: textAt },
          PAGE_LINE,
        ],
        fixes: [],
      },
    ],
  };
}

export function arrived(person: NotReached, at: string): NotReached {
  const { updated: _updated, ...rest } = person;
  const line = (one: ReachLine): ReachLine =>
    (one.mark === 'sent' || one.mark === 'sending') && one.held !== true
      ? {
          mark: 'delivered',
          word: say.where(one.word.split(' · ')[0] ?? '', W.delivered),
          reason: at,
        }
      : one;

  return { ...rest, lines: person.lines.map(line), fixes: [] };
}

const SENT_AT = '09:41';

function sendingIn(key: 'inProgress' | 'reached' | 'cant'): readonly NotReached[] {
  return SENDING_GROUPS.find((group) => group.key === key)?.people ?? [];
}

/** The sample's sending, once it is done: whoever was in progress is reached, and the two who can't be told are left. */
export const SETTLED = {
  reachedRows: [
    ...sendingIn('reached'),
    ...sendingIn('inProgress').map((person) => arrived(person, SENT_AT)),
  ],
  cant: sendingIn('cant'),
};
