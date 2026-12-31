import { type PickedPerson, savedAs } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  type Guest,
  byName,
  countsOf,
  stateOf,
  totalsOf,
  viewOf,
} from '../guestList/guestListRules.ts';
import { SORTED } from '../guestList/guestListSample.ts';
import {
  type Batch,
  REVIEWING,
  type Row,
  type Saving,
  answered,
  askWidth,
  askWidths,
  batchOf,
  changed,
  fieldsOf,
  goneFrom,
  judged,
  leaving,
  leftFor,
  listedOf,
  locked,
  madeFrom,
  inOneColumn,
  landsAt,
  matchesOf,
  nextToFix,
  numberChosen,
  offeredAt,
  peopleAdded,
  putBack,
  readContacts,
  readPasted,
  received,
  removeSaid,
  removed,
  rowEnd,
  sent,
  summaryOf,
  visit,
} from './addingGuestsRules.ts';
import {
  MANY,
  ONLY_ADANNA,
  ONLY_FUNMI,
  ONLY_KWAME,
  PASTED_SIX,
  PLACES,
  SAME_NAME,
  SIX,
  SIX_FIXED,
  withFunmi,
} from './addingGuestsSample.ts';

const LISTED = listedOf(SORTED);
const NOBODY = listedOf([]);

function called(...names: string[]): PickedPerson[] {
  return names.map((name) => ({ name, numbers: [], email: null }));
}

function rowsOf(people: readonly PickedPerson[], listed = LISTED): Row[] {
  return readContacts(people, listed, PLACES).rows;
}

function keyAt(rows: readonly Row[], at: number): string {
  const row = rows[at];
  if (row == null) throw new Error(`no row ${at}`);

  return row.key;
}

function guest(name: string, companions: readonly (string | null)[] = []): Guest {
  return {
    id: name,
    name,
    reply: 'coming',
    invited: true,
    group: null,
    allergies: [],
    needs: [],
    companions: companions.map((one, at) => ({ id: `${name}.${at}`, name: one, allergies: [] })),
    changed: false,
  };
}

describe('a name already on the guest list', () => {
  it('matches a guest, with the name, the reply and the group', () => {
    const [match] = matchesOf(rowsOf(ONLY_KWAME), LISTED);

    expect(match).toEqual({
      kind: 'list',
      entries: [{ kind: 'guest', name: 'Kwame Mensah', state: 'coming', group: 'Groom’s side' }],
    });
  });

  it('matches a named companion, with whose companion they are', () => {
    const [match] = matchesOf(rowsOf(ONLY_ADANNA), LISTED);

    expect(match).toEqual({
      kind: 'list',
      entries: [{ kind: 'companion', name: 'Adanna Nwosu', host: 'Dr Emeka Nwosu' }],
    });
  });

  it('gives an entry for each match and still counts the row once', () => {
    const listed = listedOf(withFunmi());
    const rows = rowsOf(ONLY_FUNMI, listed);
    const [match] = matchesOf(rows, listed);

    expect(match).toEqual({
      kind: 'list',
      entries: [
        { kind: 'guest', name: 'Funmi Ogunlesi', state: 'coming', group: 'Old school friends' },
        { kind: 'companion', name: 'Funmi Ogunlesi', host: 'Adebayo Ogunlesi' },
      ],
    });
    expect(summaryOf(judged(rows, listed)).listed).toBe(1);
  });

  it('ignores case, accents and spacing', () => {
    const listed = listedOf([guest('Inês Duarte', ['Zoë Martin'])]);

    expect(
      matchesOf(rowsOf(called('INES  duarte ', 'zoe martin'), listed), listed).map(
        (one) => one?.kind,
      ),
    ).toEqual(['list', 'list']);
  });

  it('is never made by a companion with no name yet, or by a row with none', () => {
    const listed = listedOf([guest('Ada Obi', [null])]);

    expect(matchesOf(rowsOf(called(''), listed), listed)).toEqual([null]);
  });

  it('starts left out and open, and is counted only once it is included', () => {
    const rows = rowsOf(SIX_FIXED);
    const kwame = keyAt(rows, 3);

    expect(rows.map((row) => row.open)).toEqual([false, false, false, true, false, false]);
    expect(summaryOf(judged(rows, LISTED))).toMatchObject({ guests: 5, listed: 1, people: 7 });
    const ticked = changed(rows, kwame, { anyway: true }, LISTED);
    expect(summaryOf(judged(ticked, LISTED))).toMatchObject({ guests: 6, listed: 1, people: 8 });
    const cleared = changed(ticked, kwame, { anyway: false }, LISTED);
    expect(summaryOf(judged(cleared, LISTED)).guests).toBe(5);
  });

  it('has every picked row of that name follow it, the first included', () => {
    const rows = rowsOf(called('Kwame Mensah', 'kwame mensah'));

    expect(judged(rows, LISTED).map((one) => [one.match?.kind, one.included])).toEqual([
      ['list', false],
      ['list', false],
    ]);
  });
});

describe('a name twice in one pick', () => {
  it('leaves the later row out and names the first row’s place', () => {
    const all = judged(rowsOf(SAME_NAME), LISTED);

    expect(all.map((one) => one.included)).toEqual([true, false, true]);
    expect(all[1]?.match).toEqual({ kind: 'pick', firstRow: 1 });
    expect(summaryOf(all)).toMatchObject({ same: 1, listed: 0, guests: 2 });
  });

  it('compares names without case or accents', () => {
    const rows = rowsOf(called('Zoë Obi', 'ZOE OBI'), NOBODY);

    expect(judged(rows, NOBODY).map((one) => one.included)).toEqual([true, false]);
    const both = changed(rows, keyAt(rows, 1), { anyway: true }, NOBODY);
    expect(summaryOf(judged(both, NOBODY)).guests).toBe(2);
  });

  it('lets the next one in when the first is removed or renamed', () => {
    const rows = rowsOf(SAME_NAME);
    const gone = removed(rows, keyAt(rows, 0), LISTED);
    const renamed = changed(rows, keyAt(rows, 0), { name: 'Ifeoma C' }, LISTED);

    expect(judged(gone, LISTED).map((one) => one.included)).toEqual([true, true]);
    expect(judged(renamed, LISTED).map((one) => one.included)).toEqual([true, true, true]);
  });

  it('follows the first row as it moves up the review', () => {
    const rows = rowsOf(called('Ada', 'Bola', 'Bola'), NOBODY);

    expect(matchesOf(removed(rows, keyAt(rows, 0), NOBODY), NOBODY)[1]).toEqual({
      kind: 'pick',
      firstRow: 1,
    });
  });
});

describe('a name changed in the review', () => {
  it('starts a new match left out, whatever was ticked before', () => {
    const rows = rowsOf(ONLY_KWAME);
    const key = keyAt(rows, 0);
    const ticked = changed(rows, key, { anyway: true }, LISTED);
    const other = changed(ticked, key, { name: 'Adanna Nwosu' }, LISTED);

    expect(judged(other, LISTED)[0]).toMatchObject({ included: false, match: { kind: 'list' } });
  });

  it('forgets the tick when the name matches nobody any more', () => {
    const rows = rowsOf(ONLY_KWAME);
    const key = keyAt(rows, 0);
    const ticked = changed(rows, key, { anyway: true }, LISTED);
    const away = changed(ticked, key, { name: 'Kwame M' }, LISTED);
    const back = changed(away, key, { name: 'Kwame Mensah' }, LISTED);

    expect(judged(away, LISTED)[0]?.included).toBe(true);
    expect(judged(back, LISTED)[0]?.included).toBe(false);
  });

  it('keeps the tick while only its case or spacing changes', () => {
    const rows = rowsOf(ONLY_KWAME);
    const key = keyAt(rows, 0);
    const ticked = changed(rows, key, { anyway: true }, LISTED);

    expect(
      judged(changed(ticked, key, { name: 'Kwame  MENSAH' }, LISTED), LISTED)[0]?.included,
    ).toBe(true);
  });

  it('opens a closed row that another row’s new name has matched', () => {
    const rows = rowsOf(called('Ada', 'Bola'), NOBODY);
    const after = changed(rows, keyAt(rows, 0), { name: 'Bola' }, NOBODY);

    expect(after.map((row) => row.open)).toEqual([false, true]);
    expect(judged(after, NOBODY).map((one) => one.included)).toEqual([true, false]);
  });
});

describe('what counts', () => {
  it('counts what a review of six has to say', () => {
    expect(summaryOf(judged(rowsOf(SIX), LISTED))).toEqual({
      fix: 3,
      listed: 1,
      same: 0,
      guests: 5,
      places: 2,
      people: 7,
    });
  });

  it('is not held up by a row left out, its companion place included', () => {
    const rows = rowsOf([...called('Kwame Mensah'), ...called('Ada Obi')]);
    const wrong = changed(rows, keyAt(rows, 0), { email: 'no', places: 1 }, LISTED);

    expect(summaryOf(judged(wrong, LISTED))).toMatchObject({ fix: 0, guests: 1, people: 1 });
    const included = changed(wrong, keyAt(rows, 0), { anyway: true }, LISTED);
    expect(summaryOf(judged(included, LISTED))).toMatchObject({ fix: 1, guests: 2, people: 3 });
  });

  it('starts rows to fix open and ready ones as one line', () => {
    expect(rowsOf(SIX).map((row) => row.open)).toEqual([false, false, true, true, true, true]);
  });

  it('reviews the first 250 of 312, and says how many are left', () => {
    const { rows } = readContacts(MANY, LISTED, PLACES);

    expect([rows.length, MANY.length]).toEqual([250, 312]);
    expect(summaryOf(judged(rows, LISTED))).toEqual({
      fix: 3,
      listed: 1,
      same: 0,
      guests: 249,
      places: 2,
      people: 251,
    });
    expect(rows.filter((row) => row.open)).toHaveLength(4);
  });
});

describe('Remove, read aloud', () => {
  it('is the name alone while no other row has it', () => {
    expect(removeSaid(rowsOf(SAME_NAME), 2)).toEqual({ kind: 'name', name: 'Sade Okonkwo' });
  });

  it('has the row’s place on every row that shares a name', () => {
    const rows = rowsOf(SAME_NAME);

    expect([removeSaid(rows, 0), removeSaid(rows, 1)]).toEqual([
      { kind: 'nameAndRow', name: 'Ifeoma Chukwu', row: 1 },
      { kind: 'nameAndRow', name: 'Ifeoma Chukwu', row: 2 },
    ]);
  });

  it('is the row’s place where there is no name', () => {
    expect(removeSaid(rowsOf(SIX), 5)).toEqual({ kind: 'row', row: 6 });
  });

  it('is worked out again after a removal and an edit', () => {
    const six = rowsOf(SIX);
    expect(removeSaid(removed(six, keyAt(six, 0), LISTED), 4)).toEqual({ kind: 'row', row: 5 });

    const same = rowsOf(SAME_NAME);
    const renamed = changed(same, keyAt(same, 0), { name: 'Ifeoma C' }, LISTED);
    expect(removeSaid(renamed, 1)).toEqual({ kind: 'name', name: 'Ifeoma Chukwu' });
  });
});

describe('a row put back (AG-08)', () => {
  const [bimpe, kofi, , kwame] = readContacts(SIX, LISTED, PLACES).rows;
  const again = (rows: readonly Row[], key: string | undefined, listed = LISTED) => {
    const gone = goneFrom(rows, key ?? '', listed);

    return (rest: readonly Row[], now = listed) => (gone == null ? null : putBack(rest, gone, now));
  };

  it('is where it was, with what was typed, its places and its tick', () => {
    const rows = [
      ...[bimpe, kofi].flatMap((row) => row ?? []),
      { ...(kwame as Row), number: '20 7946 0999', places: 2, anyway: true },
    ];
    const back = again(rows, kwame?.key)(removed(rows, kwame?.key ?? '', LISTED));

    expect(back).toEqual(rows);
  });

  it('starts left out where its name has since come onto the list or into the pick', () => {
    const rows = readContacts(SIX, NOBODY).rows;
    const rest = removed(rows, rows[3]?.key ?? '', NOBODY);
    const onList = again(rows, rows[3]?.key, NOBODY)(rest, LISTED);
    const inPick = again(
      rows,
      rows[3]?.key,
      NOBODY,
    )(changed(rest, rows[0]?.key ?? '', { name: 'Kwame Mensah' }, NOBODY));

    expect([onList, inPick].map((all) => all?.[3])).toMatchObject([
      { name: 'Kwame Mensah', anyway: false, open: true },
      { name: 'Kwame Mensah', anyway: false, open: true },
    ]);
  });

  it('has a later row of its name left out again', () => {
    const rows = readContacts(SAME_NAME, NOBODY).rows;
    const rest = removed(rows, rows[0]?.key ?? '', NOBODY);
    expect(judged(rest, NOBODY).map((one) => one.included)).toEqual([true, true]);
    const back = again(rows, rows[0]?.key, NOBODY)(rest) ?? [];

    expect(judged(back, NOBODY).map((one) => one.included)).toEqual([true, false, true]);
  });
});

describe('Next', () => {
  const rows = rowsOf(SIX);

  it('goes through the rows to fix in order and round to the first', () => {
    const all = judged(rows, LISTED);
    const visited: (string | null)[] = [];
    let last = null;
    for (let press = 0; press < 4; press += 1) {
      const key = nextToFix(all, last);
      visited.push(key);
      last = key == null ? null : visit(all, key);
    }

    expect(visited).toEqual([2, 4, 5, 2].map((at) => keyAt(rows, at)));
  });

  it('skips a row once it is fixed', () => {
    const last = visit(judged(rows, LISTED), keyAt(rows, 2));
    const fixed = changed(rows, keyAt(rows, 4), { email: '' }, LISTED);

    expect(nextToFix(judged(fixed, LISTED), last)).toBe(keyAt(rows, 5));
  });

  it('goes on from where a removed row was', () => {
    const last = visit(judged(rows, LISTED), keyAt(rows, 4));

    expect(nextToFix(judged(removed(rows, keyAt(rows, 4), LISTED), LISTED), last)).toBe(
      keyAt(rows, 5),
    );
  });

  it('has nowhere to go when nothing is left to fix', () => {
    expect(nextToFix(judged(rowsOf(SIX_FIXED), LISTED), null)).toBeNull();
  });
});

describe('Choose a number', () => {
  const kofi = rowsOf(SIX)[1] as Row;

  it('opens on the number the row holds', () => {
    expect(kofi).toMatchObject({ country: 'GH', number: '24 412 8890' });
    expect(offeredAt(kofi)).toBe(0);
  });

  it('opens on nothing for a blank field or a number the contact does not offer', () => {
    expect(offeredAt({ ...kofi, number: '  ' })).toBeNull();
    expect(offeredAt({ ...kofi, number: '24 412 8891' })).toBeNull();
    expect(offeredAt({ ...kofi, country: 'GB' })).toBeNull();
  });

  it('knows an offered number typed another way', () => {
    expect(offeredAt({ ...kofi, number: '030 221 0045' })).toBe(1);
  });

  it('gives the row the number and the line the one it describes', () => {
    const typed = { ...kofi, number: '24 412 8891' };
    const after = { ...typed, ...numberChosen(typed, 2) };

    expect(savedAs(after)).toBe('+233 30 277 1180');
    expect(offeredAt(after)).toBe(2);
  });

  it('keeps a number that cannot be read as it was written', () => {
    expect(fieldsOf('0151 23')).toEqual({ country: 'GB', number: '0151 23' });
  });
});

describe('the save', () => {
  const all = judged(rowsOf(SIX_FIXED), LISTED);
  const adding = () => sent(REVIEWING, () => batchOf(all, 'one'));

  it('sends only the rows included', () => {
    expect(batchOf(all, 'one').rows.map((row) => row.name)).toEqual([
      'Bimpe Adeyemi',
      'Dr Kofi Asante',
      'Hannah Weber',
      'Mariam Diallo',
      'Nkechi Eze',
    ]);
  });

  it('leaves the rows editable after a refusal, or offline before it was sent', () => {
    for (const [reply, trouble] of [
      ['refused', 'refused'],
      ['unsent', 'offline'],
    ] as const) {
      const after = answered(adding(), reply);
      expect(after).toEqual({ at: 'review', trouble });
      expect(locked(after)).toBe(false);
    }
  });

  it('holds the rows from the press of Add until the answer', () => {
    expect(locked(REVIEWING)).toBe(false);
    expect(locked(adding())).toBe(true);
  });

  it('freezes the rows with no answer, and sends the same save again', () => {
    const lost = answered(adding(), 'lost');
    expect(lost).toMatchObject({ at: 'unconfirmed', replay: true, batch: { key: 'one' } });
    expect(locked(lost)).toBe(true);

    const again = sent(lost, () => batchOf(all, 'two'));
    expect(again).toMatchObject({ at: 'adding', again: true, batch: { key: 'one' } });
    expect(answered(again, 'running')).toEqual(lost);
    expect(answered(again, 'refused')).toEqual({ at: 'review', trouble: 'refused' });
  });

  it('still does not know, when a retry never left the phone', () => {
    const again = sent(answered(adding(), 'lost'), () => batchOf(all, 'two'));

    expect(answered(again, 'unsent')).toMatchObject({ at: 'unconfirmed', replay: true });
  });

  it('has nothing to send once its key is spent', () => {
    const spent = answered(adding(), 'spent');

    expect(spent).toMatchObject({ at: 'unconfirmed', replay: false });
    expect(sent(spent, () => batchOf(all, 'two'))).toBe(spent);
  });

  it('is not sent twice by a second press', () => {
    const first = adding();

    expect(sent(first, () => batchOf(all, 'two'))).toBe(first);
  });

  it('asks before it is left, unless there is nothing to lose', () => {
    expect(leaving(REVIEWING, 6)).toBe('discard');
    expect(leaving(REVIEWING, 0)).toBe('close');
    expect(leaving(adding(), 6)).toBe('wait');
    expect(leaving(answered(adding(), 'lost'), 6)).toBe('unconfirmed');
    expect(leaving(answered(adding(), 'spent'), 6)).toBe('unconfirmed');
  });

  it('goes back to where the review was opened, and to Guests from an unconfirmed save', () => {
    for (const from of ['form', 'list'] as const) {
      expect([leftFor('discard', from), leftFor('close', from)]).toEqual([from, from]);
      expect(leftFor('unconfirmed', from)).toBe('list');
    }
  });
});

describe('a reply lost after the save, from the review’s list', () => {
  interface Turn {
    saving: Saving;
    guests: readonly Guest[];
  }
  const all = judged(rowsOf(SIX_FIXED), LISTED);
  const press = (turn: Turn, key: string, reply: Parameters<typeof answered>[1]): Turn => {
    const saving = sent(turn.saving, () => batchOf(all, key));
    const guests =
      saving.at === 'adding' && reply !== 'refused' && reply !== 'unsent'
        ? received(turn.guests, saving.batch)
        : turn.guests;

    return { saving: answered(saving, reply), guests };
  };

  it('leaves five guests, seven people and one confirmation after two retries', () => {
    const turns: Turn[] = [{ saving: REVIEWING, guests: SORTED }];
    for (const [key, reply] of [
      ['one', 'lost'],
      ['two', 'running'],
      ['three', 'saved'],
    ] as const)
      turns.push(press(turns[turns.length - 1] as Turn, key, reply));
    const { guests } = turns[turns.length - 1] as Turn;
    const added = guests.filter((one) => !SORTED.includes(one));

    expect(added.map((one) => one.id).sort()).toEqual([1, 2, 3, 4, 5].map((at) => `one.${at}`));
    expect(peopleAdded(added)).toBe(7);
    expect(guests).toEqual(byName(guests));
    expect(turns.filter((turn) => turn.saving.at === 'added')).toHaveLength(1);
    expect(turns.at(-1)?.saving).toMatchObject({ at: 'added', batch: { key: 'one' } });
  });

  it('adds again for a new batch after a confirmed one', () => {
    const first = press({ saving: REVIEWING, guests: SORTED }, 'one', 'saved');
    const second = press({ saving: REVIEWING, guests: first.guests }, 'two', 'saved');

    expect(second.guests).toHaveLength(SORTED.length + 10);
  });
});

describe('after adding', () => {
  const batch: Batch = batchOf(judged(rowsOf(SIX_FIXED), LISTED), 'one');
  const after = byName([...SORTED, ...madeFrom(batch)]);

  it('is 1,005 guests, 1,193 people and 65 not yet invited', () => {
    expect(totalsOf(SORTED)).toEqual({ guests: 1000, people: 1186, notYetInvited: 60 });
    expect(totalsOf(after)).toEqual({ guests: 1005, people: 1193, notYetInvited: 65 });
    expect(countsOf(after)).toMatchObject({ all: 1005, notYetInvited: 65, invited: 940 });
  });

  it('has the five under Not yet invited, and every guest who was there as they were', () => {
    const names = new Set(viewOf(after, 'notYetInvited', '').rows.map((row) => row.guest.name));

    for (const row of batch.rows) expect(names.has(row.name)).toBe(true);
    for (const one of SORTED) expect(after).toContain(one);
  });

  it('gives a companion place no name, so it matches nobody later', () => {
    const listed = listedOf(after);
    const bimpe = after.find((one) => one.name === 'Bimpe Adeyemi');

    expect(bimpe?.companions.map((one) => one.name)).toEqual([null, null]);
    expect(stateOf(bimpe as Guest)).toBe('notYetInvited');
    expect(judged(rowsOf(SIX_FIXED, listed), listed).every((one) => !one.included)).toBe(true);
  });
});

describe('a pasted list', () => {
  it('is read as six guests, each of them ready', () => {
    const { rows, lastKept } = readPasted(PASTED_SIX, LISTED);

    expect(lastKept).toBeNull();
    expect(rows.map((row) => row.name)).toEqual([
      'Bimpe Adeyemi',
      'Dr Kofi Asante',
      'Hannah Weber',
      'Mariam Diallo',
      'Nkechi Eze',
      'Sade Okonkwo',
    ]);
    expect(summaryOf(judged(rows, LISTED))).toEqual({
      fix: 0,
      listed: 0,
      same: 0,
      guests: 6,
      places: 2,
      people: 8,
    });
  });
});

describe('the review at the largest text sizes (AG-01)', () => {
  it('is one column once the list would keep less than 240', () => {
    expect(inOneColumn({ room: 647, bar: 90, foot: 317 })).toBe(false);
    expect(inOneColumn({ room: 647, bar: 90, foot: 318 })).toBe(true);
  });

  it('has one width for a question on a phone or in a narrow window, and more on an iPad (AG-09)', () => {
    expect([375, 440, 460].map(askWidths)).toEqual([[335], [400], [400, 420]]);
    expect(askWidths(834)).toEqual([400, 480, 600, 720, 794]);
    expect(askWidths(1194)).toEqual([400, 480, 600, 720, 840, 960, 1080, 1154]);
    expect(askWidths(1000)).toEqual([400, 480, 600, 720, 840, 960]);
  });

  it('takes the least at which it stands whole, once every lesser one is known not to', () => {
    const widths = askWidths(834);
    const tall = { 400: 1700, 480: 1500, 600: 1138, 720: 892, 794: 892 };

    expect(askWidth(widths, tall, 1138)).toBe(600);
    expect(askWidth(widths, tall, 1137)).toBe(720);
    expect(askWidth(widths, tall, 891)).toBe(400);
    expect(askWidth(widths, {}, 1138)).toBeNull();
    expect(askWidth(widths, { 720: 892, 794: 892 }, 1138)).toBeNull();
    expect(askWidth(widths, { 400: 300 }, 1138)).toBe(400);
  });

  it('ends a row to fix with Next, and the last with the way to the end, each kept once it is fixed for as long as it is open', () => {
    const all = judged(rowsOf(SIX), LISTED);
    const hannah = all[2] as (typeof all)[number];
    const fixed = { ...hannah, fix: false };
    const shut = { ...fixed, row: { ...fixed.row, open: false } };

    const key = hannah.row.key;
    const needed = new Set([key]);
    const end = (one: typeof hannah, left: number, last: string | null = null) =>
      rowEnd(one, { left, needed, last });

    expect([end(hannah, 3), end(hannah, 1, key)]).toEqual(['next', 'skip']);
    expect([end(fixed, 2), end(fixed, 1), end(fixed, 0, key)]).toEqual(['next', 'next', 'skip']);
    expect(end(fixed, 0)).toBeNull();
    expect([end(shut, 1), end(shut, 0, key)]).toEqual([null, null]);
    expect(rowEnd(fixed, { left: 2, needed: new Set(), last: null })).toBeNull();
  });

  it('lands on the row where all of the reason fits under it, and else as near the field as it takes', () => {
    const tops = [100, 340, 480, 585];

    expect([700, 400, 300, 210, 90].map((room) => landsAt(tops, 780, room))).toEqual([
      100, 480, 480, 585, 585,
    ]);
    expect(landsAt([], 780, 700)).toBeNull();
  });

  it('shows a refused card from its top where its field fits, and else ends with the field’s reason', () => {
    expect([460, 459].map((room) => landsAt([320], 780, room, true))).toEqual([320, 321]);
  });
});
