// @vitest-environment jsdom
import { ApiError, type OrganisationEvent, type Seating } from '@soirely/api-client';
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../api.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { type SeatingArrange, useSeatingArrange } from './useSeatingArrange.ts';

vi.mock('../../api.ts', () => ({
  api: {
    changeSeatingSection: vi.fn(),
    addSeatingTable: vi.fn(),
    addSeatingRow: vi.fn(),
    addSingleSeat: vi.fn(),
    arrangeSeating: vi.fn(),
  },
}));
vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});

const LONG = 'Garden-side conservatory tables';
const table = {
  id: 't7',
  name: 'Table 7',
  shape: 'round',
  seats: 8,
  endSeats: 0,
  xCm: 300,
  yCm: 300,
  widthCm: 150,
  lengthCm: 150,
  rotation: 0,
  sectionId: null,
  version: 1,
};
const seatingWith = (name: string, version = 1) =>
  ({
    measurementSystem: 'metric',
    plan: {
      id: 'plan',
      widthCm: 2400,
      lengthCm: 1800,
      version: 1,
      sections: [
        { id: 'garden', name: 'Garden side', colour: 'teal', version: 1 },
        { id: 'stage', name, colour: 'plum', version },
      ],
      tables: [table],
      rows: [],
      singleSeats: [],
    },
  }) as unknown as Seating;
const row = { id: 't7', item: { kind: 'table', one: table } } as unknown as ListRow;
const rows = [row];
const event = { id: 'wedding' } as OrganisationEvent;
const rename = vi.mocked(api.changeSeatingSection);
const place = vi.mocked(api.arrangeSeating);
const tell = vi.fn();
const reload = vi.fn();
const onAdded = vi.fn();
const onSaving = vi.fn();

let root: ReturnType<typeof createRoot>;
let seating: Seating;
let arrange: SeatingArrange;
let editable: boolean;

const adopt = (now: Seating) => {
  seating = now;
};

function Screen() {
  const now = useSeatingArrange({
    event,
    seating,
    rows,
    editable,
    offline: !editable,
    adopt,
    reload,
    tell,
    onSaving,
    onAdded,
  });
  useLayoutEffect(() => {
    arrange = now;
  });

  return null;
}

const draw = () => act(async () => root.render(<Screen />));
const go = async (step: () => unknown) => {
  await act(async () => {
    step();
  });
  await draw();
};
const edit = (id = 'stage') => go(() => arrange.setShows({ kind: 'sectionEdit', id }));
const type = (name: string) => go(() => arrange.typeSectionName(name));
const refusal = () => arrange.refusals['section.stage']?.words;
const refusedByServer = () =>
  new ApiError({ type: 'invalid', title: 'Invalid', status: 422 } as ConstructorParameters<
    typeof ApiError
  >[0]);

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  seating = seatingWith(LONG);
  editable = true;
  rename.mockImplementation(async (_event, _id, changes) => seatingWith(changes.name ?? LONG, 2));
  place.mockImplementation(async () => seating);
  vi.mocked(api.addSeatingTable).mockImplementation(async () => ({ seating, tableId: 't7' }));
  vi.mocked(api.addSeatingRow).mockImplementation(async () => ({ seating, rowId: 'r1' }));
  vi.mocked(api.addSingleSeat).mockImplementation(async () => ({ seating, seatId: 's1' }));
  root = createRoot(document.createElement('div'));
  await draw();
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const refusals = [
  ['blank', ' ', 'seating.sectionBlank'],
  ['too long', 'a'.repeat(41), 'seating.sectionLong'],
  ['already used', 'garden side', 'seating.sectionTaken'],
] as const;

describe('a two-finger turn by the wall (sc-190526)', () => {
  const long = { ...table, shape: 'rectangular', widthCm: 300, lengthCm: 80, yCm: 130 };
  const byTheWall = { id: 't7', item: { kind: 'table', one: long } } as unknown as ListRow;

  it('says it would be outside the room, and saves nothing', async () => {
    await go(() => arrange.turn(byTheWall, 90));

    expect(place).not.toHaveBeenCalled();
    expect(tell.mock.calls).toEqual([[{ tone: 'amber', words: 'seating.outside' }]]);
  });

  it('saves a step that still fits', async () => {
    await go(() => arrange.turn(byTheWall, 180));

    expect(place.mock.calls).toEqual([['wedding', [expect.objectContaining({ rotation: 180 })]]]);
    expect(tell).not.toHaveBeenCalled();
  });
});

describe('closing Edit section from Name (sc-209767)', () => {
  it('saves the name typed and goes back to its row', async () => {
    await edit();
    await type(' Garden-side tables ');
    await go(() => arrange.closeSection());

    expect(rename).toHaveBeenCalledExactlyOnceWith(
      'wedding',
      'stage',
      { name: 'Garden-side tables' },
      1,
    );
    expect([arrange.shows.kind, arrange.backToSection]).toEqual(['room', 'stage']);
    await edit();
    expect([arrange.sectionName, seating.plan?.sections[1]?.name]).toEqual([
      null,
      'Garden-side tables',
    ]);
  });

  it('sends a name once when leaving the field saved it first', async () => {
    let answer: (now: Seating) => void = () => undefined;
    rename.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await edit();
    await type('Garden-side tables');
    await go(() => arrange.applySectionName());
    expect(arrange.shows.kind).toBe('sectionEdit');
    await go(() => arrange.closeSection());
    await go(() => answer(seatingWith('Garden-side tables', 2)));

    expect(rename).toHaveBeenCalledOnce();
    expect(arrange.shows.kind).toBe('room');
  });

  it('sends nothing for a name nobody typed over, though a colleague changed it', async () => {
    await edit();
    seating = seatingWith('Stage side', 2);
    await draw();
    await go(() => arrange.closeSection());

    expect(rename).not.toHaveBeenCalled();
    expect(arrange.shows.kind).toBe('room');
  });

  it.each(refusals)('stays once on a %s name, then keeps the saved one', async (_, name, words) => {
    await edit();
    await type(name);
    await go(() => arrange.closeSection());
    expect([arrange.shows.kind, arrange.sectionName, refusal()]).toEqual([
      'sectionEdit',
      name,
      words,
    ]);

    await go(() => arrange.closeSection());
    expect([arrange.shows.kind, arrange.backToSection]).toEqual(['room', 'stage']);
    expect(rename).not.toHaveBeenCalled();
    await edit();
    expect([arrange.sectionName, refusal()]).toEqual([null, undefined]);
  });

  it.each(refusals)('saves the correction of a %s name', async (_, name) => {
    await edit();
    await type(name);
    await go(() => arrange.closeSection());
    await type('Garden-side tables');
    expect(refusal()).toBeUndefined();
    await go(() => arrange.closeSection());

    expect(rename).toHaveBeenCalledOnce();
    expect(arrange.shows.kind).toBe('room');
  });

  it('takes typing the same refused name again as a new try', async () => {
    await edit();
    await type('Garden side');
    await go(() => arrange.closeSection());
    await type('Garden sid');
    await type('Garden side');
    await go(() => arrange.closeSection());

    expect([arrange.shows.kind, refusal()]).toEqual(['sectionEdit', 'seating.sectionTaken']);
  });

  it('lets go a name already refused on leaving the field', async () => {
    await edit();
    await type('Garden side');
    await go(() => arrange.applySectionName());
    expect(refusal()).toBe('seating.sectionTaken');
    await go(() => arrange.closeSection());

    expect(arrange.shows.kind).toBe('room');
  });

  it('says the server’s refusal in the bar once its form has closed', async () => {
    let refuse: (error: ApiError) => void = () => undefined;
    rename.mockReturnValueOnce(new Promise((_done, fail) => (refuse = fail)));
    await edit();
    await type('Garden-side tables');
    await go(() => arrange.closeSection());
    await go(() => refuse(refusedByServer()));

    expect(tell).toHaveBeenLastCalledWith({ tone: 'amber', words: 'seating.notSaved' });
    await edit();
    expect(refusal()).toBeUndefined();
  });

  it('keeps the server’s refusal beside the field while the form is open', async () => {
    rename.mockRejectedValueOnce(refusedByServer());
    await edit();
    await type('Garden-side tables');
    await go(() => arrange.applySectionName());

    expect(refusal()).toBe('seating.notSaved');
    expect(tell).not.toHaveBeenCalled();
  });

  it('sends nothing offline', async () => {
    await edit();
    await type('Garden-side tables');
    editable = false;
    await draw();
    await go(() => arrange.closeSection());

    expect(rename).not.toHaveBeenCalled();
    expect(arrange.shows.kind).toBe('room');
  });
});

describe('a name typed while the rename before it is unanswered (sc-209767)', () => {
  const SHORT = 'Garden-side tables';
  const names = () => rename.mock.calls.map(([, , changes]) => changes.name);
  const renameTo = async (name: string) => {
    await edit();
    await type(name);
    await go(() => arrange.closeSection());
  };

  it('sends the old name typed back, and ends on it', async () => {
    let answer: (now: Seating) => void = () => undefined;
    rename.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await renameTo(SHORT);
    await renameTo(LONG);
    await go(() => answer(seatingWith(SHORT, 2)));

    expect(names()).toEqual([SHORT, LONG]);
    expect(seating.plan?.sections[1]?.name).toBe(LONG);
  });

  it('sends the same name once', async () => {
    let answer: (now: Seating) => void = () => undefined;
    rename.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await renameTo(SHORT);
    await renameTo(SHORT);
    await go(() => answer(seatingWith(SHORT, 2)));

    expect(names()).toEqual([SHORT]);
  });

  it.each([
    ['refused', 422],
    ['met a colleague’s change', 412],
  ])('compares with the plan again once the rename %s', async (_, status) => {
    rename.mockRejectedValueOnce(
      new ApiError({ type: 'invalid', title: 'Invalid', status } as ConstructorParameters<
        typeof ApiError
      >[0]),
    );
    await renameTo(SHORT);
    await renameTo(LONG);
    expect(names()).toEqual([SHORT]);
    await renameTo(SHORT);

    expect(names()).toEqual([SHORT, SHORT]);
  });

  it.each([SHORT, LONG])('sends %s after the retries ran out', async (name) => {
    vi.useFakeTimers();
    try {
      rename.mockRejectedValueOnce(new Error('offline'));
      rename.mockRejectedValueOnce(new Error('offline'));
      rename.mockRejectedValueOnce(new Error('offline'));
      await renameTo(SHORT);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(arrange.save).toBe('notSaved');
      await renameTo(name);

      expect(names()).toEqual([SHORT, SHORT, SHORT, name]);
      expect(seating.plan?.sections[1]?.name).toBe(name);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a refused name while other writes are answered (sc-209767)', () => {
  it('keeps its error when a colour is saved', async () => {
    await edit();
    await type('Garden side');
    await go(() => arrange.applySectionName());
    await go(() => arrange.write(async () => seatingWith(LONG, 2)));

    expect(refusal()).toBe('seating.sectionTaken');
  });

  it('keeps its error when the name sent before it is saved', async () => {
    let answer: (now: Seating) => void = () => undefined;
    rename.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await edit();
    await type('Garden-side tables');
    await go(() => arrange.applySectionName());
    await type('Garden side');
    await go(() => arrange.applySectionName());
    await go(() => answer(seatingWith('Garden-side tables', 2)));

    expect(refusal()).toBe('seating.sectionTaken');
  });

  it('loses the error of an earlier name once the last one is saved', async () => {
    let refuse: (error: ApiError) => void = () => undefined;
    let answer: (now: Seating) => void = () => undefined;
    rename.mockReturnValueOnce(new Promise((_done, fail) => (refuse = fail)));
    rename.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await edit();
    await type('Garden-side tables');
    await go(() => arrange.applySectionName());
    await type('Terrasse');
    await go(() => arrange.applySectionName());
    await go(() => refuse(refusedByServer()));
    expect(refusal()).toBe('seating.notSaved');
    await go(() => answer(seatingWith('Terrasse', 2)));

    expect(refusal()).toBeUndefined();
  });
});

describe('a write answered after the person moved on (sc-209767)', () => {
  const answers: [string, (answered: ReturnType<SeatingArrange['whenAnswered']>) => unknown][] = [
    ['closes a form', (answered) => answered.closeForm()],
    ['chooses an item', (answered) => answered.choose('t7')],
  ];

  it.each(answers)('leaves another section open when it %s', async (_, land) => {
    await go(() => arrange.setShows({ kind: 'sectionAdd' }));
    const answered = arrange.whenAnswered();
    await go(() => arrange.setShows({ kind: 'room' }));
    await edit();
    await type('Garden-side tables');
    await go(() => land(answered));

    expect([arrange.shows.kind, arrange.sectionName, arrange.chosen]).toEqual([
      'sectionEdit',
      'Garden-side tables',
      null,
    ]);
  });

  it.each(answers)('leaves Add a section open when reopened before it %s', async (_, land) => {
    await go(() => arrange.setShows({ kind: 'sectionAdd' }));
    const answered = arrange.whenAnswered();
    await go(() => arrange.setShows({ kind: 'room' }));
    await go(() => arrange.setShows({ kind: 'sectionAdd' }));
    await go(() => land(answered));

    expect(arrange.shows.kind).toBe('sectionAdd');
  });

  it('closes the form it was sent from', async () => {
    await edit();
    const answered = arrange.whenAnswered();
    await go(() => answered.closeForm());

    expect(arrange.shows.kind).toBe('room');
  });

  it('closes the form reopened on the same section', async () => {
    await edit();
    const answered = arrange.whenAnswered();
    await go(() => arrange.closeSection());
    await edit();
    await go(() => answered.closeForm());

    expect(arrange.shows.kind).toBe('room');
  });

  it('leaves a form open on a different section', async () => {
    await edit();
    const answered = arrange.whenAnswered();
    await edit('garden');
    await go(() => answered.closeForm());

    expect(arrange.shows).toEqual({ kind: 'sectionEdit', id: 'garden' });
  });

  it('chooses the item where no form is open', async () => {
    const answered = arrange.whenAnswered();
    await go(() => answered.choose('t7'));

    expect(arrange.chosen).toBe('t7');
  });
});

const ways: [string, () => unknown, string | null][] = [
  ['a tap on a table', () => arrange.choose('t7'), 't7'],
  ['a tap on a chair', () => arrange.chooseChair('t7', 1), 't7'],
  ['a tap on the floor or on Seat', () => arrange.choose(null), null],
  ['a drag of a table', () => arrange.move(row, [600, 600]), 't7'],
  ['Add table', () => arrange.startPlacing('round'), null],
  ['Add row', () => arrange.addRow(), 'r1'],
  ['Add seat', () => arrange.addSeat(), 's1'],
];

describe('every other way out of Edit section (sc-209767)', () => {
  it.each(ways)('saves the name on %s', async (_, leave, chosen) => {
    await edit();
    await type('Garden-side tables');
    await go(leave);

    expect(rename).toHaveBeenCalledOnce();
    expect([arrange.shows.kind, arrange.chosen, arrange.backToSection]).toEqual([
      'room',
      chosen,
      null,
    ]);
  });

  it.each(ways)('stays once for a refused name on %s, then leaves', async (_, leave, chosen) => {
    await edit();
    await type('Garden side');
    await go(leave);
    expect([arrange.shows.kind, arrange.chosen, arrange.placing, refusal()]).toEqual([
      'sectionEdit',
      null,
      null,
      'seating.sectionTaken',
    ]);
    expect(api.addSeatingRow).not.toHaveBeenCalled();
    expect(api.addSingleSeat).not.toHaveBeenCalled();

    await go(leave);
    expect([arrange.shows.kind, arrange.chosen]).toEqual(['room', chosen]);
    expect(rename).not.toHaveBeenCalled();
  });

  it('tells the caller whether it left', async () => {
    await edit();
    await type('Garden side');
    const left: boolean[] = [];
    await go(() => left.push(arrange.choose(null)));
    await go(() => left.push(arrange.choose(null)));

    expect(left).toEqual([false, true]);
  });

  it('keeps a dragged table where it was dropped when the name is refused', async () => {
    await edit();
    await type('Garden side');
    await go(() => arrange.move(row, [600, 600]));

    expect(place).toHaveBeenCalledOnce();
    expect(arrange.shows.kind).toBe('sectionEdit');
  });

  describe('with a table being placed', () => {
    const landing: [string, () => unknown][] = [
      ['at the centre', () => arrange.placeCentre()],
      ['on the floor', () => arrange.placeAt([600, 600])],
    ];

    it.each(landing)('waits once on a refused name before it lands %s', async (_, land) => {
      await go(() => arrange.startPlacing('round'));
      await edit();
      await type('Garden side');
      await go(land);
      expect(api.addSeatingTable).not.toHaveBeenCalled();
      expect([arrange.shows.kind, arrange.placing?.shape]).toEqual(['sectionEdit', 'round']);

      await go(land);
      expect(api.addSeatingTable).toHaveBeenCalledOnce();
      expect([arrange.shows.kind, arrange.placing, arrange.chosen]).toEqual(['room', null, 't7']);
    });

    it('lands without closing the form while Place another is ticked', async () => {
      await go(() => arrange.startPlacing('round'));
      await go(() => arrange.setAnother(true));
      await edit();
      await type('Garden side');
      await go(() => arrange.placeAt([600, 600]));

      expect(api.addSeatingTable).toHaveBeenCalledOnce();
      expect([arrange.shows.kind, arrange.sectionName, arrange.chosen, refusal()]).toEqual([
        'sectionEdit',
        'Garden side',
        null,
        undefined,
      ]);
      expect(onAdded).not.toHaveBeenCalled();
    });
  });

  it('brings the row back once, not again after a table is chosen and let go', async () => {
    await edit();
    await go(() => arrange.closeSection());
    expect(arrange.backToSection).toBe('stage');
    await go(() => arrange.choose('t7'));
    await go(() => arrange.choose(null));

    expect([arrange.shows.kind, arrange.backToSection]).toEqual(['room', null]);
  });
});

describe('a table added to the floor (sc-190526)', () => {
  it.each([
    [true, { xCm: 440, yCm: 390 }],
    [false, { xCm: 437, yCm: 391 }],
  ])('adds a tapped table at its point in one request, Snap to grid %s', async (on, at) => {
    await go(() => arrange.setSnapOn(on));
    await go(() => arrange.startPlacing('round'));
    await go(() => arrange.placeAt([437.3, 391.2]));

    expect(api.addSeatingTable).toHaveBeenCalledExactlyOnceWith('wedding', 'round', at);
    expect(place).not.toHaveBeenCalled();
    expect(arrange.chosen).toBe('t7');
  });

  it('holds a tapped table at the wall where the grid would put it through', async () => {
    await go(() => adopt({ ...seating, measurementSystem: 'us' }));
    await go(() => arrange.startPlacing('round'));
    await go(() => arrange.placeAt([142, 600]));

    expect(api.addSeatingTable).toHaveBeenCalledExactlyOnceWith('wedding', 'round', {
      xCm: 140,
      yCm: 594,
    });
  });

  it('leaves where a table goes to the server for Place at the centre', async () => {
    await go(() => arrange.startPlacing('round'));
    await go(() => arrange.placeCentre());

    expect(api.addSeatingTable).toHaveBeenCalledExactlyOnceWith('wedding', 'round', undefined);
  });
});
