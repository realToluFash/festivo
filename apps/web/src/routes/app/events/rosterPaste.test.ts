import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  type CrewRow,
  type Review,
  type RowCheck,
  type Words,
  type World,
  act,
  batchOf,
  boxWrong,
  checkRow,
  chooseJob,
  chooseRowJob,
  chooseShift,
  codeRest,
  contactsOf,
  editRow,
  everyoneIssue,
  followEveryone,
  inWords,
  jobOfRow,
  likeCoded,
  linesOf,
  mobileOfRow,
  needsLook,
  offered,
  openRows,
  openWrong,
  readCrew,
  reconcile,
  refuseFields,
  shiftOfRow,
  typeName,
  typeNumber,
  worldOf,
} from './rosterPaste.ts';

const t = i18next.getFixedT('en');
const text = (words: Words | string | null | undefined) =>
  words == null ? null : typeof words === 'string' ? words : inWords(words, t);

const EARLY = 'waiter-17';
const LATE = 'waiter-19';
const world: World = {
  plan: {
    jobs: ['Floor lead', 'Waiter', 'Bar', 'Runner', 'Door'].map((name) => ({ id: name, name })),
    shifts: [
      { id: 'lead-16', job: 'Floor lead', words: '16:00 to 01:00', open: 0 },
      { id: 'door-16', job: 'Door', words: '16:30 to 21:00', open: 2 },
      { id: EARLY, job: 'Waiter', words: '17:00 to 00:00', open: 15 },
      { id: 'bar-16', job: 'Bar', words: '16:00 to 01:00', open: 4 },
      { id: 'runner-17', job: 'Runner', words: '17:00 to 00:00', open: 3 },
      { id: LATE, job: 'Waiter', words: '19:00 to 23:00', open: 10 },
    ],
  },
  entries: [{ id: 'kunle', name: 'Kunle Ajayi', mobile: '+447400900509' }],
};
const { plan, entries } = world;
const NAMES = 'Ada Ben Cara Dayo Efe Femi Gloria Hassan Ini Jide Kemi Lola Musa Nneka Ope'.split(
  ' ',
);
const CREW = NAMES.map((name, at) => `${name} Obi +4474009005${21 + at}`).join('\n');

const read = (list: string, home = 'GB') => readCrew(list, home);
const row = (review: Review, id: number) => review.rows.find((one) => one.id === id) as CrewRow;
const check = (review: Review, id: number): RowCheck => checkRow(review, world, row(review, id));
const parts = (review: Review, id: number) => check(review, id).issues.map((one) => one.part);
const line = (review: Review, id: number) => text(check(review, id).issues[0]?.lines[0]);
const labels = (review: Review, id: number) =>
  check(review, id).issues.flatMap((one) => one.fixes.map((fix) => text(fix.label)));
const done = (review: Review, id: number) => check(review, id).done.map((one) => text(one.words));
const press = (review: Review, id: number, what: Parameters<typeof act>[3]) =>
  act(review, entries, row(review, id), what);
const undo = (review: Review, id: number) =>
  editRow(review, id, check(review, id).done[0]?.undo ?? {});
const type = (review: Review, id: number, number: string) =>
  editRow(review, id, typeNumber(row(review, id), { number }, review.home));
const waiters = (shift = EARLY, review = read(CREW)) =>
  chooseShift(chooseJob(review, plan, 'Waiter'), shift);
const everyones = (review: Review, on = plan) => text(everyoneIssue(review, on)?.lines[0]);
const people = (count: number) => Array.from({ length: count }, (_, at) => `Person ${at}`);

describe('reading a crew list (sc-209812)', () => {
  it('makes one row per nonblank line, in order, a line with nothing to read included', () => {
    const review = read('Hi all\n\n  \nBen Carter +44 7400 900522\r\n🙏🏾\n07400 900523');

    expect(review.rows.map((one) => one.line)).toEqual([
      'Hi all',
      'Ben Carter +44 7400 900522',
      '🙏🏾',
      '07400 900523',
    ]);
    expect(text(check(review, 3).name)).toBe('Enter their name.');
    expect(parts(review, 3)).toEqual(['contact']);
  });

  it('reads fifteen people with nothing to look at, their numbers in E.164', () => {
    const review = read(CREW);

    expect(openRows(review, world)).toEqual([]);
    expect(review.rows.map(mobileOfRow)).toEqual(NAMES.map((_, at) => `+4474009005${21 + at}`));
  });

  it.each([
    ['  \n\t\n', 'nothing'],
    [people(200).join('\n  \n\n'), null],
    [people(201).join('\n'), 'tooMany'],
  ])('counts only nonblank lines, up to 200', (list, wrong) => {
    expect(boxWrong(list)).toBe(wrong);
  });

  it('splits on every kind of line end', () => {
    expect(linesOf('a\rb\u2028c\r\nd')).toEqual(['a', 'b', 'c', 'd']);
  });

  it('never copies the mobile into a missing name, and refuses one over 200 characters', () => {
    const review = read('+44 7400 900522');
    expect(row(review, 1).name).toBe('');
    expect(text(check(review, 1).name)).toBe('Enter their name.');

    const named = (length: number) =>
      check(editRow(review, 1, { name: 'a'.repeat(length) }), 1).name;
    expect(named(200)).toBeNull();
    expect(text(named(201))).toBe('Keep the name to 200 characters or fewer.');
  });

  it('opens a row that needs a look, and leaves it open once settled', () => {
    const opened = openWrong(read('Ada Obi +44 7400 900521\n+44 7400 900522'), world);
    expect(opened.rows.map((one) => one.open)).toEqual([false, true]);

    const named = openWrong(editRow(opened, 2, { name: 'Ben Carter' }), world);
    expect(needsLook(check(named, 2))).toBe(false);
    expect(row(named, 2).open).toBe(true);
  });
});

describe('mobile numbers', () => {
  it('asks before giving a local number the organisation’s code', () => {
    const review = read('Ben Carter 07400 900522');
    expect(mobileOfRow(row(review, 1))).toBeNull();
    expect(labels(review, 1)).toEqual(['Add +44', 'Leave the number blank']);
    expect(line(review, 1)).toContain('organisation uses +44 (United Kingdom).');

    const added = press(review, 1, 'code');
    expect(mobileOfRow(row(added, 1))).toBe('+447400900522');
    expect(needsLook(check(added, 1))).toBe(false);
  });

  it.each([
    ['no country', ''],
    ['a country with no calling code', 'AQ'],
  ])('suggests no code where the organisation has %s', (_, home) => {
    const none = read('Ben Carter 07400 900522', home);
    expect(labels(none, 1)).toEqual(['Leave the number blank']);
    expect(line(none, 1)).toBe(
      'This number has no country code. Choose its country, or type it with its code.',
    );
  });

  it('suggests no code the number is not valid with', () => {
    const other = read('Chioma Okafor 0803 123 4567 89');
    expect(labels(other, 1)).toEqual(['Leave the number blank']);
    const typed = type(other, 1, '+234 803 123 4567');
    expect(row(typed, 1).country).toBe('NG');
    expect(mobileOfRow(row(typed, 1))).toBe('+2348031234567');
  });

  it('adds the code to the other local numbers it is valid with, and to nothing else', () => {
    const review = read(
      [
        'Ben Carter 07400 900522',
        'Dayo Martins 07400 900524',
        'Chioma Okafor 0803 123 4567',
        'Efe Omoregie 07400 900525 / 07400 900526',
        'Femi Cole 07400 900527',
        'Gloria Mensah 07400 900528',
        'Hassan Bello +1 212 555 0123',
      ].join('\n'),
    );
    const settled = editRow(press(review, 5, 'blank'), 6, { removed: true });
    const one = press(settled, 1, 'code');
    expect(done(one, 1)).toEqual(['Added +44: +44 7400 900522']);
    expect(likeCoded(one).map((each) => each.id)).toEqual([2]);

    const all = codeRest(one);
    expect(mobileOfRow(row(all, 2))).toBe('+447400900524');
    expect([3, 4, 5, 6, 7].map((id) => row(all, id))).toEqual(
      [3, 4, 5, 6, 7].map((id) => row(one, id)),
    );
    expect(parts(undo(all, 2), 2)).toEqual(['noCode']);
  });

  it('leaves the mobile blank only when asked, and can put it back', () => {
    const blank = press(read('Ben Carter 07400 900522'), 1, 'blank');
    expect(needsLook(check(blank, 1))).toBe(false);
    expect(done(blank, 1)).toEqual(['Mobile number left blank']);
    expect(row(undo(blank, 1), 1).number).toBe('07400 900522');
  });

  it('refuses a number too short, and one outside its numbering plan', () => {
    const review = read('Ben Carter +44 7400 90\nCara Diaz +1 123 456 7890');
    expect(text(check(review, 1).mobile)).toBe(
      'That number looks too short for United Kingdom. Check it and try again.',
    );
    expect(text(check(review, 2).mobile)).toBe(
      'That number is not valid for the selected country (United States). Check it and try again.',
    );
  });

  it('reads two local numbers beside each other as two, with a +2 after them', () => {
    const review = read('Ben Carter 07400 900522 07400 900523 +2');
    expect(row(review, 1).numbers).toEqual(['07400 900522', '07400 900523']);
    expect(parts(review, 1)).toEqual(['numbers', 'plus']);
  });

  it('has the planner choose between two numbers, and the choice can be undone', () => {
    const review = read('Ben Carter +44 7400 900522 / 07400 900599');
    expect(labels(review, 1)).toEqual([
      'Use +44 7400 900522',
      'Use 07400 900599',
      'Leave the number blank',
    ]);
    const first = press(review, 1, { use: '+44 7400 900522' });
    expect(needsLook(check(first, 1))).toBe(false);
    expect(parts(undo(first, 1), 1)).toEqual(['numbers']);
    expect(parts(press(review, 1, { use: '07400 900599' }), 1)).toEqual(['noCode']);
  });
});

describe('lines that may not be one person', () => {
  it('asks about a heading and a person with no contact alike', () => {
    const review = read('Waiters:\nBen Carter');
    expect([1, 2].map((id) => parts(review, id))).toEqual([['contact'], ['contact']]);
    expect(needsLook(check(press(review, 2, 'alone'), 2))).toBe(false);
  });

  it('offers Add {name} only once a +2 row has a name', () => {
    const review = read('Ben Carter +44 7400 900522 +2\n+44 7400 900523 +2');
    expect(labels(review, 1)).toEqual(['Add Ben Carter only', 'Remove this row']);
    expect(labels(review, 2)).toEqual(['Remove this row']);
    const only = press(review, 1, 'only');
    expect(done(only, 1)).toEqual(['Only Ben Carter will be added']);
    expect(batchOf(only)[0]?.fullName).toBe('Ben Carter');
  });
});

describe('shared numbers', () => {
  it('names the person on the roster, whatever the spacing, and sends whom was confirmed', () => {
    const review = read('Kay Ajayi +44 74 00 90 05 09');
    expect(line(review, 1)).toBe(
      'Kunle Ajayi already uses this number. They are on this event’s roster.',
    );
    expect(batchOf(press(review, 1, 'anyway'))[0]).toMatchObject({
      allowShared: true,
      sharedWith: ['kunle'],
    });
  });

  it('flags both rows of a number twice in the paste, each confirmed by itself', () => {
    const review = read('Ben Carter +44 7400 900522\n+447400900522\nBola Carter 0044 7400 900522');
    expect(check(review, 1).issues[0]?.lines.map(text)).toEqual([
      'Row 2 already uses this number. They are row 2 of this list.',
      'Bola Carter already uses this number. They are row 3 of this list.',
    ]);
    const one = press(review, 1, 'anyway');
    expect(parts(one, 1)).toEqual([]);
    expect(parts(one, 3)).toEqual(['shared']);
    expect(done(one, 1)).toEqual(['Will be added with the number Row 2 and Bola Carter use']);
    expect(batchOf(one)[0]).toMatchObject({ allowShared: true, sharedWith: [] });
  });

  it('forgets the confirmation once the number changes, or a third person is on it', () => {
    const kept = press(read('Kay Ajayi +44 7400 900509'), 1, 'anyway');
    expect(parts(kept, 1)).toEqual([]);
    const back = type(type(kept, 1, '07400 900598'), 1, '07400 900509');
    expect(parts(back, 1)).toEqual(['shared']);

    const other = { id: 'x', name: 'Bisi', mobile: '+447400900509' };
    const joined = { ...world, entries: [...entries, other] };
    expect(checkRow(kept, joined, row(kept, 1)).issues.map((one) => one.part)).toEqual(['shared']);
  });
});

describe('jobs, shifts and places', () => {
  it('lists a job’s shifts by their start, with the places nobody is on', () => {
    const shift = (id: string, startsAt: string, on: string[]) => ({
      id,
      job: 'w',
      startsAt,
      endsAt: startsAt,
      needed: 2,
      people: on,
      cantMakeIt: [],
    });
    const made = worldOf(
      {
        staff: [],
        jobs: [{ id: 'w', name: 'Waiter', access: 'floor' }],
        shifts: [
          shift('late', '2027-03-06T19:00:00+01:00', ['a']),
          shift('early', '2027-03-06T17:00:00+01:00', []),
          shift('full', '2027-03-06T16:00:00+01:00', ['a', 'b']),
        ],
        stations: { places: [], sections: [], floorLead: null, courses: [], walk: [] },
        rules: null,
      },
      (from) => from.slice(11, 16),
    );

    expect(offered(made.plan, 'w', '').map((one) => [one.words, one.open])).toEqual([
      ['17:00', 2],
      ['19:00', 1],
    ]);
    expect(offered(made.plan, 'w', 'full')).toHaveLength(3);
  });

  it('leaves a row’s own choice when everyone’s changes', () => {
    const all = waiters();
    const own = chooseRowJob(all, plan, row(all, 2), 'Bar');
    const moved = chooseShift(own, LATE);
    expect(jobOfRow(row(moved, 2), moved.everyone)).toBe('Bar');
    expect(shiftOfRow(row(moved, 1), moved.everyone)).toBe(LATE);
    expect(row(followEveryone(moved, 2), 2).job).toBeNull();
  });

  it('clears an incompatible shift, says so where it was set, and takes no shift as an answer', () => {
    const all = waiters();
    const bar = chooseJob(all, plan, 'Bar');
    expect(bar.everyone.shift).toBe('');
    expect(everyones(bar)).toBe(
      'Changing the job cleared 17:00 to 00:00, which belongs to Waiter. Current job: Bar. Choose a Bar shift, or confirm no shift.',
    );
    expect(everyones(chooseShift(bar, ''))).toBeNull();
    expect(everyones(chooseJob(all, plan, 'Floor lead'))).toContain(
      'Floor lead has no shift with open places. Confirm no shift, or choose another job.',
    );
    expect(everyones(chooseJob(all, plan, ''))).toContain(
      'Current job: No job yet. Confirm no shift, or choose a job.',
    );

    const after = chooseJob(editRow(all, 3, { shift: LATE }), plan, 'Bar');
    expect(parts(after, 3)).toEqual(['lost']);
    expect(parts(press(after, 3, 'noShift'), 3)).toEqual([]);
  });

  it('counts fifteen people for ten places, and clears once five move', () => {
    const late = waiters(LATE);
    expect(everyones(late)).toBe(
      '15 people are set for Waiter, 19:00 to 23:00, and 10 places are open. Give 5 people another shift, or no shift.',
    );
    const moved = [1, 2, 3, 4, 5].reduce(
      (was, id) => editRow(was, id, { shift: id === 5 ? '' : EARLY }),
      late,
    );
    expect(everyones(moved)).toBeNull();
    expect(openRows(moved, world)).toEqual([]);
  });

  it('says it on the row when the row’s own shift is over', () => {
    const own = [1, 2, 3].reduce(
      (was, id) => editRow(was, id, { job: 'Door', shift: 'door-16' }),
      read(CREW.split('\n').slice(0, 3).join('\n')),
    );
    expect([1, 2, 3].map((id) => parts(own, id))).toEqual([['over'], ['over'], ['over']]);
    expect(everyones(own)).toBeNull();
  });
});

describe('what is sent', () => {
  it('is every kept row with its own job and shift, an explicit none included', () => {
    const all = waiters(EARLY, read('Ada Obi 07400 900521\nBen Carter ben@ire.events\nHi\nCara'));
    const gone = editRow(press(press(all, 1, 'code'), 4, 'alone'), 3, { removed: true });
    const own = editRow(gone, 2, { shift: '' });

    expect(batchOf(own)).toEqual([
      {
        fullName: 'Ada Obi',
        mobile: { countryCode: 'GB', number: '07400 900521' },
        email: null,
        job: 'Waiter',
        shift: EARLY,
        allowShared: false,
        sharedWith: [],
      },
      {
        fullName: 'Ben Carter',
        mobile: null,
        email: 'ben@ire.events',
        job: 'Waiter',
        shift: null,
        allowShared: false,
        sharedWith: [],
      },
      expect.objectContaining({ fullName: 'Cara', mobile: null, email: null }),
    ]);
  });

  it('asks who each settled contact is once, and never sends one still being typed', () => {
    const review = read('Ada +447400900521\nBen +447400900521\nCara cara@\nDayo d@ire.events\nHi');
    expect(contactsOf(review)).toEqual([
      { mobile: '+447400900521', email: null },
      { mobile: null, email: 'd@ire.events' },
    ]);
  });
});

describe('what the API refuses', () => {
  it('is marked on the row it was sent from, removed rows skipped, until the field is edited', () => {
    const review = editRow(read(CREW), 1, { removed: true });
    const refused = refuseFields(review, [
      { propertyPath: 'people.0.mobile', message: 'Not a number.' },
      { propertyPath: 'people.0.fullName', message: 'Not a name.' },
    ]) as Review;

    expect([check(refused, 2).mobile, check(refused, 2).name]).toEqual([
      'Not a number.',
      'Not a name.',
    ]);
    const named = editRow(refused, 2, typeName(row(refused, 2), 'Ben'));
    expect([check(named, 2).mobile, check(named, 2).name]).toEqual(['Not a number.', null]);
    expect(check(type(named, 2, '07400 900599'), 2).mobile).toBeNull();
    expect(refuseFields(review, [{ propertyPath: 'people', message: 'No.' }])).toBeNull();
  });
});

describe('a roster that changed meanwhile', () => {
  const without = (jobs: string[], shifts: string[]): World => ({
    ...world,
    plan: {
      jobs: plan.jobs.filter((one) => !jobs.includes(one.id)),
      shifts: plan.shifts.filter((one) => !shifts.includes(one.id) && !jobs.includes(one.job)),
    },
  });
  const after = (review: Review, now: World) => {
    const { review: next, why } = reconcile(review, world, now);
    return {
      next,
      why: why.map(text),
      everyone: everyoneIssue(next, now.plan)?.part ?? null,
      rows: openRows(next, now).map((one) => one.id),
    };
  };
  const filled: World = {
    ...world,
    plan: {
      ...plan,
      shifts: plan.shifts.map((one) => (one.id === EARLY ? { ...one, open: 1 } : one)),
    },
  };
  const ada = { id: 'ada', name: 'Ada Nwankwo', mobile: '+447400900521' };
  const joined: World = { ...world, entries: [...entries, ada] };

  it('names what changed and asks only about what it touched', () => {
    expect(after(waiters(), filled)).toMatchObject({
      why: ['Waiter, 17:00 to 00:00 now has 1 open place, and 15 people are set for it.'],
      everyone: 'over',
      rows: [],
    });
    expect(after(waiters(), without([], [EARLY]))).toMatchObject({
      why: ['Waiter, 17:00 to 00:00 was removed from this event. 15 people were set to it.'],
      everyone: 'lost',
      rows: [],
    });
    expect(after(waiters(), without(['Waiter'], []))).toMatchObject({
      why: ['Waiter was removed from this event. 15 people were set to it.'],
      everyone: 'lost',
      rows: [],
    });
    expect(after(waiters(), joined)).toMatchObject({
      why: ['+44 7400 900521, on row 1, is now on the roster.'],
      everyone: null,
      rows: [1],
    });
  });

  it('names several changes at once, and one person by name', () => {
    const own = editRow(waiters(), 6, { job: 'Bar', shift: 'bar-16' });
    expect(after(own, { ...without([], ['bar-16']), entries: joined.entries }).why).toEqual([
      'Bar, 16:00 to 01:00 was removed from this event. Femi Obi was set to it.',
      '+44 7400 900521, on row 1, is now on the roster.',
    ]);
  });

  it('takes another job for everyone as the answer to a removed one, asking a row about its own shift', () => {
    const own = editRow(editRow(waiters(), 3, { shift: LATE }), 4, { shift: '' });
    const { next, rows } = after(own, without(['Waiter'], []));
    expect(rows).toEqual([3]);

    const runner = chooseJob(next, plan, 'Runner');
    expect(runner.everyone).toEqual({ job: 'Runner', shift: '', lost: null });
    expect(line(runner, 3)).toContain('19:00 to 23:00, which belongs to Waiter.');
    expect(parts(runner, 4)).toEqual([]);
  });

  it('clears what only a removed row was set to, so undoing it cannot send what is gone', () => {
    const own = editRow(waiters(), 2, { job: 'Bar', shift: 'bar-16', removed: true });
    const { next, why } = after(own, without([], ['bar-16']));
    expect(why).toEqual([]);
    expect(parts(editRow(next, 2, { removed: false }), 2)).toEqual(['lost']);
  });
});
