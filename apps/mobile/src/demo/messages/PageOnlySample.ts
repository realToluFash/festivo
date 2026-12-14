import type { NotReached, PersonKey, ReachLine } from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W } from './MessagesWords.ts';

/** The just-sent message to the same 96, sent with no channel ticked (sc-3966, Decided 14 Dec): four drawn, the other 92 counted, each with an email that works and no mobile on record. Made up, as the rest of the sample. */
export const PAGE_ONLY = { of: 96, drawnOut: 92 };

export const PAGE_ONLY_LINE: ReachLine = { mark: 'none', word: W.pageOnly };

export const PAGE_ONLY_PEOPLE: readonly NotReached[] = [
  {
    key: 'kwame',
    initials: 'KM',
    name: 'Kwame Mensah',
    tellable: true,
    lines: [PAGE_ONLY_LINE],
    fixes: [W.toldInPerson],
    mobile: { perPart: 62, theirTime: '10:41' },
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

/** Who a resend could tell on each channel: Tomás's address is bouncing, so Soirely does not email it, and Joaquín has neither. */
export const PAGE_ONLY_CAN: Partial<Record<PersonKey, readonly ChannelKey[]>> = {
  kwame: ['email', 'sms'],
  marta: ['email'],
};

/** Why the resend's check leaves them out. */
export const PAGE_ONLY_WHY: Partial<Record<PersonKey, readonly string[]>> = {
  tomas: [W.addressBouncing, W.noPhone],
  joaquin: [W.noEmail, W.noPhone],
};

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
