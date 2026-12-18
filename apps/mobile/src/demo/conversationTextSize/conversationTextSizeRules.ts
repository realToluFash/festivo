import { isTablet, type LayoutKind } from '../../layout/classify.ts';
import { HEAD_SCROLLS_FROM } from '../../layout/titleFit.ts';
import type { NoteDelivery } from '../changeNoteMarks/changeNoteMarksRules.ts';

export type TalkLanguage = 'en' | 'fr';
export type TalkHistory = 'short' | 'long';
export type TalkArrangement = 'auto' | 'whole' | 'pinned';

export const TALK_LANGUAGES: readonly { key: TalkLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'fr', label: 'Français' },
];

export const TALK_HISTORIES: readonly { key: TalkHistory; label: string }[] = [
  { key: 'short', label: 'The change note only' },
  { key: 'long', label: 'History that scrolls' },
];

export const TALK_ARRANGEMENTS: readonly { key: TalkArrangement; label: string }[] = [
  { key: 'auto', label: 'By this phone’s text size' },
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

export const talkLanguageOf = (raw?: string) => oneOf(TALK_LANGUAGES, raw, 'en');
export const talkHistoryOf = (raw?: string) => oneOf(TALK_HISTORIES, raw, 'short');
export const talkArrangementOf = (raw?: string) => oneOf(TALK_ARRANGEMENTS, raw, 'auto');

/**
 * Whether the header, the transcript, the reply notice and the answer field share one scroll: on a phone from the text size the assistant's header scrolls from (1.35), so Android 150% and 200% and iOS's accessibility sizes all do (sc-191235). A tablet keeps its pinned header and reply at every size.
 */
export function wholeScroll(
  arrangement: TalkArrangement,
  fontScale: number,
  kind: LayoutKind,
): boolean {
  if (arrangement !== 'auto') return arrangement === 'whole';

  return !isTablet(kind) && fontScale >= HEAD_SCROLLS_FROM;
}

/** Where the scroll lands on opening, in one scroll: the newest entry's foot at the foot of the view, the reply notice and field just below it; never above the top. */
export function landingOffset(newestFoot: number, inSight: number, gap: number): number {
  return Math.max(0, newestFoot + gap - inSight);
}

export type TalkEntry =
  | { id: string; kind: 'day'; words: string }
  | { id: string; kind: 'theirs'; text: string; at: string }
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

const DAYS: Record<TalkLanguage, { before: string; today: string }> = {
  en: { before: 'Monday 14 December', today: 'Today' },
  fr: { before: 'lundi 14 décembre', today: 'Aujourd’hui' },
};

export const TALK_GUEST = 'Chiamaka Obi';
export const TALK_PHONE = '+44 7700 900123';
export const TALK_HOST = 'Tolu Adeyemi';
export const TALK_SEEN_AT = '19:02';

/** Sample data: a guest with a mobile number and no email address, so the change note's email is never sent and the SMS reaches them (sc-189078); a long history needs scrolling at any text size. */
export function talkEntries(
  language: TalkLanguage,
  history: TalkHistory,
  deliveries: readonly NoteDelivery[],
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
    { id: 'theirs.last', kind: 'theirs', text: LAST_QUESTION[language], at: '18:12' },
  ];
}
