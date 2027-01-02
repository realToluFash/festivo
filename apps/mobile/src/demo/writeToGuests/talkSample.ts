import type { Entry, Talk, Talks } from './talks.ts';
import type { Channel } from './writeRules.ts';
import { WRITER, emailOf } from './writeSample.ts';

const guest = (at: string, by: Channel, words: string): Entry => ({ kind: 'guest', at, by, words });
const answer = (at: string, words: string, seen: string | null): Entry => ({
  kind: 'answer',
  at,
  by: 'email',
  words,
  who: WRITER,
  seen,
});
const invited = (seen: string): Entry => ({
  kind: 'invitation',
  at: '2026-10-01T10:00:00Z',
  by: 'email',
  who: WRITER,
  seen,
});

export const AMARA: Talk = {
  id: 'amara-okafor',
  name: 'Amara Okafor',
  matched: true,
  address: 'amara.okafor@example.com',
  by: 'email',
  waiting: true,
  done: null,
  entries: [
    invited('2026-10-01T17:20:00Z'),
    guest(
      '2026-10-02T18:48:00Z',
      'email',
      'Thank you! We would love to come. Is there a hotel near the venue?',
    ),
    answer(
      '2026-10-03T09:05:00Z',
      'Yes, there are three within a ten minute walk. I will send you the list.',
      '2026-10-03T09:31:00Z',
    ),
    guest('2026-10-14T11:20:00Z', 'email', 'We have booked two nights. Thank you, Folake.'),
    answer('2026-10-14T11:40:00Z', 'Lovely. See you on the Thursday.', '2026-10-14T12:02:00Z'),
    guest('2026-10-20T14:31:00Z', 'email', 'What time should we arrive on the Thursday?'),
    answer('2026-10-20T15:02:00Z', 'From 17:00. It starts at 18:00.', '2026-10-20T15:20:00Z'),
    guest('2026-10-24T08:12:00Z', 'email', 'Can we bring our daughter? She is four.'),
  ],
};

export const AMARA_LONG: Talk = {
  ...AMARA,
  address: 'amara.chidinma.okafor-nwachukwu@postgraduates.example.com',
};

export const UNKNOWN: Talk = {
  id: 'unknown',
  name: null,
  matched: false,
  address: '+44 7700 900187',
  by: 'sms',
  waiting: true,
  done: null,
  entries: [guest('2026-10-21T12:26:00Z', 'sms', 'Is there parking at the venue?')],
};

export const KWAME: Talk = {
  id: 'kwame-mensah',
  name: 'Kwame Mensah',
  matched: true,
  address: '+1 212 555 0143',
  by: 'whatsapp',
  waiting: false,
  done: { by: WRITER, at: '2026-10-02T17:40:00Z' },
  entries: [
    invited('2026-10-01T16:12:00Z'),
    guest('2026-10-02T16:20:00Z', 'whatsapp', 'Thank you, see you both there.'),
  ],
};

export const KWAME_ANSWERED: Talk = {
  ...KWAME,
  entries: [
    ...KWAME.entries,
    {
      kind: 'answer',
      at: '2026-10-24T08:40:00Z',
      by: 'whatsapp',
      words: 'The shuttle leaves at 17:15.',
      who: WRITER,
      seen: null,
      waitsUntil: '09:00',
    },
  ],
};

export const UNNAMED: Talk = {
  id: 'unnamed',
  name: null,
  matched: true,
  address: '+44 7700 900142',
  by: 'sms',
  waiting: true,
  done: null,
  entries: [guest('2026-10-24T08:20:00Z', 'sms', 'Which entrance is nearest to the car park?')],
};

/** A conversation whose end is not as tall as its heading at larger text (#228612). */
export const INES: Talk = {
  id: 'ines-duarte',
  name: 'Inês Duarte',
  matched: true,
  address: 'ines.duarte@example.com',
  by: 'email',
  waiting: true,
  done: null,
  entries: [guest('2026-10-24T08:26:00Z', 'email', 'Is there parking?')],
};

export const TALKS: Talks = [AMARA, UNKNOWN, KWAME];

const answered = (
  name: string,
  at: string,
  by: Channel,
  words: string,
  address = emailOf(name),
): Talk => ({
  id: name,
  name,
  matched: true,
  address,
  by,
  waiting: false,
  done: null,
  entries: [guest(at, by, words)],
});

export const MORE_TALKS: Talks = [
  ...TALKS,
  answered('Ifeoma Nwosu', '2026-10-02T14:02:00Z', 'email', 'We will be there, all four of us.'),
  answered('João Almeida', '2026-10-01T18:15:00Z', 'email', 'Obrigado! Até lá.'),
  answered(
    'Laila Rahman',
    '2026-10-01T16:40:00Z',
    'sms',
    'Lovely, thank you both.',
    '+44 7700 900119',
  ),
  answered('Imani Njoroge', '2026-10-01T11:05:00Z', 'email', 'Can’t wait. See you in November!'),
];

const QUESTIONS = [
  'Is there parking at the venue?',
  'Can we bring our daughter? She is four.',
  'What time should we arrive?',
] as const;
const HOUR = 60 * 60 * 1000;

/** As many guests of an ordinary event waiting as its Overview counts. */
export function talksOf(
  guests: readonly { id: string; name: string; email: string | null }[],
  waiting: number,
  now: string,
): Talks {
  const writers = guests.filter((one) => one.email != null && one.name !== '');

  return writers.slice(0, waiting).map(({ id, name, email }, at) => ({
    id,
    name,
    matched: true,
    address: email ?? '',
    by: 'email',
    waiting: true,
    done: null,
    entries: [
      guest(
        new Date(Date.parse(now) - (at + 1) * HOUR).toISOString(),
        'email',
        QUESTIONS[at % QUESTIONS.length] ?? QUESTIONS[0],
      ),
    ],
  }));
}
