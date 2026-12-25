import { init } from 'i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { cardTags, eventStateOf } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { OVERVIEW_STAGES_BOARDS } from './OverviewStagesBoards.ts';
import {
  DESTINATIONS,
  type DayFacts,
  type Destination,
  SECTIONS,
  STAGE_STATES,
  coverIsStacked,
  coverPills,
  dayNeeds,
  dayWords,
  destinationOf,
  doorHref,
  doorsOf,
  durationHeard,
  durationWords,
  figureLines,
  figuresAreRows,
  heardFigure,
  heardNeed,
  hrefOf,
  largerTextGrowth,
  minutesLeft,
  needsTone,
  pageActions,
  pageOf,
  opensAtEnd,
  opensSentence,
  repliesWarning,
  shownNeeds,
  stageOf,
  stageStateOf,
  stagesHref,
  timeWords,
  todayOf,
  untilWords,
} from './overviewStagesRules.ts';
import { SAMPLES, shownSample } from './overviewStagesSample.ts';

const WEDDING = {
  draft: false,
  startsAt: '2026-11-05T18:00:00Z',
  endsAt: '2026-11-07T15:00:00Z',
  zone: 'Europe/London',
};
const DEVICE_ZONE = process.env.TZ;
const STAGE_OF_PHASE = {
  draft: 'setup',
  live: 'planning',
  paused: 'planning',
  happening_now: 'day',
  finished: 'finished',
} as const;
const LATE = { id: 'ngozi', name: 'Ngozi Eze', late: 72 };
const LATER = { id: 'tariq', name: 'Tariq Hassan', late: 132 };
const NOTHING: DayFacts = { nobodyOn: [], notHere: [], unseated: 0, coming: 118, didntClockIn: 0 };

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

function titles(state: keyof typeof SAMPLES): string[] {
  const { needs } = SAMPLES[state];
  return needs === 'failed' ? [] : needs.map((row) => row.title);
}

afterEach(() => {
  if (DEVICE_ZONE == null) delete process.env.TZ;
  else process.env.TZ = DEVICE_ZONE;
});

describe('the event overview by stage', () => {
  it('reads its state from the route', () => {
    expect(stageStateOf('dayLarge')).toBe('dayLarge');
    expect(stageStateOf('nope')).toBe('planning');
    expect(opensAtEnd('end')).toBe(true);
    expect(opensAtEnd(undefined)).toBe(false);
    expect(stagesHref('day', true)).toBe('/demo/overview-stages?state=day&at=end');
  });

  it('takes the stage from the status and the clock', () => {
    expect(stageOf({ ...WEDDING, draft: true }, '2026-11-06T12:00:00Z')).toBe('setup');
    expect(stageOf(WEDDING, '2026-11-05T17:59:00Z')).toBe('planning');
    expect(stageOf(WEDDING, '2026-11-05T18:00:00Z')).toBe('day');
    expect(stageOf(WEDDING, '2026-11-07T15:00:00Z')).toBe('day');
    expect(stageOf(WEDDING, '2026-11-07T15:01:00Z')).toBe('finished');
  });

  it('gives each sample the stage its own start and end give the app’s card', () => {
    for (const state of STAGE_STATES) {
      const sample = SAMPLES[state];
      const shown = shownSample(sample);
      const tags = cardTags(shown, new Date(sample.now)).map((tag) => tag.word.toLowerCase());

      expect([state, STAGE_OF_PHASE[shown.phase]]).toEqual([state, sample.stage]);
      expect([state, tags]).toEqual([state, sample.pills.map((pill) => pill.word.toLowerCase())]);
    }
    expect(SAMPLES.small.stage).toBe('day');
    expect(SAMPLES.dayLarge.pills.map((pill) => pill.word)).toEqual(['Happening now']);
  });

  it('gives another event its own dates and venue, never the wedding’s', () => {
    const wedding = SAMPLES.day;
    const others = STAGE_STATES.filter(
      (state) =>
        SAMPLES[state].startsAt !== wedding.startsAt || SAMPLES[state].endsAt !== wedding.endsAt,
    );

    expect(others).toEqual(['dayLarge', 'small']);
    for (const state of others) {
      expect([state, SAMPLES[state].venue]).not.toEqual([state, wedding.venue]);
      expect([state, SAMPLES[state].when]).not.toEqual([state, wedding.when]);
    }
    expect(others.map((state) => SAMPLES[state].venue)).toEqual(['Guildhall, London', 'Home']);
    expect(SAMPLES.longName.venue).toBe(wedding.venue);
  });

  it('writes days, countdowns and lateness as the boards do', () => {
    expect(dayWords('2026-11-05')).toBe('Thu 5 Nov');
    expect(untilWords('2026-09-12', '2026-11-05')).toBe('in 54 days');
    expect(untilWords('2026-11-04', '2026-11-05')).toBe('in 1 day');
    expect(untilWords('2026-11-05', '2026-11-05')).toBe('today');
    expect(durationWords(72)).toBe('1 h 12 min');
    expect(durationWords(120)).toBe('2 h');
    expect(durationWords(8)).toBe('8 min');
    expect(durationHeard(132)).toBe('2 hours 12 minutes');
    expect(durationHeard(61)).toBe('1 hour 1 minute');
    expect(minutesLeft('2026-11-05T18:12:00Z', '2026-11-05T19:00:00Z')).toBe(48);
    expect(minutesLeft('2026-11-05T19:05:00Z', '2026-11-05T19:00:00Z')).toBe(0);
  });

  it('keeps the time left of an item that ends after midnight', () => {
    const ends = '2026-11-06T00:10:00Z';

    expect(minutesLeft('2026-11-05T23:55:00Z', ends)).toBe(15);
    expect(minutesLeft('2026-11-06T00:00:00Z', ends)).toBe(10);
    expect(minutesLeft('2026-11-06T00:09:30Z', ends)).toBe(1);
    expect(minutesLeft('2026-11-06T00:10:00Z', ends)).toBe(0);
    for (const [state, left, day] of [
      ['dayBeforeMidnight', 15, 'Day 1 of 3'],
      ['dayAtMidnight', 10, 'Day 2 of 3'],
    ] as const) {
      const { run, now, pills } = SAMPLES[state];
      expect([state, run == null ? null : minutesLeft(now, run.ends)]).toEqual([state, left]);
      expect([state, pills.at(-1)?.word]).toEqual([state, day]);
    }
  });

  it('counts the day of the event at each boundary, in the event’s zone', () => {
    const words = (now: string) => coverPills(WEDDING, now).map((pill) => pill.word);

    expect(words('2026-11-04T23:59:59Z')).toEqual(['Live', 'In 1 day']);
    expect(words('2026-11-05T00:00:00Z')).toEqual(['Live', 'Today']);
    expect(words('2026-11-05T17:59:59Z')).toEqual(['Live', 'Today']);
    expect(words('2026-11-05T18:00:00Z')).toEqual(['Happening now', 'Day 1 of 3']);
    expect(words('2026-11-05T23:59:59Z')).toEqual(['Happening now', 'Day 1 of 3']);
    expect(words('2026-11-06T00:00:00Z')).toEqual(['Happening now', 'Day 2 of 3']);
    expect(words('2026-11-07T00:00:00Z')).toEqual(['Happening now', 'Day 3 of 3']);
    expect(words('2026-11-07T15:00:00Z')).toEqual(['Happening now', 'Day 3 of 3']);
    expect(words('2026-11-07T15:00:01Z')).toEqual(['Finished']);
    expect(coverPills({ ...WEDDING, draft: true }, '2026-09-12T08:41:00Z')).toEqual([
      { word: 'Draft', mark: 'draft' },
      { word: 'In 54 days' },
    ]);
    expect(coverPills({ ...WEDDING, draft: true }, '2026-11-06T08:41:00Z')).toEqual([
      { word: 'Draft', mark: 'draft' },
    ]);
    const oneDay = { ...WEDDING, endsAt: '2026-11-05T23:00:00Z' };
    expect(coverPills(oneDay, '2026-11-05T18:12:00Z')).toEqual([
      { word: 'Happening now', mark: 'now' },
    ]);
  });

  it('reads days and times in the event’s zone whatever the device’s', () => {
    const lagos = { ...WEDDING, zone: 'Africa/Lagos', startsAt: '2026-11-05T22:30:00Z' };

    for (const [device, hour] of [
      ['Pacific/Auckland', 12],
      ['America/Los_Angeles', 15],
      ['Europe/London', 23],
    ] as const) {
      process.env.TZ = device;
      const words = (now: string) => coverPills(WEDDING, now).map((pill) => pill.word);

      expect([device, new Date('2026-11-05T23:55:00Z').getHours()]).toEqual([device, hour]);

      expect([device, words('2026-11-05T23:59:59Z')]).toEqual([
        device,
        ['Happening now', 'Day 1 of 3'],
      ]);
      expect([device, words('2026-11-06T00:00:00Z')]).toEqual([
        device,
        ['Happening now', 'Day 2 of 3'],
      ]);
      expect([device, todayOf('2026-11-05T23:55:00Z', 'Europe/London')]).toEqual([
        device,
        '2026-11-05',
      ]);
      expect([device, timeWords('2026-11-06T00:10:00Z', 'Europe/London')]).toEqual([
        device,
        '00:10',
      ]);
      expect([device, timeWords('2026-09-12T08:41:00Z', 'Europe/London')]).toEqual([
        device,
        '09:41',
      ]);
      expect([device, coverPills(lagos, '2026-11-05T23:00:00Z').at(-1)?.word]).toEqual([
        device,
        'Day 2 of 3',
      ]);
      expect([device, SAMPLES.day.asOf, SAMPLES.day.today]).toEqual([
        device,
        '18:12',
        '2026-11-05',
      ]);
    }
  });

  it('warns only for tasks due before replies close, naming each date', () => {
    const task = { key: 'a', title: 'A', short: 'final numbers', due: '2026-11-02' };
    const tasks = [
      { ...task, to: 'menu' as const },
      { ...task, short: 'tables', due: '2026-11-03', to: 'seating' as const },
    ];
    expect(repliesWarning(tasks, '2026-11-04')?.line).toBe(
      'Final numbers are due Mon 2 Nov and tables Tue 3 Nov. Guests can reply until Wed 4 Nov.',
    );
    expect(repliesWarning(tasks, '2026-11-02')).toBeNull();
    expect(repliesWarning(tasks, null)).toBeNull();
  });

  it('puts Messages first, then the warning, then the dates', () => {
    expect(titles('planning')).toEqual([
      'Messages',
      'Replies may close too late',
      'Give final numbers to the kitchen',
      'Share tables',
    ]);
  });

  it('names each person once on the day, and offers Cover for one station', () => {
    const rows = dayNeeds({
      ...NOTHING,
      nobodyOn: [{ station: 'Bar', due: LATE }],
      notHere: [LATE, LATER],
    });
    expect(rows.map((row) => [row.title, row.line, row.cover])).toEqual([
      ['Nobody on Bar', 'Ngozi Eze · 1 h 12 min late', 'Bar'],
      ['Tariq Hassan not here yet', '2 h 12 min late', undefined],
    ]);
    expect(needsTone(rows)).toBe('ruby');
  });

  it('leaves the person named under a station out of the count of the rest', () => {
    const [, row] = dayNeeds({
      ...NOTHING,
      nobodyOn: [{ station: 'Bar', due: LATE }],
      notHere: [
        LATE,
        LATER,
        { id: 'p3', name: 'Person 3', late: 20 },
        { id: 'p4', name: 'Person 4', late: 0 },
      ],
    });

    expect([row?.title, row?.line]).toEqual([
      '3 not here yet',
      '2 are late, the longest by 2 h 12 min',
    ]);
  });

  it('leaves out only the id named under the station when two people share a name', () => {
    const namesake = { id: 'ngozi-waiter', name: LATE.name, late: 12 };
    const [, three] = dayNeeds({
      ...NOTHING,
      nobodyOn: [{ station: 'Bar', due: LATE }],
      notHere: [LATE, LATER, { id: 'p3', name: 'Person 3', late: 20 }, namesake],
    });
    const [, two] = dayNeeds({
      ...NOTHING,
      nobodyOn: [{ station: 'Bar', due: LATE }],
      notHere: [LATE, namesake, LATER],
    });

    expect(three?.title).toBe('3 not here yet');
    expect([two?.title, two?.line]).toEqual(['2 not here yet', 'Ngozi Eze and Tariq Hassan']);
    expect(titles('daySameName')).toEqual(['Nobody on Bar', '2 not here yet', '2 without a seat']);
  });

  it('counts both once the station is covered', () => {
    expect(titles('dayCovered')).toEqual(['2 not here yet', '2 without a seat']);
    const { needs } = SAMPLES.dayCovered;
    expect(needs !== 'failed' && needsTone(needs)).toBe('topaz');
  });

  it('shows three kinds on the day and opens the rest with All 4', () => {
    const { needs, stage } = SAMPLES.dayLarge;
    if (needs === 'failed') throw new Error('The large event’s rows should have loaded.');
    expect(shownNeeds(stage, needs, false).allOf).toBe(4);
    expect(shownNeeds(stage, needs, false).rows.map((row) => row.title)).toEqual([
      'Nobody on 2 stations',
      '9 not here yet',
      '18 without a seat',
    ]);
    expect(shownNeeds(stage, needs, true).rows).toHaveLength(4);
    expect(needs[1]?.line).toBe('8 are late, the longest by 1 h 12 min');
    expect(needs[0]?.cover).toBeUndefined();
  });

  it('shows every row while planning, however many', () => {
    const { needs, stage } = SAMPLES.planning;
    if (needs === 'failed') throw new Error('Planning’s rows should have loaded.');
    expect(shownNeeds(stage, needs, false)).toEqual({ rows: needs, allOf: null });
  });

  it('has no rows when nothing is wrong', () => {
    expect(dayNeeds(NOTHING)).toEqual([]);
    expect(
      dayNeeds({
        ...NOTHING,
        notHere: [1, 2, 3].map((n) => ({ id: `${n}`, name: `${n}`, late: 0 })),
      })[0],
    ).toMatchObject({ title: '3 not here yet', line: null });
  });

  it('says each row and figure in full to a screen reader', () => {
    const { needs, figures } = SAMPLES.day;
    if (needs === 'failed') throw new Error('The day’s rows should have loaded.');
    expect(needs.map(heardNeed)).toEqual([
      'Nobody on Bar. Ngozi Eze is 1 hour 12 minutes late. Opens Who’s here',
      'Tariq Hassan is not here yet, 2 hours 12 minutes late. Opens Who’s here',
      '2 without a seat. Opens Seating',
    ]);
    expect(figures.map(heardFigure)).toEqual([
      'Arrived: 41 of 118. Opens Check-in',
      'Staff here: 5 of 8. Opens Who’s here',
      'With a seat: 116 of 118 coming. Opens Seating',
    ]);
  });

  it('puts four figures two to a line on a phone alone', () => {
    const { figures } = SAMPLES.planning;
    expect(figureLines(figures, true).map((line) => line.length)).toEqual([2, 2]);
    expect(figureLines(figures, false).map((line) => line.length)).toEqual([4]);
    expect(figureLines(SAMPLES.day.figures, true)).toHaveLength(1);
    expect(figuresAreRows(1.35)).toBe(true);
    expect(figuresAreRows(1.2)).toBe(false);
  });

  it('sets the long name at 135%, or at the reader’s own size where that is larger', () => {
    expect(largerTextGrowth(1)).toBeCloseTo(1.35);
    expect(largerTextGrowth(1.35) * 1.35).toBeCloseTo(1.35);
    expect(largerTextGrowth(2)).toBe(1);
    expect(largerTextGrowth(3.1)).toBe(1);
  });

  it('gives larger words the cover’s width on an iPad on its side', () => {
    expect(coverIsStacked(1)).toBe(false);
    expect(coverIsStacked(largerTextGrowth(1))).toBe(true);
  });

  it('offers a Member who can view neither Edit nor Duplicate', () => {
    expect(pageActions(false)).toEqual(['edit', 'share', 'duplicate']);
    expect(pageActions(true)).toEqual(['share']);
    expect(STAGE_STATES.filter((state) => SAMPLES[state].canView)).toEqual(['canView']);
  });

  it('keeps every card of a stage in both arrangements', () => {
    for (const { phone, left, right } of Object.values(SECTIONS))
      expect([...left, ...right].toSorted()).toEqual([...phone].toSorted());
    expect(doorsOf('planning')).toEqual(['about', 'settings']);
    expect(doorsOf('day')).toEqual(['people', 'about', 'settings']);
    expect(doorHref('people', 'setup')).toBe('/demo/overview-home-page?page=people&state=draft');
  });

  it('stops the page where its board stops it', () => {
    expect(pageOf('day', null)).toEqual({
      ...SECTIONS.day,
      doors: ['people', 'about', 'settings'],
    });
    expect(pageOf('day', SAMPLES.longName.drawn)).toEqual({
      phone: ['needs', 'run'],
      left: ['needs', 'run'],
      right: [],
      doors: [],
    });
    expect(pageOf('day', SAMPLES.partFailed.drawn).phone).toEqual(['needs', 'run', 'service']);
    for (const state of STAGE_STATES)
      if (state !== 'longName' && state !== 'partFailed')
        expect([state, SAMPLES[state].drawn]).toEqual([state, null]);
  });

  it('opens the demo’s own flows for the wedding and a stand-in page for the rest', () => {
    expect(hrefOf('cover', true)).toBe('/demo/whos-here?state=cover');
    expect(hrefOf('cover', false)).toBe('/demo/overview-stages-to?what=cover');
    expect(hrefOf('hosts', true)).toBe('/demo/events/evt-wed-4?state=hosts');
    expect(hrefOf('venue', true)).toBe('/demo/events/evt-wed-4?state=venue');
    expect(hrefOf('replyBy', true)).toBe('/demo/events/evt-wed-4?state=replyBy');
    expect(hrefOf('thanks', true)).toBe('/demo/events/evt-wed-4?state=thankYouAdding');
    expect(hrefOf('makeLive', true)).toBe('/demo/events/evt-draft-4?state=makeLive');
    for (const to of ['hosts', 'venue', 'replyBy', 'thanks', 'makeLive'] as const) {
      const [, id, state] = /^\/demo\/events\/([^?]+)\?state=(\w+)$/.exec(hrefOf(to, true)) ?? [];
      expect([to, sampleEvent(id) == null]).toEqual([to, false]);
      expect([to, eventStateOf(state)]).toEqual([to, state]);
    }
    expect(sampleEvent('evt-draft-4')?.status).toBe('draft');
    expect(hrefOf('edit', true)).toBe('/demo/overview-stages-to?what=edit');
    expect(hrefOf('share', true)).toBe('/demo/overview-stages-to?what=share');
    expect(destinationOf('hasOwnProperty')).toBeNull();
    expect(destinationOf('floor')).toBe('floor');
  });

  it('links every state from the demo’s list', () => {
    const linked = OVERVIEW_STAGES_BOARDS.map((board) => board.href);
    for (const state of STAGE_STATES) expect(linked).toContain(stagesHref(state));
    expect(new Set(linked).size).toBe(linked.length);
  });

  it('writes no em dash', () => {
    const words = [
      ...Object.keys(DESTINATIONS).map((to) => opensSentence(to as Destination)),
      ...OVERVIEW_STAGES_BOARDS.flatMap((board) => [board.title, board.what]),
      ...STAGE_STATES.flatMap(titles),
    ];
    expect(words.filter((word) => word.includes('—'))).toEqual([]);
  });
});
