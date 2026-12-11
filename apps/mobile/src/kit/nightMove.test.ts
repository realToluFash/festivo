import { ApiError, ERROR_TYPE_PREFIX, type Schedule, type ScheduleItem } from '@soirely/api-client';
import { moveRequest } from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import {
  changeSaid,
  moveRefusalOf,
  movedTitles,
  nightMovePlaces,
  nightMoveStep,
  placeWords,
  undoRefusedTitle,
} from './nightMove.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const at = (wall: string) => `${wall}:00+00:00`;

function item(
  id: string,
  title: string,
  planned: string,
  length: number,
  marks: Partial<Pick<ScheduleItem, 'startedAt' | 'endedAt' | 'skipped' | 'version'>> = {},
): ScheduleItem {
  return {
    id,
    title,
    startsAt: at(planned),
    startedAt: marks.startedAt == null ? null : at(marks.startedAt),
    endedAt: marks.endedAt == null ? null : at(marks.endedAt),
    skipped: marks.skipped ?? false,
    day: planned.slice(0, 10),
    lengthMinutes: length,
    place: 'Ballroom',
    ownerName: null,
    ownerRole: null,
    note: null,
    fixedTime: false,
    showToGuests: false,
    course: null,
    courseNotice: false,
    version: marks.version ?? 1,
  };
}

const schedule = (items: ScheduleItem[]): Schedule => ({
  timeZone: 'Europe/London',
  earliest: at('2030-11-15T06:00'),
  latest: at('2030-11-16T04:59'),
  itemsMaximum: 200,
  items,
});

const speeches = (marks = {}) => item('speeches', 'Speeches', '2030-11-15T19:45', 40, marks);
const dance = (marks = {}) => item('dance', 'First dance', '2030-11-15T20:25', 15, marks);
const cake = (marks = {}) => item('cake', 'Cake cutting', '2030-11-15T20:40', 20, marks);
const toast = (marks = {}) => item('toast', 'Toasts', '2030-11-15T21:00', 10, marks);

const night = () =>
  schedule([speeches({ startedAt: '2030-11-15T19:46' }), dance(), cake({ version: 3 }), toast()]);

const problem = (status: number, code: string, more: object = {}) =>
  new ApiError({ type: `${ERROR_TYPE_PREFIX}${code}`, title: code, status, ...more });

describe('Move on a chosen Later item', () => {
  it('is offered only to someone who manages the run of show', () => {
    expect(nightMovePlaces(night().items, 'cake', true).length).toBeGreaterThan(0);
    expect(nightMovePlaces(night().items, 'cake', false)).toEqual([]);
  });

  it('is not offered on a done, running or skipped item, nor one an out-of-order start passed over', () => {
    expect(nightMovePlaces(night().items, 'speeches', true)).toEqual([]);
    expect(
      nightMovePlaces(schedule([speeches(), dance({ skipped: true })]).items, 'dance', true),
    ).toEqual([]);
    const passed = schedule([
      speeches({ startedAt: '2030-11-15T19:46' }),
      dance(),
      cake({ startedAt: '2030-11-15T19:50' }),
      toast(),
    ]);
    expect(nightMovePlaces(passed.items, 'dance', true)).toEqual([]);
  });

  it('offers the places in the API’s words: After an item, To the end', () => {
    const places = nightMovePlaces(night().items, 'cake', true);

    expect(places.map((place) => placeWords(place, t))).toEqual(['After Speeches', 'To the end']);
    expect(
      nightMovePlaces(schedule([speeches(), dance(), cake(), toast()]).items, 'cake', true).map(
        (place) => placeWords(place, t),
      ),
    ).toEqual(['To the start', 'After Speeches', 'To the end']);
  });

  it('opens on the places, and choosing one lists every change sorted by new start', () => {
    expect(
      nightMoveStep(night(), { itemId: 'cake', place: null, stale: false, refused: null }),
    ).toMatchObject({ kind: 'places' });
    const step = nightMoveStep(night(), {
      itemId: 'cake',
      place: { kind: 'after', id: 'speeches', title: 'Speeches' },
      stale: false,
      refused: null,
    });

    expect(step).toEqual({
      kind: 'changes',
      place: { kind: 'after', id: 'speeches', title: 'Speeches' },
      stale: false,
      changes: [
        { id: 'cake', title: 'Cake cutting', from: '2030-11-15T20:40', to: '2030-11-15T20:25' },
        { id: 'dance', title: 'First dance', from: '2030-11-15T20:25', to: '2030-11-15T20:45' },
      ],
      collisions: [],
    });
    expect(t('night.moves', { count: 2 })).toBe('Moves 2 items:');
  });

  it('flags a fixed-time item the move runs into', () => {
    const fixed = schedule([
      speeches({ startedAt: '2030-11-15T19:46' }),
      { ...dance(), fixedTime: true },
      cake(),
      toast(),
    ]);
    const step = nightMoveStep(fixed, {
      itemId: 'cake',
      place: { kind: 'after', id: 'speeches', title: 'Speeches' },
      stale: false,
      refused: null,
    });

    expect(step?.kind === 'changes' && step.collisions.map((one) => one.fixed.id)).toEqual([
      'dance',
    ]);
  });

  it('goes back to the places once the chosen one is no longer offered, never listing another place’s times', () => {
    const chosen = {
      itemId: 'toast',
      place: { kind: 'after', id: 'dance', title: 'First dance' } as const,
      stale: false,
      refused: null,
    };

    expect(nightMoveStep(night(), chosen)).toMatchObject({ kind: 'changes' });
    expect(
      nightMoveStep(
        schedule([speeches({ startedAt: '2030-11-15T19:46' }), cake(), toast()]),
        chosen,
      ),
    ).toEqual({ kind: 'places', places: [{ kind: 'after', id: 'speeches', title: 'Speeches' }] });
    expect(
      nightMoveStep(
        schedule([
          speeches({ startedAt: '2030-11-15T19:46' }),
          dance(),
          cake({ startedAt: '2030-11-15T20:41' }),
          toast(),
        ]),
        chosen,
      ),
    ).toBeNull();
  });

  it('says each change as one line for a screen reader', () => {
    expect(
      changeSaid(
        { id: 'cake', title: 'Cake cutting', from: '2030-11-15T20:40', to: '2030-11-15T20:25' },
        'en-GB',
        t,
      ),
    ).toBe('Cake cutting, 20:40 to 20:25');
  });

  it('refuses a place that would start an item past 05:00 the next morning, and lists it', () => {
    const late = schedule([
      item('firepit', 'Fire pit', '2030-11-16T01:00', 60),
      item('rolls', 'Breakfast rolls', '2030-11-16T04:15', 30),
      item('sunrise', 'Sunrise set', '2030-11-16T04:45', 60),
    ]);
    const step = nightMoveStep(late, {
      itemId: 'sunrise',
      place: { kind: 'start' },
      stale: false,
      refused: null,
    });

    expect(step).toMatchObject({ kind: 'outside', outside: [{ id: 'rolls' }] });
    expect(t('night.moveOutsideWhy')).toBe(
      'A day’s items start before 05:00 the next morning. Nothing was moved.',
    );
  });

  it('sends the place and every item on the track with the version the list came from', () => {
    expect(
      moveRequest(night().items, 'cake', { kind: 'after', id: 'speeches', title: 'Speeches' }),
    ).toEqual({
      place: { to: 'after', after: 'speeches' },
      seen: [
        { id: 'speeches', version: 1 },
        { id: 'dance', version: 1 },
        { id: 'cake', version: 3 },
        { id: 'toast', version: 1 },
      ],
    });
  });
});

describe('what a refused move shows', () => {
  it('reads the 412’s schedule, so the list is worked out again from it', () => {
    const now = schedule([
      speeches({ startedAt: '2030-11-15T19:46' }),
      item('dance', 'First dance', '2030-11-15T20:25', 30, { version: 2 }),
      cake({ version: 3 }),
      toast(),
    ]);
    const refusal = moveRefusalOf(problem(412, 'precondition_failed', { schedule: now }), night());

    expect(refusal).toEqual({ kind: 'stale', schedule: now });
    if (refusal.kind !== 'stale') return;
    expect(
      nightMoveStep(refusal.schedule, {
        itemId: 'cake',
        place: { kind: 'after', id: 'speeches', title: 'Speeches' },
        stale: true,
        refused: null,
      }),
    ).toMatchObject({
      kind: 'changes',
      stale: true,
      changes: [{ id: 'cake' }, { id: 'dance', to: '2030-11-15T20:45' }],
    });
  });

  it('shows the 422’s items as the refusal, from their starts now', () => {
    const refusal = moveRefusalOf(
      problem(422, 'move_outside', {
        movedOutside: [{ id: 'toast', title: 'Toasts', startsAt: '2030-11-16T05:10' }],
      }),
      night(),
    );

    expect(refusal).toEqual({
      kind: 'outside',
      outside: [{ id: 'toast', title: 'Toasts', from: '2030-11-15T21:00', to: '2030-11-16T05:10' }],
    });
    if (refusal.kind !== 'outside') return;
    expect(
      nightMoveStep(night(), {
        itemId: 'cake',
        place: { kind: 'end' },
        stale: false,
        refused: refusal.outside,
      }),
    ).toMatchObject({ kind: 'outside', outside: refusal.outside });
  });

  it('has nothing of its own to show for any other refusal', () => {
    expect(moveRefusalOf(problem(409, 'item_started'), night())).toEqual({ kind: 'other' });
    expect(moveRefusalOf(new Error('offline'), night())).toEqual({ kind: 'other' });
  });
});

describe('Undo', () => {
  it('names the item that changed after the move when the API refuses it', () => {
    const refused = problem(409, 'move_undo_stale', { changedItem: 'cake' });

    expect(
      undoRefusedTitle(
        refused,
        movedTitles(night(), [
          { id: 'cake', version: 4, startsAt: '2030-11-15T20:40', tieOrder: 0 },
        ]),
      ),
    ).toBe('Cake cutting');
    expect(t('night.moveUndoRefused', { title: 'Cake cutting' })).toBe(
      'Not undone. Cake cutting changed after the move, so the move stands.',
    );
    expect(undoRefusedTitle(problem(409, 'item_started'), { cake: 'Cake cutting' })).toBeNull();
  });

  it('still names an item deleted since the move, from the move’s own titles', () => {
    const titles = movedTitles(night(), [
      { id: 'cake', version: 4, startsAt: '2030-11-15T20:40', tieOrder: 0 },
      { id: 'dance', version: 2, startsAt: '2030-11-15T20:25', tieOrder: 0 },
    ]);

    expect(
      undoRefusedTitle(problem(409, 'move_undo_stale', { changedItem: 'dance' }), titles),
    ).toBe('First dance');
  });

  it('says how many moved', () => {
    expect(t('night.moved', { count: 2 })).toBe('2 items moved.');
    expect(t('night.moved', { count: 1 })).toBe('1 item moved.');
  });
});
