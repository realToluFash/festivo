import { demoWords } from './demoWords.ts';
import { sampleEvent } from './events.ts';
import { type Guest, WEDDING, invitationLine, replyByOf } from './guests.ts';
import { IW } from './messagesInviteWords.ts';
import type { OneGuest } from './messagesTo.ts';

/** The invitation's text message (sc-3971): its words, and its parts with the link as built (sc-1526, sc-3946). */
const iw = demoWords(IW);

const WEEKDAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** Where each guest's own link goes in a message's words. */
export const THEIR_LINK = '[their own link]';
/** sc-1526's link as built: the address and a 256-bit token in base64url. */
export const LINK_CHARS = 'https://soirely.com/i/'.length + Math.ceil(256 / 6);
export const REPLY_BY = WEEKDAY.format(new Date(`${replyByOf(WEDDING) ?? '2026-11-04'}T12:00:00Z`));

/** A text's dates have no weekday (epic 36, Decided, 30 Nov): sábado's á would send an es or pt text as UCS-2. */
export function smsDateOf(at: Date, timeZone = 'UTC'): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(at);
}

const weddingDay = sampleEvent(WEDDING);

export const SMS_DATE =
  weddingDay == null ? '' : smsDateOf(new Date(weddingDay.startsAt), weddingDay.timeZone);
export const SMS_REPLY_BY = smsDateOf(new Date(`${replyByOf(WEDDING) ?? '2026-11-04'}T12:00:00Z`));

export function oneGuestOf(guest: Guest): OneGuest {
  return {
    id: guest.id,
    name: guest.name,
    greetAs: guest.greetAs,
    email: guest.email != null,
    mobile: guest.phone != null,
    invited: invitationLine(guest),
  };
}

export function greetingOf(guest: OneGuest): string {
  return guest.greetAs ?? guest.name;
}

const GSM_7 =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_7_TWICE = '^{}\\[~]|€';

export function isGsm7(text: string): boolean {
  return [...text].every((one) => GSM_7.includes(one) || GSM_7_TWICE.includes(one));
}

/** The encoding a text goes in, as sc-3946's count names it. */
export function smsEncoding(text: string): 'GSM-7' | 'UCS-2' {
  return isGsm7(text) ? 'GSM-7' : 'UCS-2';
}

/** How many parts a text is sent in: GSM-7 to 160 characters, then 153 a part; any other character makes it UCS-2, 70 then 67. */
export function smsParts(text: string): number {
  const chars = [...text];

  if (!isGsm7(text)) return chars.length <= 70 ? 1 : Math.ceil(chars.length / 67);

  const length = chars.reduce((sum, one) => sum + (GSM_7_TWICE.includes(one) ? 2 : 1), 0);

  return length <= 160 ? 1 : Math.ceil(length / 153);
}

export interface SmsAbout {
  hosts: string;
  event: string;
  date: string;
  replyBy: string | null;
}

export interface InviteSms {
  text: string;
  /** Its length with the link as built. */
  chars: number;
  parts: number;
  unicode: boolean;
}

/** The invitation's text to one guest, as sent. */
export function inviteSmsOf(guest: OneGuest, about: SmsAbout, first = true): InviteSms {
  const { replyBy, ...rest } = about;
  const values = { ...rest, greeting: greetingOf(guest), link: THEIR_LINK };
  const words =
    replyBy == null ? iw.filled(IW.smsNoDate, values) : iw.filled(IW.sms, { ...values, replyBy });

  return asSent(words, first);
}

const PLAIN: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
};

/** Every text Soirely sends, as sent (sc-3946): typographic punctuation plain, a first text to a number ending on the STOP line, counted with the guest's link as built. */
export function asSent(words: string, first = false): InviteSms {
  const plain = words.replace(/[‘’“”–—…]/gu, (one) => PLAIN[one] ?? one);
  const text = first ? `${plain}\n${IW.smsStop}` : plain;
  const built = text.replace(THEIR_LINK, 'x'.repeat(LINK_CHARS));

  return { text, chars: [...built].length, parts: smsParts(built), unicode: !isGsm7(built) };
}
