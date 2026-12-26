import { describe, expect, it } from 'vitest';

import {
  answerTo,
  RUN_STATES,
  type RunItem,
  type Track,
  clockOf,
  collisionsOf,
  expected,
  figureOf,
  figureSaid,
  figureWords,
  finishItem,
  later,
  minutesOf,
  nextLine,
  ranLine,
  runAt,
  stacksOnTablet,
  startItem,
  trackView,
} from './runViewModel.ts';

const item = (
  id: string,
  planned: string,
  length: number | null,
  more: Partial<RunItem> = {},
): RunItem => ({
  id,
  planned,
  title: id,
  length,
  owner: null,
  fixed: false,
  phase: 'waiting',
  ...more,
});

const hall = (state: string) => {
  const run = runAt(state);
  const track = run.tracks.find((one) => one.id === 'hall');
  if (track == null) throw new Error('no hall');

  return trackView(track, run.clock);
};

describe('the event day (sc-3895)', () => {
  it('runs 05:00 to 05:00, so 00:15 comes after 22:00', () => {
    expect(minutesOf('00:15')).toBeGreaterThan(minutesOf('22:00'));
    expect(clockOf(minutesOf('23:50') + 30)).toBe('00:20');
  });
});

describe('expected starts (sc-1404)', () => {
  it('takes the latest of planned, the expected end before, and now', () => {
    const items = [
      item('a', '18:00', 30, { phase: 'now', started: '18:10' }),
      item('b', '18:30', 10),
      item('c', '19:00', 10),
    ];
    const { starts } = expected(items, '18:20');
    expect(clockOf(starts.get('b') ?? 0)).toBe('18:40');
    expect(clockOf(starts.get('c') ?? 0)).toBe('19:00');
    expect(clockOf(expected(items, '19:30').starts.get('b') ?? 0)).toBe('19:30');
  });

  it('counts an item with no length as 0 minutes', () => {
    const items = [
      item('a', '18:00', null, { phase: 'done', started: '18:05' }),
      item('b', '18:00', 5),
    ];
    expect(clockOf(expected(items, '17:00').starts.get('b') ?? 0)).toBe('18:05');
  });

  it('keeps a fixed-time item at its planned start, and continues from its expected end', () => {
    const items = [
      item('a', '21:30', 30, { phase: 'now', started: '21:40' }),
      item('f', '22:00', 15, { fixed: true }),
      item('b', '22:15', 30),
    ];
    const { starts } = expected(items, '21:45');
    expect(clockOf(starts.get('f') ?? 0)).toBe('22:00');
    expect(clockOf(starts.get('b') ?? 0)).toBe('22:15');
  });

  it('lets an item marked out of order leave the items before it from moving those after', () => {
    const view = hall('outOfOrder');
    const welcome = view.rows.find((row) => row.item.id === 'welcome');
    const dinner = view.rows.find((row) => row.item.id === 'dinner');
    const speeches = view.rows.find((row) => row.item.id === 'speeches');
    expect(welcome?.second).toEqual({ kind: 'expected', time: '18:55' });
    expect(dinner?.before).toBe('Started before Welcome speech.');
    expect(dinner?.second).toEqual({ kind: 'started', time: '18:42' });
    expect(speeches?.second).toEqual({ kind: 'expected', time: '19:57' });
    expect(view.figure).toEqual({ kind: 'behind', minutes: 25 });
  });
});

describe('the track’s figure', () => {
  it('reads On time when nothing has started, and when the next item is not late', () => {
    expect(figureWords(hall('notStarted').figure)).toBe('On time');
    expect(figureWords(hall('onTime').figure)).toBe('On time');
  });

  it('reads N min behind from the next item’s expected start, rounded down', () => {
    expect(figureWords(hall('behind').figure)).toBe('18 min behind');
    expect(hall('behind').next).toMatchObject({ item: { id: 'speeches' }, expected: '20:13' });
  });

  it('reads Last item under way, then that every item is done', () => {
    expect(figureWords(hall('last').figure)).toBe('Last item under way');
    expect(figureWords(hall('allDone').figure)).toBe('Every item on this track is done.');
  });

  it('ends the table with the next item, or says the track is done', () => {
    expect(nextLine(hall('behind'))).toBe(
      'Next: Speeches at about 20:13. Next step: start it when it begins.',
    );
    expect(nextLine(hall('last'))).toBe('Nothing after this.');
    expect(nextLine(hall('allDone'))).toBe('Every item on this track is done.');
  });

  it('gives a reader the next item without the step only a manager can take', () => {
    expect(nextLine(hall('behind'), false)).toBe('Next: Speeches at about 20:13.');
    expect(nextLine(hall('last'), false)).toBe('Nothing after this.');
    expect(nextLine(hall('allDone'), false)).toBe('Every item on this track is done.');
  });

  it('is said with the track’s name, in words', () => {
    expect(figureSaid('Main hall', { kind: 'behind', minutes: 1 })).toBe(
      'Main hall, 1 minute behind',
    );
    expect(figureSaid('Main hall', { kind: 'onTime' })).toBe('Main hall, on time');
    expect(figureSaid('Main hall', { kind: 'done' })).toBe('Main hall, every item is done');
  });

  it('never goes below On time when the night runs early', () => {
    const items = [
      item('a', '18:00', 30, { phase: 'done', started: '18:00', ended: '18:10' }),
      item('b', '18:30', 10),
    ];
    expect(figureOf(items, '18:12')).toEqual({ kind: 'onTime' });
  });
});

describe('the collision flag', () => {
  it('names both items when the one before would run into a fixed time', () => {
    expect(hall('collision').collisions).toEqual([
      'Cake cutting would run into Fireworks at 22:00',
    ]);
    expect(hall('onTime').collisions).toEqual([]);
  });

  it('clears once the expected times no longer collide', () => {
    const items = [
      item('Cake', '21:30', 30, { phase: 'now', started: '21:35' }),
      item('Fireworks', '22:00', 15, { fixed: true }),
    ];
    expect(collisionsOf(items, '21:40')).toHaveLength(1);
    expect(
      collisionsOf(
        items.map((one) => (one.id === 'Cake' ? { ...one, phase: 'done', ended: '21:58' } : one)),
        '21:58',
      ),
    ).toEqual([]);
  });
});

describe('the rows', () => {
  it('shows no second time when expected equals planned, and No length set for no length', () => {
    const view = hall('onTime');
    const speeches = view.rows.find((row) => row.item.id === 'speeches');
    expect(speeches?.second).toBeNull();
    expect(speeches?.lasts).toBe('No length set');
  });

  it('lists the tracks in the order their first items start, as the product does', () => {
    expect(runAt('onTime').tracks.map((one) => one.name)).toEqual(['Garden terrace', 'Main hall']);
  });

  it('starts and finishes an item at the clock, and the clock moves on', () => {
    let run = runAt('notStarted');
    run = startItem(later(run, 45), 'hall', 'arrive');
    expect(run.clock).toBe('18:05');
    const arrive = run.tracks
      .find((one) => one.id === 'hall')
      ?.items.find((one) => one.id === 'arrive');
    expect(arrive).toMatchObject({ phase: 'now', started: '18:05' });
    run = finishItem(later(run, 30), 'hall', 'arrive');
    expect(
      run.tracks.find((one) => one.id === 'hall')?.items.find((one) => one.id === 'arrive'),
    ).toMatchObject({
      phase: 'done',
      ended: '18:35',
    });
  });
});

describe('two items under way at once', () => {
  it('puts both on Now in track order, and the next item waits on the later end', () => {
    const view = hall('twoRunning');
    expect(view.now.map((row) => row.item.id)).toEqual(['arrive', 'welcome']);
    expect(view.next).toMatchObject({ item: { id: 'dinner' }, expected: '18:43' });
    expect(view.figure).toEqual({ kind: 'behind', minutes: 3 });
    expect(view.then.map((row) => row.item.id)).not.toContain('welcome');
  });

  it('keeps the other on Now once one is finished', () => {
    const run = finishItem(runAt('twoRunning'), 'hall', 'arrive');
    const track = run.tracks.find((one) => one.id === 'hall');
    if (track == null) throw new Error('no hall');
    expect(trackView(track, run.clock).now.map((row) => row.item.id)).toEqual(['welcome']);
  });
});

describe('a skipped item, and a refused Start (sc-206777)', () => {
  it('keeps the owner of an item skipped on an ordinary event, with no start time', () => {
    const run = runAt('skipped');
    const row = trackView(
      run.tracks.find((one) => one.id === 'hall') as Track,
      run.clock,
    ).rows.find((one) => one.item.id === 'speeches');

    expect(row?.item).toMatchObject({ phase: 'skipped', owner: 'Ifeoma Nduka' });
    expect(row?.second).toBeNull();
  });

  it('refuses Start only once it is pressed on an item someone else started', () => {
    const run = runAt('ownersRefused');
    const after = startItem(run, 'hall', 'lastSong');

    expect(run.refused).toBeNull();
    expect(after.refused).toBe('This item has already started.');
    expect(
      after.tracks.find((one) => one.id === 'hall')?.items.find((one) => one.id === 'lastSong'),
    ).toMatchObject({ phase: 'now', started: '10:14' });
    expect(finishItem(after, 'hall', 'lastSong').refused).toBeNull();
  });
});

describe('the tablet at large text sizes (sc-210940)', () => {
  it('keeps the table to the largest ordinary size, and stacks from the first accessibility size', () => {
    expect(stacksOnTablet('ios', 1.353)).toBe(false);
    expect(stacksOnTablet('ios', 1.786)).toBe(true);
    expect(stacksOnTablet('ios', 3.571)).toBe(true);
  });

  it('keeps the table up to 130% on Android, and stacks above it', () => {
    expect(stacksOnTablet('android', Math.fround(1.3))).toBe(false);
    expect(stacksOnTablet('android', 1.5)).toBe(true);
    expect(stacksOnTablet('android', 2)).toBe(true);
  });

  it('puts every row of the table in Now, Next, Later or Done and skipped, once', () => {
    for (const state of Object.keys(RUN_STATES)) {
      const run = runAt(state);
      for (const track of run.tracks) {
        const view = trackView(track, run.clock);
        const next = view.next == null ? [] : [view.next.item.id];
        const stacked = [...view.now, ...view.then, ...view.over].map((row) => row.item.id);
        expect([...stacked, ...next].sort()).toEqual(view.rows.map((row) => row.item.id).sort());
      }
    }
  });

  it('gives a finished item its start, and a skipped one its planned time alone', () => {
    const lines = hall('skipped').over.map((row) => ranLine(row.item));
    expect(lines).toEqual([
      'Started 18:02 · planned 18:00 · 30 min',
      'Started 18:33 · planned 18:30 · 10 min',
      'Started 18:45 · planned 18:40 · 75 min',
      'Planned 19:55 · No length set',
    ]);
  });

  it('says what a press did, as the row it was pressed on leaves for another card', () => {
    const started = startItem(runAt('behind'), 'hall', 'dance');
    expect(answerTo(started, 'hall', 'dance')).toEqual({
      track: 'hall',
      words: 'First dance started 19:20',
      refused: false,
    });
    expect(answerTo(finishItem(later(started, 20), 'hall', 'dance'), 'hall', 'dance')?.words).toBe(
      'First dance finished 19:40',
    );
  });

  it('says why Start was refused in the same place', () => {
    const after = startItem(runAt('ownersRefused'), 'hall', 'lastSong');
    expect(answerTo(after, 'hall', 'lastSong')).toEqual({
      track: 'hall',
      words: 'This item has already started.',
      refused: true,
    });
  });
});
