import { guestOf, partyTitle } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { listRows, tabRows } from '../../kit/seatingList.ts';
import { barOf } from './seatingRoomBar.ts';
import type { Act, Floor } from './seatingRoomFlow.ts';
import { accessCues, countsOf, findGuests, readRoom } from './seatingRoomRules.ts';
import { guestId, table } from './seatingRoomSample.ts';
import { STATE_KEYS, type StateKey, played, startOf } from './seatingRoomStates.ts';
import { seatOf } from './seatingRoomTesting.ts';
import { speechIn } from './seatingRoomWords.ts';

const english = speechIn('en');
const floorAt = (state: StateKey) => startOf(state, 'en').floor;
const planAt = (state: StateKey) => {
  const { plan } = floorAt(state);
  if (plan == null) throw new Error(`${state} has no plan`);

  return plan;
};
const barAt = (state: StateKey) => {
  const bar = barOf(english, floorAt(state));

  return bar == null ? null : [bar.words, bar.detail, ...bar.presses].filter((one) => one != null);
};
const marksAt = (state: StateKey) => floorAt(state).marks.map(({ id, seat }) => `${id} ${seat}`);
const sheetAt = (state: StateKey) => {
  const { sheet } = floorAt(state);
  if (sheet?.kind !== 'seats') return sheet?.kind ?? null;

  return sheet.shown == null ? sheet.placeId : `${sheet.placeId}, shows ${sheet.shown.seat}`;
};
const resultsAt = (state: StateKey) => {
  const { filter } = floorAt(state);
  const found = findGuests(planAt(state), filter.search, filter.unsure);

  return found == null ? null : [found.seated.length, found.waitingPeople];
};

describe('what each board says at its foot', () => {
  it.each<[StateKey, string[] | null]>([
    ['added', ['Table 3 added.']],
    ['colleague-first', ['A seating plan already exists. You are viewing it now.']],
    ['picked', ['Now pick a table for Amaka Eze.', 'cancel']],
    ['seated', ['Amaka Eze is at Table 3, seat 9.', 'undo']],
    ['seats', ['Amaka Eze is at Table 3, seat 9.', 'undo']],
    ['needs', ['Now pick a table for Chief Mrs Folasade Okonkwo-Williams and 1 guest.', 'cancel']],
    ['party-short', ['Now pick a table for Adebayo Ogunlesi and 1 guest.', 'cancel']],
    ['party-seated', ['Adebayo Ogunlesi and 1 guest are at Table 5, seats 9 and 10.', 'undo']],
    [
      'last-chair',
      ['Choose a guest for Table 3, seat 10. This is the last free seat here.', 'cancel'],
    ],
    ['chair-picked', ['Choose a guest for Table 3, seat 9.', 'cancel']],
    ['swapped', ['Marta Silva and Halima Yusuf have swapped seats.', 'undo']],
    ['taken-first', ['Someone just took that seat. Amaka Eze is still without a seat.', 'cancel']],
    [
      'apart',
      [
        'Alhaji Musa Bello and 1 guest are at Table 6, seats 5 and 8. They are not all side by side.',
        'undo',
      ],
    ],
    ['seat-failed', ['This change was not saved.', 'Amaka Eze · Table 3', 'retry', 'cancel']],
    [
      'chair-failed',
      ['This change was not saved.', 'Amaka Eze · Table 3, seat 9', 'retry', 'cancel'],
    ],
    ['pick-cleared', ['That seat is no longer available. Choose another seat.']],
    ['guest-gone', ['Amaka Eze is no longer on the guest list.']],
    ['undone', ['Undone. Everything is back as it was.']],
    ['undo-late', ['Marta Silva and Halima Yusuf have swapped seats.', 'undo']],
    ['undo-refused', ['These seats changed since. Nothing was undone.', 'review']],
    [
      'needs-away',
      ['Now pick a table for Chief Mrs Folasade Okonkwo-Williams and 1 guest.', 'cancel'],
    ],
    ['current-seats', null],
    ['space-seats', null],
    ['party-chairs', null],
    ['view', null],
    ['offline', null],
  ])('%s', (state, bar) => {
    expect(barAt(state)).toEqual(bar);
  });
});

describe('what each board marks and opens', () => {
  it.each<[StateKey, string | null, string[]]>([
    ['seats', table(3), [`${table(3)} 9`]],
    ['swapped', table(3), [`${table(3)} 4`, `${table(5)} 1`]],
    ['undone', table(3), [`${table(3)} 4`, `${table(5)} 1`]],
    ['undo-refused', table(3), [`${table(3)} 4`, `${table(5)} 9`]],
    ['current-seats', 'current', [`${table(3)} 4`, `${table(5)} 9`]],
    ['current-shown', `${table(5)}, shows 9`, [`${table(3)} 4`, `${table(5)} 9`]],
    ['needs-shown', 'needs', []],
    ['needs-away', null, []],
    ['space-seats', table(3), []],
    ['undone-other', table(5), [`${table(3)} 4`, `${table(5)} 1`]],
    ['undo-refused-other', table(5), [`${table(3)} 4`, `${table(5)} 9`]],
    ['party-chairs', table(5), [`${table(5)} 9`, `${table(5)} 10`]],
    ['apart', table(6), [`${table(6)} 5`, `${table(6)} 8`]],
    ['show-seat', `${table(3)}, shows 4`, []],
    ['show-filtered', `${table(3)}, shows 4`, []],
    ['pick-cleared', table(3), []],
    ['chair-failed', table(3), [`${table(3)} 9`]],
    ['back', null, []],
    ['taken-first', null, []],
    ['seat-failed', null, []],
  ])('%s', (state, sheet, marks) => {
    expect(sheetAt(state)).toBe(sheet);
    expect([...marksAt(state)].sort()).toEqual([...marks].sort());
  });

  it('has the swapped pair, the pair put back, and the one who moved on', () => {
    const pair = (state: StateKey) =>
      ['Marta Silva', 'Halima Yusuf'].map((name) => seatOf(planAt(state), name));

    expect(pair('swapped')).toEqual([`${table(5)} 1`, `${table(3)} 4`]);
    expect(pair('undone')).toEqual([`${table(3)} 4`, `${table(5)} 1`]);
    expect(pair('undo-refused')).toEqual([`${table(5)} 9`, `${table(3)} 4`]);
  });
});

describe('Undo after a colleague has moved one of them', () => {
  const pressed = (state: StateKey, act: Act) => played(floorAt(state), act);

  it('is refused by the press', () => {
    const floor = pressed('undo-late', { act: 'undo' });

    expect(barOf(english, floor)?.words).toBe('These seats changed since. Nothing was undone.');
    expect(seatOf(floor.plan!, 'Marta Silva')).toBe(`${table(5)} 9`);
  });

  it('leads to both people, whatever became of them since', () => {
    const people = (state: StateKey) => {
      const { plan, sheet } = floorAt(state);
      if (sheet?.kind !== 'current') throw new Error(`${state} has no current seats`);

      return sheet.people.map(({ id }) => {
        const now = guestOf(plan!, id);
        if (now == null) return 'removed';

        return now.seat == null ? 'no seat' : `${now.seat.id} ${now.seat.seat}`;
      });
    };

    expect(people('current-seats').sort()).toEqual([`${table(3)} 4`, `${table(5)} 9`]);
    expect(people('current-removed').sort()).toEqual(['removed', `${table(5)} 9`]);
    expect(people('current-unseated').sort()).toEqual(['no seat', `${table(3)} 4`]);
  });

  it('shows the seat they were moved to while the list stood open', () => {
    const { sheet } = pressed('current-moved', {
      act: 'showSeat',
      guestId: guestId('Marta Silva'),
    });

    expect(sheet).toMatchObject({ kind: 'seats', placeId: table(8), shown: { seat: 1 } });
  });
});

describe('what each board counts', () => {
  const tabs = (state: StateKey) => {
    const rows = listRows(planAt(state));

    return [tabRows(rows, 'space').length, tabRows(rows, 'full').length, rows.length];
  };

  it.each<[StateKey, number, number[]]>([
    ['empty', 96, [0, 0, 0]],
    ['added', 96, [3, 0, 3]],
    ['picked', 40, [8, 3, 11]],
    ['seated', 39, [8, 3, 11]],
    ['party-seated', 37, [7, 4, 11]],
    ['apart', 34, [7, 4, 11]],
    ['everyone-seated', 0, [2, 9, 11]],
  ])('%s', (state, waiting, places) => {
    expect(countsOf(planAt(state)).withoutSeat).toBe(waiting);
    expect(tabs(state)).toEqual(places);
  });

  it.each<[StateKey, number[] | null]>([
    ['found', [1, 0]],
    ['both', [1, 1]],
    ['nobody-coming', [0, 0]],
    ['unsure-included', [0, 2]],
    ['nobody', [0, 0]],
    ['no-reply-included', [0, 1]],
    ['view-nobody-coming', [0, 0]],
    ['seat-lost', [0, 1]],
    ['needs', [0, 2]],
    ['view-search', [1, 0]],
    ['picked', null],
  ])('%s finds %j', (state, found) => {
    expect(resultsAt(state)).toEqual(found);
  });

  it('has the switch on once those left out are included, and where nobody at all matches', () => {
    const on = STATE_KEYS.filter((state) => floorAt(state).filter.unsure);

    expect(on).toEqual(
      expect.arrayContaining([
        'unsure-included',
        'nobody',
        'no-reply-included',
      ] satisfies StateKey[]),
    );
    expect(on).not.toContain('nobody-coming');
    expect(floorAt('unsure-included')).toEqual(
      played(floorAt('nobody-coming'), { act: 'filter', filter: { unsure: true } }),
    );
  });

  it('opens with the keyboard up at the search on a small phone, and over no other', () => {
    const typing = STATE_KEYS.filter((state) => startOf(state, 'en').typing === 'search');

    expect(typing).toEqual(['nobody-coming-keyboard']);
  });

  it('shows each need with its person, and to nobody without both permissions', () => {
    const cues = ({ plan, needs, may }: Floor) => {
      const lead = guestOf(plan!, guestId('Chief Mrs Folasade Okonkwo-Williams'))!;
      const companions = plan!.guests.filter((guest) => guest.leadId === lead.id);

      return accessCues({ lead, companions }, needs, may).map(({ needs: theirs }) => theirs);
    };

    expect(cues(floorAt('needs'))).toEqual([['near_exit'], ['wheelchair_space']]);
    expect(cues(floorAt('needs-hidden'))).toEqual([]);
    expect(cues(floorAt('needs-hidden-tables'))).toEqual([]);
  });
});

describe('the start form', () => {
  const read = (state: StateKey) => {
    const { sheet, system } = floorAt(state);
    if (sheet?.kind !== 'start') throw new Error(`${state} has no form`);
    const { width, length } = readRoom(sheet.draft, system, 'en');

    return [
      sheet.checked.width ? width.kind : sheet.draft.width,
      sheet.checked.length ? length.kind : sheet.draft.length,
    ];
  };

  it.each<[StateKey, string[]]>([
    ['start', ['', '']],
    ['start-errors', ['blank', 'outOfRange']],
    ['presets', ['7.5', '12']],
    ['preset-chosen', ['10', '15']],
    ['size-edited', ['10', '16']],
    ['preset-in-feet', ['32 ft 10 in', '49 ft 3 in']],
    ['size-words', ['unreadable', 'cm']],
    ['size-range', ['cm', 'outOfRange']],
    ['start-keyboard', ['cm', 'blank']],
    ['start-offline', ['10', '15']],
  ])('%s', (state, sides) => {
    expect(read(state)).toEqual(sides);
  });

  it('starts nothing from a size that cannot be', () => {
    for (const state of ['start-errors', 'size-words', 'size-range', 'start-failed'] as const) {
      expect(floorAt(state).server).toBeNull();
      expect(floorAt(state).plan).toBeNull();
    }
  });
});

it('draws every state in every language', () => {
  for (const language of ['en', 'es', 'fr', 'pt'] as const) {
    const speech = speechIn(language);
    for (const state of STATE_KEYS) {
      const { floor } = startOf(state, language);
      const words = [
        barOf(speech, floor)?.words,
        ...(floor.plan?.guests ?? [])
          .slice(0, 3)
          .map((lead) => partyTitle(speech.t, { lead, companions: [] })),
      ].join(' ');

      expect(words).not.toMatch(/\{\{|undefined|seatingRoom\.|seating\./u);
    }
  }
});
