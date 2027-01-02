import { describe, expect, it } from 'vitest';

import { LANGUAGES } from '../addingGuests/addingGuestsWords.ts';
import { speechIn } from '../todayHome/todayHomeSpeech.ts';
import { cueAsOf, keptAt, knownUntil, readOf } from './eventsHomeReads.ts';
import {
  type Listed,
  cueOf,
  eventsOfTile,
  figuresOf,
  homeOf,
  pageOf,
  piecesOf,
  rangeFault,
  resultsOf,
  rowStepOf,
  stepOf,
  totalsOf,
} from './eventsHomeRules.ts';
import { type StateName, startOf } from './eventsHomeStates.ts';
import { EVENTS_STORY } from './eventsHomeStory.ts';
import {
  arrivedWords,
  awayWords,
  cardTags,
  comingWords,
  countAsOfWords,
  cueLines,
  daysWords,
  filterWords,
  footWords,
  groupsWords,
  guideWords,
  matchesWords,
  nextWords,
  noMatchWords,
  offlineWords,
  placeWords,
  stillWords,
  story,
  summaryWords,
  tagOf,
  tileWords,
  waitingWords,
} from './eventsHomeWords.ts';

const en = speechIn('en');

/** What a state's page says, card and rows, without drawing it. */
function read(name: StateName, speech = en) {
  const start = startOf(name);
  const now = new Date(start.at);
  const { can, reads } = start;
  const home = homeOf(start.events, now, speech.locale);
  const line = (event: Listed, card: boolean) => {
    const run = readOf(reads, `runs.${event.id}`);
    const people = readOf(reads, `people.${event.id}`);
    const cue = cueOf(event, knownUntil(run, now), now, can);
    const step = (card ? stepOf : rowStepOf)(event, now, can);
    const figures = figuresOf(event, knownUntil(people, now), can);
    const old = cue == null ? null : cueAsOf(run, now);
    const lines = cue == null ? [] : cueLines(cue, event, now, speech);
    const count =
      figures == null
        ? []
        : figures.kind === 'replies'
          ? [comingWords(figures.coming, speech), waitingWords(figures.waiting, speech)]
          : [arrivedWords(figures, speech)];
    const asOf = figures?.kind === 'replies' ? null : keptAt(people);
    const next = step?.kind === 'next' ? nextWords(event, step, now, speech) : null;

    return [
      ...(cue != null
        ? card
          ? lines
          : lines.slice(0, 1)
        : step == null
          ? []
          : next != null
            ? card
              ? [next.title, next.when]
              : [next.row]
            : step.kind === 'next'
              ? []
              : Object.values(guideWords(step, speech)).filter((words) => words != null)),
      ...(old == null ? [] : [offlineWords(old, now, speech, event.zone)]),
      ...count,
      ...(figures == null || asOf == null ? [] : [countAsOfWords(asOf, event, now, speech)]),
    ];
  };
  const events = home[start.tab];

  return {
    summary: summaryWords(home, speech),
    counts: [home.upcoming.length, home.drafts.length, home.past.length],
    totals: totalsOf(home, can),
    names: events.map(({ name: of }) => of),
    tags: events[0] == null ? [] : cardTags(events[0], now, speech).map(({ words }) => words),
    card: events[0] == null ? [] : line(events[0], true),
    rows: events.slice(1).map((event) => line(event, false)),
    away: events.map((event) => awayWords(event, now, speech)),
  };
}

describe('the list, as each drawing has it', () => {
  it('opens on Saturday with three ahead and one draft', () => {
    const { summary, counts, totals, names, tags, card, rows, away } = read('upcomingTab');

    expect(summary).toBe('3 upcoming · 1 draft');
    expect(counts).toEqual([3, 1, 13]);
    expect(totals).toEqual({ invited: 202, coming: 127, replied: 159, waiting: 43 });
    expect(names).toEqual([
      'Ireti at 40',
      'Adaeze & Tunde’s wedding',
      'Ire Events end-of-year party',
    ]);
    expect(tags).toEqual(['Published', 'in 6 days']);
    expect(card).toEqual([
      'Next up: Give final numbers to the kitchen',
      'Thu 22 Oct · 2 days ago',
      '31 coming',
      '22 haven’t replied',
    ]);
    expect(rows).toEqual([
      ['Next up: Picks close · today', '96 coming', '21 haven’t replied'],
      ['Next up: Picks close · Tue 10 Nov'],
    ]);
    expect(away).toEqual(['in 6 days', 'in 12 days', 'in 35 days']);
  });

  it('puts a draft whose end has passed first, with its dates to change', () => {
    const { summary, counts, names, tags, card, rows } = read('draftEnded');

    expect(summary).toBe('3 upcoming · 2 drafts');
    expect(counts).toEqual([3, 2, 13]);
    expect(names).toEqual(['Kemi & Jide’s vow renewal', 'Bisi & Kola’s engagement']);
    expect(tags).toEqual(['Draft']);
    expect(card).toEqual([
      'This event’s end has passed, so it cannot be made live. Change its dates first.',
      'Change dates',
    ]);
    expect(rows).toEqual([['Guests can’t be invited until this event is live.', 'Make live']]);
  });

  it('tells somebody who may only view the same, with no way to act', () => {
    const { card, rows } = read('draftsViewed');

    expect(card).toEqual([
      'This event’s end has passed, so it cannot be made live. Someone who can edit this event can change its dates.',
    ]);
    expect(rows).toEqual([['Guests can’t be invited until this event is live.']]);
    expect(read('pausedViewed').card.slice(0, 1)).toEqual([
      'Guests cannot reply or change anything until the event resumes.',
    ]);
    expect(read('pausedLead').card).toContain('Review pause');
  });

  it('keeps Past in the order things ended in, and says a called-off event’s two dates', () => {
    const { names, counts } = read('pastTab');
    const { events, at } = startOf('pastTab');
    const days = homeOf(events, new Date(at), 'en-GB').past.map((event) =>
      daysWords(event, new Date(at), en),
    );

    expect(counts[2]).toBe(13);
    expect(names.slice(2, 5)).toEqual([
      'Halden Bank autumn gala',
      'Okonkwo family reunion',
      'Baby shower for Simi',
    ]);
    expect(days[3]).toBe('Planned for Fri 25 to Sun 27 Sept · Called off on Wed 9 Sept');
    expect(days[7]).toBe('Planned for Sat 27 Jun · Called off on Mon 22 Jun');
    expect(days[12]).toBe('Saturday 20 Dec 2025');
  });

  it('gives a card the run of show’s cue, and a member without it the Timeline’s step', () => {
    expect(read('beforeFirstItem').card).toEqual([
      'Next · Welcome drinks · 18:00',
      '0 of 118 arrived',
    ]);
    expect(read('nowAndNext')).toMatchObject({
      summary: '1 happening now · 2 upcoming · 1 draft',
      counts: [3, 1, 14],
      totals: { invited: 277, coming: 182, replied: 204, waiting: 73 },
      tags: ['Happening now', 'Day 1 of 3'],
      card: [
        'Now · Welcome drinks · until 19:00',
        'Next · Grand entrance · 19:30',
        '41 of 118 arrived',
      ],
      away: [null, 'in 9 days', 'in 23 days'],
    });
    expect(read('lastItem').card).toEqual([
      'Now · Family photographs · until 17:30',
      '112 of 118 arrived',
    ]);
    expect(read('programmeDone')).toMatchObject({
      tags: ['Happening now', 'Day 2 of 3'],
      card: [
        'Next up: Adaeze & Tunde’s wedding ends',
        'Sat 7 Nov, 15:00 · in 1 day',
        '112 of 118 arrived',
      ],
    });
    expect(read('memberOnly')).toMatchObject({
      totals: null,
      card: ['Next up: Adaeze & Tunde’s wedding ends', 'Sat 7 Nov, 15:00 · in 2 days'],
      rows: [[], ['Next up: Picks close · Tue 10 Nov']],
    });
  });

  it('leaves the step out where nothing is ahead, and takes the fixed hour where the run is unread', () => {
    expect(read('noProgramme')).toMatchObject({
      summary: '1 happening now · 1 upcoming · 1 draft',
      counts: [2, 1, 15],
      totals: { invited: 135, coming: 71, replied: 78, waiting: 57 },
      tags: ['Happening now'],
      card: ['37 checked in at the door'],
      rows: [
        [
          'Next up: Give final numbers to the kitchen · Sat 21 Nov',
          '71 coming',
          '57 haven’t replied',
        ],
      ],
    });
    expect(read('programmeNotRead').card).toEqual([
      'Next up: Fireworks',
      'Thu 5 Nov, 22:15 · today',
      '41 of 118 arrived',
    ]);
    expect(read('twoNotRead').rows[0]).toEqual(['38 of 52 arrived']);
  });

  it('gives two events under way a cue and a count each, and the row one cue only', () => {
    expect(read('twoOn')).toMatchObject({
      summary: '2 happening now · 2 upcoming · 1 draft',
      counts: [4, 1, 14],
      totals: { invited: 339, coming: 234, replied: 261, waiting: 78 },
      card: ['Next · Grand entrance · 19:30', '96 of 118 arrived'],
    });
    expect(read('twoOn').rows[0]).toEqual([
      'Now · Drinks reception · until 19:45',
      '38 of 52 arrived',
    ]);
    expect(read('rowNext').card).toEqual([
      'Now · Grand entrance · until 19:50',
      'Next · Speeches · 19:50',
      '104 of 118 arrived',
    ]);
    expect(read('rowNext').rows[0]).toEqual([
      'Next · Dinner is served · 19:45',
      '47 of 52 arrived',
    ]);
  });

  it('dates each kept read by its own time', () => {
    expect(read('cueKept').card).toContain('Offline · as of 18:07');
    expect(read('cueKeptOvernight').card).toEqual([
      'Next · Family lunch · 13:00',
      'Offline · as of Thursday 5 Nov at 23:52',
      '110 of 118 arrived',
    ]);
    expect(read('oneNotAnswering').card).toHaveLength(2);
    expect(read('oneNotAnswering').rows[0]).toContain('Offline · as of 19:06');
    expect(read('offlineTwo').card).toEqual([
      'Next · Grand entrance · 19:30',
      'Offline · as of 19:11',
      '96 of 118 arrived',
      'Arrivals as of 19:08',
    ]);
    expect(read('offlineTwo').rows[0]).toEqual([
      'Now · Drinks reception · until 19:45',
      'Offline · as of 19:12',
      '38 of 52 arrived',
      'Arrivals as of 19:10',
    ]);
    expect(read('cuesBack').rows[0]).toEqual([
      'Now · Drinks reception · until 19:45',
      '38 of 52 arrived',
      'Arrivals as of 19:10',
    ]);
    expect(read('countKept').rows[0]).toEqual([
      'Now · Drinks reception · until 19:45',
      '38 of 52 arrived',
      'Arrivals as of 19:10',
    ]);
    expect(read('countKeptOvernight').card).toContain('Arrivals as of Thursday 5 Nov at 23:50');
  });

  it.each([
    ['en', 'Arrivals as of 01:00', 'Arrivals as of Wednesday 30 Sept at 01:00'],
    ['es', 'Llegadas hasta 01:00', 'Llegadas hasta el miércoles, 30 sept, 01:00'],
    ['fr', 'Arrivées jusqu’à 01:00', 'Arrivées jusqu’au mercredi 30 sept. à 01:00'],
    ['pt', 'Chegadas até 01:00', 'Chegadas até quarta-feira, 30/09, 01:00'],
  ] as const)('says 01:00 on a row, the same day and the day before, in %s', (of, same, before) => {
    const speech = speechIn(of);

    expect(read('countKeptAtOne', speech).rows[0]?.at(-1)).toBe(same);
    expect(read('countKeptSinceWednesday', speech).rows[0]?.at(-1)).toBe(before);
  });

  it('has the replies back with nobody down as coming, and no line where the figures were never read', () => {
    expect(read('nobodyComing').rows[0]).toEqual([
      'Now · Drinks reception · until 19:45',
      '0 coming',
      '62 haven’t replied',
    ]);
    expect(read('countNotRead').rows[0]).toEqual(['Now · Drinks reception · until 19:45']);
  });

  it('counts people, companions among them, in the tile', () => {
    const totals = read('nobodyReplied').totals;

    expect(totals).toEqual({ invited: 25, coming: 0, replied: 0, waiting: 25 });
    if (totals == null) return;
    expect(tileWords('invited', totals, en).said).toBe(
      'People invited, 25. 0 coming. Shows events with invited guests.',
    );
    expect(tileWords('invited', { ...totals, invited: 2606 }, en).figure).toBe('2,606');
  });

  it('keeps the wait and the match, not a tag its tab already says', () => {
    const { events, at } = startOf('pausedRow');
    const [, , paused] = homeOf(events, new Date(at), 'en-GB').upcoming;

    expect(paused == null ? null : tagOf(paused, 'tab', en)).toEqual({
      kind: 'stage',
      words: 'Paused',
    });
    const [first] = homeOf(events, new Date(at), 'en-GB').upcoming;
    expect(first == null ? null : tagOf(first, 'tab', en)).toBeNull();
    expect(first == null ? null : tagOf(first, 'results', en)?.words).toBe('Published');
  });

  it('narrows to the events a tile counts', () => {
    const { events, at } = startOf('waitingOnReplies');

    expect(
      eventsOfTile(homeOf(events, new Date(at), 'en-GB'), 'replied').map(({ name }) => name),
    ).toEqual(['Ireti at 40', 'Adaeze & Tunde’s wedding']);
  });
});

function found(name: StateName, speech = en) {
  const { events, query, filters, at } = startOf(name);
  const results = resultsOf(events, query, filters, new Date(at), 'en-GB');
  if (results == null) throw new Error('nothing is searched');

  return {
    said: matchesWords(results, speech),
    groups: groupsWords(results, speech),
    names: results.groups.flatMap((group) => group.events.map((event) => event.name)),
    button: filterWords(filters, new Date(at), speech).button,
  };
}

describe('search and filter', () => {
  it('finds what each drawing finds', () => {
    expect(found('searchVenue')).toMatchObject({
      said: '2 matches across all events',
      groups: '1 upcoming · 1 past',
      names: ['Ire Events end-of-year party', 'Lucia & Mateo’s engagement'],
    });
    expect(found('searchNames')).toMatchObject({
      said: '3 matches across all events',
      groups: '1 upcoming · 2 past',
      names: [
        'Ire Events end-of-year party',
        'Lucia & Mateo’s engagement',
        'Lucía’s first communion',
      ],
    });
    expect(found('filterTypes')).toMatchObject({
      said: '5 matches across all events',
      groups: '2 upcoming · 3 past',
      button: '2 types',
    });
    expect(found('filterSummary')).toEqual({
      said: '1 match across all events',
      groups: null,
      names: ['Ireti at 40'],
      button: '2 types · This month · 3 hosts',
    });
    expect(found('filterOneEach')).toMatchObject({
      names: ['Adaeze & Tunde’s wedding'],
      button: '1 type · 1 host',
    });
    expect(found('nothingMatches')).toMatchObject({ said: '0 matches across all events' });
    expect(found('searchAndFilter')).toMatchObject({
      said: '3 matches across all events',
      groups: '1 upcoming · 2 past',
    });
  });

  it('holds an event with any day in the range, both ends in', () => {
    expect(found('betweenDates')).toMatchObject({
      names: ['Ireti at 40', 'Adaeze & Tunde’s wedding'],
      button: 'Sat 31 Oct to Thu 5 Nov',
      groups: null,
    });
    expect(found('datesBackwards')).toMatchObject({
      names: ['Ireti at 40', 'Ngozi & Emeka’s wedding'],
      groups: '1 upcoming · 1 past',
    });
  });

  it('starts at two letters, and never searches a city, a host or a type', () => {
    const { events, filters, at } = startOf('upcomingTab');
    const search = (query: string) => resultsOf(events, query, filters, new Date(at), 'en-GB');

    expect(search('v')).toBeNull();
    expect(search('leeds')?.count).toBe(0);
    expect(search('balogun')?.count).toBe(0);
    expect(search('memorial')?.count).toBe(0);
    expect(search("ADAEZE & TUNDE'S")?.count).toBe(1);
  });

  it('marks every match in its own spelling', () => {
    expect(piecesOf('Lucía’s first communion', 'lucia')).toEqual([
      { words: 'Lucía', match: true },
      { words: '’s first communion', match: false },
    ]);
    expect(piecesOf('Halden Bank', ' an ').map(({ match }) => match)).toEqual([false, true, false]);
    expect(piecesOf('Halden Bank', '')).toEqual([{ words: 'Halden Bank', match: false }]);
  });

  it('says why nothing is found, and what stays while two dates are no range', () => {
    const { query, filters, at } = startOf('nothingMatches');
    const now = new Date(at);

    expect(noMatchWords(query, filters, now, en)).toBe(
      'You searched for “garden party” and filtered by Wedding.',
    );
    expect(stillWords(startOf('datesBackwards').filters.when, now, en)).toBe(
      'Still using Thu 1 Oct to Sat 31 Oct.',
    );
    expect(stillWords({ kind: 'month' }, now, en)).toBe('Still using This month.');
    expect(stillWords({ kind: 'any' }, now, en)).toBe('No date filter applied.');
    expect(rangeFault('2026-11-15', '2026-10-31')).toBe('backwards');
    expect(rangeFault('2026-11-15', '')).toBe('unfinished');
    expect(rangeFault('2026-10-31', '2026-10-31')).toBeNull();
  });

  it('names each choice aloud where the button only counts them', () => {
    const { filters, at } = startOf('filterSummary');

    expect(filterWords(filters, new Date(at), en).said).toBe(
      'Filter: Wedding, Birthday, This month, Halden Bank Events Committee, Ireti Balogun, Oluwaseun Adebayo-Williams and family',
    );
  });
});

describe('Past in tens', () => {
  it('says how many stand and how many come', () => {
    expect(pageOf(13, 10)).toEqual({ shown: 10, more: 3 });
    expect(pageOf(23, 10)).toEqual({ shown: 10, more: 10 });
    expect(pageOf(11, 10)).toEqual({ shown: 10, more: 1 });
    expect(pageOf(10, 10)).toEqual({ shown: 10, more: 0 });
    expect(footWords(10, 13, en)).toBe('Showing 10\u00a0of\u00a013 · Sorted by date');
    expect(footWords(13, 13, en)).toBe('13 events · Sorted by date');
    expect(startOf('morePast').events.filter(({ status }) => status === 'ended')).toHaveLength(23);
  });
});

describe('the words in each language', () => {
  it.each(LANGUAGES)('has every phrase English has, and only a plural more (%s)', (language) => {
    const english = Object.keys(EVENTS_STORY.en);
    const said = Object.keys(EVENTS_STORY[language]);
    expect(english.filter((key) => !said.includes(key))).toEqual([]);
    expect(said.filter((key) => !english.includes(key) && !key.endsWith('_many'))).toEqual([]);
  });

  it('has the page’s own in all four', () => {
    expect(read('nowAndNext', speechIn('es')).card.slice(0, 2)).toEqual([
      'Ahora · Welcome drinks · hasta las 19:00',
      'Siguiente · Grand entrance · 19:30',
    ]);
    expect(read('upcomingTab', speechIn('fr')).tags).toEqual(['Publié', 'dans 6 jours']);
    expect(read('cueKeptOvernight', speechIn('pt')).card[1]).toBe(
      'Sem ligação · atualizado: quinta-feira, 5/11, 23:52',
    );
  });

  it('names the press that only looks at a pause, and who came where nobody was asked', () => {
    const came = (arrived: number) =>
      LANGUAGES.map((language) => arrivedWords({ kind: 'arrived', arrived }, speechIn(language)));

    expect(
      LANGUAGES.map(
        (language) => guideWords({ kind: 'paused', acts: true }, speechIn(language)).action,
      ),
    ).toEqual(['Review pause', 'Ver la pausa', 'Voir la pause', 'Ver a pausa']);
    expect(guideWords({ kind: 'paused', acts: false }, speechIn('en')).action).toBeNull();
    expect(came(1)).toEqual([
      '1 checked in at the door',
      '1 persona registrada en la entrada',
      '1 personne enregistrée à l’entrée',
      '1 pessoa com entrada registada à porta',
    ]);
    expect(came(37)).toEqual([
      '37 checked in at the door',
      '37 personas registradas en la entrada',
      '37 personnes enregistrées à l’entrée',
      '37 pessoas com entrada registada à porta',
    ]);
    expect(came(1_000_000)).toEqual([
      '1,000,000 checked in at the door',
      '1.000.000 de personas registradas en la entrada',
      '1\u202f000\u202f000 de personnes enregistrées à l’entrée',
      '1\u00a0000\u00a0000 de pessoas com entrada registada à porta',
    ]);
  });

  it('counts what a search or a filter finds, and its past ones apart', () => {
    const counted = (name: StateName) =>
      LANGUAGES.map((language) => found(name, speechIn(language)));

    expect(counted('filterOneEach').map(({ said }) => said)).toEqual([
      '1 match across all events',
      '1 resultado en todos los eventos',
      '1 résultat tous événements confondus',
      '1 resultado no conjunto dos eventos',
    ]);
    expect(counted('nothingMatches').map(({ said }) => said)).toEqual([
      '0 matches across all events',
      '0 resultados en todos los eventos',
      '0 résultat tous événements confondus',
      '0 resultados no conjunto dos eventos',
    ]);
    expect(counted('searchNames').map(({ groups }) => groups?.split(' · ')[1])).toEqual([
      '2 past',
      '2 pasados',
      '2 passés',
      '2 anteriores',
    ]);
    expect(counted('datesBackwards').map(({ groups }) => groups?.split(' · ')[1])).toEqual([
      '1 past',
      '1 pasado',
      '1 passé',
      '1 anterior',
    ]);
    expect(counted('filterSummary').map(({ button }) => button)).toEqual([
      '2 types · This month · 3 hosts',
      '2 tipos · Este mes · 3 anfitriones',
      '2 types · Ce mois-ci · 3 hôtes',
      '2 tipos · Este mês · 3 anfitriões',
    ]);
  });

  it('counts on what a row brings, and says what its step opens', () => {
    const more = (count: number) =>
      LANGUAGES.map((language) => story('showMore', speechIn(language), { count }));
    const { events, at } = startOf('upcomingTab');
    const now = new Date(at);
    const [party] = homeOf(events, now, 'en-GB').upcoming;
    const step = party == null ? null : stepOf(party, now, startOf('upcomingTab').can);
    if (party == null || step?.kind !== 'next') throw new Error('nothing is next');

    expect(more(3)).toEqual([
      'Show 3 more',
      'Mostrar 3 más',
      'Afficher 3 de plus',
      'Mostrar mais 3',
    ]);
    expect(LANGUAGES.map((language) => footWords(10, 13, speechIn(language)))).toEqual([
      'Showing 10\u00a0of\u00a013 · Sorted by date',
      'Se muestran 10\u00a0de\u00a013 · Por fecha',
      'Affichage de 10\u00a0sur\u00a013 · Tri par date',
      'A mostrar 10\u00a0de\u00a013 · Por data',
    ]);
    expect(
      LANGUAGES.map((language) => nextWords(party, step, now, speechIn(language)).said),
    ).toEqual([
      'Next up: Give final numbers to the kitchen. Thu 22 Oct. Opens this step in Ireti at 40.',
      'Lo próximo: Entregar las cifras definitivas a cocina. jue, 22 oct. Abre este paso en «Ireti at 40».',
      'Prochaine étape\u00a0: Donner les chiffres définitifs à la cuisine. jeu. 22 oct. Ouvre cette étape dans «\u00a0Ireti at 40\u00a0».',
      'A seguir: Entregar os números finais à cozinha. quinta, 22/10. Abre este passo em «Ireti at 40».',
    ]);
  });

  it('says when a called-off event was to be, and when it was called off', () => {
    const { events, at } = startOf('pastTab');
    const now = new Date(at);
    const off = homeOf(events, now, 'en-GB').past.filter(({ concludedAt }) => concludedAt != null);

    expect(
      LANGUAGES.map((language) => off.map((event) => daysWords(event, now, speechIn(language)))),
    ).toEqual([
      [
        'Planned for Fri 25 to Sun 27 Sept · Called off on Wed 9 Sept',
        'Planned for Sat 27 Jun · Called off on Mon 22 Jun',
      ],
      [
        'Previsto: del vie 25 al dom, 27 sept · Cancelado el mié, 9 sept',
        'Previsto: sáb, 27 jun · Cancelado el lun, 22 jun',
      ],
      [
        'Prévu\u00a0: du ven. 25 au dim. 27 sept. · Annulé le mer. 9 sept.',
        'Prévu\u00a0: sam. 27 juin · Annulé le lun. 22 juin',
      ],
      [
        'Previsto: de sexta, 25 até domingo, 27/09 · Cancelado: quarta, 9/09',
        'Previsto: sábado, 27/06 · Cancelado: segunda, 22/06',
      ],
    ]);
  });

  it('says a place still to be found', () => {
    const [draft] = homeOf(
      startOf('draftsTab').events,
      new Date(startOf('draftsTab').at),
      'en-GB',
    ).drafts;

    expect(draft == null ? null : placeWords(draft, en)).toBe('Venue to be confirmed');
    expect(draft == null ? null : daysWords(draft, new Date(startOf('draftsTab').at), en)).toBe(
      'Saturday 9 Jan 2027',
    );
  });
});
