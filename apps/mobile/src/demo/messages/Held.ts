import type { Ask } from './CheckWaits.ts';
import { CHANNEL_WORD } from './MessagesWords.ts';

/** Words this list adds (sc-3932), the web's `HW`, as the AC's At 0 credits reads them (Decided, 6 Dec; l10n #129808). */
export const HW = {
  waitingForCredits: 'Waiting for credits',
  inOrder: 'In the order they were held.',
  waTextsHeld: (count: number) =>
    count === 1
      ? '1 WhatsApp message is waiting for credits. The email was sent.'
      : `${count} WhatsApp messages are waiting for credits. The emails were sent.`,
  smsHeld: (count: number) =>
    count === 1
      ? '1 SMS message is waiting for credits. The email was sent.'
      : `${count} SMS messages are waiting for credits. The emails were sent.`,
  smsHeldAlone: (count: number) =>
    count === 1
      ? '1 SMS message is waiting for credits.'
      : `${count} SMS messages are waiting for credits.`,
  waHeldAlone: (count: number) =>
    count === 1
      ? '1 WhatsApp message is waiting for credits.'
      : `${count} WhatsApp messages are waiting for credits.`,
  emailsSent: (guests: number) => (guests === 1 ? 'The email was sent.' : 'The emails were sent.'),
};

export const HELD_STATES = [
  'heldList',
  'heldAsk',
  'heldAskSending',
  'heldAskSent',
  'heldAskSentOne',
  'heldAskFailed',
  'heldAskLimited',
  'heldArrived',
  'heldSent',
  'heldSentOne',
  'heldSentSms',
  'heldSentSmsOne',
  'heldSentBoth',
  'heldSentBothOne',
  'heldSentBothSame',
  'heldNone',
] as const;

export type HeldState = (typeof HELD_STATES)[number];

export function isHeldState(state: string | null): state is HeldState {
  return HELD_STATES.some((one) => one === state);
}

export type HeldChannel = 'sms' | 'wa';

export interface Held {
  key: string;
  name: string;
  initials: string;
  channel: HeldChannel;
  message: string;
}

const LANDMARK = 'Parking at The Ashcombe Rooms';
const DRESS = 'Parking and the dress code';
const REMINDERS = 'Automatic · Reminders to answer';

const held = (key: string, name: string, channel: HeldChannel, message: string): Held => ({
  key,
  name,
  initials: name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2),
  channel,
  message,
});

export const HELD: readonly Held[] = [
  held('chidi', 'Chidi Okeke', 'sms', LANDMARK),
  held('ana', 'Ana Pereira', 'wa', LANDMARK),
  held('lucia', 'Lucía Ortega', 'sms', REMINDERS),
  held('hana', 'Hana Sato', 'wa', DRESS),
  held('kwame', 'Kwame Mensah', 'wa', DRESS),
  held('valentina', 'Valentina Restrepo', 'wa', DRESS),
];

export const ARRIVED_BEFORE: readonly Held[] = [
  held('chidi', 'Chidi Okeke', 'sms', LANDMARK),
  held('lucia', 'Lucía Ortega', 'sms', LANDMARK),
  held('amaka', 'Amaka Eze', 'sms', LANDMARK),
];

const ARRIVED_COSTS: Readonly<Record<string, number>> = { chidi: 124, lucia: 18, amaka: 62 };

/** Credits arriving try the queue in its order: each message they still cover goes whole, one they do not keeps its place (Decided, 13 Nov). */
export function tryHeld(
  queue: readonly Held[],
  credits: number,
  cost: (one: Held) => number,
): { went: readonly Held[]; waiting: readonly Held[]; left: number } {
  let left = credits;
  const went: Held[] = [];
  const waiting: Held[] = [];

  for (const one of queue) {
    const price = cost(one);

    if (price <= left) {
      left -= price;
      went.push(one);
    } else waiting.push(one);
  }

  return { went, waiting, left };
}

export function heldOf(state: HeldState | undefined): readonly Held[] {
  if (state == null || state === 'heldNone') return [];
  if (state === 'heldArrived')
    return tryHeld(ARRIVED_BEFORE, 50, (one) => ARRIVED_COSTS[one.key] ?? 0).waiting;

  return HELD;
}

export function heldOpens(state: HeldState | undefined): boolean {
  return state != null && state !== 'heldNone' && heldAfterSendOf(state) == null;
}

/** With billing.manage the app's line; without it Ask an owner, read by Bisi Okafor, Admin. */
export function heldAskOf(state: HeldState | undefined): {
  canBill: boolean;
  ask: Ask;
  owners: number;
} {
  const owners = state === 'heldAskSentOne' ? 1 : 2;

  switch (state) {
    case 'heldAsk':
      return { canBill: false, ask: 'ready', owners };
    case 'heldAskSending':
      return { canBill: false, ask: 'asking', owners };
    case 'heldAskSent':
    case 'heldAskSentOne':
      return { canBill: false, ask: 'sent', owners };
    case 'heldAskFailed':
      return { canBill: false, ask: 'failed', owners };
    case 'heldAskLimited':
      return { canBill: false, ask: 'limited', owners };
    default:
      return { canBill: true, ask: 'ready', owners };
  }
}

/** What a send just held, by channel, and the emailed guests with a held message, each counted once. */
export interface HeldAfterSend {
  sms: number;
  whatsApp: number;
  guests: number;
}

const AFTER_SEND: Partial<Record<HeldState, HeldAfterSend>> = {
  heldSent: { sms: 0, whatsApp: 3, guests: 3 },
  heldSentOne: { sms: 0, whatsApp: 1, guests: 1 },
  heldSentSms: { sms: 2, whatsApp: 0, guests: 2 },
  heldSentSmsOne: { sms: 1, whatsApp: 0, guests: 1 },
  heldSentBoth: { sms: 2, whatsApp: 3, guests: 3 },
  heldSentBothOne: { sms: 1, whatsApp: 1, guests: 2 },
  heldSentBothSame: { sms: 1, whatsApp: 1, guests: 1 },
};

export function heldAfterSendOf(state: HeldState | undefined): HeldAfterSend | undefined {
  return state == null ? undefined : AFTER_SEND[state];
}

/** The sender's line: one channel's family, or two lines, SMS first, the email sentence once at the end, its form by guests and only if any was emailed (At 0 credits, first bullet). */
export function heldSentLines({ sms, whatsApp, guests }: HeldAfterSend): readonly string[] {
  const lines = [
    ...(sms > 0 ? [HW.smsHeldAlone(sms)] : []),
    ...(whatsApp > 0 ? [HW.waHeldAlone(whatsApp)] : []),
  ];

  return guests === 0
    ? lines
    : lines.map((line, at) =>
        at === lines.length - 1 ? `${line} ${HW.emailsSent(guests)}` : line,
      );
}

export const heldChannel = (channel: HeldChannel): string => CHANNEL_WORD[channel];

export function heldCounts(list: readonly Held[]): string {
  return (['sms', 'wa'] as const)
    .map((channel) => [channel, list.filter((one) => one.channel === channel).length] as const)
    .filter(([, count]) => count > 0)
    .map(([channel, count]) => `${CHANNEL_WORD[channel]} · ${count}`)
    .join(', ');
}
