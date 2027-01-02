import { describe, expect, it } from 'vitest';

import {
  type AgendaRow,
  agendaDone,
  agendaOf,
  alsoLiveOf,
  endingBy,
  endsAlsoLive,
  cardsOf,
  daysOff,
  groupsOf,
  isMoved,
  needsOf,
  nextToStart,
  panelOf,
  stripOf,
} from './todayHomeRules.ts';
import {
  type HomeEvent,
  LAST_DAY_DUE,
  OPEN_EVENING,
  PLANNING,
  WEDDING_NIGHT,
  birthday,
  engagement,
  openEvening,
  party,
  wedding,
} from './todayHomeSample.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

const shortName = ({ id }: HomeEvent) => id.split('-')[1];
const opened = (name: StateName) => ({
  events: STATES[name].events,
  now: new Date(STATES[name].at),
});

function needs(name: StateName) {
  const { events, now } = opened(name);

  return groupsOf(needsOf(events, now)).map(({ group, needs: held }) => [
    group,
    ...held.map(({ event, kind, days }) => `${shortName(event)} ${kind} ${days}`),
  ]);
}

const row = ({ event, kind, at, passed }: AgendaRow) =>
  [shortName(event), kind, ...(at == null ? ['by day'] : []), ...(passed ? ['passed'] : [])].join(
    ' ',
  );

function week(events: readonly HomeEvent[], now: Date) {
  const agenda = agendaOf(events, now);
  const { days, bars } = stripOf(agenda, now);

  return {
    rows: agenda.map(({ day, rows }) => [day, ...rows.map(row)]),
    dots: days.map(({ dots }) => dots.map(shortName).join(' ')),
    bars: bars.map(({ event, start, span, dayOf }) => [
      shortName(event),
      start,
      span,
      dayOf?.day ?? null,
    ]),
    done: agendaDone(events, agenda, now),
  };
}

const weekIn = (name: StateName) => week(opened(name).events, opened(name).now);

describe('what needs you, by how soon (sc-203809)', () => {
  it.each<[StateName, string[][]]>([
    [
      'planning',
      [
        ['overdue', 'ireti finalNumbers -2'],
        ['soon', 'ireti shareTables 0'],
        ['later', 'wed finalNumbers 9', 'party finalNumbers 28'],
      ],
    ],
    [
      'eventDay',
      [
        ['overdue', 'wed shareTables -1'],
        ['later', 'party finalNumbers 16', 'party shareTables 22'],
      ],
    ],
    [
      'manyDue',
      [
        ['overdue', 'ireti finalNumbers -2', 'wed shareTables -1'],
        ['soon', 'ireti shareTables 0', 'wed finalNumbers 1'],
      ],
    ],
    ['oneLater', [['later', 'party finalNumbers 28']]],
    ['quiet', []],
    ['live', [['later', 'party finalNumbers 16', 'party shareTables 22']]],
    [
      'weekLine',
      [
        ['soon', 'party finalNumbers 6'],
        ['later', 'party shareTables 12'],
      ],
    ],
  ])('sorts %s as it is drawn', (name, groups) => {
    expect(needs(name)).toEqual(groups);
  });

  it('has a deadline stand to the end of its day, and overdue from midnight', () => {
    const due = (at: string) =>
      groupsOf(needsOf(PLANNING, new Date(at)))
        .filter(({ needs: held }) =>
          held.some(({ event, kind }) => event === PLANNING[0] && kind === 'shareTables'),
        )
        .map(({ group }) => group);

    expect(due('2026-10-24T23:59:59+01:00')).toEqual(['soon']);
    expect(due('2026-10-25T00:00:00+01:00')).toEqual(['overdue']);
  });

  it('leaves what is due in seven days for later', () => {
    const due = (at: string) =>
      groupsOf(needsOf([PLANNING[1] as HomeEvent], new Date(at))).map(({ group }) => group);

    expect(due('2026-10-26T09:41:00Z')).toEqual(['later']);
    expect(due('2026-10-27T09:41:00Z')).toEqual(['soon']);
  });

  it('lets go of an event’s tasks at its start', () => {
    const { events } = opened('starting');

    expect(needsOf(events, new Date('2026-11-05T16:59:59Z'))).toHaveLength(3);
    expect(needsOf(events, new Date('2026-11-05T17:00:00Z'))).toHaveLength(2);
  });
});

const WED_DAYS = [
  ['2026-11-06', 'wed continues by day'],
  ['2026-11-07', 'wed ends'],
  ['2026-11-10', 'party picksClose by day'],
];

describe('the next seven days (sc-203809)', () => {
  it.each<[StateName, ReturnType<typeof week>]>([
    [
      'planning',
      {
        rows: [
          ['2026-10-24', 'wed picksClose by day', 'ireti shareTables by day'],
          ['2026-10-26', 'wed repliesClose by day'],
          ['2026-10-30', 'ireti starts'],
        ],
        dots: ['wed ireti', '', 'wed', '', '', '', ''],
        bars: [['ireti', 6, 1, null]],
        done: false,
      },
    ],
    [
      'eventDay',
      {
        rows: [['2026-11-05', 'wed starts'], ...WED_DAYS],
        dots: ['', '', '', '', '', 'party', ''],
        bars: [['wed', 0, 3, 1]],
        done: false,
      },
    ],
    [
      'live',
      {
        rows: [['2026-11-05', 'wed starts passed'], ...WED_DAYS],
        dots: ['', '', '', '', '', 'party', ''],
        bars: [['wed', 0, 3, 1]],
        done: false,
      },
    ],
    [
      'allDone',
      {
        rows: WED_DAYS,
        dots: ['', '', '', '', 'party', '', ''],
        bars: [['wed', 0, 2, 2]],
        done: false,
      },
    ],
    [
      'quiet',
      { rows: [['2026-10-24']], dots: ['', '', '', '', '', '', ''], bars: [], done: false },
    ],
    [
      'weekLine',
      {
        rows: [['2026-11-15'], ['2026-11-21', 'party finalNumbers by day']],
        dots: ['', '', '', '', '', '', 'party'],
        bars: [],
        done: false,
      },
    ],
    [
      'oneDayEnded',
      {
        rows: [['2026-11-14', 'open starts passed']],
        dots: ['open', '', '', '', '', '', ''],
        bars: [],
        done: true,
      },
    ],
    [
      'lastDayEnded',
      {
        rows: [
          ['2026-11-07', 'wed ends passed'],
          ['2026-11-10', 'party picksClose by day'],
        ],
        dots: ['', '', '', 'party', '', '', ''],
        bars: [['wed', 0, 1, 3]],
        done: true,
      },
    ],
    [
      'lastDayDue',
      {
        rows: [['2026-11-07', 'wed ends passed', 'party picksClose by day']],
        dots: ['party', '', '', '', '', '', ''],
        bars: [['wed', 0, 1, 3]],
        done: false,
      },
    ],
  ])('lists %s as it is drawn', (name, drawn) => {
    expect(weekIn(name)).toEqual(drawn);
  });

  it('passes a timed row at its instant', () => {
    const { events } = opened('starting');
    const first = (at: string) => week(events, new Date(at)).rows[0];

    expect(first('2026-11-05T16:59:59Z')).toEqual(['2026-11-05', 'wed starts']);
    expect(first('2026-11-05T17:00:00Z')).toEqual(['2026-11-05', 'wed starts passed']);
  });

  it('keeps a finished event’s row and its mark until midnight, then lets both go', () => {
    expect(week(OPEN_EVENING, new Date('2026-11-14T23:59:59Z'))).toMatchObject({
      rows: [['2026-11-14', 'open starts passed']],
      dots: ['open', '', '', '', '', '', ''],
    });
    expect(week(OPEN_EVENING, new Date('2026-11-15T00:00:00Z'))).toMatchObject({
      rows: [['2026-11-15'], ['2026-11-21', 'party finalNumbers by day']],
      dots: ['', '', '', '', '', '', 'party'],
    });
  });

  it('keeps of a finished event’s deadlines only what was done', () => {
    const held = openEvening({
      deadlines: [
        { kind: 'repliesClose', at: '2026-11-14T23:59:59Z' },
        { kind: 'tablesShared', at: '2026-11-14T16:00:00Z' },
      ],
    });
    const kinds = (at: string) =>
      agendaOf([held], new Date(at)).flatMap(({ rows }) => rows.map(({ kind }) => kind));

    expect(kinds('2026-11-14T20:59:00Z')).toContain('repliesClose');
    expect(kinds('2026-11-14T21:20:00Z')).toEqual(['tablesShared', 'starts']);
  });

  it('goes by the midnight of the event, whatever the reader’s own day', () => {
    const abroad = openEvening({
      startsAt: '2026-11-14T10:00:00Z',
      endsAt: '2026-11-14T13:00:00Z',
    });
    const inTokyo = { ...abroad, zone: 'Asia/Tokyo' };

    expect(week([inTokyo], new Date('2026-11-14T14:59:00Z')).rows[0]).toHaveLength(2);
    expect(week([inTokyo], new Date('2026-11-14T15:00:00Z')).rows[0]).toHaveLength(1);
  });

  it('does not call the day over while anything is live or left on it', () => {
    const at = new Date('2026-11-14T21:20:00Z');
    const live = birthday({ startsAt: '2026-11-14T19:00:00Z', endsAt: '2026-11-14T23:00:00Z' });

    expect(week(OPEN_EVENING, at).done).toBe(true);
    expect(week([...OPEN_EVENING, live], at).done).toBe(false);
    expect(week(LAST_DAY_DUE, new Date('2026-11-07T15:20:00Z')).done).toBe(false);
  });

  it('counts a record of what was done as neither passed nor left', () => {
    const shared = party({
      deadlines: [{ kind: 'tablesShared', at: '2026-11-14T10:12:00Z' }],
    });
    const at = new Date('2026-11-14T21:20:00Z');

    expect(week([shared], at)).toMatchObject({
      rows: [['2026-11-14', 'party tablesShared']],
      done: false,
    });
    expect(week([...OPEN_EVENING, shared], at).done).toBe(true);
  });

  it('shows the hour of a deadline that is the event’s own start, and the change that ends there goes', () => {
    const at = '2026-11-14T18:00:00Z';
    const timed = openEvening({
      deadlines: [
        { kind: 'picksClose', at, timed: true },
        { kind: 'kitchenChanges', at, timed: true },
      ],
    });
    const rows = (now: string) => week([timed], new Date(now)).rows[0]?.slice(1);

    expect(rows('2026-11-14T17:59:00Z')).toEqual([
      'open picksClose',
      'open starts',
      'open kitchenChanges',
    ]);
    expect(rows(at)).toEqual(['open picksClose passed', 'open starts passed']);
  });

  it('offers what starts after an empty week, and never a draft', () => {
    const { events, now } = opened('quiet');

    expect(nextToStart(events, now)).toMatchObject({ day: '2026-11-05', days: 12 });
    expect(nextToStart([engagement()], now)).toBeNull();
  });
});

const card = (events: readonly HomeEvent[], now: Date) =>
  cardsOf(events, now).map(({ event, count, finalWeek, line }) => [
    shortName(event),
    count.kind === 'inDays' ? count.days : count.kind,
    ...(count.kind === 'live' && count.dayOf != null ? [count.dayOf.day] : []),
    ...(finalWeek ? ['final week'] : []),
    ...(line == null ? [] : [Object.values(line).join(' ')]),
  ]);

describe('your events (sc-203809)', () => {
  it.each<[StateName, unknown[]]>([
    [
      'planning',
      [
        ['ireti', 6, 'final week', 'replies 31 0.63'],
        ['wed', 12, 'replies 96 0.85'],
        ['party', 35, 'notSent'],
        ['draft', 'draft'],
      ],
    ],
    [
      'eventDay',
      [
        ['wed', 0, 'replies 118 0.94'],
        ['open', 9, 'notSent'],
        ['party', 23, 'replies 64 0.52'],
        ['draft', 'draft'],
      ],
    ],
    [
      'beforeFirst',
      [
        ['wed', 'live', 1, 'arrivedOf 0 118'],
        ['open', 9, 'notSent'],
        ['party', 23, 'replies 64 0.52'],
        ['draft', 'draft'],
      ],
    ],
    [
      'oneDay',
      [
        ['open', 'live', 'arrived 37'],
        ['party', 14, 'replies 71 0.58'],
        ['draft', 'draft'],
      ],
    ],
    [
      'lastDayEnded',
      [
        ['open', 7, 'notSent'],
        ['party', 21, 'replies 64 0.52'],
        ['draft', 'draft'],
      ],
    ],
  ])('lists %s as it is drawn', (name, drawn) => {
    expect(card(opened(name).events, opened(name).now)).toEqual(drawn);
  });

  it('keeps to the replies while nobody is coming and nobody has arrived', () => {
    const { now } = opened('oneDay');
    const nobody = openEvening({ guests: { coming: 0, replied: 0.4, arrived: 0 } });

    expect(card([nobody], now)).toEqual([['open', 'live', 'replies 0 0.4']]);
    expect(panelOf([nobody], now)?.arrivals).toBeNull();
  });
});

describe('what is live beside the event that leads (sc-203809)', () => {
  const also = (name: StateName) => {
    const { events, now } = opened(name);

    return alsoLiveOf(events, now).map(shortName);
  };

  it('is every other live event, in the order they stand in Your events', () => {
    expect(also('live')).toEqual([]);
    expect(also('twoLive')).toEqual(['open']);
    expect(also('threeLive')).toEqual(['book', 'open']);
  });

  it('goes as the other event ends, and by name where two start together', () => {
    const { events } = STATES.twoLive;
    expect(alsoLiveOf(events, new Date('2026-11-05T20:59:59Z')).map(shortName)).toEqual(['open']);
    expect(alsoLiveOf(events, new Date('2026-11-05T21:00:00Z'))).toEqual([]);

    const between = (from: string, to: string) =>
      endingBy(events, new Date(`2026-11-05T${from}Z`), new Date(`2026-11-05T${to}Z`)).map(
        shortName,
      );
    expect(between('20:59:40', '20:59:59')).toEqual([]);
    expect(between('20:59:40', '21:00:00')).toEqual(['open']);
    expect(between('21:00:00', '21:01:00')).toEqual([]);

    const takes = (state: StateName, from: string, to: string) =>
      endsAlsoLive(STATES[state].events, new Date(from), new Date(to))?.id.split('-')[1];
    expect(takes('twoLive', '2026-11-05T20:59:40Z', '2026-11-05T20:59:59Z')).toBeUndefined();
    expect(takes('twoLive', '2026-11-05T20:59:40Z', '2026-11-05T21:00:00Z')).toBe('open');
    expect(takes('live', '2026-11-05T20:59:40Z', '2026-11-05T21:00:00Z')).toBeUndefined();

    const held = { startsAt: '2026-11-05T17:00:00Z', endsAt: '2026-11-05T21:00:00Z' };
    const tied = [openEvening(held), wedding()];
    expect(alsoLiveOf(tied, new Date('2026-11-05T18:12:00Z')).map(shortName)).toEqual(['open']);
  });

  it('loses Also live with the last other event, or with the lead whose place it takes', () => {
    const [before, after] = ['2026-11-05T20:59:40Z', '2026-11-05T21:00:00Z'].map(
      (time) => new Date(time),
    ) as [Date, Date];
    const until = (id: string, startsAt: string, endsAt: string) => ({
      ...openEvening({ startsAt, endsAt }),
      id,
    });
    const lead = until('lead', '2026-11-05T16:00:00Z', '2026-11-05T23:00:00Z');
    const ends = until('ends', '2026-11-05T17:00:00Z', '2026-11-05T21:00:00Z');
    const stays = until('stays', '2026-11-05T18:00:00Z', '2026-11-05T23:00:00Z');

    expect(endsAlsoLive([lead, ends], before, after)).toBe(ends);
    expect(endsAlsoLive([lead, ends, stays], before, after)).toBeNull();
    expect(endsAlsoLive([ends, stays], before, after)).toBe(ends);

    const draft = { ...ends, id: 'draft', draft: true };
    const brief = until('brief', '2026-11-05T20:59:45Z', '2026-11-05T20:59:55Z');
    expect(endsAlsoLive([draft, brief, ends, stays], before, after)).toBe(ends);
  });
});

describe('now (sc-203809)', () => {
  const panel = (name: StateName) => panelOf(opened(name).events, opened(name).now);

  it('shows nothing before an event starts and once it ends', () => {
    const { events } = opened('ending');
    const at = (time: string) => panelOf(events, new Date(`2026-11-07T${time}Z`))?.leads.kind;

    expect(panel('planning')).toBeNull();
    expect(at('14:59:59')).toBe('event');
    expect(at('15:00:00')).toBeUndefined();
  });

  it('never has a draft on, though its hours have come', () => {
    expect(panelOf([engagement()], new Date('2027-01-09T19:00:00Z'))).toBeNull();
  });

  it('leads with what is on, and has the next beside it', () => {
    expect(panel('live')).toMatchObject({
      dayOf: { day: 1, total: 3 },
      leads: { kind: 'now', title: 'Welcome drinks', over: 0 },
      next: { title: 'Grand entrance' },
      figure: { kind: 'onTime' },
      arrivals: { kind: 'arrivedOf', arrived: 41, coming: 118 },
    });
  });

  it('says both hours of a cue that has moved', () => {
    const late = panel('late');

    expect(late).toMatchObject({
      leads: { kind: 'now', title: 'Speeches', over: 8 },
      figure: { kind: 'behind', minutes: 12 },
    });
    expect(late?.next?.expected).toContain('T20:42');
    expect(late?.next != null && isMoved(late.next)).toBe(true);
    const next = panel('live')?.next;
    expect(next != null && isMoved(next)).toBe(false);
  });

  it.each<[StateName, string]>([
    ['between', 'Grand entrance'],
    ['beforeFirst', 'Welcome drinks'],
  ])('leads with what is next while nothing is on: %s', (name, title) => {
    expect(panel(name)).toMatchObject({ leads: { kind: 'next', cue: { title } }, next: null });
  });

  it('says when the day’s programme is done, and only that day’s', () => {
    expect(panel('allDone')).toMatchObject({
      dayOf: { day: 2, total: 3 },
      leads: { kind: 'done' },
      stops: [{ title: 'Family lunch' }, { title: 'River cruise' }],
    });
  });

  it('is led by the event itself where there is no run of show', () => {
    expect(panel('oneDay')).toMatchObject({
      dayOf: null,
      leads: { kind: 'event' },
      stops: [],
      arrivals: { kind: 'arrived', arrived: 37 },
    });
  });

  it('follows the first to start of two, then the first by name', () => {
    const { events, now } = opened('twoLive');
    const both = [
      wedding(),
      openEvening({ startsAt: '2026-11-05T17:00:00Z', endsAt: '2026-11-05T21:00:00Z' }),
    ];

    expect(cardsOf(events, now).filter(({ count }) => count.kind === 'live')).toHaveLength(2);
    expect(panelOf(events, now)?.event.id).toBe('evt-wed-4');
    expect(panelOf([...both].reverse(), now)?.event.id).toBe('evt-wed-4');
  });

  it('puts a cue after midnight on its own day', () => {
    const [now, later] = [new Date('2026-11-05T23:40:00Z'), new Date('2026-11-06T00:05:00Z')];
    const cue = panelOf(WEDDING_NIGHT, now)?.next;

    expect(cue?.expected).toContain('T00:15');
    expect(daysOff(cue!.planned, WEDDING_NIGHT[0]!, now)).toBe(0);
    expect(daysOff(cue!.expected, WEDDING_NIGHT[0]!, now)).toBe(1);
    expect(daysOff(cue!.expected, WEDDING_NIGHT[0]!, later)).toBe(0);
  });
});
