import { describe, expect, it } from 'vitest';

import { peopleOf } from '../guestList/eventGuests.ts';
import {
  type Guest,
  type StartDates,
  STARTS,
  type StateKey,
  countsOf,
  startOf,
  stateKeyOf,
} from '../guestList/guestListRules.ts';
import { NEW_DATES_LIST_BOARDS, NEW_DATES_TELL_BOARDS } from './NewDatesBoards.ts';
import { datesTally, withAnswer } from './newDatesRules.ts';
import { newDatesAt, newDatesGuests } from './newDatesSample.ts';
import { STORY_WORDS, newDatesWords } from './newDatesWords.ts';
import { TELL_FIGURES, TELL_STATES, opensTell, tellHref } from './tellStates.ts';

const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
const names = (guests: readonly Guest[]) =>
  datesTally(guests).waiting.map((guest) => [guest.name, guest.dates]);
const figures = (dates: StartDates) => {
  const guests = newDatesGuests(dates);
  const { coming, invited } = peopleOf(guests);

  return { coming, invited, agreed: datesTally(guests).agreed };
};
const { event } = newDatesAt('asked', 'planning', 'manager').told;

describe('who has confirmed the new dates (sc-219127)', () => {
  it('draws the story’s example: five people, two parties, one awaiting and one not asked', () => {
    expect(figures('asked')).toEqual({ coming: 5, invited: 8, agreed: 2 });
    expect(countsOf(newDatesGuests('asked')).coming).toBe(4);
    expect(names(newDatesGuests('asked'))).toEqual([
      ['Alhaji Musa Bello', 'asked'],
      ['James Whitfield', 'notAsked'],
    ]);
  });

  it('moves a guest who confirms to the confirmed parties and leaves the headcount', () => {
    const after = withAnswer(newDatesGuests('answer'));

    expect(datesTally(after).agreed).toBe(3);
    expect(names(after)).toEqual([['James Whitfield', 'notAsked']]);
    expect(peopleOf(after).coming).toBe(5);
  });

  it('lists those asked first and then those not asked, each A to Z', () => {
    expect(names(newDatesGuests('many'))).toEqual([
      ['Alhaji Musa Bello', 'asked'],
      ['Chief Mrs Folasade Okonkwo-Williams', 'asked'],
      ['Ifeoma Nwosu', 'asked'],
      ['James Whitfield', 'notAsked'],
      ['Zoë Martin', 'notAsked'],
    ]);
  });

  it('counts a new yes as one for the current dates, and nobody who is not Coming', () => {
    const [first] = newDatesGuests('all');
    if (first == null) throw new Error('the sample has nobody in it');
    const { dates: _, ...fresh } = first;

    expect(datesTally([fresh]).agreed).toBe(1);
    expect(datesTally([{ ...first, dates: 'asked', reply: 'notComing' }])).toEqual({
      agreed: 0,
      waiting: [],
    });
    expect(names(newDatesGuests('all'))).toEqual([]);
    expect(figures('all').agreed).toBe(4);
    expect(figures('nobody')).toEqual({ coming: 0, invited: 8, agreed: 0 });
  });

  it('opens each state at a wedding of its own, and the second under its own name', () => {
    expect(newDatesAt('other', 'planning', 'manager').told.event.name).toBe(
      'Zainab & Kola’s wedding',
    );
    expect(startOf('newDatesViewer', 'phone')).toMatchObject({ member: 'viewer', dates: 'asked' });
    for (const key of Object.keys(STARTS).filter((one) => one.startsWith('newDates')))
      expect(STARTS[key as StateKey].dates, key).toBeDefined();
    for (const { href } of NEW_DATES_LIST_BOARDS) {
      const state = new URL(href, 'https://demo.example').searchParams.get('state') ?? '';
      expect(stateKeyOf(state)).toBe(state);
    }
  });
});

describe('the words of the new dates (sc-219127)', () => {
  it('reads as l10n settled it', () => {
    const said = LANGUAGES.map((language) => {
      const words = newDatesWords(language);

      return [words.headcount(5, 8, true), words.confirmed(2, event), words.days(event)];
    });

    expect(said).toEqual([
      [
        'Coming (people): 5 of 8 invited',
        '2 guest parties confirmed for the new dates',
        'Thu 5 to Sun 8 Nov',
      ],
      [
        'Asistencia (personas): 5 de 8 con invitación',
        '2 grupos de invitados han confirmado las nuevas fechas',
        'Del jue 5 al dom 8 nov',
      ],
      [
        'Présences (personnes)\u00a0: 5 sur 8 avec invitation',
        '2 groupes d’invités ont confirmé leur présence aux nouvelles dates',
        'Du jeu. 5 au dim. 8 nov.',
      ],
      [
        'Presenças (pessoas): 5 de 8 com convite',
        '2 grupos de convidados confirmaram a presença nas novas datas',
        'De quinta, 5 até domingo, 8/11',
      ],
    ]);
  });

  it('keeps today’s words until the question has gone, and says one date of one day', () => {
    const words = newDatesWords('en');
    const oneDay = newDatesAt('oneDay', 'planning', 'manager').told.event;

    expect(words.headcount(5, 8, false)).toBe('5 coming of 8 invited');
    expect(words.confirmed(1, oneDay)).toBe('1 guest party confirmed for the new date');
    expect(words.title(oneDay)).toBe('Yet to confirm the new date');
    expect(words.days(oneDay)).toBe('Thu 5 Nov');
  });

  it('has every sentence in the four languages, with a plural for each form they use', () => {
    const base = (language: (typeof LANGUAGES)[number]) =>
      new Set(
        Object.keys(STORY_WORDS[language]).map((key) => key.replace(/_(one|many|other)$/u, '')),
      );
    for (const language of LANGUAGES) {
      expect(base(language)).toEqual(base('en'));
      const counted = Object.keys(STORY_WORDS[language]).filter((key) => key.endsWith('_other'));
      if (language !== 'en')
        for (const key of counted)
          expect(STORY_WORDS[language]).toHaveProperty(key.replace('_other', '_many'));
    }
  });
});

describe('the cost of asking (sc-219127)', () => {
  it('counts the extra credits in the total, and says nothing where there are none', () => {
    const { tellAsked, tellAskedLonger, tellAskedOneLonger } = TELL_FIGURES;

    expect([tellAsked.credits, tellAsked.longer]).toEqual([43, null]);
    for (const one of [tellAskedLonger, tellAskedOneLonger])
      expect(one.credits - tellAsked.credits).toBe(one.longer?.credits);
    expect(tellAskedLonger.credits).toBe(65);
    expect(NEW_DATES_TELL_BOARDS).toHaveLength(TELL_STATES.length * LANGUAGES.length);
  });

  it('says the two dates of the message in each language', () => {
    expect(LANGUAGES.map((language) => newDatesWords(language).longDays(event))).toEqual([
      'Thursday 5 to Sunday 8 November',
      'jueves 5 – domingo 8 de noviembre',
      'jeudi 5 – dimanche 8 novembre',
      'quinta-feira, 5 – domingo, 8 de novembro',
    ]);
  });

  it('opens again only from its own link', () => {
    const link = `exp://127.0.0.1:8081/--${tellHref('tellAskedLonger')}`;

    expect(TELL_STATES.filter((state) => opensTell(link, state))).toEqual(['tellAskedLonger']);
    expect(opensTell(`${link}&words=fr`, 'tellAskedLonger')).toBe(true);
    expect(opensTell(link.replace('write-to-guests', 'guest-list'), 'tellAskedLonger')).toBe(false);
  });
});
