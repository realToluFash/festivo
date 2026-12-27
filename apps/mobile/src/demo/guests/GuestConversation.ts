import { type GuestsState, guestOf } from './GuestsModel.ts';
import { W, say } from './GuestsWords.ts';

export type Delivery = 'sending' | 'sent' | 'delivered' | 'read' | 'notSent';
export type Where = 'page' | 'email' | 'sms' | 'whatsApp';

/** One message in a guest's conversation, or a line Soirely writes into it (a stop or start keyword), which is not a message. */
export type Item =
  | { kind: 'theirs'; text: string; where: Where; done?: boolean }
  | { kind: 'ours'; text: string; told: readonly { by: Exclude<Where, 'page'>; got: Delivery }[] }
  | { kind: 'line' };

export interface ConversationRow {
  title: string;
  line: string;
}

const WHERE: Record<Where, string> = {
  page: W.convTheirPage,
  email: W.convEmail,
  sms: W.convSms,
  whatsApp: W.whatsApp,
};

const GOT: Record<Delivery, string> = {
  notSent: W.convNotSent,
  sending: W.convSending,
  sent: W.convSent,
  delivered: W.convDelivered,
  read: W.convRead,
};

const FURTHEST: readonly Delivery[] = ['notSent', 'sending', 'sent', 'delivered', 'read'];

const channels = new Intl.ListFormat('en', { type: 'conjunction' });

/** Guests A's row (sc-3976): every message counts once, however many channels told them, and the line is the latest message, never a system line. */
export function conversationRow(items: readonly Item[]): ConversationRow {
  const messages = items.filter((item) => item.kind !== 'line');
  const latest = messages.at(-1);
  const title = messages.length === 1 ? W.convOneMessage : say.messages(messages.length);

  if (latest == null) return { title, line: '' };
  const first = latest.text.split('\n')[0] ?? '';
  if (latest.kind === 'theirs')
    return {
      title,
      line: [first, WHERE[latest.where], latest.done === true ? W.convDone : W.convWaiting].join(
        ' · ',
      ),
    };
  if (latest.told.length === 0) return { title, line: `${first} · ${W.convOnTheirPage}` };

  const got = latest.told.reduce<Delivery>(
    (far, one) => (FURTHEST.indexOf(one.got) > FURTHEST.indexOf(far) ? one.got : far),
    'notSent',
  );
  const through = latest.told.filter((one) => one.got !== 'notSent');
  const named = through.length === 0 ? latest.told : through;

  return {
    title,
    line: [first, channels.format(named.map((one) => WHERE[one.by])), GOT[got]].join(' · '),
  };
}

const PARKING: Item = {
  kind: 'ours',
  text: 'Parking at The Ashcombe Rooms',
  told: [{ by: 'sms', got: 'delivered' }],
};

const EVERY_GUEST: readonly Item[] = [
  { kind: 'ours', text: 'Invitation', told: [{ by: 'sms', got: 'delivered' }] },
  PARKING,
];

const SAMPLE: Partial<Record<GuestsState, readonly Item[]>> = {
  replyFromWhatsApp: [
    { kind: 'ours', text: 'Invitation', told: [{ by: 'whatsApp', got: 'read' }] },
    { kind: 'line' },
    {
      kind: 'ours',
      text: 'Thank you. We have told Adaeze Obi and Tunde Bakare that you are not coming.',
      told: [{ by: 'whatsApp', got: 'read' }],
    },
  ],
  conversationWaiting: [
    { kind: 'ours', text: 'Invitation', told: [{ by: 'email', got: 'delivered' }] },
    { ...PARKING, told: [{ by: 'email', got: 'delivered' }] },
    {
      kind: 'theirs',
      text: 'Can we bring our son? Our sitter cancelled for Thursday.',
      where: 'page',
    },
  ],
  conversationStopped: [
    PARKING,
    { kind: 'theirs', text: 'What is the dress code?', where: 'sms' },
    { kind: 'line' },
  ],
  conversationTold: [
    { kind: 'theirs', text: 'Is there parking at The Ashcombe Rooms?', where: 'page' },
    {
      kind: 'ours',
      text: 'Yes: free parking under the hotel, entrance on Calle Mayor.',
      told: [
        { by: 'email', got: 'sent' },
        { by: 'whatsApp', got: 'delivered' },
      ],
    },
  ],
  conversationMixed: [
    { kind: 'theirs', text: 'Is there parking at The Ashcombe Rooms?', where: 'page' },
    {
      kind: 'ours',
      text: 'Yes: free parking under the hotel, entrance on Calle Mayor.',
      told: [
        { by: 'email', got: 'notSent' },
        { by: 'whatsApp', got: 'delivered' },
      ],
    },
  ],
};

/** The row as each state draws it; otherwise the message to many every guest had. */
export function conversationRowOf(state: GuestsState | null): ConversationRow {
  return conversationRow((state == null ? undefined : SAMPLE[state]) ?? EVERY_GUEST);
}

/** The row on the guest who is open: the state's sample only on its own guest, so another guest opened from the list keeps the default. */
export function conversationRowOn(state: GuestsState | null, open: string | null): ConversationRow {
  return conversationRowOf(open != null && open === guestOf(state) ? state : null);
}
