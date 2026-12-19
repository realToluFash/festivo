import type { NotReached, PersonKey, ReachLine } from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W } from './MessagesWords.ts';

/** A message sent with no channel ticked (sc-3966, Decided 14 Dec): on every page it went to, so the whole audience counts. Four are drawn and the rest counted, each with an email that works and no mobile on record. Made up, as the rest of the sample. */
export function pageOnlyOf(of: number): {
  of: number;
  drawn: readonly NotReached[];
  drawnOut: number;
} {
  const drawn = PAGE_ONLY_PEOPLE.slice(0, of);

  return { of, drawn, drawnOut: of - drawn.length };
}

export const PAGE_ONLY_LINE: ReachLine = { mark: 'none', word: W.pageOnly };

export const PAGE_ONLY_PEOPLE: readonly NotReached[] = [
  {
    key: 'kwame',
    initials: 'KM',
    name: 'Kwame Mensah',
    tellable: true,
    lines: [PAGE_ONLY_LINE],
    fixes: [W.toldInPerson],
    mobile: { perPart: 9, theirTime: '09:41' },
  },
  {
    key: 'marta',
    initials: 'MS',
    name: 'Marta Silva',
    tellable: true,
    lines: [PAGE_ONLY_LINE],
    fixes: [W.toldInPerson],
  },
  {
    key: 'tomas',
    initials: 'TF',
    name: 'Tomás Ferreira',
    bounced: 'tomas.ferreira@gmial.com',
    lines: [PAGE_ONLY_LINE],
    fixes: [W.toldInPerson],
  },
  {
    key: 'joaquin',
    initials: 'JR',
    name: 'Joaquín Ruiz',
    lines: [PAGE_ONLY_LINE],
    fixes: [W.toldInPerson],
  },
];

/** Who a resend could tell on each channel: Tomás's address is bouncing, so Soirely does not email it, Joaquín has neither, and Kwame is on WhatsApp. */
export const PAGE_ONLY_CAN: Partial<Record<PersonKey, readonly ChannelKey[]>> = {
  kwame: ['email', 'sms', 'wa'],
  marta: ['email'],
};

/** Why the resend's check leaves them out: the reason for each ticked channel (sc-3966, Decided 14 Dec, point 2). */
export function pageOnlyWhy(
  person: NotReached,
  ticks: Readonly<Record<ChannelKey, boolean>>,
): readonly string[] {
  const can = PAGE_ONLY_CAN[person.key] ?? [];

  return (['email', 'sms', 'wa'] as const)
    .filter((channel) => ticks[channel] && !can.includes(channel))
    .map((channel) => whyNotOn(person, channel));
}

export function whyNotOn(
  person: Pick<NotReached, 'bounced' | 'mobile'>,
  channel: ChannelKey,
): string {
  if (channel === 'email') return person.bounced != null ? W.addressBouncing : W.noEmail;
  if (channel === 'sms') return person.mobile?.stopped === true ? W.stoppedTexts : W.noPhone;

  return W.hasNotAgreedWhatsApp;
}

export const SENDING_LINE: Record<ChannelKey, ReachLine> = {
  email: { mark: 'sending', word: CHANNEL_WORD.email, reason: W.sending },
  sms: { mark: 'sending', word: CHANNEL_WORD.sms, reason: W.sending },
  wa: { mark: 'sending', word: CHANNEL_WORD.wa, reason: W.sending },
};

export function isPageOnlyRow(person: Pick<NotReached, 'lines'>): boolean {
  return person.lines.length === 1 && person.lines[0]?.word === W.pageOnly;
}

export function pageOnlyPerson(key: PersonKey): NotReached | null {
  return PAGE_ONLY_PEOPLE.find((one) => one.key === key) ?? null;
}
