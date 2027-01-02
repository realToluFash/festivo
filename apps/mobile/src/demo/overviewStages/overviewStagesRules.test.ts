import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { needsHost, wallDay } from '@soirely/domain';
import { init } from 'i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { manageOf } from '../../kit/eventOverview.ts';
import { draftRowOf } from '../../kit/makeLive.ts';
import { titleSize } from '../../layout/textSize.ts';
import { cardTags } from '../events/EventsModel.ts';
import { sampleOnEvent } from '../people/PeopleSample.ts';
import { EVENT, alertsOf, isBehind, roomSeed } from '../service/ServiceRoomModel.ts';
import { refusedWords, undoneWords } from '../whosHere/WhosHereModel.ts';
import { OVERVIEW_STAGES_BOARDS } from './OverviewStagesBoards.ts';
import {
  NAME_AS_TITLE,
  NO_ROOM_KEPT,
  assistantKeepsWord,
  capUnderName,
  coverName,
  entryScroll,
  lineIsHeld,
  nameLeaves,
  onOneLine,
  roomKept,
  rowScroll,
  stacks,
  unitsKept,
} from './overviewStagesFit.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import {
  DESTINATIONS,
  DOORS,
  type Destination,
  type Draft,
  SECTIONS,
  STAGE_STATES,
  type StageState,
  WORDS,
  cover,
  coverIsStacked,
  coverPills,
  coveredWords,
  dayWords,
  destinationOf,
  doorHref,
  durationHeard,
  durationWords,
  endHasPassed,
  figureLines,
  figuresAreRows,
  guestsLine,
  heardFigure,
  heardNeed,
  heardRun,
  hrefOf,
  largerTextGrowth,
  minutesLeft,
  needsTone,
  opensAtEnd,
  opensSentence,
  pageActions,
  planningNeeds,
  repliesWarning,
  runLeft,
  setUpOf,
  settingsLine,
  showAllHeard,
  showAllWords,
  shownNeeds,
  staffFacts,
  stageOf,
  stageStateOf,
  stagesHref,
  timeWords,
  todayOf,
  undoCover,
  untilWords,
  whenWords,
} from './overviewStagesRules.ts';
import {
  BARS,
  DATE_KEEPER,
  MANAGER,
  OPENS_ALL,
  SAMPLES,
  TOLD,
  type Told,
  VIEWER,
  retried,
  shownSample,
  staged,
  wentLive,
} from './overviewStagesSample.ts';
import { begun, eventOf, kept, toldFor } from './overviewStagesVisit.ts';
import { ONE_PANE_STATES } from './overviewStagesWhosHere.ts';

const WEDDING = {
  draft: false,
  startsAt: '2026-11-05T18:00:00Z',
  endsAt: '2026-11-07T15:00:00Z',
  zone: 'Europe/London',
};
const AT = '2026-11-05T18:12:00Z';
const NOVEMBER = { startsAt: WEDDING.startsAt, endsAt: WEDDING.endsAt };
const SEPTEMBER = { startsAt: '2026-09-24T17:00:00Z', endsAt: '2026-09-26T14:00:00Z' };
const DEVICES = ['Pacific/Auckland', 'America/Los_Angeles', 'Asia/Tokyo', 'Europe/London'];
const DEVICE_ZONE = process.env.TZ;
const SEP_12 = '2026-09-12T08:41:00Z';
const STAGE_OF_PHASE = {
  draft: 'setup',
  live: 'planning',
  paused: 'planning',
  happening_now: 'day',
  finished: 'finished',
} as const;

const READY: Draft = { ...NOVEMBER, hosts: ['Adaeze Obi'], venue: null, replyBy: null };
const NO_HOST: Draft = { ...READY, hosts: [] };
const ENDED: Draft = { ...READY, startsAt: '2026-09-03T17:00:00Z', endsAt: '2026-09-05T14:00:00Z' };
const ENDED_NO_HOST: Draft = { ...ENDED, hosts: [] };
const DRAFTS = [READY, NO_HOST, ENDED, ENDED_NO_HOST];

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

afterEach(() => {
  if (DEVICE_ZONE == null) delete process.env.TZ;
  else process.env.TZ = DEVICE_ZONE;
});

function titles(state: StageState): string[] {
  return SAMPLES[state].needs.rows.map((row) => row.title);
}

function onEveryDevice(check: () => void): void {
  for (const zone of DEVICES) {
    process.env.TZ = zone;
    check();
  }
}

function places(staff: readonly { id: string; station: string | null; leads: string | null }[]) {
  return staff.map(({ id, station, leads }) => [id, station, leads]);
}

function withDates(told: Told, dates: { startsAt: string; endsAt: string }): Told {
  return { ...told, event: { ...told.event, ...dates } };
}

function withHosts(told: Told, hosts: readonly string[]): Told {
  return { ...told, event: { ...told.event, hosts } };
}

describe('the event overview by stage', () => {
  it('reads its state from the route', () => {
    expect(stageStateOf('dayLarge')).toBe('dayLarge');
    expect(stageStateOf('nope')).toBe('planning');
    expect(opensAtEnd('end')).toBe(true);
    expect(opensAtEnd(undefined)).toBe(false);
    expect(stagesHref('day', true)).toBe('/demo/overview-stages?state=day&at=end');
  });

  it('takes the stage from the status and the clock, to the instant, on any device', () => {
    onEveryDevice(() => {
      expect(stageOf({ ...WEDDING, draft: true }, '2026-11-06T12:00:00Z')).toBe('setup');
      expect(stageOf(WEDDING, '2026-11-05T17:59:59.999Z')).toBe('planning');
      expect(stageOf(WEDDING, '2026-11-05T18:00:00Z')).toBe('day');
      expect(stageOf(WEDDING, '2026-11-07T14:59:59.999Z')).toBe('day');
      expect(stageOf(WEDDING, '2026-11-07T15:00:00Z')).toBe('finished');
      expect(stageOf(WEDDING, '2026-11-07T15:00:00.001Z')).toBe('finished');
    });
  });

  it('turns at the start and at the end with the app’s own phase, whatever zone the event is in', () => {
    const turns = [
      ['2026-11-05T17:59:59.999Z', 'planning'],
      [WEDDING.startsAt, 'day'],
      ['2026-11-07T14:59:59.999Z', 'day'],
      [WEDDING.endsAt, 'finished'],
      ['2026-11-07T15:00:00.001Z', 'finished'],
    ] as const;

    onEveryDevice(() => {
      for (const timeZone of ['Europe/London', 'America/Los_Angeles', 'Asia/Tokyo']) {
        for (const [now, stage] of turns) {
          const told = { ...TOLD.day, event: { ...TOLD.day.event, timeZone }, now };

          expect([timeZone, now, staged(told).stage]).toEqual([timeZone, now, stage]);
          expect([now, STAGE_OF_PHASE[shownSample(told).phase]]).toEqual([now, stage]);
        }
      }
    });
  });

  it('is Finished at the end’s own instant, where Arrived is only read, by a reader of Check-in who has the totals', () => {
    const before = staged({ ...TOLD.day, now: '2026-11-07T14:59:59.999Z' });
    const atTheEnd = staged({ ...TOLD.day, now: WEDDING.endsAt });
    const after = staged({ ...TOLD.day, now: '2026-11-07T15:00:00.001Z' });
    const noCheckIn = { ...TOLD.day, reader: { ...MANAGER, checkIn: false } };

    expect([before.stage, before.figures[0]?.to]).toEqual(['day', 'checkIn']);
    expect(before.pills.map((pill) => pill.word)).toEqual(['Happening now', 'Day 3 of 3']);
    for (const seen of [atTheEnd, after]) {
      expect(seen.stage).toBe('finished');
      expect(seen.pills.map((pill) => pill.word)).toEqual(['Finished']);
      expect(seen.figures).toEqual([
        { key: 'arrived', label: 'Arrived', value: '41', line: 'of 118', to: null },
      ]);
      expect(seen.figures.map((figure) => heardFigure(figure))).toEqual(['Arrived: 41 of 118.']);
    }
    expect(staged({ ...TOLD.day, arrived: 0, now: WEDDING.endsAt }).figures[0]?.value).toBe('0');
    expect(staged({ ...TOLD.day, arrived: null, now: WEDDING.endsAt }).figures).toEqual([]);
    expect(staged({ ...noCheckIn, now: WEDDING.endsAt }).figures).toEqual([]);
    expect(staged(noCheckIn).figures.map((figure) => figure.key)).toEqual([
      'staffHere',
      'withSeat',
    ]);
  });

  it('gives each sample the stage its own start and end give the app’s card', () => {
    for (const state of STAGE_STATES) {
      const sample = SAMPLES[state];
      const shown = shownSample(sample);
      const tags = cardTags(shown, new Date(sample.now)).map((tag) => tag.word.toLowerCase());

      expect([state, STAGE_OF_PHASE[shown.phase]]).toEqual([state, sample.stage]);
      expect([state, tags]).toEqual([state, sample.pills.map((pill) => pill.word.toLowerCase())]);
    }
  });

  it('gives another event its own dates, time and venue, never the wedding’s', () => {
    expect([SAMPLES.planning.when, SAMPLES.planning.venue]).toEqual([
      'Thu 5 to Sat 7 Nov · 18:00',
      'The Ashcombe Rooms, London',
    ]);
    expect([SAMPLES.dayLarge.when, SAMPLES.dayLarge.venue]).toEqual([
      'Thu 5 Nov · 17:30',
      'Guildhall, London',
    ]);
    expect([SAMPLES.small.when, SAMPLES.small.venue]).toEqual(['Sat 14 Nov · 19:00', 'Home']);
    expect(SAMPLES.setupEnded.when).toBe('Thu 3 to Sat 5 Sep · 18:00');
    expect(SAMPLES.dayLarge.pills.map((pill) => pill.word)).toEqual(['Happening now']);
    expect(SAMPLES.small.pills.map((pill) => pill.word)).toEqual(['Happening now']);
    expect(staged({ ...TOLD.dayLarge, now: '2026-11-05T17:29:59Z' }).stage).toBe('planning');
    expect(staged({ ...TOLD.dayLarge, now: '2026-11-05T17:30:00Z' }).stage).toBe('day');
  });

  it('leaves a venue that is not set out, with nothing in its place', () => {
    expect(SAMPLES.setup.venue).toBeNull();
    expect(pageShownOf(TOLD.setup).event.venue).toBeNull();
    expect(pageShownOf(TOLD.setup).event.address).toBeNull();
  });

  it('counts the days to the event, and the day of it, in the event’s own zone', () => {
    onEveryDevice(() => {
      expect(coverPills(WEDDING, '2026-10-24T08:41:00Z').map((pill) => pill.word)).toEqual([
        'Live',
        'In 12 days',
      ]);
      expect(coverPills(WEDDING, '2026-11-04T23:59:00Z')[1]?.word).toBe('In 1 day');
      expect(coverPills(WEDDING, '2026-11-05T00:00:00Z')[1]?.word).toBe('Today');
      expect(coverPills(WEDDING, '2026-11-05T23:59:59Z')[1]?.word).toBe('Day 1 of 3');
      expect(coverPills(WEDDING, '2026-11-06T00:00:00Z')[1]?.word).toBe('Day 2 of 3');
      expect(coverPills(WEDDING, '2026-11-06T23:59:59Z')[1]?.word).toBe('Day 2 of 3');
      expect(coverPills(WEDDING, '2026-11-07T00:00:00Z')[1]?.word).toBe('Day 3 of 3');
      expect(todayOf('2026-11-05T23:30:00Z', 'Europe/London')).toBe('2026-11-05');
      expect(todayOf('2026-11-05T23:30:00Z', 'Asia/Tokyo')).toBe('2026-11-06');
    });
    expect(coverPills(WEDDING, '2026-11-04T10:00:00Z')[1]?.word).toBe('In 1 day');
    expect(coverPills({ ...WEDDING, zone: 'Asia/Tokyo' }, '2026-11-04T10:00:00Z')[1]?.word).toBe(
      'In 2 days',
    );
  });

  it('writes days, waits and lateness in the boards’ words', () => {
    expect(dayWords('2026-11-07')).toBe('Sat 7 Nov');
    expect(untilWords('2026-10-24', '2026-10-30')).toBe('in 6 days');
    expect(untilWords('2026-11-06', '2026-11-07')).toBe('in 1 day');
    expect(untilWords('2026-11-07', '2026-11-07')).toBe('today');
    expect(durationWords(72)).toBe('1 h 12 min');
    expect(durationWords(120)).toBe('2 h');
    expect(durationWords(8)).toBe('8 min');
    expect(durationHeard(72)).toBe('1 hour 12 minutes');
    expect(durationHeard(1)).toBe('1 minute');
    expect(
      whenWords({
        startsAt: '2026-10-30T18:00:00Z',
        endsAt: '2026-11-01T15:00:00Z',
        zone: 'Europe/London',
      }),
    ).toBe('Fri 30 Oct to Sun 1 Nov · 18:00');
  });

  it('keeps the time left across midnight, on any device', () => {
    onEveryDevice(() => {
      const before = SAMPLES.dayBeforeMidnight;
      const at = SAMPLES.dayAtMidnight;

      expect(minutesLeft('2026-11-05T23:55:00Z', '2026-11-06T00:10:00Z')).toBe(15);
      expect(minutesLeft('2026-11-06T00:00:00Z', '2026-11-06T00:10:00Z')).toBe(10);
      expect(minutesLeft('2026-11-06T00:11:00Z', '2026-11-06T00:10:00Z')).toBe(0);
      expect(before.run == null ? null : runLeft(before.run, before.now)).toBe('15 min left');
      expect(at.run == null ? null : runLeft(at.run, at.now)).toBe('10 min left');
      expect(before.pills.map((pill) => pill.word)).toEqual(['Happening now', 'Day 1 of 3']);
      expect(at.pills.map((pill) => pill.word)).toEqual(['Happening now', 'Day 2 of 3']);
      expect([before.asOf, at.asOf]).toEqual(['23:55', '00:00']);
      expect(timeWords('2026-11-06T00:10:00Z', 'Europe/London')).toBe('00:10');
    });
  });

  it('says nothing of the time left for an item with no length', () => {
    const { run, now, zone } = SAMPLES.dayNoLength;
    const timed = SAMPLES.day.run;

    expect(run == null ? '' : runLeft(run, now)).toBeNull();
    expect(run == null ? '' : heardRun(run, now, zone)).toBe(
      'Run of show. Now: Welcome drinks. Next: Grand entrance at 19:30',
    );
    expect(timed == null ? '' : heardRun(timed, SAMPLES.day.now, zone)).toBe(
      'Run of show. Now: Welcome drinks, 48 min left. Next: Grand entrance at 19:30',
    );
  });
});

describe('Setting up', () => {
  it('follows the app’s own rule for Make live and for a host, draft by draft', () => {
    for (const draft of DRAFTS) {
      const event = { status: 'draft' as const, ...draft };
      const app = draftRowOf(event, new Date(SEP_12), true);
      const mine = setUpOf(draft, SEP_12, true);
      const ended = app?.line === 'endPassed';

      expect(mine.needed.some((row) => row.key === 'dates')).toBe(ended);
      expect(mine.needed.some((row) => row.key === 'hosts')).toBe(needsHost(event));
      expect(mine.step === 'makeLive').toBe(app?.offersMakeLive === true && !needsHost(event));
      expect(endHasPassed(draft, SEP_12)).toBe(ended);
    }
    expect(draftRowOf({ status: 'draft', ...ENDED }, new Date(SEP_12), false)?.line).toBe(
      'endPassedReader',
    );
    expect(endHasPassed(READY, READY.endsAt)).toBe(true);
    expect(endHasPassed(READY, '2026-11-07T14:59:59.999Z')).toBe(false);
  });

  it('says what a draft needs, what can wait, and gives the card one button', () => {
    const ready = setUpOf(READY, SEP_12, true);
    const noHost = setUpOf(NO_HOST, SEP_12, true);
    const ended = setUpOf(ENDED, SEP_12, true);
    const both = setUpOf(ENDED_NO_HOST, SEP_12, true);

    expect([ready.needed, ready.step]).toEqual([[], 'makeLive']);
    expect(ready.canWait.map((row) => [row.label, row.value, row.to])).toEqual([
      ['Venue', 'Optional', 'venue'],
      ['Reply by', 'Optional', 'replyBy'],
    ]);
    expect(ready.canWait.map((row) => row.heard)).toEqual([
      'Venue, still open, Optional',
      'Reply by, still open, Optional',
    ]);
    expect(noHost.needed.map((row) => [row.label, row.line, row.to])).toEqual([
      ['Hosts', 'No hosts yet. The event can be made live once it has at least one.', 'hosts'],
    ]);
    expect(noHost.step).toBe('addHost');
    expect(ended.needed.map((row) => [row.label, row.line, row.to])).toEqual([
      [
        'Dates',
        'This event’s end has passed, so it cannot be made live. Change its dates first.',
        'dates',
      ],
    ]);
    expect(ended.step).toBe('changeDates');
    expect(both.needed.map((row) => [row.label, row.line])).toEqual([
      ['Dates', WORDS.endPassed],
      ['Hosts', 'No hosts yet'],
    ]);
    expect(both.needed.map((row) => row.heard)).toEqual([
      `Dates, still open. ${WORDS.endPassed}`,
      'Hosts, still open. No hosts yet',
    ]);
    expect(both.step).toBe('changeDates');
    expect(
      setUpOf({ ...READY, venue: 'The Ashcombe Rooms', replyBy: '2026-10-20' }, SEP_12, true),
    ).toEqual({
      needed: [],
      canWait: [],
      step: 'makeLive',
    });
  });

  it('words the Hosts row by what else stands in the way, for anyone who can see it', () => {
    for (const edits of [true, false]) {
      expect(setUpOf(ENDED_NO_HOST, SEP_12, edits).needed.map((row) => row.line)).toEqual([
        edits ? en.eventLive.endPassed : en.eventLive.endPassedReader,
        en.eventPage.noHosts,
      ]);
      expect(setUpOf(NO_HOST, SEP_12, edits).needed.map((row) => row.line)).toEqual([
        en.eventHosts.none,
      ]);
    }
  });

  it('lets a reader who cannot edit read every row and press none, whatever the draft', () => {
    for (const draft of DRAFTS) {
      const mine = setUpOf(draft, SEP_12, false);
      const editors = setUpOf(draft, SEP_12, true);

      expect(mine.step).toBeNull();
      expect([...mine.needed, ...mine.canWait].map((row) => row.to)).toEqual(
        [...editors.needed, ...editors.canWait].map(() => null),
      );
      expect(mine.needed.map((row) => row.key)).toEqual(editors.needed.map((row) => row.key));
      expect(mine.canWait.map((row) => row.label)).toEqual(['Venue', 'Reply by']);
    }

    const { setUp, figures, reader } = SAMPLES.setupEndedView;
    expect(setUp?.needed.map((row) => [row.label, row.line, row.to, row.heard])).toEqual([
      [
        'Dates',
        en.eventLive.endPassedReader,
        null,
        `Dates, still open. ${en.eventLive.endPassedReader}`,
      ],
    ]);
    expect(setUp?.canWait.map((row) => [row.label, row.value, row.to, row.heard])).toEqual([
      ['Venue', 'Optional', null, 'Venue, still open, Optional'],
      ['Reply by', 'Optional', null, 'Reply by, still open, Optional'],
    ]);
    expect([setUp?.step, figures, reader.budget]).toEqual([null, [], false]);
    expect(settingsLine(reader)).toBe('Guests’ page, your notifications');
  });

  it('draws a row that is only read as its words: no arrow, no button role, nothing to press', () => {
    const cards = readFileSync(join(import.meta.dirname, 'StageCards.tsx'), 'utf8');
    const from = cards.indexOf('{to == null ? (\n          <View style={styles.setUpRow}');
    const read = cards.slice(from, cards.indexOf(') : (', from));

    expect(from).toBeGreaterThan(0);
    expect(read).toContain('accessible accessibilityLabel={row.heard}');
    expect(read).not.toMatch(/accessibilityRole|onPress|Pressable|Chevron/);
    expect(cards.slice(from).split('</Pressable>')[0]).toContain('accessibilityRole="button"');
  });

  it('takes one draft from passed dates and no host to Planning, dates first', () => {
    const start = staged(TOLD.setupEndedNoHost);
    const dated = staged(withDates(TOLD.setupEndedNoHost, NOVEMBER));
    const ready = withHosts(withDates(TOLD.setupEndedNoHost, NOVEMBER), ['Adaeze Obi']);

    expect(start.pills.map((pill) => pill.word)).toEqual(['Draft']);
    expect(start.setUp?.needed.map((row) => row.key)).toEqual(['dates', 'hosts']);
    expect([start.setUp?.step, start.coming]).toEqual(['changeDates', []]);
    expect(dated.pills.map((pill) => pill.word)).toEqual(['Draft', 'In 54 days']);
    expect(dated.when).toBe('Thu 5 to Sat 7 Nov · 18:00');
    expect(dated.coming.map((row) => [row.title, row.day])).toEqual([
      ['Adaeze & Tunde’s wedding starts', '2026-11-05'],
      ['Adaeze & Tunde’s wedding ends', '2026-11-07'],
    ]);
    expect(dated.setUp?.needed.map((row) => [row.key, row.line])).toEqual([
      ['hosts', WORDS.noHostsLine],
    ]);
    expect(dated.setUp?.step).toBe('addHost');
    expect(staged(ready).setUp).toEqual(SAMPLES.setup.setUp);
    expect(staged(ready).setUp?.step).toBe('makeLive');
  });

  it('takes the same draft there host first, and keeps what can wait until it is set', () => {
    const hosted = staged(withHosts(TOLD.setupEndedNoHost, ['Adaeze Obi']));
    const ready = withDates(withHosts(TOLD.setupEndedNoHost, ['Adaeze Obi']), NOVEMBER);
    const replies = staged({ ...ready, replyBy: '2026-10-20' });

    expect(hosted.setUp).toEqual(staged(withHosts(TOLD.setupEnded, ['Adaeze Obi'])).setUp);
    expect(hosted.setUp?.needed.map((row) => row.key)).toEqual(['dates']);
    expect(hosted.setUp?.step).toBe('changeDates');
    expect(staged(ready).setUp?.canWait.map((row) => row.key)).toEqual(['venue', 'replyBy']);
    expect(replies.setUp?.canWait.map((row) => row.key)).toEqual(['venue']);
    expect(replies.setUp?.step).toBe('makeLive');
    expect(replies.coming.map((row) => row.title)).toContain('Replies close');
  });

  it('makes a draft live as its own record, whichever dates were saved', () => {
    const cases = [
      { dates: NOVEMBER, replyBy: '2026-10-20', away: 'In 54 days', when: 'Thu 5 to Sat 7 Nov' },
      { dates: SEPTEMBER, replyBy: '2026-09-20', away: 'In 12 days', when: 'Thu 24 to Sat 26 Sep' },
    ];

    for (const { dates, replyBy, away, when } of cases) {
      const saved = withHosts(withDates(TOLD.setupEndedNoHost, dates), ['Adaeze Obi']);
      const ready = { ...saved, replyBy };
      const live = wentLive(ready);
      const seen = staged(live);

      expect(staged(ready).pills.map((pill) => pill.word)).toEqual(['Draft', away]);
      expect(live).toEqual({ ...ready, event: { ...ready.event, status: 'live' } });
      expect([seen.stage, seen.now, seen.event.id, seen.name]).toEqual([
        'planning',
        SEP_12,
        TOLD.setup.event.id,
        'Adaeze & Tunde’s wedding',
      ]);
      expect([seen.event.hosts, seen.replyBy, seen.venue, seen.when]).toEqual([
        ['Adaeze Obi'],
        replyBy,
        null,
        `${when} · 18:00`,
      ]);
      expect(seen.pills.map((pill) => pill.word)).toEqual(['Live', away]);
      expect([seen.guests.list, seen.guests.invited]).toEqual([156, 0]);
      expect(seen.figures).toEqual([]);
      expect(seen.needs.rows.map((row) => [row.title, row.line, row.to])).toEqual([
        ['Send invitations', '156 on the list · on the web', null],
      ]);
      expect([seen.needs.count, seen.needs.failed]).toEqual([1, null]);
      expect(seen.coming.map((row) => [row.title, row.day])).toEqual([
        ['Replies close', replyBy],
        ['Adaeze & Tunde’s wedding starts', wallDay(dates.startsAt, seen.zone)],
        ['Adaeze & Tunde’s wedding ends', wallDay(dates.endsAt, seen.zone)],
      ]);
      expect(seen.people.line).toBe('Hosts · Adaeze Obi');
    }
    expect(SAMPLES.setupEndedAsked.setUp).toEqual(SAMPLES.setupEnded.setUp);
  });

  it('brings no task and nothing dated after the event into a draft made live', () => {
    for (const state of ['setup', 'setupNoHost', 'setupEnded', 'setupEndedNoHost'] as const) {
      for (const dates of [NOVEMBER, SEPTEMBER]) {
        const live = wentLive(withDates(TOLD[state], dates));
        const seen = staged(live);

        expect([state, seen.stage, seen.now]).toEqual([state, 'planning', TOLD[state].now]);
        expect(seen.coming.filter((row) => row.day > wallDay(dates.endsAt, seen.zone))).toEqual([]);
        expect([live.tasks, live.picksClose, live.budget, live.waiting]).toEqual([
          [],
          null,
          null,
          0,
        ]);
        expect(seen.needs.rows.map((row) => row.key)).toEqual(['invite']);
        expect(seen.needs.count).toBe(1);
        expect(seen.figures).toEqual([]);
      }
    }
  });

  it('shows the saved dates on About this event once the draft is live', () => {
    const cases = [
      { dates: NOVEMBER, when: 'Thu 5 to Sat 7 Nov' },
      { dates: SEPTEMBER, when: 'Thu 24 to Sat 26 Sep' },
    ];

    for (const { dates, when } of cases) {
      const live = wentLive(withHosts(withDates(TOLD.setupEndedNoHost, dates), ['Adaeze Obi']));
      const visit = kept(begun('setupEndedNoHost'), eventOf('setupEndedNoHost'), { told: live });
      const about = pageShownOf(toldFor(visit, 'setupEndedNoHost')).event;

      expect([about.status, about.date, about.starts, about.hosts]).toEqual([
        'Live',
        when,
        '18:00',
        ['Adaeze Obi'],
      ]);
      expect(about.guests).toBeNull();
      expect(pageShownOf(toldFor(visit, 'setupEndedNoHost')).listed).toBe(156);
    }
    expect(toldFor(begun('setupEndedNoHost'), 'setupEndedNoHost')).toBe(TOLD.setupEndedNoHost);
  });

  it('uses the app’s own words', () => {
    expect(WORDS.endPassed).toBe(en.eventLive.endPassed);
    expect(WORDS.endPassedReader).toBe(en.eventLive.endPassedReader);
    expect(WORDS.guestsBlocked).toBe(en.eventLive.guestsBlocked);
    expect(WORDS.makeLive).toBe(en.eventLive.makeLive);
    expect(WORDS.changeDates).toBe(en.eventLive.changeDates);
    expect(WORDS.madeLive).toBe(en.eventLive.madeLive);
    expect(WORDS.noHosts).toBe(en.eventPage.noHosts);
    expect(WORDS.noHostsLine).toBe(en.eventHosts.none);
    expect(WORDS.addHost).toBe(en.eventHosts.add);
    expect(WORDS.needsConnection).toBe(en.service.team.needsConnection);
    expect(coveredWords('{{name}}', '{{station}}')).toBe(en.service.team.said);
  });
});

describe('Planning', () => {
  const tasks = TOLD.planning.tasks;

  it('warns once, for the first task due strictly before replies close', () => {
    expect(repliesWarning(tasks, '2026-11-04', true)).toMatchObject({
      title: 'Replies may close too late',
      line: 'Final numbers are due Mon 2 Nov. Guests can reply until Wed 4 Nov.',
      to: 'replyBy',
    });
    expect(repliesWarning(tasks, '2026-11-03', true)?.line).toBe(
      'Final numbers are due Mon 2 Nov. Guests can reply until Tue 3 Nov.',
    );
    expect(repliesWarning(tasks.slice(1), '2026-11-04', true)?.line).toBe(
      'Tables are due Tue 3 Nov. Guests can reply until Wed 4 Nov.',
    );
    expect(repliesWarning(tasks, '2026-11-02', true)).toBeNull();
    expect(repliesWarning(tasks, '2026-11-01', true)).toBeNull();
    expect(repliesWarning(tasks, null, true)).toBeNull();
  });

  it('puts Messages first, then the warning, then the tasks, and counts the warning once', () => {
    expect(titles('planning')).toEqual([
      'Messages',
      'Replies may close too late',
      'Give final numbers to the kitchen',
      'Share tables',
    ]);
    expect(SAMPLES.planning.needs.count).toBe(4);
    expect(titles('planningInOrder')).toEqual([
      'Messages',
      'Give final numbers to the kitchen',
      'Share tables',
    ]);
    expect(SAMPLES.planningInOrder.needs.count).toBe(3);
    expect(staged({ ...TOLD.planning, replyBy: '2026-11-01' }).needs).toEqual(
      SAMPLES.planningInOrder.needs,
    );
    expect(needsTone(SAMPLES.planning.needs.rows)).toBe('topaz');
    expect(needsTone(SAMPLES.planningInOrder.needs.rows)).toBe('violet');
  });

  it('keeps a task finished on the web a plain row: read, never pressed', () => {
    const [messages, , numbers, tables] = SAMPLES.planning.needs.rows;

    expect([numbers?.line, numbers?.to]).toEqual(['Due Mon 2 Nov · on the web', null]);
    expect([tables?.line, tables?.to]).toEqual(['Due Tue 3 Nov · on the web', null]);
    expect(numbers == null ? '' : heardNeed(numbers)).toBe(
      'Give final numbers to the kitchen. Due Mon 2 Nov · on the web.',
    );
    expect(messages == null ? '' : heardNeed(messages)).toBe(
      'Messages. 1 waiting. Opens Messages.',
    );
  });

  it('says how late a task is once its day is over where the event is', () => {
    const { event } = TOLD.planning;
    const lines = (now: string, timeZone = event.timeZone) =>
      staged({ ...TOLD.planning, now, event: { ...event, timeZone } })
        .needs.rows.filter(({ line }) => line?.endsWith('on the web'))
        .map(({ line }) => line);

    expect(lines('2026-11-01T23:59:00Z')[0]).toBe('Due Mon 2 Nov · on the web');
    expect(lines('2026-11-02T23:59:00Z')[0]).toBe('Due today · on the web');
    expect(lines('2026-11-03T00:00:00Z')).toEqual([
      '1 day overdue · on the web',
      'Due today · on the web',
    ]);
    expect(lines('2026-11-04T09:00:00Z')).toEqual([
      '2 days overdue · on the web',
      '1 day overdue · on the web',
    ]);
    expect(lines('2026-11-02T23:30:00Z', 'Africa/Lagos')[0]).toBe('1 day overdue · on the web');
    expect(lines('2026-11-03T04:30:00Z', 'America/New_York')[0]).toBe('Due today · on the web');
  });

  it('marks a task apart once it is late, and not on its day', () => {
    const late = staged({ ...TOLD.planning, now: '2026-11-03T09:00:00Z' }).needs.rows;
    const marks = late.flatMap(({ key, tone, mark }) =>
      key === 'finalNumbers' || key === 'tables' ? [[key, tone, mark]] : [],
    );

    expect(marks).toEqual([
      ['finalNumbers', 'topaz', 'clock'],
      ['tables', 'violet', 'flag'],
    ]);
  });

  it('shows the warning to a reader who cannot edit as a row that is only read', () => {
    const [, warning] = SAMPLES.planning.needs.rows;
    const [, read] = SAMPLES.planningStatic.needs.rows;

    expect(read).toEqual({ ...warning, to: null });
    expect(read == null ? '' : heardNeed(read)).toBe(
      'Replies may close too late. Final numbers are due Mon 2 Nov. Guests can reply until Wed 4 Nov.',
    );
    expect(SAMPLES.planningStatic.needs.count).toBe(4);
    expect(SAMPLES.planningStatic.figures.map((figure) => figure.key)).toContain('budget');
    expect(settingsLine(DATE_KEEPER)).toBe('Guests’ page, your notifications');
    expect(pageActions(DATE_KEEPER)).toEqual(['share']);
  });

  it('keeps what loaded and withholds a number it does not know while a part failed', () => {
    const { needs, figures } = SAMPLES.partFailed;

    expect(needs.rows.map((row) => row.title)).toEqual([
      'Replies may close too late',
      'Give final numbers to the kitchen',
      'Share tables',
    ]);
    expect([needs.count, needs.failed]).toEqual([null, 'The messages did not load.']);
    expect(figures).toEqual(SAMPLES.planning.figures);
    expect(staged(retried(TOLD.partFailed)).needs).toEqual(SAMPLES.planning.needs);
    expect(staged(retried(TOLD.failed))).toEqual(SAMPLES.planning);
    expect(retried(TOLD.dayOffline).offlineAsOf).toBeNull();
    expect(
      planningNeeds({
        guests: TOLD.planning.guests,
        waiting: 0,
        tasks: [],
        replyBy: null,
        reader: MANAGER,
        today: '2026-10-24',
      }),
    ).toEqual({
      rows: [],
      count: 0,
      failed: null,
    });
  });

  it('gives a member who can view no budget and nothing to do', () => {
    const { figures, needs, reader } = SAMPLES.canView;

    expect(figures.map((figure) => [figure.label, figure.value, figure.line])).toEqual([
      ['Coming', '96', 'of 142 invited'],
      ['No reply', '21', 'Reply by 4 Nov'],
      ['Without a seat', '40', 'of 96 coming'],
    ]);
    expect(needs).toEqual({ rows: [], count: 0, failed: null });
    expect(settingsLine(reader)).toBe('Guests’ page, your notifications');
    expect(settingsLine(MANAGER)).toBe('Guests’ page, your notifications and event management');
    expect(pageActions(reader)).toEqual(['share']);
    expect(pageActions(MANAGER)).toEqual(['edit', 'share', 'duplicate']);
    expect(STAGE_STATES.filter((state) => TOLD[state].reader === VIEWER)).toEqual([
      'setupEndedView',
      'planningUnsentView',
      'canView',
    ]);
  });
});

describe('Planning, before the first invitation', () => {
  const listed = { list: 156, invited: 0 };
  const needs = (change: Partial<Parameters<typeof planningNeeds>[0]>) =>
    planningNeeds({
      guests: listed,
      waiting: 0,
      tasks: [],
      replyBy: null,
      reader: MANAGER,
      today: '2026-10-24',
      ...change,
    });

  it('puts Send invitations first, read and never pressed, and counts it once', () => {
    const { rows, count } = SAMPLES.planningUnsent.needs;
    const [row] = rows;
    const busy = needs({ waiting: 1, tasks: TOLD.planning.tasks, replyBy: '2026-11-04' });

    expect(rows).toEqual([
      {
        key: 'invite',
        tone: 'violet',
        mark: 'mail',
        title: 'Send invitations',
        line: '156 on the list · on the web',
        parts: ['156 on the list', 'on the web'],
        heard: 'Send invitations. 156 on the list · on the web.',
        to: null,
      },
    ]);
    expect(count).toBe(1);
    expect(row == null ? '' : heardNeed(row)).toBe(
      'Send invitations. 156 on the list · on the web.',
    );
    expect(busy.rows.map((one) => one.title)).toEqual([
      'Send invitations',
      'Messages',
      'Replies may close too late',
      'Give final numbers to the kitchen',
      'Share tables',
    ]);
    expect(busy.count).toBe(5);
    expect(needs({ guests: { list: 2000, invited: 0 } }).count).toBe(1);
    expect(needs({ waiting: null }).count).toBeNull();
    expect(needsTone(rows)).toBe('violet');
  });

  it('has no row for an empty list, without the permission, or outside live Planning', () => {
    const nothing = { rows: [], count: 0, failed: null };

    expect(needs({ guests: { list: 0, invited: 0 } })).toEqual(nothing);
    expect(needs({ guests: { list: 156, invited: 1 } })).toEqual(nothing);
    expect(needs({ reader: { ...MANAGER, invites: false } })).toEqual(nothing);
    expect(needs({ reader: VIEWER })).toEqual(nothing);
    expect(needs({ reader: { ...VIEWER, invites: true } }).count).toBe(1);
    expect([MANAGER.invites, VIEWER.invites, DATE_KEEPER.invites]).toEqual([true, false, true]);
    for (const state of ['setup', 'day', 'finished'] as const) {
      const seen = staged({ ...TOLD[state], guests: TOLD.setup.guests });

      expect([state, seen.stage, seen.needs.rows.filter((one) => one.key === 'invite')]).toEqual([
        state,
        state === 'setup' ? 'setup' : state,
        [],
      ]);
    }
    expect(SAMPLES.planningUnsentView.needs).toEqual(nothing);
  });

  it('shows Coming and No reply only once somebody is invited, zeros included', () => {
    const invited = (count: number) =>
      staged({ ...TOLD.planningUnsent, guests: { ...TOLD.planningUnsent.guests, invited: count } });
    const seatedAndPaid = staged({
      ...TOLD.planning,
      guests: { ...TOLD.planning.guests, invited: 0 },
    });

    expect(SAMPLES.planningUnsent.figures).toEqual([]);
    expect(SAMPLES.planningUnsentView.figures).toEqual([]);
    expect(invited(1).figures.map((figure) => [figure.label, figure.value, figure.line])).toEqual([
      ['Coming', '0', 'of 1 invited'],
      ['No reply', '0', 'of 1 invited'],
    ]);
    expect(invited(1).needs.rows).toEqual([]);
    expect(seatedAndPaid.figures.map((figure) => figure.label)).toEqual([
      'Without a seat',
      'Budget',
    ]);
  });

  it('says who is on the list on the Guests card until somebody is invited, for either reader', () => {
    const card = readFileSync(join(import.meta.dirname, 'StageDoors.tsx'), 'utf8');

    for (const state of ['planningUnsent', 'planningUnsentView'] as const)
      expect(guestsLine(SAMPLES[state].guests)).toEqual({
        line: '156 on the list',
        replies: false,
      });
    expect(guestsLine({ list: 156, invited: 1 })).toEqual({ line: '1 invited', replies: true });
    expect(guestsLine(TOLD.planning.guests)).toEqual({ line: '142 invited', replies: true });
    expect(guestsLine({ list: 0, invited: 0 })).toEqual({ line: '0 invited', replies: true });
    expect(SAMPLES.planningUnsent.needs.rows[0]?.line).toBe(
      `${guestsLine(SAMPLES.planningUnsent.guests).line} · on the web`,
    );
    expect(card).toContain('const { line, replies } = guestsLine(guests);');
    expect(card).toContain('{replies && (');
  });

  it('is exactly the page the ready draft becomes when it is made live', () => {
    const seen = SAMPLES.planningUnsent;

    expect(TOLD.planningUnsent).toEqual(wentLive(TOLD.setup));
    expect(seen).toEqual(staged(wentLive(TOLD.setup)));
    expect(TOLD.planningUnsentView).toEqual({ ...TOLD.planningUnsent, reader: VIEWER });
    expect([seen.stage, seen.now, seen.when, seen.venue]).toEqual([
      'planning',
      SEP_12,
      'Thu 5 to Sat 7 Nov · 18:00',
      null,
    ]);
    expect(seen.pills.map((pill) => pill.word)).toEqual(['Live', 'In 54 days']);
    expect(seen.coming.map((row) => [row.title, row.day, untilWords(seen.today, row.day)])).toEqual(
      [
        ['Adaeze & Tunde’s wedding starts', '2026-11-05', 'in 54 days'],
        ['Adaeze & Tunde’s wedding ends', '2026-11-07', 'in 56 days'],
      ],
    );
    expect(seen.people).toEqual({ strong: null, line: 'Hosts · Adaeze Obi and Tunde Bakare' });
  });
});

describe('On the day', () => {
  it('lists one row a kind, worst first, with Cover beside the one empty station', () => {
    const { rows, count } = SAMPLES.day.needs;

    expect(rows.map((row) => [row.title, row.line])).toEqual([
      ['Nobody on Bar', 'Ngozi Eze · 1 h 12 min late'],
      ['Tariq Hassan not here yet', '2 h 12 min late'],
      ['2 without a seat', 'Of 118 coming'],
      ['Kunle Ajayi didn’t clock in', 'Kitchen porter · 10:00 to 14:00'],
    ]);
    expect(count).toBe(4);
    expect(rows.map((row) => row.cover)).toEqual(['Bar', undefined, undefined, undefined]);
    expect(rows[0] == null ? '' : heardNeed(rows[0])).toBe(
      'Nobody on Bar. Ngozi Eze is 1 hour 12 minutes late. Opens Who’s here.',
    );
    expect(needsTone(rows)).toBe('ruby');
  });

  it('leaves the person named under a station out by id, so a namesake is still counted', () => {
    expect(titles('daySameName').slice(0, 2)).toEqual(['Nobody on Bar', '2 not here yet']);
    expect(SAMPLES.daySameName.needs.rows[1]?.line).toBe('Ngozi Eze (Waiter) and Tariq Hassan');
    expect(SAMPLES.daySameName.figures[1]?.line).toBe('of 9');
  });

  it('counts staff as Who’s here does: due within 15 minutes, never somebody gone home', () => {
    const [soon] = TOLD.day.staff;
    if (soon == null) throw new Error('The roster is empty.');
    const at = (starts: string, change = {}) =>
      staffFacts([{ ...soon, starts, ends: '2026-11-05T23:00:00Z', ...change }], TOLD.day.now);

    expect(at('2026-11-05T18:27:00Z').notHere.map((one) => one.late)).toEqual([0]);
    expect(at('2026-11-05T18:28:00Z').notHere).toEqual([]);
    expect(at('2026-11-05T17:00:00Z', { left: true })).toEqual({
      nobodyOn: [],
      notHere: [],
      missed: [],
    });
    expect(at('2026-11-05T17:00:00Z', { here: true }).notHere).toEqual([]);
  });

  it('shows three kinds and opens the rest in the card with Show all', () => {
    const closed = (state: StageState) =>
      shownNeeds(SAMPLES[state].stage, SAMPLES[state].needs.rows, false);

    expect([closed('day').rows.length, closed('day').showAll]).toEqual([3, 4]);
    expect(shownNeeds('day', SAMPLES.day.needs.rows, true)).toEqual({
      rows: SAMPLES.day.needs.rows,
      showAll: null,
    });
    expect([showAllWords(4), showAllHeard(3, 4)]).toEqual([
      'Show all 4',
      'Show all 4. 3 of 4 shown. Expands this list.',
    ]);
    expect([closed('dayFiveKinds').rows.length, closed('dayFiveKinds').showAll]).toEqual([3, 5]);
    expect(titles('dayFiveKinds')[4]).toBe('Messages');
    expect(showAllHeard(3, 5)).toBe('Show all 5. 3 of 5 shown. Expands this list.');
    expect(closed('dayThreeKinds')).toEqual({
      rows: SAMPLES.dayThreeKinds.needs.rows,
      showAll: null,
    });
    expect(titles('dayThreeKinds')).toEqual([
      'Nobody on Bar',
      'Tariq Hassan not here yet',
      'Kunle Ajayi didn’t clock in',
    ]);
    expect(closed('planning').showAll).toBeNull();
    expect(OPENS_ALL).toEqual(['dayAll']);
    expect(SAMPLES.dayAll).toEqual(SAMPLES.day);
  });

  it('sums a large event’s kinds up, each in one row', () => {
    const { needs, figures } = SAMPLES.dayLarge;

    expect(needs.rows.map((row) => [row.title, row.line])).toEqual([
      ['Nobody on 2 stations', 'Cocktail bar and Cloakroom'],
      ['9 not here yet', '8 are late, the longest by 1 h 12 min'],
      ['18 without a seat', 'Of 431 coming'],
      ['3 didn’t clock in', 'Their shifts have ended'],
    ]);
    expect(needs.rows[0]?.cover).toBeUndefined();
    expect(figures.map((figure) => [figure.label, figure.value, figure.line])).toEqual([
      ['Arrived', '212', 'of 431'],
      ['Staff here', '83', 'of 100'],
      ['With a seat', '413', 'of 431 coming'],
    ]);
  });

  it('has nothing to say when nothing is wrong, and one row during dinner', () => {
    const { needs, run, now, figures, service } = SAMPLES.dayMeal;

    expect(SAMPLES.dayCalm.needs).toEqual({ rows: [], count: 0, failed: null });
    expect(SAMPLES.dayCalm.figures.map((figure) => figure.value)).toEqual(['41', '7', '118']);
    expect(needs.rows.map((row) => row.title)).toEqual(['Kunle Ajayi didn’t clock in']);
    expect(needs.count).toBe(1);
    expect([run?.behind, run == null ? null : runLeft(run, now)]).toEqual([4, '49 min left']);
    expect(figures.map((figure) => [figure.value, figure.line])).toEqual([
      ['109', 'of 118'],
      ['7', 'of 8'],
      ['118', 'of 118 coming'],
    ]);
    expect(service).toBe('Service · Main course · course 2 of 3 since 21:09');
  });

  it('opens Service for this same dinner: its minute, its course and its covers', () => {
    const dinner = SAMPLES.dayMeal;
    const room = roomSeed('weddingDinner');
    const { sitting, tables } = room;
    const seats = tables.flatMap((table) => table.seats);

    expect(dinner.serviceDemo).toBe('weddingDinner');
    expect(STAGE_STATES.filter((state) => TOLD[state].serviceDemo != null)).toEqual(['dayMeal']);
    expect(EVENT).toBe(dinner.name);
    expect(sitting.now).toBe(timeWords(dinner.now, dinner.zone));
    expect(
      `Service · ${sitting.course} · course ${sitting.number} of ${sitting.line?.of} since ${sitting.line?.since}`,
    ).toBe(dinner.service);
    expect(tables.reduce((sum, table) => sum + table.covers, 0)).toBe(dinner.guests.coming);
    expect(seats.filter((seat) => seat.state === 'Not here yet')).toHaveLength(
      dinner.guests.coming - (dinner.arrived ?? 0),
    );
    expect(dinner.arrived).not.toBeNull();
    expect(tables.filter(isBehind)).toEqual([]);
    expect(alertsOf(tables, sitting.now).map((alert) => alert.title)).toEqual([
      'A request open 5 min',
    ]);
  });

  it('moves the one person chosen, and a lead leaves their station without one', () => {
    const { staff } = TOLD.day;
    const moved = cover(staff, 'ifeoma', 'Bar', AT);
    const lead = cover(staff, 'bisi', 'Bar', AT);

    expect(moved?.move).toEqual({ id: 'ifeoma', number: 1, from: null, to: 'Bar', led: null });
    expect(moved?.staff.filter((one, index) => one !== staff[index]).map((one) => one.id)).toEqual([
      'ifeoma',
    ]);
    expect(staff.map((one) => one.placedBy)).toEqual(staff.map(() => null));
    expect(moved?.staff.find((one) => one.id === 'ifeoma')?.placedBy).toBe(1);
    expect(lead?.move).toEqual({
      id: 'bisi',
      number: 1,
      from: 'Hot kitchen',
      to: 'Bar',
      led: 'Hot kitchen',
    });
    expect(lead?.staff.find((one) => one.id === 'bisi')?.leads).toBeNull();
    expect(cover(staff, 'ngozi', 'Bar', AT)).toBeNull();
    expect(cover(staff, 'nobody', 'Bar', AT)).toBeNull();
    expect(titles('dayCovered')).toEqual([
      '2 not here yet',
      '2 without a seat',
      'Kunle Ajayi didn’t clock in',
    ]);
    expect(SAMPLES.dayCovered.figures[1]?.value).toBe('5');
  });

  it('puts the person back where they were, or on no station, and says so', () => {
    const bar = BARS.dayCovered;
    if (bar?.move == null) throw new Error('The covered state has lost its move.');
    const undone = undoCover(TOLD.dayCovered.staff, bar.move);
    const fromGarden = cover(TOLD.day.staff, 'chidi', 'Bar', AT);
    if (fromGarden == null) throw new Error('Chidi Okeke could not be moved.');
    const back = undoCover(fromGarden.staff, fromGarden.move);

    expect(bar.words).toBe('Ifeoma Nduka is on Bar.');
    expect(undone.refused).toBeNull();
    expect(places(undone.staff)).toEqual(places(TOLD.day.staff));
    expect(undone.staff.find((one) => one.id === 'ifeoma')?.placedBy).toBe(2);
    expect(back.refused).toBeNull();
    expect(places(back.staff)).toEqual(places(TOLD.day.staff));
    expect(undoCover(undone.staff, bar.move).refused).toBe('movedAgain');
    expect(undoneWords('Ifeoma Nduka', null)).toBe(
      'Undone. Ifeoma Nduka is not assigned to any station.',
    );
    expect(undoneWords('Bisi Okon', 'Hot kitchen')).toBe(
      'Undone. Bisi Okon is back on Hot kitchen.',
    );
  });

  it('refuses the first Undo once the person was moved away and back to the same station', () => {
    const first = cover(TOLD.day.staff, 'ifeoma', 'Bar', AT);
    const away = first == null ? null : cover(first.staff, 'ifeoma', 'Main hall', AT);
    const again = away == null ? null : cover(away.staff, 'ifeoma', 'Bar', AT);
    if (first == null || away == null || again == null)
      throw new Error('Ifeoma Nduka could not be moved.');
    const answer = undoCover(again.staff, first.move);
    const needs = (staff: typeof again.staff) => staged({ ...TOLD.day, staff }).needs;

    expect([first.move.number, away.move.number, again.move.number]).toEqual([1, 2, 3]);
    expect([first.move.to, again.move.to]).toEqual(['Bar', 'Bar']);
    expect([answer.refused, answer.staff]).toEqual(['movedAgain', again.staff]);
    expect(answer.staff.find((one) => one.id === 'ifeoma')?.station).toBe('Bar');
    expect(staffFacts(answer.staff, TOLD.day.now).nobodyOn).toEqual([]);
    expect(needs(answer.staff)).toEqual(needs(first.staff));
    expect(needs(answer.staff).rows.map((row) => row.title)).toEqual(titles('dayCovered'));
    expect(needs(answer.staff).count).toBe(3);
    expect(undoCover(again.staff, away.move).refused).toBe('movedAgain');
    expect(undoCover(again.staff, again.move).refused).toBeNull();
  });

  it('refuses an Undo that came too late and leaves the newest move standing', () => {
    const stale = BARS.dayUndoStale;
    const led = BARS.dayUndoNewLead;
    if (stale?.move == null || stale.since == null || led?.move == null || led.since == null)
      throw new Error('The refused Undo states have lost their moves.');
    const late = undoCover(stale.since, stale.move);
    const newLead = undoCover(led.since, led.move);

    expect([late.refused, late.staff]).toEqual(['movedAgain', stale.since]);
    expect(staged({ ...TOLD.dayUndoStale, staff: late.staff }).needs.count).toBe(4);
    expect(staffFacts(late.staff, TOLD.day.now).nobodyOn.map((one) => one.station)).toEqual([
      'Bar',
    ]);
    expect([newLead.refused, newLead.staff]).toEqual(['newLead', led.since]);
    expect(refusedWords('movedAgain', 'Ifeoma Nduka')).toBe(
      'Not undone. Ifeoma Nduka was moved again, so the latest move stands.',
    );
    expect(refusedWords('newLead', 'Bisi Okon')).toBe(
      'Not undone. The previous station has a new lead, so the move stands.',
    );
    expect(BARS.dayUndoLate).toEqual({
      words: 'Not undone. Ifeoma Nduka was moved again, so the latest move stands.',
      move: null,
      since: null,
    });
    expect(TOLD.dayUndoLate.staff.find((one) => one.id === 'ifeoma')?.station).toBe('Main hall');
    expect(undoCover(TOLD.dayUndoNewLead.staff, led.move).refused).toBeNull();
  });
});

describe('the figures, the dates to come and This event', () => {
  it('shows each stage’s figures, and only those this reader can open', () => {
    expect(
      SAMPLES.planning.figures.map((figure) => [figure.label, figure.value, figure.to]),
    ).toEqual([
      ['Coming', '96', 'coming'],
      ['No reply', '21', 'noReply'],
      ['Without a seat', '40', 'seating'],
      ['Budget', '£18,400', 'budget'],
    ]);
    expect(
      SAMPLES.day.figures.map((figure) => [figure.label, figure.value, figure.line, figure.to]),
    ).toEqual([
      ['Arrived', '41', 'of 118', 'checkIn'],
      ['Staff here', '5', 'of 8', 'whosHere'],
      ['With a seat', '116', 'of 118 coming', 'seating'],
    ]);
    expect(SAMPLES.small.figures).toEqual([
      { key: 'arrived', label: 'Arrived', value: '12', line: 'of 18', to: 'checkIn' },
    ]);
    expect(SAMPLES.finished.figures).toEqual([
      { key: 'arrived', label: 'Arrived', value: '112', line: 'of 118', to: null },
    ]);
    expect(SAMPLES.dayThreeKinds.figures.map((figure) => figure.label)).toEqual([
      'Arrived',
      'Staff here',
    ]);
    expect(SAMPLES.setup.figures).toEqual([]);
    expect(staged({ ...TOLD.day, arrived: 0 }).figures[0]?.value).toBe('0');
  });

  it('reads a figure aloud with where it opens, and one that is only read without', () => {
    const [arrived] = SAMPLES.day.figures;
    const [read] = SAMPLES.finished.figures;
    const budget = SAMPLES.planning.figures[3];

    expect(arrived == null ? '' : heardFigure(arrived)).toBe('Arrived: 41 of 118. Opens Check-in');
    expect(read == null ? '' : heardFigure(read)).toBe('Arrived: 112 of 118.');
    expect(budget == null ? '' : heardFigure(budget)).toBe(
      'Budget: £18,400 settled £24,900 if all come. Opens Budget',
    );
  });

  it('stands Planning’s figures two to a line on a phone, and as rows at larger text', () => {
    const { figures } = SAMPLES.planning;

    expect(figureLines(figures, true).map((line) => line.length)).toEqual([2, 2]);
    expect(figureLines(figures, false).map((line) => line.length)).toEqual([4]);
    expect(figureLines(SAMPLES.day.figures, false).map((line) => line.length)).toEqual([3]);
    expect([figuresAreRows(1.35, true), figuresAreRows(1.29, true)]).toEqual([true, false]);
    expect(figuresAreRows(1.35, false)).toBe(false);
    expect([figuresAreRows(1.786, false), figuresAreRows(3.571, false)]).toEqual([true, true]);
    expect([coverIsStacked(1.35), coverIsStacked(1.29)]).toEqual([true, false]);
    expect(largerTextGrowth(1)).toBe(1.35);
    expect(largerTextGrowth(2)).toBe(1);
    expect(TOLD.longName.largerText).toBe(true);
  });

  it('names the whole event in Coming up, with what is still to come and nothing else', () => {
    const coming = (state: StageState) => SAMPLES[state].coming.map((row) => [row.title, row.day]);

    expect(coming('planning')).toEqual([
      ['Picks close', '2026-10-30'],
      ['Replies close', '2026-11-04'],
      ['Adaeze & Tunde’s wedding starts', '2026-11-05'],
    ]);
    expect(coming('day')).toEqual([['Adaeze & Tunde’s wedding ends', '2026-11-07']]);
    expect(coming('longName')).toEqual([
      [
        'The Okonkwo-Adeyemi and Bakare families’ golden wedding anniversary weekend ends',
        '2026-11-07',
      ],
    ]);
    expect(coming('finished')).toEqual([]);
    expect(coming('setupEnded')).toEqual([]);
    expect(coming('setup')).toEqual([
      ['Adaeze & Tunde’s wedding starts', '2026-11-05'],
      ['Adaeze & Tunde’s wedding ends', '2026-11-07'],
    ]);
  });

  it('says who is behind Guests, hosts and team, stage by stage', () => {
    expect(SAMPLES.setup.people).toEqual({ strong: null, line: '156 on the list' });
    expect(SAMPLES.planning.people).toEqual({
      strong: null,
      line: 'Hosts · Adaeze Obi and Tunde Bakare',
    });
    expect(SAMPLES.day.people).toEqual({ strong: '118 coming', line: 'of 156 invited' });
    expect(SAMPLES.dayLarge.people).toEqual({ strong: '431 coming', line: 'of 500 invited' });
    expect(DOORS).toEqual(['people', 'about', 'settings']);
  });

  it('lays each stage’s cards out for a phone and for two columns', () => {
    expect(SECTIONS.setup.phone).toEqual(['setUp', 'coming']);
    expect(SECTIONS.planning).toEqual({
      phone: ['needs', 'coming', 'guests'],
      left: ['needs', 'guests'],
      right: ['coming'],
    });
    expect(SECTIONS.day.phone).toEqual(['needs', 'run', 'service', 'coming']);
    expect(SECTIONS.finished.left).toEqual(['thanks', 'went']);
  });
});

describe('the three pages behind This event', () => {
  it('show the wedding the Overview shows: its dates, venue, reply date, hosts and counts', () => {
    const { event, listed, edits, manage, flows } = pageShownOf(TOLD.planning);

    expect(event).toMatchObject({
      name: 'Adaeze & Tunde’s wedding',
      dateShort: 'Thu 5 to Sat 7 Nov',
      starts: '18:00',
      ends: null,
      venue: 'The Ashcombe Rooms, London',
      address: '14 Wrenfield Square, London W1',
      replyBy: 'Wed 4 Nov',
      type: 'Wedding',
      hosts: ['Adaeze Obi', 'Tunde Bakare'],
      guests: { coming: 96, notReplied: 21, cantMake: 9 },
      description: null,
    });
    expect(`${event.dateShort} · ${event.starts}`).toBe(SAMPLES.planning.when);
    expect(event.currency).toMatch(/\(GBP\)$/);
    expect(event.team).toEqual(sampleOnEvent().map(({ name, role }) => ({ name, role })));
    expect(event.team.map((one) => one.name)).toContain('Sade Bello');
    expect([listed, edits]).toEqual([156, true]);
    expect(manage).toEqual(manageOf(TOLD.planning.event, 'live', new Date(TOLD.planning.now)));
    expect(flows).toEqual({
      allDates: '/demo/all-dates?event=evt-wed-4',
      duplicate: '/demo/overview-stages-to?what=duplicate&event=evt-wed-4',
    });
  });

  it('show the draft with what it has, and leave out what it has not', () => {
    const { event, listed, manage } = pageShownOf(TOLD.setup);
    const ended = pageShownOf(TOLD.setupEndedNoHost).event;

    expect(event).toMatchObject({
      name: 'Adaeze & Tunde’s wedding',
      status: 'Draft',
      dateShort: 'Thu 5 to Sat 7 Nov',
      venue: null,
      address: null,
      replyBy: null,
      guests: null,
      hosts: ['Adaeze Obi', 'Tunde Bakare'],
    });
    expect(listed).toBe(156);
    expect(manage).toEqual(manageOf(TOLD.setup.event, 'draft', new Date(TOLD.setup.now)));
    expect([ended.dateShort, ended.starts, ended.hosts]).toEqual([
      'Thu 3 to Sat 5 Sep',
      '18:00',
      [],
    ]);
  });

  it('show the list alone until somebody is invited, then the replies with their noughts', () => {
    const { guests } = TOLD.planningUnsent;
    const shown = (counts: Partial<typeof guests>) => {
      const { event, listed } = pageShownOf({
        ...TOLD.planningUnsent,
        guests: { ...guests, ...counts },
      });

      return [event.guests, listed];
    };

    expect(shown({})).toEqual([null, 156]);
    expect(shown({ list: 0 })).toEqual([null, null]);
    expect(shown({ invited: 1, noReply: 1 })).toEqual([
      { coming: 0, notReplied: 1, cantMake: 0 },
      156,
    ]);
  });

  it('show another event as itself, on the day and after it', () => {
    const gala = pageShownOf(TOLD.dayLarge).event;
    const dinner = pageShownOf(TOLD.small).event;
    const day = pageShownOf(TOLD.day).event;

    expect(gala).toMatchObject({
      name: 'Winter charity gala',
      dateShort: 'Thu 5 Nov',
      starts: '17:30',
      ends: '23:00',
      venue: 'Guildhall, London',
      address: null,
      type: 'Gala or fundraiser',
      hosts: ['Amara Nwosu'],
      guests: { coming: 431, notReplied: 41, cantMake: 28 },
    });
    expect(dinner).toMatchObject({
      name: 'Chidi’s 40th birthday dinner',
      dateShort: 'Sat 14 Nov',
      starts: '19:00',
      ends: '23:00',
      venue: 'Home',
      hosts: ['Chidi Anozie'],
      guests: { coming: 18, notReplied: 0, cantMake: 2 },
    });
    expect(gala.team.map((one) => one.name)).not.toContain('Sade Bello');
    expect(gala.team).toHaveLength(3);
    expect(day.guests).toEqual({ coming: 118, notReplied: 14, cantMake: 24 });
    expect(pageShownOf(TOLD.finished).event.guests).toEqual(day.guests);
  });

  it('give a reader who cannot edit the details to read, and no Manage', () => {
    for (const state of ['canView', 'setupEndedView', 'planningStatic'] as const) {
      const { edits, manage } = pageShownOf(TOLD[state]);

      expect([state, edits, manage]).toEqual([state, false, []]);
    }
    expect(pageShownOf({ ...TOLD.planning, reader: { ...VIEWER, creates: true } }).manage).toEqual([
      'duplicate',
    ]);
  });

  it('open on the event as its Overview has it now, not as the link began', () => {
    const saved = withHosts(withDates(TOLD.setupEndedNoHost, NOVEMBER), ['Adaeze Obi']);

    const start = begun('setupEndedNoHost');
    const id = eventOf('setupEndedNoHost');
    const edited = kept(start, id, { told: saved });
    const live = kept(edited, id, { told: wentLive(saved) });

    expect(toldFor(start, 'setupEndedNoHost')).toBe(TOLD.setupEndedNoHost);
    expect(pageShownOf(toldFor(edited, 'setupEndedNoHost')).event).toMatchObject({
      dateShort: 'Thu 5 to Sat 7 Nov',
      hosts: ['Adaeze Obi'],
    });
    expect(pageShownOf(toldFor(live, 'setupEndedNoHost')).event).toMatchObject({
      status: 'Live',
      dateShort: 'Thu 5 to Sat 7 Nov',
      hosts: ['Adaeze Obi'],
      guests: null,
    });
    expect(toldFor(begun('setupEndedNoHost'), 'setupEndedNoHost')).toBe(TOLD.setupEndedNoHost);
  });
});

describe('what a row opens, and the demo’s list', () => {
  it('opens the page that says what the product opens, never another event’s demo', () => {
    for (const to of Object.keys(DESTINATIONS) as Destination[]) {
      expect(hrefOf(to, null)).toBe(`/demo/overview-stages-to?what=${to}`);
      if (to !== 'floor')
        expect(hrefOf(to, 'weddingDinner', 'evt-wed-4')).toBe(
          `${hrefOf(to, null)}&event=evt-wed-4`,
        );
    }
    expect(hrefOf('floor', 'weddingDinner')).toBe('/demo/service-room?state=weddingDinner');
    expect(hrefOf('floor', 'weddingDinner', 'evt-wed-4')).toBe(
      '/demo/service-room?state=weddingDinner&event=evt-wed-4',
    );
    expect(destinationOf('seating')).toBe('seating');
    expect(destinationOf('nope')).toBeNull();
    expect(destinationOf(undefined)).toBeNull();
    expect(opensSentence('seating')).toBe('In the product, this opens Seating for the same event.');
    expect(opensSentence('checkIn', 'Halden Bank client dinner')).toBe(
      'In the product, this opens Check-in for Halden Bank client dinner.',
    );
    expect(opensSentence('floor')).toBe(
      'In the product, this opens Service, on Floor for the same event.',
    );
  });

  it('opens each page behind This event for the state it was opened from', () => {
    expect(doorHref('people', 'setup')).toBe('/demo/overview-stages-page?page=people&state=setup');
    expect(doorHref('settings', 'day', null, 'es')).toBe(
      '/demo/overview-stages-page?page=settings&state=day&words=es',
    );
    expect(doorHref('settings', 'dayLarge')).toBe(
      '/demo/overview-stages-page?page=settings&state=dayLarge',
    );
  });

  it('links every state, and names each board of a state once', () => {
    const hrefs = OVERVIEW_STAGES_BOARDS.map((board) => board.href);
    const named = OVERVIEW_STAGES_BOARDS.flatMap((board) =>
      [...board.what.matchAll(/\(boards? ([^)]*)\)/g)].flatMap((match) =>
        (match[1] ?? '').split(/,| and /).map((part) => Number(part.trim())),
      ),
    );

    const elsewhere: readonly StageState[] = ONE_PANE_STATES;
    for (const state of STAGE_STATES.filter((one) => !elsewhere.includes(one)))
      expect(hrefs).toContain(stagesHref(state));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect([...named].sort((one, other) => one - other)).toEqual([
      ...Array.from({ length: 76 }, (_, index) => index + 1),
      ...Array.from({ length: 23 }, (_, index) => index + 81),
      ...Array.from({ length: 20 }, (_, index) => index + 107),
      ...[128, 129, 130, 131, 133, 134, 135],
    ]);
    for (const door of DOORS) {
      expect(hrefs).toContain(doorHref(door, 'planning'));
      expect(hrefs).toContain(doorHref(door, 'setup'));
    }
    for (const board of OVERVIEW_STAGES_BOARDS)
      expect(`${board.title} ${board.what}`).not.toMatch(/—/);
  });
});

const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

describe('the page at rest, and at the accessibility sizes', () => {
  it('opens with the stage’s main action clear of the foot and its heading in view, and no further down while the name is whole', () => {
    const line = { ...nameLeaves(1), tall: 44 };
    const short = { fade: 504, ceiling: 56, line };
    const se = { fade: 555, ceiling: 76, line };
    const card = (heading: number, bottom: number) => ({ heading, bottom });

    expect(entryScroll({ ...card(245, 496), ...short })).toBe(0);
    expect(entryScroll({ ...card(245, 497), ...short })).toBe(1);
    expect(entryScroll({ ...card(245, 520), ...short })).toBe(24);
    expect(entryScroll({ ...card(265, 567), ...se })).toBe(20);
    expect(entryScroll({ ...card(300, 620), ...short })).toBe(124);
    expect(entryScroll({ ...card(265, 644), ...short, line: { ...line, tall: 59 } })).toBe(148);
    for (const bottom of [497, 520, 554, 620]) {
      const y = entryScroll({ ...card(300, bottom), ...short });
      expect(bottom - y).toBe(504 - 8);
    }
  });

  it('never opens with the name cut and no short title in its place (OV-37)', () => {
    const whole = nameLeaves(1);
    const short = { fade: 504, ceiling: 56, line: { ...whole, tall: 44 } };

    expect(whole).toEqual({ from: 24, after: 52 });
    expect(entryScroll({ heading: 245, bottom: 521, ...short })).toBe(53);
    expect(entryScroll({ heading: 245, bottom: 554, ...short })).toBe(58);
    for (let bottom = 480; bottom < 700; bottom += 1) {
      const y = entryScroll({ heading: 245, bottom, ...short });
      expect(y <= whole.from || y > whole.after).toBe(true);
    }
  });

  it('shows the short title once the name’s first line has gone, at the reader’s size', () => {
    expect([1, 1.15, 1.353, 1.5].map((scale) => nameLeaves(scale).after)).toEqual([52, 56, 62, 66]);
    expect([1.786, 3.571].map((scale) => nameLeaves(scale).after)).toEqual([96, 96]);
    expect(source('StageFrame.tsx')).toContain('paddingTop: PAGE_TOP,');
    expect(source('StageCover.tsx')).toContain('phone: { paddingVertical: COVER_TOP,');
  });

  it('opens unscrolled where the main action and its heading do not fit at one position', () => {
    const line = { ...nameLeaves(1), tall: 59 };
    const short = { fade: 504, ceiling: 56, line };

    expect(entryScroll({ heading: 265, bottom: 648, ...short })).toBe(0);
    expect(entryScroll({ heading: 320, bottom: 900, ...short })).toBe(0);
    expect(entryScroll({ heading: 130, bottom: 580, ...short })).toBe(0);
    expect(entryScroll({ heading: 199, bottom: 580, ...short })).toBe(84);
    expect(entryScroll({ heading: 198, bottom: 580, ...short })).toBe(0);
    expect(entryScroll({ heading: 196, bottom: 596, ...short, line: null })).toBe(100);
    expect(entryScroll({ heading: 215, bottom: 596, ...short })).toBe(100);
  });

  it('comes down to a row that fits as far as shows its end, and to its start where it does not fit', () => {
    const line = { ...nameLeaves(3.571), tall: 232 };
    const large = { fade: 630, ceiling: 105, line };

    expect(rowScroll({ heading: 400, bottom: 620, ...large })).toBe(0);
    expect(rowScroll({ heading: 500, bottom: 760, ...large })).toBe(138);
    expect(entryScroll({ heading: 600, bottom: 960, ...large })).toBe(0);
    expect(rowScroll({ heading: 600, bottom: 960, ...large })).toBe(600 - 105 - 232);
    expect(rowScroll({ heading: 600, bottom: 1200, ...large, line: null })).toBe(600 - 105);
    expect(rowScroll({ heading: 420, bottom: 960, ...large })).toBe(line.from);
  });

  it('gives two things that shared a line a line each from the first accessibility size on', () => {
    const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
    const cards = read('StageCards.tsx');
    const marks = read('StageMarks.tsx');
    const toast = read('StageToast.tsx');

    expect([1, 1.353, 1.786, 2.143, 3.571].map(stacks)).toEqual([false, false, true, true, true]);
    expect(marks).toContain('return stacks(useTextScale());');
    expect(marks).toContain(
      '{end != null && end !== false && <View style={styles.headingUnder}>{end}</View>}',
    );
    expect(cards).toContain('const under = useStacked();');
    expect(cards).toContain('under && [styles.coverUnder, { marginLeft: indent }],');
    expect(cards).toContain('const line = stacked ? styles.runBlock : styles.runLine;');
    expect(cards).not.toContain('COVER_GOES_UNDER');
    expect(toast).toContain('{!stacked && buttons}');
    expect(toast).toContain('{stacked && <View style={styles.under}>{buttons}</View>}');
  });

  it('marks a bar with no Undo as a warning, unless its news is good', () => {
    const toast = readFileSync(join(import.meta.dirname, 'StageToast.tsx'), 'utf8');

    expect(toast).toContain('good = false,');
    expect(toast).toContain('{onUndo == null && !good ? (');
  });

  it('holds the name under the bar with 240 points left to scroll in view, and not with 239', () => {
    const fadeIn = (height: number) => height - 112;
    const foot = 24 + 56 + 131;

    expect([240, 239].map((left) => lineIsHeld(foot, foot + left))).toEqual([true, false]);
    expect([563, 562].map((height) => lineIsHeld(foot, fadeIn(height)))).toEqual([true, false]);
    expect([239.6, 239.4].map((left) => lineIsHeld(foot, foot + left))).toEqual([true, false]);
  });

  it('draws the cover’s name as large where the page’s words are grown as where the device’s are', () => {
    expect([1, 1.35, 1.786, 2].map((scale) => Math.round(coverName(scale) * scale))).toEqual([
      24, 32, 38, 43,
    ]);
  });

  it('gives Cover’s panel and This event a line each at those sizes, with nothing held to a fixed height', () => {
    const panel = source('StageCoverPanel.tsx');

    expect(panel).toContain('{stacked && preview}');
    expect(panel).toContain('{!stacked && preview}');
    expect(panel).toContain("<DottedParts parts={panel.line.split(' · ')}");
    expect(panel).toContain("<DottedParts parts={row.line.split(' · ')}");
    expect(source('StageCards.tsx')).toContain("<DottedParts parts={line.split(' · ')}");
    expect(source('StageCards.tsx')).toContain("On time${stacked ? '\\n' : ' · '}as of");
    expect(panel).toContain('minHeight: 56,');
    expect(panel).toContain('groupWord: { minHeight: 22,');
    expect(source('StageDoors.tsx')).toContain('const across = wide && !under;');
  });

  it('keeps a time with its unit and its "at", and the time left on one line', () => {
    const nb = '\u00a0';

    expect(unitsKept('1 h 12 min late')).toBe(`1${nb}h 12${nb}min late`);
    expect(unitsKept('2 are late, the longest by 48 min')).toBe(
      `2 are late, the longest by 48${nb}min`,
    );
    expect(unitsKept('Bisi Okon was moved to Bar at 18:12')).toBe(
      `Bisi Okon was moved to Bar at${nb}18:12`,
    );
    expect(unitsKept('Of 118 coming')).toBe('Of 118 coming');
    expect(unitsKept('Ngozi Eze and Tariq Hassan')).toBe('Ngozi Eze and Tariq Hassan');
    expect(onOneLine('48 min left')).toBe(`48${nb}min${nb}left`);
  });

  it('keeps Assistant’s word in the bar only while everything beside Events fits', () => {
    const round = 44;
    const gap = 8;
    const sides = 40;
    const usual = { back: 97, word: 123, round, gap };
    const largest = { back: 107, word: 123, round, gap };
    const fits = (screen: number, bar: typeof usual) =>
      assistantKeepsWord({ ...bar, bar: screen - sides });

    expect([393, 375].map((screen) => fits(screen, usual))).toEqual([true, true]);
    expect(fits(360, usual)).toBe(false);
    expect([375, 360].map((screen) => fits(screen, largest))).toEqual([false, false]);
    expect(fits(820, largest)).toBe(true);
    expect(assistantKeepsWord({ bar: 332, ...usual })).toBe(true);
    expect(assistantKeepsWord({ bar: 331, ...usual })).toBe(false);

    const frame = readFileSync(join(import.meta.dirname, 'StageFrame.tsx'), 'utf8');
    const icon = frame.slice(
      frame.indexOf('{worded ? ('),
      frame.indexOf("label={word('actions')}"),
    );
    expect(icon).toContain("label={word('assistant')}");
    expect(icon.match(/testID="demo.overviewStages.assistant"/g)).toHaveLength(2);
    expect(frame).toContain('width: tokens.sizeHit,\n    height: tokens.sizeHit,');
  });

  it('keeps the room a message asked for until the page is dragged, left or loaded again', () => {
    const [ordinary, undo, refusal] = [110, 214, 262];
    const opened = roomKept(ordinary, undo);
    const taller = roomKept(opened, refusal);

    expect([opened, taller]).toEqual([undo, refusal]);
    expect(roomKept(taller, undo)).toBe(refusal);
    expect(roomKept(taller, ordinary)).toBe(refusal);
    expect(roomKept(NO_ROOM_KEPT, undo)).toBe(undo);
    expect(roomKept(NO_ROOM_KEPT, ordinary)).toBe(ordinary);
  });

  it('gives the room back on a drag, on leaving and on loading again, and nowhere else', () => {
    const frame = source('StageFrame.tsx');

    expect(frame).toContain('roomKept(kept.loads === loads ? kept.room : NO_ROOM_KEPT, asked)');
    expect(frame).toContain('foot={held}');
    expect(frame).toContain('onScrollBeginDrag={() => setKept({ loads, room: NO_ROOM_KEPT })}');
    expect(frame).toContain('() => () => setKept((was) => ({ ...was, room: NO_ROOM_KEPT }))');
    expect(frame.match(/NO_ROOM_KEPT/g)).toHaveLength(4);
    expect(source('StageScreen.tsx')).toContain('setLoads((count) => count + 1);');
    expect(source('StageCovering.tsx')).toMatch(
      /const closeBar = \(\) => \{\s+setBar\(null\);\s+onBarGone\?\.\(\);/,
    );
    expect(source('StageScreen.tsx')).toContain('onBarGone: () => setBarHeight(null),');
  });

  it('caps the page under its name from the accessibility sizes on, and not below them', () => {
    for (const scale of [0.823, 1, 1.353]) expect(capUnderName(scale, 34)).toBeNull();

    const sizes = [1.786, 2.143, 2.643, 3.143, 3.571];
    expect(sizes.map((scale) => capUnderName(scale))).toEqual([38, 43, 43, 43, 43]);
    expect(sizes.map((scale) => capUnderName(scale))).toEqual(
      sizes.map((scale) => titleSize(NAME_AS_TITLE, scale)),
    );
    expect(capUnderName(3.571, 34)).toBe(34);
  });

  it('draws the name as the app’s title there, with the page and the message under its cap', () => {
    const frame = source('StageFrame.tsx');

    const cover = source('StageCover.tsx');

    expect(cover).toContain('<TitleCap.Provider value={titleSize(NAME_AS_TITLE, fontScale)}>');
    expect(cover).toMatch(
      /<CappedWholeWords\s+size=\{NAME_AS_TITLE\}\s+room=\{room\}\s+breakAfterHyphens/,
    );
    expect(cover).toContain('onDrawn={drawn}');
    expect(frame).toContain('useTitleCap(`overviewStages|${event.name}`, NAME_AS_TITLE)');
    expect(frame).toContain('const cap = capUnderName(fontScale, title.cap);');
    expect(frame.match(/<TitleCap\.Provider value=\{cap\}>/g)).toHaveLength(2);
    expect(frame).toContain('<TitleCap.Provider value={cap}>{bar}</TitleCap.Provider>');
  });
});
