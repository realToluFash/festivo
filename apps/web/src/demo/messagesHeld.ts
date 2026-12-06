import { demoWords } from './demoWords.ts';
import type { Billing } from './messagesWaits.ts';
import { MW } from './messagesWords.ts';

/** Words this list adds to the house's (sc-3932), as the AC's At 0 credits reads them (Decided, 6 Dec; l10n #129808). */
export const HW = {
  waitingForCredits: 'Waiting for credits',
  inOrder: 'In the order they were held.',
  waTextsHeld_one: '{{count, number}} WhatsApp message is waiting for credits. The email was sent.',
  waTextsHeld_other:
    '{{count, number}} WhatsApp messages are waiting for credits. The emails were sent.',
  smsHeld_one: '{{count, number}} SMS message is waiting for credits. The email was sent.',
  smsHeld_other: '{{count, number}} SMS messages are waiting for credits. The emails were sent.',
  smsHeldAlone_one: '{{count, number}} SMS message is waiting for credits.',
  smsHeldAlone_other: '{{count, number}} SMS messages are waiting for credits.',
  waHeldAlone_one: '{{count, number}} WhatsApp message is waiting for credits.',
  waHeldAlone_other: '{{count, number}} WhatsApp messages are waiting for credits.',
  emailsSent_one: 'The email was sent.',
  emailsSent_other: 'The emails were sent.',
} as const;

const hw = demoWords(HW);

export const HELD_STATES = [
  { key: 'heldList', name: 'Waiting for credits, an owner: Add credits' },
  { key: 'heldAsk', name: 'Waiting for credits, an admin: Ask an owner' },
  { key: 'heldAskSending', name: 'Waiting for credits, Ask an owner sending' },
  { key: 'heldAskSent', name: 'Waiting for credits, the owners asked' },
  { key: 'heldAskSentOne', name: 'Waiting for credits, the one owner asked' },
  { key: 'heldAskFailed', name: 'Waiting for credits, Ask an owner not sent' },
  { key: 'heldArrived', name: 'Waiting for credits, 50 credits arrived: the 18 went' },
  { key: 'heldSent', name: 'After a send: 3 WhatsApp messages waiting' },
  { key: 'heldSentOne', name: 'After a send: 1 WhatsApp message waiting' },
  { key: 'heldSentSms', name: 'After a send: 2 SMS messages waiting' },
  { key: 'heldSentSmsOne', name: 'After a send: 1 SMS message waiting' },
  { key: 'heldSentBoth', name: 'After a send: SMS and WhatsApp waiting, two lines' },
  { key: 'heldSentBothOne', name: 'After a send: one of each waiting, for two guests' },
  { key: 'heldSentBothSame', name: 'After a send: one of each waiting, for one guest' },
  { key: 'heldNone', name: 'Nothing waiting: no Waiting for credits' },
] as const;

export type HeldState = (typeof HELD_STATES)[number]['key'];

export type HeldChannel = 'sms' | 'whatsApp';

/** One held delivery: a PlannedDelivery with a NotificationHold, by guest, channel and the message it belongs to. No cost and no time held: nothing feeds them. */
export interface Held {
  id: string;
  name: string;
  initials: string;
  channel: HeldChannel;
  message: string;
}

const LANDMARK = 'Parking at The Landmark';
const DRESS = 'Parking and the dress code';
const REMINDERS = 'Automatic · Reminders to answer';

const held = (id: string, name: string, channel: HeldChannel, message: string): Held => ({
  id,
  name,
  initials: name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2),
  channel,
  message,
});

/** In the order they were held, which is the order they are tried (pm #46468). */
export const HELD: readonly Held[] = [
  held('chidi', 'Chidi Okeke', 'sms', LANDMARK),
  held('ana', 'Ana Pereira', 'whatsApp', LANDMARK),
  held('lucia', 'Lucía Ortega', 'sms', REMINDERS),
  held('hana', 'Hana Sato', 'whatsApp', DRESS),
  held('kwame', 'Kwame Mensah', 'whatsApp', DRESS),
  held('valentina', 'Valentina Restrepo', 'whatsApp', DRESS),
];

/** The AC's example: 50 credits arrive with a 124-credit text, an 18-credit text and a 62-credit text waiting. The 18 goes; the 124 keeps its place. */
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

export function heldOf(state: string | null): readonly Held[] {
  switch (state) {
    case null:
    case 'heldNone':
      return [];
    case 'heldArrived':
      return tryHeld(ARRIVED_BEFORE, 50, (one) => ARRIVED_COSTS[one.id] ?? 0).waiting;
    default:
      return isHeldState(state) ? HELD : [];
  }
}

export function isHeldState(state: string | null): state is HeldState {
  return HELD_STATES.some((one) => one.key === state);
}

/** The list open in the pane, for the states that show it. */
export function heldOpenOf(state: string | null): boolean {
  return isHeldState(state) && state !== 'heldNone' && heldAfterSendOf(state) == null;
}

export function heldBillingOf(state: string | null): Billing {
  switch (state) {
    case 'heldAsk':
      return 'ready';
    case 'heldAskSending':
      return 'asking';
    case 'heldAskSent':
    case 'heldAskSentOne':
      return 'sent';
    case 'heldAskFailed':
      return 'failed';
    default:
      return 'add';
  }
}

export function heldOwnersOf(state: string | null): number {
  return state === 'heldAskSentOne' ? 1 : 2;
}

/** What a send just held, by channel, and the guests with a held message, each counted once. */
export interface HeldAfterSend {
  sms: number;
  whatsApp: number;
  guests: number;
}

const AFTER_SEND: Readonly<Record<string, HeldAfterSend>> = {
  heldSent: { sms: 0, whatsApp: 3, guests: 3 },
  heldSentOne: { sms: 0, whatsApp: 1, guests: 1 },
  heldSentSms: { sms: 2, whatsApp: 0, guests: 2 },
  heldSentSmsOne: { sms: 1, whatsApp: 0, guests: 1 },
  heldSentBoth: { sms: 2, whatsApp: 3, guests: 3 },
  heldSentBothOne: { sms: 1, whatsApp: 1, guests: 2 },
  heldSentBothSame: { sms: 1, whatsApp: 1, guests: 1 },
};

export function heldAfterSendOf(state: string | null): HeldAfterSend | null {
  return state == null ? null : (AFTER_SEND[state] ?? null);
}

/** The sender's line: one channel's family, or two lines, SMS first, the email sentence once at the end, its form by guests (At 0 credits, first bullet). */
export function heldSentLines({ sms, whatsApp, guests }: HeldAfterSend): readonly string[] {
  if (sms > 0 && whatsApp > 0)
    return [
      hw.many('smsHeldAlone', sms),
      `${hw.many('waHeldAlone', whatsApp)} ${hw.many('emailsSent', guests)}`,
    ];
  if (sms > 0) return [hw.many('smsHeld', sms)];
  if (whatsApp > 0) return [hw.many('waTextsHeld', whatsApp)];

  return [];
}

const CHANNEL: Readonly<Record<HeldChannel, string>> = { sms: MW.sms, whatsApp: MW.whatsApp };

export const channelOf = (channel: HeldChannel): string => CHANNEL[channel];

/** The row's line and the pane's: each channel with its count, SMS first, no new words. */
export function heldCounts(list: readonly Held[]): string {
  return (['sms', 'whatsApp'] as const)
    .map((channel) => [channel, list.filter((one) => one.channel === channel).length] as const)
    .filter(([, count]) => count > 0)
    .map(([channel, count]) => `${CHANNEL[channel]} · ${count}`)
    .join(', ');
}
