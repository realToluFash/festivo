import { isTablet, type LayoutKind } from '../../layout/classify.ts';
import { conversationScrollsWhole } from '../../components/messages/conversationScrollRules.ts';
import type { NoteDelivery } from '../changeNoteMarks/changeNoteMarksRules.ts';

export type TalkLanguage = 'en' | 'fr';
export type TalkHistory = 'short' | 'long';
export type TalkArrangement = 'auto' | 'whole' | 'pinned';
export type TalkDraft = 'none' | 'long';
export type TalkSender = 'guest' | 'unmatched';

export const TALK_LANGUAGES: readonly { key: TalkLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'fr', label: 'Français' },
];

export const TALK_HISTORIES: readonly { key: TalkHistory; label: string }[] = [
  { key: 'short', label: 'The change note only' },
  { key: 'long', label: 'History that scrolls' },
];

export const TALK_ARRANGEMENTS: readonly { key: TalkArrangement; label: string }[] = [
  { key: 'auto', label: 'By this phone’s text size and height' },
  { key: 'whole', label: 'One scroll' },
  { key: 'pinned', label: 'Header and reply pinned' },
];

function oneOf<Key extends string>(
  options: readonly { key: Key }[],
  raw: string | undefined,
  fallback: Key,
): Key {
  return options.find((option) => option.key === raw)?.key ?? fallback;
}

export const TALK_DRAFTS: readonly { key: TalkDraft }[] = [{ key: 'none' }, { key: 'long' }];

export const TALK_SENDERS: readonly { key: TalkSender }[] = [
  { key: 'guest' },
  { key: 'unmatched' },
];

export const talkDraftOf = (raw?: string) => oneOf(TALK_DRAFTS, raw, 'none');
export const talkSenderOf = (raw?: string) => oneOf(TALK_SENDERS, raw, 'guest');
export const talkLanguageOf = (raw?: string) => oneOf(TALK_LANGUAGES, raw, 'en');
export const talkHistoryOf = (raw?: string) => oneOf(TALK_HISTORIES, raw, 'short');
export const talkArrangementOf = (raw?: string) => oneOf(TALK_ARRANGEMENTS, raw, 'auto');

/** Whether the header, the transcript, the reply notice and the answer field share one scroll, as the product decides it (sc-191235, sc-193359), unless the demo's own arrangement is chosen. */
export function wholeScroll(
  arrangement: TalkArrangement,
  fontScale: number,
  kind: LayoutKind,
  window?: { width: number; height: number },
): boolean {
  if (arrangement !== 'auto') return arrangement === 'whole';

  return conversationScrollsWhole(!isTablet(kind), fontScale, window);
}

export type TalkEntry =
  | { id: string; kind: 'day'; words: string }
  | { id: string; kind: 'theirs'; text: string; at: string; where?: 'sms' | 'email' }
  | { id: string; kind: 'answer'; text: string; sentBy: string; at: string }
  | {
      id: string;
      kind: 'change';
      subject: string;
      sentBy: string;
      at: string;
      deliveries: readonly NoteDelivery[];
    };

const SUBJECT: Record<TalkLanguage, string> = {
  en: 'The start time has moved to 18:30',
  fr: 'L’heure de début passe à 18:30',
};

const EARLIER: Record<TalkLanguage, readonly { theirs: string; answer: string }[]> = {
  en: [
    {
      theirs: 'Hello, is there parking at the venue, or should we come by taxi?',
      answer: 'There is parking behind the hall, free for guests all evening.',
    },
    {
      theirs: 'Can my sister come with me? She is visiting from Lagos that weekend.',
      answer: 'Of course. We have added her to your invitation.',
    },
    {
      theirs: 'Is there a vegetarian option at dinner?',
      answer: 'Yes, choose it on your page under Menu and we will set it aside for you.',
    },
  ],
  fr: [
    {
      theirs: 'Bonjour, y a-t-il un parking sur place, ou faut-il venir en taxi ?',
      answer: 'Il y a un parking derrière la salle, gratuit pour les invités toute la soirée.',
    },
    {
      theirs: 'Ma sœur peut-elle venir avec moi ? Elle est de passage depuis Lagos ce week-end.',
      answer: 'Bien sûr. Nous l’avons ajoutée à votre invitation.',
    },
    {
      theirs: 'Y a-t-il une option végétarienne au dîner ?',
      answer: 'Oui, choisissez-la sur votre page, sous Menu, et nous la mettrons de côté.',
    },
  ],
};

const LAST_QUESTION: Record<TalkLanguage, string> = {
  en: 'Thank you. Does the new time change when the doors open?',
  fr: 'Merci. Le nouvel horaire change-t-il l’ouverture des portes ?',
};

/** The guests whose conversations sc-193351's Messages list shows, newest first; the first is sc-191235's guest. */
export const TALK_GUESTS = [
  'Chiamaka Obi',
  'Daniel Mensah',
  'Amara Nwosu',
  'Oliver Bennett',
  'Funmi Adebayo',
  'Grace Thompson',
  'Ifeanyi Eze',
  'Hannah Clarke',
  'Kemi Oladipo',
  'Samuel Okoro',
  'Zainab Bello',
  'Élodie Martin',
] as const;

export const talkGuestOf = (raw?: string) => {
  const index = Number(raw);

  return Number.isInteger(index) && index >= 0 && index < TALK_GUESTS.length ? index : 0;
};

/** A listed guest's name and mobile number; each has a number and no email address, as sc-191235's guest has. */
export function talkGuest(guest: number): { name: string; phone: string } {
  return {
    name: TALK_GUESTS[guest] ?? TALK_GUESTS[0],
    phone: `+44 7700 900${String(123 + guest).padStart(3, '0')}`,
  };
}

/** A guest's last question: sc-191235's for the first, then the earlier questions in turn. */
export function guestQuestion(language: TalkLanguage, guest: number): string {
  const questions = [LAST_QUESTION[language], ...EARLIER[language].map(({ theirs }) => theirs)];

  return questions[guest % questions.length] ?? LAST_QUESTION[language];
}

/** When it came: 18:12 for the first, seven minutes earlier for each guest after. */
export function guestAt(guest: number): string {
  const minutes = 18 * 60 + 12 - guest * 7;

  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const DAYS: Record<TalkLanguage, { before: string; today: string }> = {
  en: { before: 'Monday 14 December', today: 'Today' },
  fr: { before: 'lundi 14 décembre', today: 'Aujourd’hui' },
};

export const TALK_HOST = 'Tolu Adeyemi';
export const TALK_SEEN_AT = '19:02';

/** Sample data: a guest with a mobile number and no email address, so the change note's email is never sent and the SMS reaches them (sc-189078); a long history needs scrolling at any text size. */
export function talkEntries(
  language: TalkLanguage,
  history: TalkHistory,
  deliveries: readonly NoteDelivery[],
  guest = 0,
): readonly TalkEntry[] {
  const days = DAYS[language];
  const earlier: TalkEntry[] =
    history === 'long'
      ? [
          { id: 'day.before', kind: 'day', words: days.before },
          ...EARLIER[language].flatMap(({ theirs, answer }, index): TalkEntry[] => [
            { id: `theirs.${index}`, kind: 'theirs', text: theirs, at: `1${index}:05` },
            {
              id: `answer.${index}`,
              kind: 'answer',
              text: answer,
              sentBy: TALK_HOST,
              at: `1${index}:20`,
            },
          ]),
        ]
      : [];

  return [
    ...earlier,
    { id: 'day.today', kind: 'day', words: days.today },
    {
      id: 'change',
      kind: 'change',
      subject: SUBJECT[language],
      sentBy: TALK_HOST,
      at: '17:40',
      deliveries,
    },
    { id: 'theirs.last', kind: 'theirs', text: guestQuestion(language, guest), at: guestAt(guest) },
  ];
}

/** A draft of several paragraphs, taller than the room above the keys at 150% and more, to edit an earlier line of (sc-193359). */
export const LONG_DRAFT: Record<TalkLanguage, string> = {
  en: [
    'The doors still open at 18:00, so nothing changes if you planned to arrive early.',
    'Drinks are served in the garden from 18:00 and we sit down for dinner at 18:30.',
    'If you are coming by taxi, ask to be dropped at the side gate on Marsh Lane, which is closer to the hall.',
    'Your sister is on the list under your name, so she only needs to give it at the door.',
  ].join('\n\n'),
  fr: [
    'Les portes ouvrent toujours à 18:00, rien ne change si vous pensiez arriver en avance.',
    'Les boissons sont servies dans le jardin dès 18:00 et le dîner commence à 18:30.',
    'Si vous venez en taxi, demandez à être déposés au portail latéral de Marsh Lane, plus proche de la salle.',
    'Votre sœur figure sur la liste à votre nom : il lui suffit de le donner à l’entrée.',
  ].join('\n\n'),
};

/** sc-195818's sender: an email address no guest has, long enough to wrap at every text size. */
export const UNMATCHED_ADDRESS = 'olufunmilayo.adebayo-richardson.family@example.com';

const UNMATCHED_QUESTION: Record<TalkLanguage, string> = {
  en: 'Hello, this is Funmi’s aunt writing from my husband’s email. Is the start time still 18:30?',
  fr: 'Bonjour, c’est la tante de Funmi, j’écris depuis l’adresse de mon mari. Le début est-il toujours à 18:30 ?',
};

/** The unmatched sender's conversation: today, and the one email Soirely could not match (sc-3976). */
export function unmatchedEntries(language: TalkLanguage): readonly TalkEntry[] {
  return [
    { id: 'day.today', kind: 'day', words: DAYS[language].today },
    {
      id: 'theirs.unmatched',
      kind: 'theirs',
      text: UNMATCHED_QUESTION[language],
      at: '18:04',
      where: 'email',
    },
  ];
}

/** The guests Who is this? offers for the unmatched sender: the listed guests, each with the email address the picker shows under the name. */
export function pickableGuests(): readonly { id: string; name: string; email: string }[] {
  return TALK_GUESTS.map((name, index) => ({
    id: `guest.${index}`,
    name,
    email: `${name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/ /gu, '.')}@example.com`,
  }));
}

/** Who is this?'s search: a guest whose name holds the typed words, accents and case aside. */
export function guestsFound<Guest extends { name: string }>(
  guests: readonly Guest[],
  typed: string,
): readonly Guest[] {
  const fold = (words: string) => words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const wanted = fold(typed.trim());

  return guests.filter((guest) => fold(guest.name).includes(wanted));
}
