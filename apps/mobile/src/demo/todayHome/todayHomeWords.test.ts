import { describe, expect, it } from 'vitest';

import {
  agendaOf,
  alsoLiveOf,
  cardsOf,
  groupsOf,
  needsOf,
  nextToStart,
  panelOf,
  stripOf,
} from './todayHomeRules.ts';
import { type HomeEvent, WEDDING_NIGHT, openEvening, party, wedding } from './todayHomeSample.ts';
import { type Language, speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';
import {
  alsoLiveWords,
  arrivedWords,
  barWords,
  cardWords,
  dayHeadWords,
  foldedWords,
  greetingWords,
  helloWords,
  needWords,
  nextUpWords,
  panelWords,
  rowWords,
  stripDayWords,
} from './todayHomeWords.ts';

const EN = speechIn('en');
const LANGUAGES: readonly Language[] = ['en', 'es', 'fr', 'pt'];
const opened = (name: StateName) => {
  const { at, events, who } = STATES[name];

  return { now: new Date(at), events, who };
};

function greeting(name: StateName) {
  const { events, now, who } = opened(name);
  const { day, hello, counts, next } = greetingWords(events, now, who.name, EN);

  return [day, hello, counts.join(' · '), next];
}

function panel(name: StateName, language: Language = 'en') {
  const { events, now } = opened(name);
  const held = panelOf(events, now);
  if (held == null) throw new Error(`Nothing is on in ${name}.`);

  return {
    words: panelWords(held, now, speechIn(language)),
    folded: foldedWords(held, now, speechIn(language)),
  };
}

describe('the greeting (sc-203809)', () => {
  it.each<[StateName, (string | null)[]]>([
    [
      'planning',
      [
        'Saturday 24 October',
        'Good morning, Folake',
        '1 overdue · 1 due in the next 7 days · 2 later',
        'Ireti at 40 starts on Friday.',
      ],
    ],
    [
      'planningNight',
      [
        'Saturday 24 October',
        'Good evening, Folake',
        '1 overdue · 1 due in the next 7 days · 2 later',
        'Ireti at 40 starts on Friday.',
      ],
    ],
    [
      'eventDay',
      [
        'Thursday 5 November',
        'Good morning, Folake',
        '1 overdue · 2 later',
        'Adaeze & Tunde’s wedding starts today at 17:00.',
      ],
    ],
    [
      'quiet',
      [
        'Saturday 24 October',
        'Good morning, Folake',
        '',
        'Adaeze & Tunde’s wedding starts on Thu 5 Nov.',
      ],
    ],
    [
      'weekLine',
      [
        'Sunday 15 November',
        'Good morning, Folake',
        '1 due in the next 7 days · 1 later',
        'Ire Events end-of-year party starts on Sat 28 Nov.',
      ],
    ],
  ])('says %s as it is drawn', (name, words) => {
    expect(greeting(name)).toEqual(words);
  });

  it('gives a day a week off its date, as its weekday would be read as today’s', () => {
    const now = new Date('2026-10-24T09:41:00+01:00');
    const starts = (startsAt: string, endsAt: string) =>
      greetingWords([party({ startsAt, endsAt })], now, 'Folake', EN).next;

    expect(starts('2026-10-31T19:00:00Z', '2026-10-31T23:00:00Z')).toBe(
      'Ire Events end-of-year party starts on Sat 31 Oct.',
    );
    expect(starts('2026-10-30T19:00:00Z', '2026-10-30T23:00:00Z')).toBe(
      'Ire Events end-of-year party starts on Friday.',
    );
  });

  it('welcomes somebody with no events yet, whatever the hour', () => {
    expect(helloWords(new Date('2026-10-24T09:41:00+01:00'), 'Efe', true, EN)).toBe('Welcome, Efe');
  });
});

describe('what needs you, in words (sc-203809)', () => {
  it('says how late or how soon each is', () => {
    const { events, now } = opened('manyDue');

    expect(needsOf(events, now).map((need) => needWords(need, now, EN))).toMatchObject([
      { title: 'Give final numbers to the kitchen', due: '2 days overdue', look: 'overdue' },
      { title: 'Share tables', due: '1 day overdue', look: 'overdue' },
      { title: 'Share tables', due: 'Due today', look: 'today' },
      {
        due: 'Due tomorrow',
        look: 'plain',
        said: 'Give final numbers to the kitchen, Adaeze & Tunde’s wedding, Due tomorrow',
      },
    ]);
  });

  it('dates what is further off', () => {
    const { events, now } = opened('planning');
    const [, , later] = groupsOf(needsOf(events, now));

    expect(later?.needs.map((need) => needWords(need, now, EN).due)).toEqual([
      'Due Mon 2 Nov',
      'Due Sat 21 Nov',
    ]);
  });
});

describe('the agenda, in words (sc-203809)', () => {
  function rows(name: StateName, index = 0) {
    const { events, now } = opened(name);
    const day = agendaOf(events, now)[index];
    if (day == null) throw new Error('No such day.');

    return {
      head: dayHeadWords(day, now, EN),
      rows: day.rows.map((row) => rowWords(row, now, EN)),
    };
  }

  it('heads each day with how far off it is', () => {
    expect(rows('planning').head).toEqual({ name: 'Today', rest: 'Sat 24 Oct' });
    expect(rows('planning', 1).head).toEqual({ name: 'Mon 26 Oct', rest: 'in 2 days' });
    expect(rows('live', 1).head.rest).toBe('tomorrow');
  });

  it('gives a deadline its day, and says who does it', () => {
    expect(rows('planning').rows[0]).toEqual({
      when: ['Sat', '24 Oct'],
      title: 'Picks close',
      automatic: 'Automatic',
      passed: null,
      event: 'Adaeze & Tunde’s wedding',
      dayOf: null,
      said: 'Sat 24 Oct. Picks close. Automatic. Adaeze & Tunde’s wedding',
    });
  });

  it('says a passed row’s hour has passed, with the day of the event it is', () => {
    expect(rows('live').rows[0]).toMatchObject({
      when: ['17:00'],
      passed: 'Scheduled time has passed',
      dayOf: 'day 1 of 3',
      said: '17:00. Adaeze & Tunde’s wedding starts. Adaeze & Tunde’s wedding, day 1 of 3. The scheduled time has passed.',
    });
    expect(rows('live', 1).rows[0]?.when).toEqual(['All day']);
  });

  it('says a passed row that is automatic is, and dates one that has no hour', () => {
    const { now } = opened('planning');
    const row = {
      key: 'one',
      event: party(),
      kind: 'repliesClose',
      day: '2026-10-24',
      at: '2026-10-24T08:00:00+01:00',
      automatic: true,
      passed: true,
      dayOf: null,
    } as const;

    expect(rowWords(row, now, EN).said).toBe(
      '08:00. Replies close. Ire Events end-of-year party. Automatic. The scheduled time has passed.',
    );
    expect(rowWords({ ...row, at: null }, now, EN).said).toMatch(/^Sat 24 Oct\. Replies close/u);
    expect(rowWords({ ...row, kind: 'continues', at: null }, now, EN).said).toMatch(/^All day\. /u);
    expect(rowWords({ ...row, day: '2027-01-02', at: null }, now, EN).said).toMatch(
      /^Sat 2 Jan 2027\. /u,
    );
  });

  it('reads each day of the strip with the day of the event it is, and no day after its last', () => {
    const { events, now } = opened('live');
    const { days, bars } = stripOf(agendaOf(events, now), now);

    expect(days.slice(0, 4).map((day, index) => stripDayWords(day, index, bars, EN).said)).toEqual([
      'Today 5, Adaeze & Tunde’s wedding, day 1 of 3',
      'Fri 6, Adaeze & Tunde’s wedding, day 2 of 3',
      'Sat 7, Adaeze & Tunde’s wedding, day 3 of 3',
      'Sun 8',
    ]);
  });

  it('reads a day of the strip the same before and after an event of several ends', () => {
    const { events, now } = opened('lastDayEnded');
    const before = new Date('2026-11-07T14:00:00Z');
    const today = (at: Date) => {
      const { days, bars } = stripOf(agendaOf(events, at), at);

      return days[0] == null ? '' : stripDayWords(days[0], 0, bars, EN).said;
    };

    expect(today(now)).toBe('Today 7, Adaeze & Tunde’s wedding, day 3 of 3');
    expect(today(before)).toBe(today(now));
  });

  it('writes on a bar what it has room for', () => {
    const bar = (name: StateName) => {
      const { events, now } = opened(name);

      return stripOf(agendaOf(events, now), now).bars.map((one) => barWords(one, EN));
    };

    expect(bar('live')).toEqual([{ name: 'Adaeze & Tunde’s wedding', count: 'day 1 of 3' }]);
    expect(bar('allDone')).toEqual([{ name: null, count: 'Day 2 of 3' }]);
    expect(bar('lastDayEnded')).toEqual([{ name: null, count: null }]);
    const now = new Date('2026-11-03T09:41:00Z');
    const [ahead] = stripOf(agendaOf([wedding()], now), now).bars;
    expect(ahead && barWords(ahead, EN)).toEqual({
      name: 'Adaeze & Tunde’s wedding',
      count: '3 days',
    });
  });

  it('offers what is next up after an empty week', () => {
    const { events, now } = opened('quiet');
    const next = nextToStart(events, now);

    expect(next && nextUpWords(next, now, EN)).toMatchObject({
      name: 'Adaeze & Tunde’s wedding',
      when: 'Thu 5 Nov · in 12 days',
    });
  });
});

describe('your events, in words (sc-203809)', () => {
  const cards = (name: StateName) => {
    const { events, now } = opened(name);

    return cardsOf(events, now).map((card) => {
      const { dates, count, finalWeek, line } = cardWords(card, now, EN);

      return [dates, count, finalWeek, line].filter((part) => part != null).join(' | ');
    });
  };

  it.each<[StateName, string[]]>([
    [
      'planning',
      [
        'Fri 30 to Sat 31 Oct | In 6 days | Final week | 31 coming · 63% replied',
        'Thu 5 to Sat 7 Nov | In 12 days | 96 coming · 85% replied',
        'Sat 28 Nov | In 35 days | Invitations not sent',
        'Sat 9 Jan 2027 | Draft',
      ],
    ],
    [
      'live',
      [
        'Thu 5 to Sat 7 Nov | Live · day 1 of 3 | 41 of 118 arrived',
        'Sat 14 Nov | In 9 days | Invitations not sent',
        'Sat 28 Nov | In 23 days | 64 coming · 52% replied',
        'Sat 9 Jan 2027 | Draft',
      ],
    ],
    [
      'oneDay',
      [
        'Sat 14 Nov | Live | 37 arrived',
        'Sat 28 Nov | In 14 days | 71 coming · 58% replied',
        'Sat 9 Jan 2027 | Draft',
      ],
    ],
  ])('says %s as it is drawn', (name, words) => {
    expect(cards(name)).toEqual(words);
  });

  it('counts down to today and tomorrow in words', () => {
    const count = (at: string) => {
      const [card] = cardsOf([openEvening()], new Date(at));

      return card && cardWords(card, new Date(at), EN).count;
    };

    expect(count('2026-11-14T09:41:00Z')).toBe('Today');
    expect(count('2026-11-13T09:41:00Z')).toBe('Tomorrow');
    expect(count('2026-11-12T09:41:00Z')).toBe('In 2 days');
  });

  it('parts the count from what it is of, in each language', () => {
    const drawn = LANGUAGES.map((language) => {
      const line = { kind: 'arrivedOf', arrived: 1, coming: 1118 } as const;
      const { count, of, word } = arrivedWords(line, speechIn(language));

      return [count, of, word].join(' ');
    });

    expect(drawn).toEqual([
      '1 of 1,118 arrived',
      '1 de 1118 llegada',
      '1 sur 1\u202f118 arrivée',
      '1 de 1118 chegada',
    ]);
    expect(arrivedWords({ kind: 'arrivedOf', arrived: 118, coming: 118 }, EN)).toMatchObject({
      count: '118',
      of: 'of 118',
    });
    expect(arrivedWords({ kind: 'arrived', arrived: 37 }, speechIn('es'))).toEqual({
      count: '37',
      of: null,
      word: 'llegadas',
      said: 'Llegadas: 37',
    });
  });
});

describe('now, in words (sc-203809)', () => {
  it('says the item on, when it ends and how the day goes', () => {
    expect(panel('live').words).toMatchObject({
      live: 'Live now',
      dayOf: 'Day 1 of 3',
      name: 'Adaeze & Tunde’s wedding',
      title: 'Welcome drinks',
      until: { words: 'until 19:00' },
      status: { words: 'On time' },
      next: { title: 'Grand entrance', when: '19:30', planned: null },
      opens: 'Open run of show',
    });
  });

  it('says a delay once, and both hours of what it moves', () => {
    expect(panel('late').words).toMatchObject({
      title: 'Speeches',
      until: null,
      status: { words: '12 min behind', said: '12 minutes behind' },
      next: { title: 'First dance', planned: 'Planned 20:30,', about: 'about 20:42' },
    });
    expect(panel('late').folded).toMatchObject({
      end: '8 min over',
      said: 'Adaeze & Tunde’s wedding. Now: Speeches. 8 minutes over.',
    });
  });

  it('leads with what is next, and with the event where it has no run of show', () => {
    expect(panel('between').words).toMatchObject({
      kicker: 'Next',
      title: 'Grand entrance',
      lead: { when: '19:30' },
      status: { words: 'On time' },
      next: null,
    });
    expect(panel('allDone').words).toMatchObject({ title: 'That’s everything.', status: null });
    expect(panel('oneDay').words).toMatchObject({
      dayOf: null,
      place: 'Ire Events studio, London',
      name: null,
      title: 'Ire Events open evening',
      ends: 'Ends today at 21:00',
      opens: 'Open the event',
    });
  });

  it('says the day an event with no run of show ends, where that is not today', () => {
    const ends = (endsAt: string) => {
      const now = new Date('2026-11-14T19:05:00Z');
      const held = panelOf([openEvening({ endsAt })], now);

      return held && panelWords(held, now, EN).ends;
    };

    expect(ends('2026-11-15T01:00:00Z')).toBe('Ends tomorrow, Sun 15 Nov at 01:00');
    expect(ends('2026-11-16T11:00:00Z')).toBe('Ends Mon 16 Nov at 11:00');
  });

  it('gives both hours of a cue tomorrow in the middle of a sentence', () => {
    const now = new Date('2026-11-05T23:40:00Z');
    const held = panelOf(WEDDING_NIGHT, now);
    const next = {
      title: 'Carriages',
      planned: '2026-11-06T00:20:00Z',
      expected: '2026-11-06T00:35:00Z',
    };

    expect(held && panelWords({ ...held, next }, now, EN).next).toMatchObject({
      planned: 'Planned tomorrow, 00:20,',
      about: 'tomorrow at about 00:35',
    });
  });

  it('dates each hour of a cue beyond tomorrow, in each language', () => {
    const now = new Date('2026-11-05T18:12:00Z');
    const held = panelOf(WEDDING_NIGHT, now);
    const said = (planned: string, expected: string) =>
      LANGUAGES.map((language) => {
        const next = { title: 'Brunch', planned, expected };
        const words = held && panelWords({ ...held, next }, now, speechIn(language)).next;

        return `${words?.planned} ${words?.about}`;
      });

    expect(said('2026-11-08T10:00:00Z', '2026-11-08T10:12:00Z')).toEqual([
      'Planned Sun 8 Nov, 10:00, Sun 8 Nov at about 10:12',
      'Hora prevista: dom, 8 nov, 10:00; dom, 8 nov, hacia las 10:12',
      'Prévu dim. 8 nov., 10:00, dim. 8 nov. vers 10:12',
      'Hora prevista: domingo, 8/11, 10:00; domingo, 8/11, por volta das 10:12',
    ]);
    expect(said('2026-11-06T23:55:00Z', '2026-11-07T01:15:00Z')).toEqual([
      'Planned tomorrow, 23:55, Sat 7 Nov at about 01:15',
      'Hora prevista: mañana, 23:55; sáb, 7 nov, hacia la 01:15',
      'Prévu demain, 23:55, sam. 7 nov. vers 01:15',
      'Hora prevista: amanhã, 23:55; sábado, 7/11, por volta da 01:15',
    ]);
  });

  it('puts a cue after midnight on tomorrow, until it is that day', () => {
    const planned = LANGUAGES.map((language) => {
      const { next } = panel('nextTomorrow', language).words;

      return `${next?.planned} ${next?.about}`;
    });

    expect(planned).toEqual([
      'Planned 23:55, tomorrow at about 00:15',
      'Hora prevista: 23:55; mañana hacia las 00:15',
      'Prévu à 23:55, demain vers 00:15',
      'Hora prevista: 23:55; amanhã por volta das 00:15',
    ]);

    const after = new Date('2026-11-06T00:05:00Z');
    const held = panelOf(WEDDING_NIGHT, after);
    expect(held && panelWords(held, after, EN).next?.about).toBe('about 00:15');
  });

  it('folds to the event’s name over its cue, or to the event alone', () => {
    expect(panel('live').folded).toEqual({
      name: 'Adaeze & Tunde’s wedding',
      cue: 'Now · Welcome drinks',
      end: 'until 19:00',
      said: 'Adaeze & Tunde’s wedding. Now: Welcome drinks, until 19:00.',
    });
    expect(panel('foldedNext').folded).toEqual({
      name: 'Adaeze & Tunde’s wedding',
      cue: 'Next · Grand entrance',
      end: '19:30 · On time',
      said: 'Adaeze & Tunde’s wedding. Next: Grand entrance. 19:30. On time.',
    });
    expect(panel('allDone').folded).toEqual({
      name: null,
      cue: 'Live · Adaeze & Tunde’s wedding',
      end: null,
      said: 'Live · Adaeze & Tunde’s wedding',
    });
    expect(panel('foldedNext', 'es').folded.cue).toBe('Siguiente · Grand entrance');
  });

  it.each([
    [
      'en',
      'Also live: Gala. Go to Your events.',
      '2 more live events',
      '1,000,000 more live events',
    ],
    [
      'es',
      'También en curso: Gala. Ir a Sus eventos.',
      '2 eventos más en curso',
      '1.000.000 de eventos más en curso',
    ],
    [
      'fr',
      'Aussi en cours\u00a0: Gala. Aller à Vos événements.',
      '2 autres événements en cours',
      '1\u202f000\u202f000 d’autres événements en cours',
    ],
    [
      'pt',
      'Também a decorrer: Gala. Ir para Os seus eventos.',
      'Mais 2 eventos a decorrer',
      'Mais 1\u00a0000\u00a0000 de eventos a decorrer',
    ],
  ] as const)('names one other live event and counts more, in %s', (language, said, two, many) => {
    const speech = speechIn(language);
    const others = (count: number) => Array.from({ length: count }, () => openEvening());
    expect(alsoLiveWords([openEvening({ name: 'Gala' })], speech).said).toBe(said);
    expect(alsoLiveWords([openEvening({ name: 'Gala.' })], speech).said).toBe(said);
    expect(alsoLiveWords(others(2), speech)).toMatchObject({ event: null, over: null, words: two });
    expect(speech.story('alsoLive.count', { count: 1_000_000 })).toBe(many);
  });

  it('leaves no key and no value unfilled, in any state and language', () => {
    const all: string[] = [];
    const take = (words: unknown): void => {
      if (typeof words === 'string') all.push(words);
      else if (words != null && typeof words === 'object') Object.values(words).forEach(take);
    };
    for (const language of LANGUAGES) {
      const speech = speechIn(language);
      for (const { events, at, who } of Object.values(STATES)) {
        const now = new Date(at);
        const agenda = agendaOf(events, now);
        const held = panelOf(events as readonly HomeEvent[], now);
        take(greetingWords(events, now, who.name, speech));
        take(needsOf(events, now).map((need) => needWords(need, now, speech)));
        take(agenda.map((day) => dayHeadWords(day, now, speech)));
        take(agenda.flatMap(({ rows }) => rows.map((row) => rowWords(row, now, speech))));
        take(cardsOf(events, now).map((card) => cardWords(card, now, speech)));
        take(alsoLiveWords(alsoLiveOf(events, now), speech));
        if (held != null) take([panelWords(held, now, speech), foldedWords(held, now, speech)]);
      }
    }

    expect(all.length).toBeGreaterThan(1000);
    expect(all.filter((words) => /\{\{|todayScreen|todayDemo|undefined|NaN/u.test(words))).toEqual(
      [],
    );
  });
});
