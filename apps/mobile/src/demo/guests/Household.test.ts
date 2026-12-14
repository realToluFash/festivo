import { describe, expect, it } from 'vitest';

import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { HOUSEHOLD_STATES, areaStart, guestOf, guestsAt } from './GuestsModel.ts';
import { CHIEF, GUESTS, TODAY } from './GuestsSample.ts';
import {
  HW,
  asHouseholdReply,
  householdCount,
  householdRows,
  householdTicks,
  isHousehold,
  ownState,
  recordRefusal,
  recordedHousehold,
  removeRefusal,
} from './Household.ts';

const single = GUESTS.find((g) => g.key === 'musa');
if (single == null) throw new Error('musa');

describe('a household in the details', () => {
  it('is a household only when the web set the switch and it has places', () => {
    expect(isHousehold(CHIEF)).toBe(true);
    expect(isHousehold(single)).toBe(false);
    expect(isHousehold({ ...CHIEF, companions: [] })).toBe(false);
  });

  it('lists the named guest first, in their own state, as the Chief case: 3 of 4 coming', () => {
    expect(householdRows(CHIEF).map((row) => [row.name, row.kind, row.holder])).toEqual([
      ['Chief Okonkwo-Williams', 'notcoming', true],
      ['Mrs Adaeze Okonkwo-Williams', 'coming', false],
      ['Kamsi Okonkwo-Williams', 'coming', false],
      ['Guest of Chief Okonkwo-Williams', 'coming', false],
    ]);
    const { coming, people } = householdCount(CHIEF);
    expect(HW.ofComing(coming, people)).toBe('3 of 4 coming');
  });

  it('shows everyone Not coming for a household that is Not coming: 0 of 4', () => {
    const g = asHouseholdReply(CHIEF, 'notcoming');
    expect(householdRows(g).every((row) => row.kind === 'notcoming')).toBe(true);
    expect(g.notComingByGuest).toBeUndefined();
    expect(householdCount(g)).toEqual({ coming: 0, people: 4 });
  });

  it('shows the named guest Not sure yet and the companions Held while the household is Not sure yet', () => {
    const g = asHouseholdReply(CHIEF, 'maybe');
    expect(g.notComingByGuest).toBeUndefined();
    expect(householdRows(g).map((row) => row.kind)).toEqual(['maybe', 'held', 'held', 'held']);
  });

  it('reads the named guest as Coming in a Coming household with no mark stored', () => {
    const { notComingByGuest: _, ...unmarked } = CHIEF;
    expect(ownState(unmarked)).toBe('coming');
  });
});

describe('Record a reply on a household', () => {
  it('starts with the named guest first, each at their state: the Chief unticked', () => {
    expect(householdTicks(CHIEF)).toEqual([false, true, true, true]);
  });

  it('starts a household Not sure yet at each person’s last choice', () => {
    expect(householdTicks(asHouseholdReply(CHIEF, 'maybe'))).toEqual([true, true, true, true]);
  });

  it('refuses Coming with every row unticked, and nothing else', () => {
    expect(recordRefusal('coming', [false, false, false, false])).toBe(
      'Tick who is coming, or choose Not coming.',
    );
    expect(recordRefusal('coming', [false, true, false, false])).toBeNull();
    expect(recordRefusal('notcoming', [false, false, false, false])).toBeNull();
    expect(recordRefusal('maybe', [false, false, false, false])).toBeNull();
    expect(recordRefusal(null, [false, false])).toBeNull();
  });

  it('records Coming as the household’s reply, and each person by their tick', () => {
    const g = recordedHousehold(CHIEF, 'coming', 'By phone', [true, false, true, true], TODAY);
    expect(g.kind).toBe('coming');
    expect(g.recorded).toEqual({ how: 'By phone', day: TODAY });
    expect(householdRows(g).map((row) => row.kind)).toEqual([
      'coming',
      'notcoming',
      'coming',
      'coming',
    ]);
    expect(g.invitedAsHousehold).toBe(true);
  });

  it('records the Chief case: the named guest Not coming in a Coming household', () => {
    const g = recordedHousehold(CHIEF, 'coming', 'In person', [false, true, true, true], TODAY);
    expect(g.notComingByGuest).toBe(true);
    expect(householdCount(g)).toEqual({ coming: 3, people: 4 });
  });

  it('records Not coming for everyone, whatever the ticks', () => {
    const g = recordedHousehold(CHIEF, 'notcoming', 'By phone', [true, true, true, true], TODAY);
    expect(householdRows(g).every((row) => row.kind === 'notcoming')).toBe(true);
  });
});

describe('Remove on a household companion, in Edit', () => {
  const oneLeft = asHouseholdReply(CHIEF, 'coming', [false, true, false, false]);
  const kinds = (g: typeof CHIEF) => g.companions.map((c) => c.kind);

  it('refuses removing the last person on Coming while the named guest is Not coming', () => {
    expect(removeRefusal(oneLeft, kinds(oneLeft), 0)).toBe(
      'Chief Okonkwo-Williams’s household is coming without them. Change the reply first.',
    );
  });

  it('lets a companion on Not coming go, and one of several on Coming', () => {
    expect(removeRefusal(oneLeft, kinds(oneLeft), 1)).toBeNull();
    expect(removeRefusal(CHIEF, kinds(CHIEF), 0)).toBeNull();
  });

  it('counts what is left in the form, so the third of three on Coming is refused', () => {
    expect(removeRefusal(CHIEF, ['coming'], 0)).not.toBeNull();
  });

  it('refuses nothing when the named guest is Coming, the household isn’t, or it isn’t a household', () => {
    const holderComing = asHouseholdReply(CHIEF, 'coming', [true, true, false, false]);
    expect(removeRefusal(holderComing, kinds(holderComing), 0)).toBeNull();
    expect(removeRefusal(asHouseholdReply(CHIEF, 'notcoming'), ['notcoming'], 0)).toBeNull();
    expect(removeRefusal({ ...oneLeft, invitedAsHousehold: false }, kinds(oneLeft), 0)).toBeNull();
  });
});

describe('the household states in the demo', () => {
  const chief = (state: (typeof HOUSEHOLD_STATES)[number]) => {
    const g = guestsAt(state).find((one) => one.key === guestOf(state));
    if (g == null) throw new Error(state);
    return g;
  };

  it('opens each on the Chief, from its own link in the list', () => {
    for (const state of HOUSEHOLD_STATES) {
      expect(chief(state).name).toBe('Chief Okonkwo-Williams');
      expect(GUESTS_BOARDS.map((board) => board.href)).toContain(`/demo/guests?state=${state}`);
    }
  });

  it('draws each reply the state names', () => {
    expect(householdCount(chief('household'))).toEqual({ coming: 3, people: 4 });
    expect(chief('householdNotComing').kind).toBe('notcoming');
    expect(ownState(chief('householdNotSure'))).toBe('maybe');
    expect(householdCount(chief('editHouseholdRefused'))).toEqual({ coming: 1, people: 4 });
  });

  it('opens Record a reply and Edit over the details, offline only where it says so', () => {
    expect(areaStart('recordHousehold')).toMatchObject({ overlay: 'record', offline: false });
    expect(areaStart('recordHouseholdOffline')).toMatchObject({ overlay: 'record', offline: true });
    expect(areaStart('editHouseholdRefused').overlay).toBe('edit');
    expect(areaStart('household').overlay).toBeNull();
  });
});
