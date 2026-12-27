import { MENU_COURSE_NAME_MAXIMUM } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { clockOf, eventStateOf, shownEvent } from '../events/EventsModel.ts';
import { EVENTS } from '../events/EventsSample.ts';
import { RUN_EVENT } from '../runView/runViewModel.ts';
import {
  type Change,
  MW,
  choose,
  movedCount,
  notUndoneWords,
  placeWords,
  placesFor,
} from './runMove.ts';
import {
  NIGHT_BOARDS,
  nightWayIn,
  at,
  dismiss,
  elapsedOf,
  endNowShows,
  expectedStarts,
  fitsDay,
  afterChange,
  goneLandsOn,
  goneOn,
  danceStarted,
  nightAt,
  orderOf,
  pickerTracks,
  pressDone,
  pressMove,
  pressSkip,
  pressStart,
  pressUndoMove,
  queuedWords,
  slotsOf,
  timeIn,
  trackView,
  tryNow,
  weekdayIn,
} from './nightModel.ts';

function hall(state: string, locale = 'en-US') {
  const { night } = nightAt(state);
  const track = night.tracks.find((one) => one.id === 'hall');

  if (track == null) throw new Error('no Ballroom');

  return trackView(night, track, locale);
}

describe('the event day', () => {
  it('puts 00:30 after 22:00 on the night before', () => {
    expect(at('00:30')).toBeGreaterThan(at('22:00'));
    expect(at('04:59')).toBeLessThan(at('05:00', 1));
  });

  it('writes every time on the 24-hour clock, in every locale', () => {
    expect(timeIn('en-US', at('21:50'))).toBe('21:50');
    expect(timeIn('en-GB', at('21:50'))).toBe('21:50');
    expect(timeIn('fr-FR', at('21:50'))).toBe('21:50');
    expect(weekdayIn('en-US', 0)).toBe('Friday');
    expect(weekdayIn('fr-FR', 0)).toBe('vendredi');
  });

  it('lists an earlier day’s track after today’s places only while its item is Now', () => {
    const { night, menuOpen } = nightAt('picker_earlier_day');
    const labels = pickerTracks(night).map((track) => trackView(night, track, 'en-US').label);

    expect(menuOpen).toBe(true);
    expect(labels).toEqual(['Ballroom', 'Garden', 'Foyer · Friday']);

    const done = pressDone(night, 'foyer', 'bar');

    expect(pickerTracks(done).map((track) => track.place)).toEqual(['Ballroom', 'Garden']);
  });
});

describe('Now, Next and Later', () => {
  it('draws the populated night on plan', () => {
    const view = hall('populated');

    expect(view.now?.title).toBe('Speeches');
    expect(view.elapsed).toEqual({ words: '12 min', over: false, share: 12 / 40 });
    expect(view.next?.item.title).toBe('First dance');
    expect(view.next?.expected).toBeNull();
    expect(view.header).toEqual({ kind: 'onTime' });
    expect(view.later.map((row) => row.item.title)).toEqual([
      'Cake cutting',
      'The band’s first set',
      'Bouquet toss',
      'Dancing',
      'Last song',
    ]);
  });

  it('measures behind from Next, so the header and the Next card agree', () => {
    const view = hall('behind');

    expect(view.header).toEqual({ kind: 'behind', minutes: 12 });
    expect(view.next?.expected).toBe('20:42');
    expect(hall('behind', 'en-GB').next?.expected).toBe('20:42');
  });

  it('says over in words once an item passes its length', () => {
    expect(hall('running_over').elapsed).toEqual({ words: '+4 min over', over: true, share: 1 });
  });

  it('never goes over with no length', () => {
    const item = {
      id: 'x',
      planned: 0,
      title: 'x',
      length: null,
      owner: null,
      phase: 'now' as const,
      started: 0,
    };

    expect(elapsedOf(item, 90)).toEqual({ words: '1 h 30 min', over: false, share: null });
  });

  it('keeps Next the earliest not-started item after an out-of-order start', () => {
    const view = hall('later_started');

    expect(view.now?.title).toBe('Cake cutting');
    expect(view.nowBefore).toBe('Started before First dance.');
    expect(view.next?.item.title).toBe('First dance');
    expect(view.later.map((row) => row.item.id)).not.toContain('cake');
  });

  it('puts the out-of-order item back in Later once it is done', () => {
    const view = hall('later_started_done');

    expect(view.now).toBeNull();
    expect(view.lastFinished).toBe('Cake cutting finished at 20:51.');
    expect(view.later[0]).toMatchObject({ mark: 'done', time: 'started 20:31' });
  });

  it('gives a skipped item no time, and the items after it continue from the one before', () => {
    const view = hall('later_skipped');
    const { night } = nightAt('later_skipped');
    const items = night.tracks[0]?.items ?? [];

    expect(view.later[0]).toMatchObject({ mark: 'skipped', time: null });
    expect(expectedStarts(items, night.clock).get('set')).toBe(at('21:05'));
  });
});

describe('the presses', () => {
  it('moves the clock on a minute and reads out each change', () => {
    const { night } = nightAt('populated');
    const done = pressDone(night, 'hall', 'speeches');

    expect(done.clock).toBe(night.clock + 1);
    expect(done.said).toBe('Speeches done. Next: First dance.');
    expect(pressStart(done, 'hall', 'dance').said).toBe('First dance started.');
    expect(pressSkip(done, 'hall', 'cake').said).toBe('Cake cutting skipped.');
  });

  it('refuses a second Now on a track', () => {
    const { night } = nightAt('populated');

    expect(pressStart(night, 'hall', 'cake')).toBe(night);
  });

  it('counts presses made offline and sends them on Try now', () => {
    const { night } = nightAt('offline');
    const done = pressDone(night, 'hall', 'speeches');

    expect(done.queued).toBe(3);
    expect(queuedWords(1)).toBe('1 press waiting to send.');
    expect(tryNow(done)).toMatchObject({
      online: true,
      queued: 0,
      said: 'Connected. Presses sent.',
    });
  });

  it('keeps a losing replay’s alert until it is dismissed or the next press', () => {
    const { night } = nightAt('replay_lost');

    expect(night.lost?.by).toBe('Ifeoma Nduka');
    expect(dismiss(night).lost).toBeNull();
    expect(pressDone(night, 'hall', 'dance').lost).toBeNull();
  });

  it('words a losing replay that names nobody with the 409’s own words', () => {
    expect(nightAt('replay_lost_unnamed').night.lost).toEqual({
      title: 'First dance',
      by: null,
      said: 'This item has not started yet, so it cannot be done.',
    });
  });
});

describe('the end of the night', () => {
  it('says behind, ahead or on plan from the last item not skipped', () => {
    expect(hall('end_behind').finished?.sentence).toBe('Finished 12 min behind plan.');
    expect(hall('end_ahead').finished?.sentence).toBe('Finished 6 min ahead of plan.');
    expect(hall('end_on_plan').finished?.sentence).toBe('Finished on plan.');
    expect(hall('end_behind').finished?.workedOut).toBe(
      'Last item finished at 00:42, planned to finish at 00:30.',
    );
  });

  it('says no sentence and no worked-out line when every item was skipped', () => {
    let { night } = nightAt('populated');
    for (const id of ['booth', 'bar', 'carriages']) night = pressSkip(night, 'foyer', id);
    const foyer = night.tracks.find((one) => one.id === 'foyer');

    if (foyer == null) throw new Error('no Foyer');

    expect(trackView(night, foyer, 'en-US').finished).toMatchObject({
      sentence: null,
      workedOut: null,
    });
  });

  it('shows End now only once the event has nothing left to run, to events.manage', () => {
    expect(endNowShows(nightAt('end_behind').night)).toBe(true);
    expect(hall('end_other_running').finished?.endNow).toBe(false);
    expect(endNowShows(nightAt('end_behind', { as: 'no-events-manage' }).night)).toBe(false);
    expect(endNowShows(nightAt('end_behind', { as: 'reader' }).night)).toBe(false);
    expect(endNowShows({ ...nightAt('end_behind').night, laterDayHasItems: true })).toBe(false);
  });
});

describe('the boards', () => {
  it('has a state for every one the Design section lists', () => {
    const states = NIGHT_BOARDS.map((board) =>
      new URL(board.href, 'http://x').searchParams.get('state'),
    );

    expect(states).toEqual(
      expect.arrayContaining([
        'populated',
        'behind',
        'gap',
        'running_over',
        'later_chosen_busy',
        'later_chosen_free',
        'later_started',
        'later_started_done',
        'later_skipped',
        'offline',
        'replay_lost',
        'replay_lost_unnamed',
        'read_only',
        'end_behind',
        'end_ahead',
        'end_on_plan',
        'end_other_running',
        'loading',
        'empty_track',
        'picker_earlier_day',
      ]),
    );
  });

  it('turns the picker into the plain place name with one track', () => {
    expect(nightAt('populated', { oneTrack: true }).night.tracks).toHaveLength(1);
    expect(nightAt('empty_track').night.tracks).toHaveLength(0);
  });

  it('offers the way in on the Schedule only while the event is happening now', () => {
    const wedding = EVENTS.find((event) => event.id === RUN_EVENT);
    if (wedding == null) throw new Error('no run event');
    const on = (state: string | undefined) => shownEvent(wedding, clockOf(eventStateOf(state)));

    expect(on('now').phase).toBe('happening_now');
    expect(nightWayIn(on('now'))).toBe(true);
    expect(nightWayIn(on(undefined))).toBe(false);
    expect(nightWayIn({ ...on('now'), id: 'evt-other' })).toBe(false);
    expect(NIGHT_BOARDS.map((board) => board.href)).toEqual(
      expect.arrayContaining([
        `/demo/events/${RUN_EVENT}?area=schedule&state=now`,
        `/demo/events/${RUN_EVENT}?area=schedule`,
      ]),
    );
  });
});

describe('a course beside a linked item (sc-3898)', () => {
  it('carries the course on the linked items only', () => {
    const items = nightAt('course_now').night.tracks[0]?.items ?? [];
    expect(items.filter((one) => one.course != null).map((one) => [one.id, one.course])).toEqual([
      ['dinner', 'Starter'],
      ['cake', 'Dessert'],
    ]);
  });

  it('leaves every other state without a course', () => {
    const items = nightAt('populated').night.tracks.flatMap((one) => one.items);
    expect(items.every((one) => one.course == null)).toBe(true);
  });
});

describe('the long course names (sc-3898)', () => {
  it('keeps each within the characters the API allows a course name', () => {
    const names = nightAt('course_long')
      .night.tracks.flatMap((one) => one.items)
      .flatMap((one) => (one.course == null ? [] : [one.course]));
    expect(names).toHaveLength(2);
    for (const name of names)
      expect([...name].length).toBeLessThanOrEqual(MENU_COURSE_NAME_MAXIMUM);
  });
});

describe('Move on the night (sc-3894)', () => {
  const track = (state: string, id = 'hall') => {
    const found = nightAt(state).night.tracks.find((one) => one.id === id);

    if (found == null) throw new Error(`no ${id}`);

    return found;
  };
  const words = (changes: readonly Change[]) =>
    changes.map((one) => `${one.title} ${timeIn('en-GB', one.from)} → ${timeIn('en-GB', one.to)}`);

  it('offers places from the running item on, with no To the start', () => {
    expect(placesFor(slotsOf(track('move_places')), 'cake').map(placeWords)).toEqual([
      'After Speeches',
      'After The band’s first set',
      'After Bouquet toss',
      'After Dancing',
      'To the end',
    ]);
  });

  it('gives done, running and skipped items no place to go', () => {
    const slots = slotsOf(track('move_places'));

    expect(placesFor(slots, 'dinner')).toEqual([]);
    expect(placesFor(slots, 'speeches')).toEqual([]);
  });

  it('lists every changed planned time for Cake cutting After Speeches', () => {
    const step = choose(
      slotsOf(track('move_changes')),
      'cake',
      { kind: 'after', id: 'speeches', title: 'Speeches' },
      fitsDay(0),
    );

    expect(step.kind === 'changes' && words(step.changes)).toEqual([
      'Cake cutting 20:45 → 20:25',
      'First dance 20:30 → 20:50',
    ]);
  });

  it('shows the 412’s list with Cake cutting as it now stands', () => {
    const start = nightAt('move_stale');
    const step = choose(
      slotsOf(track('move_stale')),
      'cake',
      { kind: 'after', id: 'speeches', title: 'Speeches' },
      fitsDay(0),
      start.moving?.stale,
    );

    expect(step).toMatchObject({ kind: 'changes', stale: true });
    expect(step.kind === 'changes' && words(step.changes)).toContain('First dance 20:30 → 21:00');
  });

  it('refuses a move that pushes an item past 05:00, naming it', () => {
    const step = choose(
      slotsOf(track('move_outside', 'terrace')),
      'sunrise',
      { kind: 'start' },
      fitsDay(0),
    );

    expect(step.kind === 'outside' && words(step.outside)).toEqual([
      'Breakfast rolls 04:15 → 05:15',
    ]);
  });

  it('applies the move in one press, and Undo restores it', () => {
    const start = nightAt('move_moved');
    const moved = start.moved ?? [];
    const after = pressUndoMove(start.night, 'hall', moved, start.movedOrder);
    const speeches = { kind: 'after', id: 'speeches', title: 'Speeches' } as const;

    expect(moved).toHaveLength(2);
    expect(after.said).toBe('Move undone. Every time is back as it was.');
    expect(after.tracks).toEqual(nightAt('move_places').night.tracks);
    expect(pressMove(after, 'hall', 'cake', speeches, moved).tracks).toEqual(start.night.tracks);
  });

  it('builds every new state', () => {
    for (const state of [
      'move_gone_next',
      'move_gone',
      'move_none_left',
      'move_deleted_next',
      'move_deleted',
      'move_offline_next',
      'move_offline',
      'move_collision',
      'move_no_times',
      'move_undo_offline',
      'move_undo_deleted',
    ])
      expect(nightAt(state).night.tracks.length).toBeGreaterThan(0);
  });

  it('goes back to the places under the amber line once First dance starts first', () => {
    const start = nightAt('move_gone_next');
    const place = { kind: 'after', id: 'speeches', title: 'Speeches' } as const;
    const now = danceStarted(start.night).tracks.find((one) => one.id === 'hall');

    expect(start.goneNext).toBe(true);
    expect(now && afterChange(now, 'cake', place)).toEqual({
      place: null,
      stale: false,
      changed: true,
    });
    expect(now && afterChange(now, 'cake', { kind: 'end' })).toEqual({
      place: { kind: 'end' },
      stale: true,
      changed: false,
    });
    expect(placesFor(slotsOf(track('move_gone')), 'cake').map(placeWords)).toEqual([
      'After The band’s first set',
      'After Bouquet toss',
      'After Dancing',
      'To the end',
    ]);
    expect(nightAt('move_gone').moving).toMatchObject({ place: null, changed: true });
  });

  it('leaves Cake cutting no place once the band’s first set starts early, its panel still open', () => {
    expect(placesFor(slotsOf(track('move_none_left')), 'cake')).toEqual([]);
    expect(hall('move_none_left').later.map((row) => row.item.id)).toContain('cake');
  });

  it('keeps Move open on Cake cutting once it is deleted, leaving to the band’s first set', () => {
    const start = nightAt('move_deleted');
    expect(start.moving?.gone).toEqual({ title: 'Cake cutting', back: 'set' });
    expect(hall('move_deleted').later.map((row) => row.item.id)).not.toContain('cake');
    expect(nightAt('move_deleted_next').deletedNext).toBe(true);
    const last = track('move_places');
    expect(goneOn(last, 'lastSong').back).toBe('dancing');
  });

  it('leaves a deleted item’s Move on Later’s heading when no Later row is left to land on', () => {
    const view = hall('move_deleted');
    const later = view.later.map((row) => row.item.id);
    expect(goneLandsOn(view.later, 'set')).toBe('set');
    expect(later).toContain('set');
    expect(view.next).not.toBeNull();
    expect(goneLandsOn(view.later, view.next?.item.id ?? '')).toBeNull();
    expect(goneLandsOn(view.later, null)).toBeNull();
    expect(goneLandsOn([], 'set')).toBeNull();
  });

  it('shows the offline line on the list, and moves nothing', () => {
    expect(nightAt('move_offline').moving).toMatchObject({ offline: true });
    expect(nightAt('move_offline_next').offlineNext).toBe(true);
  });

  it('judges the move at the clock read as the place was chosen, and holds it (#198385)', () => {
    const flags = (state: string) => {
      const start = nightAt(state);
      const step = choose(
        slotsOf(track(state)),
        'cake',
        { kind: 'after', id: 'dinner', title: 'Dinner' },
        fitsDay(0),
        false,
        start.moving?.read,
      );

      return step.kind === 'changes' ? step.collisions : null;
    };

    expect(flags('move_clock')).toEqual([]);
    expect(flags('move_clock_held')).toEqual([]);
    expect(nightAt('move_clock_held').night.clock).toBe(at('19:50'));
    expect(flags('move_clock_again')).toEqual([
      { before: 'Speeches', fixed: 'First dance', at: at('20:00') },
    ]);
  });

  it('keeps First dance at its fixed time and flags the collision', () => {
    const step = choose(
      slotsOf(track('move_collision')),
      'cake',
      { kind: 'after', id: 'speeches', title: 'Speeches' },
      fitsDay(0),
    );

    expect(step.kind === 'changes' && words(step.changes)).toEqual(['Cake cutting 20:45 → 20:25']);
    expect(step.kind === 'changes' && step.collisions).toEqual([
      { before: 'Cake cutting', fixed: 'First dance', at: at('20:30') },
    ]);
  });

  it('changes only the order for Lights down After Sparklers out, and Undo puts it back', () => {
    const start = nightAt('move_no_times');
    const place = { kind: 'after', id: 'sparklers', title: 'Sparklers out' } as const;
    const step = choose(slotsOf(track('move_no_times')), 'lights', place, fitsDay(0));
    const changes = step.kind === 'changes' ? step.changes : [];
    const moved = pressMove(start.night, 'hall', 'lights', place, changes);
    const ids = (night: typeof moved) =>
      slotsOf(night.tracks.find((one) => one.id === 'hall')!).map((one) => one.id);

    expect(step).toMatchObject({ kind: 'changes', changes: [] });
    expect(moved.said).toBe('1 item moved.');
    expect(ids(moved).slice(5, 8)).toEqual(['sparklers', 'lights', 'set']);
    const back = pressUndoMove(moved, 'hall', changes, orderOf(start.night, 'hall'));
    expect(ids(back)).toEqual(ids(start.night));
  });

  it('says why Undo did nothing: no connection, or an item deleted since', () => {
    const deleted = nightAt('move_undo_deleted');

    expect(nightAt('move_undo_offline').undoOffline).toBe(true);
    expect(notUndoneWords('offline')).toBe(MW.undoOffline);
    expect(deleted.changedSince && notUndoneWords(deleted.changedSince)).toBe(
      'Not undone. Cake cutting was deleted after the move, so the move stands.',
    );
    expect(orderOf(deleted.night, 'hall')).not.toContain('cake');
    expect(movedCount(deleted.moved ?? [], 'cake')).toBe(2);
  });
});
