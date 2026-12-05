import type { Ask } from './CheckWaits.ts';
import { CHANNEL_WORD } from './MessagesWords.ts';

/** Words this list adds (sc-3932), the web's `HW`. `inOrder` is ux's proposal, for [en]; the sender's line is the AC's WhatsApp family. */
export const HW = {
  waitingForCredits: 'Waiting for credits',
  inOrder: 'In the order they were held.',
  waTextsHeld: (count: number) =>
    count === 1
      ? '1 WhatsApp message is waiting for credits. The email was sent.'
      : `${count} WhatsApp messages are waiting for credits. The emails were sent.`,
};

export const HELD_STATES = [
  'heldList',
  'heldAsk',
  'heldAskSending',
  'heldAskSent',
  'heldAskSentOne',
  'heldAskFailed',
  'heldArrived',
  'heldSent',
  'heldSentOne',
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

const LANDMARK = 'Parking at The Landmark';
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
  return state != null && state !== 'heldNone' && state !== 'heldSent' && state !== 'heldSentOne';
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
    default:
      return { canBill: true, ask: 'ready', owners };
  }
}

export function heldAfterSendOf(state: HeldState | undefined): number | undefined {
  if (state === 'heldSent') return 3;
  if (state === 'heldSentOne') return 1;

  return undefined;
}

export const heldChannel = (channel: HeldChannel): string => CHANNEL_WORD[channel];

export function heldCounts(list: readonly Held[]): string {
  return (['sms', 'wa'] as const)
    .map((channel) => [channel, list.filter((one) => one.channel === channel).length] as const)
    .filter(([, count]) => count > 0)
    .map(([channel, count]) => `${CHANNEL_WORD[channel]} · ${count}`)
    .join(', ');
}
