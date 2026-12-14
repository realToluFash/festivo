import { listFormat } from '@soirely/domain';

import { PART_CREDITS, type PartCountry, smsParts } from '../events/MakeLive.ts';
import { AW, type Phone, WHATSAPP_CREDITS, beforeSms, seed } from './AutomaticModel.ts';
import {
  type AutoGroup,
  type GroupKey,
  type Mobile,
  type NotReached,
  type PersonKey,
  type ReachGroup,
  type ReachLine,
  type ReachPart,
  byName,
  initialsOf,
} from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';

export const BEFORE_SENT_STATES = [
  'beforeSentHeld',
  'beforeSentTooLate',
  'beforeSentEmailOnly',
  'beforeSentPartial',
] as const;

export type BeforeSentState = (typeof BEFORE_SENT_STATES)[number];

export type BeforeCase = 'held' | 'tooLate' | 'emailOnly' | 'partial';

export const BEFORE_CASE: Record<BeforeSentState, BeforeCase> = {
  beforeSentHeld: 'held',
  beforeSentTooLate: 'tooLate',
  beforeSentEmailOnly: 'emailOnly',
  beforeSentPartial: 'partial',
};

export function isBeforeSentState(state: string | null): state is BeforeSentState {
  return BEFORE_SENT_STATES.some((one) => one === state);
}

export const BEFORE_SENT_BOARDS: Record<BeforeSentState, readonly [string, string]> = {
  beforeSentHeld: [
    'Before you come sent, SMS and WhatsApp held',
    'Reached 9 of 12 · 3 held: no credits left at 10:00, the Held inset over the list',
  ],
  beforeSentTooLate: [
    'Before you come sent, too late',
    'Reached 9 of 12 · 3 not sent: the event started with no credits, nothing charged',
  ],
  beforeSentEmailOnly: [
    'Before you come sent by email only',
    'Reached 9 of 12 · 3 with no email address: the Filter on Everyone, each row’s actions and the resend',
  ],
  beforeSentPartial: [
    'Before you come sent, credits ran out',
    'Reached 12 of 12: 34 credits went to the phone-only guests, two texts held',
  ],
};

/** Words sc-4329 adds to Who it reached; the no-email count is a proposal for [en]. */
export const BW = {
  heldLine: 'No credits left. It goes once you add credits, if that is before the event starts.',
  tooLateLine: 'No credits left when the event started. It was not charged.',
  noEmailGroup: 'No email address',
  noEmailCount: (count: number) =>
    count === 1 ? '1 with no email address' : `${count} with no email address`,
  notSentCount: (count: number) => `${count} not sent`,
  day: 'Fri, Dec 18',
  row: 'Dec 18',
  at: '10:00',
} as const;

type Coming = { name: string; email: boolean; phone?: Phone };

/** The 12 coming in the order they said Coming, as the model's guests stand. */
export const BEFORE_COMING: readonly Coming[] = [
  { name: 'Abena Mensah', email: true },
  { name: 'Bruno Alves', email: true },
  { name: 'Camille Dubois', email: true },
  { name: 'Diego Torres', email: true },
  { name: 'Hana Sato', email: true },
  { name: 'Inês Duarte', email: true },
  { name: 'Jana Weber', email: true },
  { name: 'Kwame Mensah', email: true, phone: { country: 'GB', by: 'sms' } },
  { name: 'Lucía Ortega', email: true, phone: { country: 'ES', by: 'whatsApp' } },
  { name: 'Joaquín Ruiz', email: false, phone: { country: 'ES', by: 'sms' } },
  { name: 'Chidi Okeke', email: false, phone: { country: 'NG', by: 'whatsApp' } },
  { name: 'Mei Lin Chen', email: false, phone: { country: 'US', by: 'sms' } },
];

/** The credits there were at 10:00 when some went: the three phone-only guests' 28 + 2 + 4. */
export const PARTIAL_CREDITS = 34;

const PARTS = smsParts(beforeSms(seed('bycPaidOn').plan));

export function costOf(phone: Phone): number {
  return phone.by === 'sms' ? PARTS * PART_CREDITS[phone.country] : WHATSAPP_CREDITS[phone.country];
}

const channelOf = (phone: Phone): string => CHANNEL_WORD[phone.by === 'sms' ? 'sms' : 'wa'];

const emailAt = (at: string): ReachLine => ({
  mark: 'delivered',
  word: say.where(CHANNEL_WORD.email, W.delivered),
  reason: at,
});

export type BeforeInset = { kind: 'held' | 'tooLate'; word: string; line: string };

export type BeforeSent = {
  title: string;
  channels: string;
  head: string;
  when: string;
  row: string;
  line: string;
  sum: string;
  reached: number;
  of: number;
  parts: readonly ReachPart[];
  groups: readonly AutoGroup[];
  inset: BeforeInset | null;
};

type Person = { name: string; lines: ReachLine[]; reached: boolean };

function people(kind: BeforeCase): Person[] {
  const paid = (phone: Phone, budget: { left: number }): ReachLine => {
    const channel = channelOf(phone);
    if (kind === 'tooLate')
      return { mark: 'none', word: say.where(channel, W.tooLate), under: BW.tooLateLine };
    const cost = costOf(phone);
    if (kind === 'partial' && cost <= budget.left) {
      budget.left -= cost;
      return { mark: 'delivered', word: say.where(channel, W.delivered), reason: '10:01' };
    }

    return { mark: 'sending', held: true, word: say.where(channel, W.held), under: BW.heldLine };
  };

  const budget = { left: kind === 'partial' ? PARTIAL_CREDITS : 0 };
  const phoneOnly = BEFORE_COMING.filter((one) => !one.email);
  const paidFirst = new Map<string, ReachLine>();
  if (kind !== 'emailOnly')
    for (const one of [...phoneOnly, ...BEFORE_COMING.filter((g) => g.email)])
      if (one.phone != null) paidFirst.set(one.name, paid(one.phone, budget));

  return BEFORE_COMING.map((one, index) => {
    const email = one.email ? [emailAt(index < 5 ? '10:00' : '10:01')] : [];
    const text = paidFirst.get(one.name);
    const lines: ReachLine[] =
      kind === 'emailOnly' && !one.email
        ? [{ mark: 'none', word: W.notReachedWord, reason: W.noEmail }]
        : [...email, ...(text == null ? [] : [text])];
    const reached = lines.some((line) => line.mark === 'delivered');

    return { name: one.name, lines, reached };
  });
}

const groupOf = (word: string, list: readonly Person[]): AutoGroup => ({
  word,
  people: [...list]
    .sort((a, b) => byName(a.name, b.name))
    .map((one) => ({ initials: initialsOf(one.name), name: one.name, lines: one.lines })),
});

const NOT_REACHED: Record<BeforeCase, { word: string; group: string; mark: ReachPart['mark'] }> = {
  held: { word: W.held, group: W.held, mark: 'sending' },
  tooLate: { word: W.notSent, group: W.notSent, mark: 'none' },
  emailOnly: { word: W.notReachedWord, group: BW.noEmailGroup, mark: 'none' },
  partial: { word: W.held, group: W.held, mark: 'sending' },
};

const tail = (kind: BeforeCase, count: number): string => {
  if (kind === 'tooLate') return BW.notSentCount(count);
  if (kind === 'emailOnly') return BW.noEmailCount(count);

  return say.heldCount(count);
};

/** Who it reached for the day's Before you come (sc-4329, sc-3966): each guest's email, and their SMS or WhatsApp while it is on; reached when any channel delivered. */
export function beforeSentOf(kind: BeforeCase): BeforeSent {
  const list = people(kind);
  const reached = list.filter((one) => one.reached);
  const missed = list.filter((one) => !one.reached);
  const keys: ChannelKey[] = kind === 'emailOnly' ? ['email'] : ['email', 'sms', 'wa'];
  const channels = listFormat('en-US', { style: 'long', type: 'conjunction' }).format(
    keys.map((key) => CHANNEL_WORD[key]),
  );
  const of = list.length;
  const base = say.reached(reached.length, of);
  const sum = missed.length === 0 ? base : `${base} · ${tail(kind, missed.length)}`;
  const not = NOT_REACHED[kind];
  const heldHere = list.some((one) => one.lines.some((line) => line.held === true));

  return {
    title: say.automaticRow(AW.before),
    channels,
    head: `${channels} · ${BW.day}, ${BW.at}`,
    when: AW.beforeWhen,
    row: BW.row,
    line: `${channels} · ${base}`,
    sum,
    reached: reached.length,
    of,
    parts: [
      { mark: 'delivered', word: W.reachedWord, count: reached.length },
      ...(missed.length > 0
        ? [{ mark: not.mark, word: not.word, count: missed.length, held: kind === 'held' }]
        : []),
    ],
    groups: [
      ...(missed.length > 0 ? [groupOf(not.group, missed)] : []),
      groupOf(W.reachedWord, reached),
    ],
    inset:
      kind === 'tooLate'
        ? { kind: 'tooLate', word: W.tooLate, line: BW.tooLateLine }
        : heldHere
          ? { kind: 'held', word: W.held, line: BW.heldLine }
          : null,
  };
}

/** Each country's time at the demo's 09:41 UTC, so Try SMS instead can time a text as the web's does (sc-159881). */
const THEIR_TIME: Partial<Record<string, string>> = {
  ES: '10:41',
  NG: '10:41',
  US: '04:41',
  GB: '09:41',
};

const partCountry = (country: string): country is PartCountry => country in PART_CREDITS;

function mobileOf(phone: Phone | undefined): Mobile | undefined {
  const theirTime = phone == null ? undefined : THEIR_TIME[phone.country];
  if (phone == null || theirTime == null || !partCountry(phone.country)) return undefined;

  return { perPart: PART_CREDITS[phone.country], theirTime };
}

const beforeKey = (index: number): PersonKey => `before${index}`;

/** The group sc-3966 counts each case's not reached in (sc-159881): No email address, Held, or Not sent: too late. */
const MISSED: Record<BeforeCase, { key: GroupKey; mark: ReachGroup['mark']; word: string }> = {
  emailOnly: { key: 'noEmail', mark: 'none', word: BW.noEmailGroup },
  held: { key: 'held', mark: 'sending', word: W.held },
  partial: { key: 'held', mark: 'sending', word: W.held },
  tooLate: { key: 'tooLate', mark: 'none', word: W.tooLate },
};

export interface BeforeReach {
  reached: number;
  of: number;
  groups: readonly ReachGroup[];
  reachedRows: readonly NotReached[];
}

/** Before you come listed as sc-3966 lists any send, so its rows take the same actions by the same rules (sc-159881): Add an email address and Mark as told in person for no email address, Mark as told in person alone for Held and too late. */
export function beforeReachOf(kind: BeforeCase): BeforeReach {
  const missed = MISSED[kind];
  const rows = people(kind).map((one, index): NotReached & { reached: boolean } => {
    const mobile = mobileOf(BEFORE_COMING[index]?.phone);

    return {
      key: beforeKey(index),
      initials: initialsOf(one.name),
      name: one.name,
      lines: one.lines,
      fixes: one.reached
        ? []
        : missed.key === 'noEmail'
          ? [W.addEmail, W.toldInPerson]
          : [W.toldInPerson],
      tellable: true,
      reached: one.reached,
      ...(mobile == null ? {} : { mobile }),
    };
  });
  const sorted = (list: typeof rows) =>
    [...list].sort((a, b) => byName(a.name, b.name)).map(({ reached: _reached, ...row }) => row);
  const notReached = sorted(rows.filter((one) => !one.reached));

  return {
    reached: rows.length - notReached.length,
    of: rows.length,
    groups:
      notReached.length === 0
        ? []
        : [{ key: missed.key, mark: missed.mark, word: missed.word, people: notReached }],
    reachedRows: sorted(rows.filter((one) => one.reached)),
  };
}

/** One of Before you come's not reached, by key, for Send by SMS to find their mobile. */
export function beforePerson(kind: BeforeCase | undefined, key: PersonKey): NotReached | null {
  if (kind == null) return null;

  return (
    beforeReachOf(kind)
      .groups.flatMap((group) => group.people)
      .find((one) => one.key === key) ?? null
  );
}
