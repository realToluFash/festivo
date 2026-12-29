import type { SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { near, ringedChairs } from './seatingPad.ts';
import { padBarOf } from './seatingPadBar.ts';
import { padPlayed, padStartOf } from './seatingPadStates.ts';
import { barOf, pressWaits } from './seatingRoomBar.ts';
import { seatNow } from './seatingRoomCurrent.ts';
import type { Act, Floor } from './seatingRoomFlow.ts';
import { guestId, table } from './seatingRoomSample.ts';
import { elsewhere, leaves, played, putIn, startOf, without } from './seatingRoomStates.ts';
import { speechIn } from './seatingRoomWords.ts';

const [MARTA, HALIMA] = ['Marta Silva', 'Halima Yusuf'];
const UNDO: Act = { act: 'undo' };
const REVIEW: Act = { act: 'review' };
const CLOSE: Act = { act: 'close' };
const show = (name: string): Act => ({ act: 'showSeat', guestId: guestId(name) });
const at = (n: number, seat: number) => ({ kind: 'table', id: table(n), seat });
const inEnglish = speechIn('en');

type Change = (plan: SeatingPlan) => SeatingPlan;
const toTable5 = putIn(MARTA, [table(5), 9]);
const refused = (change: Change = toTable5) =>
  played(elsewhere(startOf('swapped', 'en').floor, change), UNDO);
const listed = ({ plan, sheet }: Floor) =>
  sheet?.kind === 'current'
    ? sheet.people.map((person) => {
        const { name, place, seated } = seatNow(inEnglish.t, plan!, person);

        return [name, place, seated];
      })
    : null;

describe('an Undo that is refused, on a phone (sc-190524)', () => {
  it('leaves every seat alone and offers the seats as they are now', () => {
    const floor = refused();

    expect(barOf(inEnglish, floor)).toMatchObject({
      words: 'These seats changed since. Nothing was undone.',
      presses: ['review'],
    });
    expect(floor.marks).toEqual([at(3, 4), at(5, 9)]);
    expect(played(floor, REVIEW).plan).toBe(floor.plan);
    expect(listed(played(floor, REVIEW))).toEqual([
      [HALIMA, 'Table 3, seat 4', true],
      [MARTA, 'Table 5, seat 9', true],
    ]);
  });

  it('opens the seats of the one asked for, and goes back to the list as it was left', () => {
    const left = played(refused(), { act: 'tab', tab: 'full' });
    const shown = played(left, REVIEW, show(MARTA));

    expect(shown).toMatchObject({
      said: null,
      sheet: { kind: 'seats', placeId: table(5), shown: at(5, 9) },
    });
    const { sheet, tab, tray, filter } = played(shown, CLOSE);
    expect({ sheet, tab, tray, filter }).toEqual({
      sheet: null,
      tab: 'full',
      tray: left.tray,
      filter: left.filter,
    });
  });

  it('closes to the table it was opened over, or to the list where there was none', () => {
    const reviewed = played(refused(), REVIEW);
    expect(played(reviewed, CLOSE).sheet).toMatchObject({ kind: 'seats', placeId: table(3) });
    expect(played(refused(), CLOSE, REVIEW, CLOSE).sheet).toBeNull();

    const tables = reviewed.plan!.tables.filter(({ id }) => id !== table(3));
    const gone = { ...reviewed, plan: { ...reviewed.plan!, tables } };
    expect(played(gone, CLOSE).sheet).toBeNull();
  });

  it('finds somebody who was moved again before Show seat', () => {
    const reviewed = played(refused(), REVIEW);
    const again = elsewhere(reviewed, putIn(MARTA, [table(8), 1]));
    expect(played(again, show(MARTA)).sheet).toMatchObject({ placeId: table(8), shown: at(8, 1) });

    const later = played(elsewhere(refused(), putIn(MARTA, [table(8), 1])), REVIEW);
    expect(listed(later)?.[1]).toEqual([MARTA, 'Table 8, seat 1', true]);
  });

  it('has no chair to show for somebody removed, or without a seat', () => {
    expect(listed(played(refused(without(HALIMA)), REVIEW))).toEqual([
      [HALIMA, 'No longer on the guest list', false],
      [MARTA, 'Table 5, seat 1', true],
    ]);
    expect(listed(played(refused(leaves(MARTA)), REVIEW))).toEqual([
      [HALIMA, 'Table 3, seat 4', true],
      [MARTA, 'Without a seat', false],
    ]);
  });

  it('says so in the list when a seat goes between the two', () => {
    const asked = played(elsewhere(played(refused(), REVIEW), leaves(MARTA)), show(MARTA));

    expect(listed(asked)?.[1]).toEqual([MARTA, 'Without a seat', false]);
    expect(asked.marks).toEqual([at(3, 4)]);
  });

  it('is reviewed without a connection too', () => {
    const offline = played(refused(), { act: 'online', online: false });

    expect(pressWaits('review', { busy: true, saving: false })).toBe(false);
    expect(listed(played(offline, REVIEW))).toHaveLength(2);
  });
});

describe('an Undo that is refused, on an iPad (sc-190524)', () => {
  const { pad } = padStartOf('undo-refused', 'en');
  const reviewed = padPlayed(pad, REVIEW);
  const other = (change: Change) => ({ ...reviewed, floor: elsewhere(reviewed.floor, change) });

  it('says so over the zoom, with both chairs of the pair ringed', () => {
    expect(padBarOf(inEnglish, pad, { room: 900, scale: 1 })).toMatchObject({
      at: 'foot',
      presses: [{ press: 'review', label: 'Review seats' }],
    });
    expect(ringedChairs(pad)).toEqual([at(3, 4), at(5, 9)]);
    expect(pad.sight).toEqual(near(table(3), table(5)));
  });

  it('goes to one chair and rings only that, with the list still open', () => {
    const shown = padPlayed(reviewed, show(MARTA));

    expect(shown).toMatchObject({ view: 'room', sight: near(table(5)) });
    expect(ringedChairs(shown)).toEqual([at(5, 9)]);
    expect(listed(shown.floor)).toHaveLength(2);
    expect(ringedChairs(padPlayed(shown, show(HALIMA)))).toEqual([at(3, 4)]);
  });

  it('reads a seat changed again before Show seat', () => {
    const shown = padPlayed(other(putIn(MARTA, [table(8), 1])), show(MARTA));
    expect(ringedChairs(shown)).toEqual([at(8, 1)]);
    expect(listed(shown.floor)?.[1]).toEqual([MARTA, 'Table 8, seat 1', true]);

    const lost = padPlayed(other(without(MARTA)), show(MARTA));
    expect(ringedChairs(lost)).toEqual([at(3, 4)]);
    expect(listed(lost.floor)?.[1]).toEqual([MARTA, 'No longer on the guest list', false]);
  });

  it('shows a chair the filter had left out', () => {
    const filtered = padPlayed(reviewed, { pad: 'shows', shows: { section: 'garden' } });

    expect(padPlayed(filtered, show(MARTA)).past).toBe(table(5));
  });

  it('gives the guests back as they were on Close, and gives way to them when they are opened', () => {
    const TRAY: Act = { act: 'tray', open: true };
    const SEARCH: Act = { act: 'filter', filter: { search: 'Ada' } };
    const over = padPlayed(padPlayed(pad, TRAY, SEARCH), REVIEW);

    expect(over.floor.tray).toBe(true);
    expect(padPlayed(over, CLOSE).floor).toMatchObject({
      sheet: null,
      tray: true,
      filter: { search: 'Ada' },
    });
    expect(padPlayed(reviewed, TRAY).floor).toMatchObject({ sheet: null, tray: true });
  });
});
