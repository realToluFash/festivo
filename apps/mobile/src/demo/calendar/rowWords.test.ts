import { describe, expect, it } from 'vitest';

import { BUSY, type Diary, LAGOS, LONDON, NEW_YORK, ONE_PAUSED, USUAL } from './calendarSample.ts';
import {
  type Language,
  cellAloud,
  farOff,
  hiddenHere,
  hiddenSaid,
  milestoneTitle,
  rowTitle,
  speechIn,
} from './calendarSpeech.ts';
import { STORY } from './calendarStory.ts';
import { type Show, countsOf, daysOf, sharedNames } from './dayRules.ts';
import { type RowWords, rowWords } from './rowWords.ts';

interface Asked {
  diary?: Diary;
  show?: Show;
  now?: string;
  today?: string;
  reader?: string;
  language?: Language;
}

function said(
  day: string,
  nth: number,
  { diary = USUAL, show = 'all', now = '2026-10-24T08:41:00Z', ...rest }: Asked = {},
): RowWords {
  const { today = now.slice(0, 10), reader = LONDON, language = 'en' } = rest;
  const speech = speechIn(language);
  const row = daysOf(diary, show, (one) => rowTitle(one, speech), 'en-GB').get(day)?.[nth];
  if (row == null) throw new Error(`Nothing is ${nth} on ${day}.`);

  return rowWords(row, {
    speech,
    show,
    now: new Date(now),
    today,
    reader,
    shared: sharedNames(diary),
  });
}

describe('a row', () => {
  it('says what it is, its state, where it is, its day and its hour', () => {
    expect(said('2026-11-05', 0)).toEqual({
      title: 'Adaeze & Tunde’s wedding starts',
      chip: { words: 'Published', look: 'quiet' },
      below: 'The Ashcombe Rooms, London',
      after: 'day 1 of 3',
      due: null,
      yours: null,
      aloud:
        'Adaeze & Tunde’s wedding starts, Published, The Ashcombe Rooms, London, day 1 of 3, 17:00',
    });
  });

  it('says Happening now aloud where it shows it, and nowhere else', () => {
    const at = { diary: ONE_PAUSED, now: '2026-10-30T19:40:00Z' };

    expect(said('2026-10-30', 0, at).chip).toEqual({ words: 'Happening now', look: 'now' });
    expect(said('2026-10-30', 0, at).aloud).toContain('Happening now');
    expect(said('2026-10-31', 0, at).chip).toBeNull();
    expect(said('2026-10-31', 0, at).aloud).not.toContain('Happening now');
  });

  it('names the venue where two events the reader can read share a name', () => {
    expect(said('2026-11-21', 0, { diary: BUSY })).toMatchObject({
      below: 'Farida & Ekene’s wedding',
      after: 'Tamarind Court, London',
    });
    expect(said('2026-11-21', 2, { diary: BUSY }).after).toBeNull();
  });

  it('drops You where every row is the reader’s, and says there what is due today', () => {
    expect(said('2026-10-24', 1)).toMatchObject({ chip: { words: 'You' }, due: null });
    expect(said('2026-10-24', 0, { show: 'needs' })).toMatchObject({
      chip: null,
      due: { words: 'Due today', late: false },
    });
  });

  it('says how late it is under either choice', () => {
    expect(said('2026-10-22', 0).due).toEqual({ words: '2 days overdue', late: true });
    expect(said('2026-10-22', 0, { show: 'needs', now: '2026-10-23T08:00:00Z' }).due?.words).toBe(
      '1 day overdue',
    );
  });

  it('says Overdue alone while it is the hour that has passed', () => {
    const [first, ...rest] = USUAL.milestones;
    if (first == null) throw new Error('The sample has nothing due.');
    const timed = { ...first, at: `${first.day}T09:00:00Z` };

    expect(
      said(first.day, 0, {
        diary: { ...USUAL, milestones: [timed, ...rest] },
        now: `${first.day}T10:00:00Z`,
      }).due,
    ).toEqual({ words: 'Overdue', late: true });
  });
});

describe('a reader on another clock', () => {
  it('has their own day and hour for one end of a longer booking', () => {
    const { yours, aloud } = said('2026-10-31', 0, { reader: NEW_YORK });

    expect(yours).toEqual({
      city: 'London time',
      words: 'Fri 30 Oct, 21:00 your\u00a0time',
      single: true,
    });
    expect(aloud).toBe(
      'Ireti at 40 ends, Published, Calloway House, London, day 2 of 2. London time. Finishes on Saturday 31 October at 01:00. Your time. Finishes on Friday 30 October at 21:00.',
    );
  });

  it('has a moment of the day without calling it a start', () => {
    expect(said('2026-11-05', 1, { reader: NEW_YORK }).aloud).toBe(
      'Run of show begins, Adaeze & Tunde’s wedding. London time. Thursday 5 November at 18:00. Your time. Thursday 5 November at 13:00.',
    );
  });

  it('has a one-day booking’s date once where both ends share it', () => {
    const { yours, aloud } = said('2026-11-28', 0, { reader: NEW_YORK });

    expect(yours?.words).toBe('Sat 28 Nov, 13:30 to 18:30 your\u00a0time');
    expect(aloud).toMatch(
      /London time\. Saturday 28 November, 18:30 to 23:30\. Your time\. Saturday 28 November\. Starts at 13:30\. Finishes at 18:30\.$/u,
    );
  });

  const across: Record<Language, readonly [string, string]> = {
    en: [
      'Sat 28 Nov, 19:30 to Sun 29 Nov, 00:30 your\u00a0time',
      'London time. Saturday 28 November, 18:30 to 23:30. Your time. Starts on Saturday 28 November at 19:30. Finishes on Sunday 29 November at 00:30.',
    ],
    es: [
      'del sáb, 28 nov, a las 19:30 al dom, 29 nov, a las 00:30 (su hora local)',
      'Hora de Londres. Sábado, 28 de noviembre, de 18:30 a 23:30. Su hora local. Inicio, sábado, 28 de noviembre, 19:30. Fin, domingo, 29 de noviembre, 00:30.',
    ],
    fr: [
      'du sam. 28 nov. à 19:30 au dim. 29 nov. à 00:30 (votre heure locale)',
      'Heure de Londres. Samedi 28 novembre, de 18:30 à 23:30. Votre heure locale. Début le samedi 28 novembre à 19:30. Fin le dimanche 29 novembre à 00:30.',
    ],
    pt: [
      'de sábado, 28/11, às 19:30 a domingo, 29/11, às 00:30 (no seu fuso horário)',
      'Hora de Londres. Sábado, 28 de novembro, das 18:30 às 23:30. No seu fuso horário. Início, sábado, 28 de novembro, 19:30. Fim, domingo, 29 de novembro, 00:30.',
    ],
  };

  it.each(Object.entries(across))(
    'has both dates across midnight, in %s',
    (language, [line, heard]) => {
      const { yours, aloud } = said('2026-11-28', 0, {
        reader: LAGOS,
        language: language as Language,
      });

      expect(yours?.words).toBe(line);
      expect(aloud.endsWith(heard)).toBe(true);
    },
  );

  it('says one o’clock in the singular in Portuguese, at either end by itself', () => {
    const [party] = USUAL.events.filter(({ startsAt }) => startsAt.startsWith('2026-11-28'));
    if (party == null) throw new Error('The sample has no booking on 28 November.');
    const event = { ...party, startsAt: '2026-11-28T01:30:00Z', endsAt: '2026-11-28T03:00:00Z' };
    const { aloud } = said('2026-11-28', 0, {
      diary: { ...USUAL, events: [event], milestones: [], meetings: [] },
      reader: 'Atlantic/Azores',
      language: 'pt',
    });

    expect(aloud).toContain('Sábado, 28 de novembro, da 01:30 às 03:00.');
  });

  it('says the year of another year aloud, as it shows it', () => {
    const { yours, aloud } = said('2026-11-28', 0, { reader: NEW_YORK, today: '2025-12-30' });

    expect(yours?.words).toContain('28 Nov 2026');
    expect(aloud).toContain('Saturday, 28 November 2026, 18:30 to 23:30.');
  });

  it('has no line for a day with no hour, nor on the same clock', () => {
    expect(said('2026-11-06', 0, { reader: NEW_YORK }).yours).toBeNull();
    expect(said('2026-10-24', 0, { reader: NEW_YORK }).yours).toBeNull();
    expect(said('2026-10-30', 0, { reader: 'Europe/Lisbon' }).yours).toBeNull();
  });
});

describe('a day of the month aloud', () => {
  const aloud = (day: string, show: Show = 'all') => {
    const speech = speechIn('en');
    const rows = daysOf(USUAL, show, (row) => rowTitle(row, speech), 'en-GB').get(day) ?? [];

    return cellAloud(day, '2026-10-24', countsOf(rows, new Date('2026-10-24T08:41:00Z')), speech);
  };

  it('counts each kind once, and calls a milestone other only beside the reader’s own', () => {
    expect(aloud('2026-10-24')).toBe('Saturday 24 October, today, 1 needs you, 1 other milestone');
    expect(aloud('2026-10-22')).toBe('Thursday 22 October, 1 overdue');
    expect(aloud('2026-11-05')).toBe('Thursday 5 November, 1 event, 2 milestones');
  });

  it('says nothing of what Show hides', () => {
    expect(aloud('2026-10-24', 'events')).toBe('Saturday 24 October, today');
  });
});

describe('what is hidden, under the toolbar', () => {
  it('names consultations only where the month has some', () => {
    const speech = speechIn('en');

    expect(hiddenHere('all', true, speech)).toBeNull();
    expect(hiddenHere('events', false, speech)).toBe('Milestones are hidden.');
    expect(hiddenHere('needs', true, speech)).toBe(
      'Events and other milestones are hidden. Consultations are also hidden.',
    );
  });
});

describe('the Calendar in Spanish, French and Portuguese', () => {
  const OTHERS = ['es', 'fr', 'pt'] as const;
  const plain = (words: string) => words.replace(/\s/gu, ' ');

  it('has every line of its own in each of them', () => {
    const familyOf = (key: string) => key.replace(/_(one|other|many)$/u, '');
    const english = new Set(Object.keys(STORY.en).map(familyOf));

    for (const language of OTHERS) {
      const own = new Set(Object.keys(STORY[language]).map(familyOf));
      expect([...english].filter((key) => !own.has(key))).toEqual(
        // Portuguese has each hour's own article instead.
        language === 'pt' ? ['fromTo'] : [],
      );
    }
  });

  it('counts one, two and a million by each language’s own rule', () => {
    const counts = [1, 2, 1_000_000];
    const hidden = (language: Language) =>
      counts.map((events) =>
        plain(hiddenSaid({ events, milestones: 0, meetings: 0 }, speechIn(language))),
      );

    expect(OTHERS.map(hidden)).toEqual([
      ['Se oculta 1 evento.', 'Se ocultan 2 eventos.', 'Se ocultan 1.000.000 de eventos.'],
      ['1 événement masqué.', '2 événements masqués.', '1 000 000 d’événements masqués.'],
      ['1 evento oculto.', '2 eventos ocultos.', '1 000 000 de eventos ocultos.'],
    ]);
  });

  it('names the app’s own dates as Today does, and leaves a host’s own milestone as typed', () => {
    const titles = ['Replies close', 'Share tables', 'Fireworks'];
    const inSpanish = titles.map((title) => milestoneTitle(title, 'es'));

    expect(inSpanish).toEqual(['Fin del plazo de respuesta', 'Compartir las mesas', 'Fireworks']);
    expect(titles.map((title) => milestoneTitle(title, 'en'))).toEqual(titles);
    expect(said('2026-10-26', 0, { language: 'pt' }).title).toBe('Fim do prazo de resposta');
  });

  it('says yesterday in a word', () => {
    expect(OTHERS.map((language) => farOff(-1, speechIn(language)))).toEqual([
      'ayer',
      'hier',
      'ontem',
    ]);
  });
});
