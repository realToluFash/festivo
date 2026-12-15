import { AW, EVENT, HOSTS, PAGE_LINK } from './automaticMessages.ts';
import { demoWords } from './demoWords.ts';
import { isGsm7, smsParts } from './inviteSms.ts';
import { MW, ORGANISATION } from './messages.ts';
import { counterOf } from './messagesSms.ts';

/** /demo/before-you-come (sc-4329): what the guest gets, by email at a mail client's 600 px column and by SMS or WhatsApp at a phone's width. Not app screens. */
export const BYC_PREVIEWS = [
  'emailFull',
  'emailNoTable',
  'emailPlain',
  'emailHouseholdSeated',
  'emailHouseholdNoTable',
  'emailOwesBoth',
  'emailOwesNames',
  'emailOwesMeals',
  'smsLong',
  'smsShort',
  'whatsAppLong',
  'whatsAppShort',
] as const;

export type BycPreview = (typeof BYC_PREVIEWS)[number];

export const BYC_PREVIEW_WHAT: Record<BycPreview, string> = {
  emailFull: 'The email with a table, a guest’s places and the programme',
  emailNoTable: 'The email with no table shared, the programme shown',
  emailPlain: 'The email with no table, no programme and no places',
  emailHouseholdSeated:
    'A household coming without the named guest: where each of them sits, no table of the guest’s own, and Who’s coming (sc-171532)',
  emailHouseholdNoTable:
    'A household coming without the named guest, no tables to show: Who’s coming, not Coming with you (sc-171532)',
  emailOwesBoth: 'A guest also due a reminder, owing names and meal choices',
  emailOwesNames: 'A guest also due a reminder, owing names only',
  emailOwesMeals: 'A guest also due a reminder, owing meal choices only',
  smsLong: 'The SMS at long names: 237 characters, GSM-7, 2 parts',
  smsShort: 'The SMS at short names: 148 characters, GSM-7, 1 part',
  whatsAppLong: 'The WhatsApp message at long names, with My page',
  whatsAppShort: 'The WhatsApp message at short names, with My page',
};

export function bycPreviewOf(raw: string | null): BycPreview {
  return BYC_PREVIEWS.find((one) => one === raw) ?? 'emailFull';
}

export const BYC_AT = '/demo/before-you-come';

export const BYC_EMAIL = {
  subject: `${EVENT} on Saturday, Dec 19: before you come`,
  preview: 'The time, the venue and your check-in code.',
  dear: 'Dear Kwame,',
  intro: `${EVENT} is on Saturday, Dec 19. Here is everything you need on the day.`,
  when: 'When',
  whenIs: 'Saturday, Dec 19 at 16:00',
  where: 'Where',
  venue: 'The Landmark',
  address: '222 Marylebone Road, London NW1 6JQ',
  maps: 'Open in maps',
  table: 'Your table',
  tableIs: 'Table 6',
  with: 'Coming with you',
  /** sc-171532: the household's list when its named guest, the reader, is Not coming. A proposal for [l10n]. */
  who: 'Who’s coming',
  household: 'Where your household sits',
  householdSeats: ['Esi Mensah: Table 6', 'Your guest: Table 9'],
  companions: ['Esi Mensah', '1 more, not yet named'],
  code: 'Your check-in code',
  codeLine: 'Have it ready on your phone at the door.',
  showCode: 'Show my check-in code',
  day: 'The day',
  seeDay: 'See it on your page',
  myPage: 'My page',
  pageLine:
    'Your page always shows the latest details. If you can no longer come, you can change your answer there.',
  notForward: 'These links are yours alone, so please do not forward this email.',
  owesHeading: 'Your hosts still need:',
  owesNames: 'The names of the people coming with you',
  owesMeals: 'Your meal choices, by Friday, December 18, 2026',
  owesBoth: 'Open your invitation',
  owesNamesLink: 'Add their names',
  owesMealsLink: 'Choose your meals',
} as const;

const mw = demoWords(MW);

export const BYC_FROM = mw.filled(MW.emailFrom, { organisation: HOSTS });
/** The product's footer, guest_message.notice.footer, as every plain guest email has it: sc-160229 holds the email to sc-4329's words (13 Dec, on qa8's #164253). */
export const BYC_FOOTER = [
  `To answer ${HOSTS}, reply on your page. This email cannot take replies.`,
  mw.filled(MW.stopEmails, { organisation: ORGANISATION }),
] as const;

export type EmailShows = {
  table: boolean;
  /** sc-171532: the household comes without its named guest, so its list is headed Who’s coming. */
  household: boolean;
  /** sc-5223: the named guest is Not coming, so their seat was freed and the companions' seats stand in for it. */
  householdSeats: boolean;
  places: boolean;
  programme: boolean;
  owes: { names: boolean; meals: boolean };
};

/** sc-160229: a guest also due sc-3974's reminder that day gets its list in this email (sc-4329, Decided, 12 Dec, point 1). Owing names needs places not yet named. */
export function emailShows(preview: BycPreview): EmailShows {
  const full = preview === 'emailFull' || preview === 'emailOwesBoth';
  const names = preview === 'emailOwesBoth' || preview === 'emailOwesNames';
  const seated = preview === 'emailHouseholdSeated';
  const household = seated || preview === 'emailHouseholdNoTable';
  return {
    table: full || names,
    household,
    householdSeats: seated,
    places: full || names || household,
    programme: full || preview === 'emailNoTable' || household,
    owes: { names, meals: preview === 'emailOwesBoth' || preview === 'emailOwesMeals' },
  };
}

/** sc-3974's own link, chosen as the reminder chooses it. */
export function owesLink(owes: EmailShows['owes']): string | null {
  if (owes.names && owes.meals) return BYC_EMAIL.owesBoth;
  if (owes.names) return BYC_EMAIL.owesNamesLink;
  if (owes.meals) return BYC_EMAIL.owesMealsLink;
  return null;
}

/** [l10n]'s fixture: the longest and the shortest names, the date with no weekday (epic 36, Decided, 30 Nov). */
const NAMES = {
  long: {
    hosts: 'Chief Olusegun Adebayo-Williams and Dr. Funmilayo Adebayo-Williams',
    event: 'Golden Wedding Thanksgiving',
    date: 'November 14, 2026',
    time: '17:00',
    venue: 'The Lancaster Ballroom, The Savoy',
    link: PAGE_LINK,
  },
  short: {
    hosts: 'Ada and Tunde',
    event: 'Our wedding',
    date: 'November 14, 2026',
    time: '17:00',
    venue: 'The Savoy',
    link: PAGE_LINK,
  },
} as const;

const WHATSAPP =
  '{hosts}: {event} is on {date}, {time} at {venue}. Tap My page for your details and check-in code.';

const fill = (words: string, values: Readonly<Record<string, string>>): string =>
  words.replace(/\{(\w+)\}/gu, (whole, key: string) => values[key] ?? whole);

const lengthOf = (preview: BycPreview): 'long' | 'short' =>
  preview.endsWith('Long') ? 'long' : 'short';

export const bycSms = (preview: BycPreview): string => fill(AW.sms, NAMES[lengthOf(preview)]);

export const bycWhatsApp = (preview: BycPreview): string =>
  fill(WHATSAPP, NAMES[lengthOf(preview)]);

export function bycCounter(text: string): string {
  return counterOf({
    text,
    chars: [...text].length,
    parts: smsParts(text),
    unicode: !isGsm7(text),
  });
}

/** [l10n]'s parts per language (#8942): the counts only, as their words are [l10n]'s to write. */
export const BYC_PARTS: readonly { language: string; long: string; short: string }[] = [
  { language: 'English', long: 'GSM-7 · 2 parts', short: 'GSM-7 · 1 part' },
  { language: 'French', long: 'GSM-7 · 2 parts', short: 'GSM-7 · 2 parts' },
  { language: 'Spanish', long: 'UCS-2 · 4 parts', short: 'UCS-2 · 3 parts' },
  { language: 'Portuguese', long: 'UCS-2 · 4 parts', short: 'UCS-2 · 3 parts' },
];

export const SENDER_ID = 'Soirely';
