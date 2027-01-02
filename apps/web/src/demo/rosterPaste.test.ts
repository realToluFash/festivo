import { describe, expect, it } from 'vitest';

import { CREW } from './crew.ts';
import { NAME_MAX, sample } from './roster.ts';
import {
  CW,
  type Change,
  type CrewRow,
  LISTS,
  PASTE_STATES,
  ROSTER_PASTE_PAGES,
  type Refusal,
  type Review,
  act,
  addCrew,
  checkRow,
  chooseJob,
  chooseRowJob,
  chooseShift,
  codeRest,
  crewPlan,
  editRow,
  everyoneIssue,
  followEveryone,
  jobOfRow,
  likeCoded,
  linesOf,
  mobileOfRow,
  needsLook,
  offered,
  openRows,
  openWrong,
  readCrew,
  refuse,
  shiftOfRow,
  typeNumber,
} from './rosterPaste.ts';

const plan = crewPlan();
const roster = sample();
const row = (review: Review, id: number) => review.rows.find((one) => one.id === id) as CrewRow;
const check = (review: Review, id: number) => checkRow(review, plan, roster, row(review, id));
const parts = (review: Review, id: number) => check(review, id).issues.map((one) => one.part);
const labels = (review: Review, id: number) =>
  check(review, id).issues.flatMap((one) => one.fixes.map((fix) => fix.label));
const WAITERS = 'Waiter|17:00 to 00:00';
const LATE = 'Waiter|19:00 to 23:00';
const waiters = (review: Review, shift = WAITERS) =>
  chooseShift(chooseJob(review, plan, 'Waiter'), shift);

describe('reading a crew list (sc-209812)', () => {
  it('makes one row per nonblank line, in order, a line with nothing to read included', () => {
    const review = readCrew('Hi all\n\n  \nBen Carter +44 7700 900522\n🙏🏾\n07700 900523');
    expect(review.rows.map((one) => one.line)).toEqual([
      'Hi all',
      'Ben Carter +44 7700 900522',
      '🙏🏾',
      '07700 900523',
    ]);
    expect(check(review, 3).name).toBe('Enter their name.');
    expect(parts(review, 3)).toEqual(['contact']);
  });

  it('reads fifteen people with nothing to look at, and stores their numbers in E.164', () => {
    const review = readCrew(LISTS.crew);
    expect(openRows(review, plan, roster)).toEqual([]);
    expect(review.rows.map(mobileOfRow)).toEqual(CREW.map((one) => one.mobile));
  });

  it('counts only nonblank lines', () => {
    const two = Array.from({ length: 200 }, (_, at) => `Person ${at}`).join('\n  \n\n');
    expect(linesOf(two)).toHaveLength(200);
    expect(readCrew(two).rows).toHaveLength(200);
    expect(linesOf(LISTS.tooMany)).toHaveLength(230);
  });

  it('opens a row that needs a look, and leaves it open once settled', () => {
    const world = { plan, entries: roster };
    const read = openWrong(readCrew(LISTS.noName), world);
    expect(read.rows.map((one) => one.open)).toEqual([false, true]);
    const named = openWrong(editRow(read, 2, { name: 'Ben Carter' }), world);
    expect(needsLook(check(named, 2))).toBe(false);
    expect(row(named, 2).open).toBe(true);
  });

  it('never copies the mobile into a missing name', () => {
    const review = readCrew('+44 7700 900522');
    expect(row(review, 1).name).toBe('');
    expect(check(review, 1).name).toBe('Enter their name.');
  });

  it('refuses a name over 200 characters', () => {
    const review = readCrew(`${'a'.repeat(NAME_MAX + 1)} +44 7700 900522`);
    expect(check(review, 1).name).toBe(CW.nameLong);
    expect(check(editRow(review, 1, { name: 'a'.repeat(NAME_MAX) }), 1).name).toBeNull();
  });
});

describe('mobile numbers', () => {
  it('asks before giving a local number the organisation’s code', () => {
    const review = readCrew('Ben Carter 07700 900522');
    expect(row(review, 1).country).toBe('');
    expect(mobileOfRow(row(review, 1))).toBeNull();
    expect(labels(review, 1)).toEqual(['Add +44', 'Leave the number blank']);
    const added = act(review, roster, row(review, 1), 'code');
    expect(mobileOfRow(row(added, 1))).toBe('+447700900522');
    expect(needsLook(check(added, 1))).toBe(false);
  });

  it('does not offer a code the number is not valid under, and takes another international one', () => {
    const review = readCrew('Chioma Okafor 0803 123 4567 89');
    expect(labels(review, 1)).toEqual(['Leave the number blank']);
    const typed = editRow(review, 1, typeNumber(row(review, 1), { number: '+234 803 123 4567' }));
    expect(row(typed, 1).country).toBe('NG');
    expect(mobileOfRow(row(typed, 1))).toBe('+2348031234567');
    expect(needsLook(check(typed, 1))).toBe(false);
  });

  it('adds the code to the other local numbers it is valid with, and to nothing else', () => {
    const text = [
      'Ben Carter 07700 900522',
      'Dayo Martins 07700 900524',
      'Chioma Okafor 0803 123 4567',
      'Efe Omoregie 07700 900525 / 07700 900526',
      'Femi Cole 07700 900527',
      'Gloria Mensah 07700 900528',
      'Kay Ajayi 07700 900509',
      'Hassan Bello +1 212 555 0123',
    ].join('\n');
    const read = readCrew(text);
    const blank = act(read, roster, row(read, 5), 'blank');
    const gone = editRow(blank, 6, { removed: true });
    const one = act(gone, roster, row(gone, 1), 'code');
    expect(check(one, 1).done.map((each) => each.words)).toEqual(['Added +44: +44 7700 900522']);
    expect(likeCoded(one).map((each) => each.id)).toEqual([2, 7]);
    const all = codeRest(one);
    expect(likeCoded(all)).toEqual([]);
    expect([3, 4, 5, 6, 8].map((id) => row(all, id))).toEqual(
      [3, 4, 5, 6, 8].map((id) => row(one, id)),
    );
    expect(mobileOfRow(row(all, 2))).toBe('+447700900524');
    expect(check(all, 2).done.map((each) => each.by)).toEqual(['code']);
    const undone = editRow(all, 2, check(all, 2).done[0]?.undo ?? {});
    expect(row(undone, 2).number).toBe('07700 900524');
    expect(parts(undone, 2)).toEqual(['noCode']);
    expect(parts(all, 7)).toEqual(['shared']);
  });

  it('leaves the mobile blank only when asked, and can put it back', () => {
    const review = readCrew('Ben Carter 07700 900522');
    const blank = act(review, roster, row(review, 1), 'blank');
    expect(needsLook(check(blank, 1))).toBe(false);
    expect(check(blank, 1).done.map((one) => one.words)).toEqual(['Mobile number left blank']);
    const back = editRow(blank, 1, check(blank, 1).done[0]?.undo ?? {});
    expect(row(back, 1).number).toBe('07700 900522');
    expect(parts(back, 1)).toEqual(['noCode']);
  });

  it('refuses a number too short, and one outside its numbering plan', () => {
    const review = readCrew(LISTS.invalid);
    expect(check(review, 2).mobile).toBe(
      'That number looks too short for United Kingdom. Check it and try again.',
    );
    expect(check(review, 3).mobile).toBe(
      'That number is not valid for the selected country (United States). Check it and try again.',
    );
  });

  it('has the planner choose between two numbers, and the choice can be undone', () => {
    const review = readCrew(LISTS.twoNumbers);
    expect(labels(review, 2)).toEqual([
      'Use +44 7700 900522',
      'Use 07700 900599',
      'Leave the number blank',
    ]);
    const first = act(review, roster, row(review, 2), { use: '+44 7700 900522' });
    expect(needsLook(check(first, 2))).toBe(false);
    expect(parts(editRow(first, 2, check(first, 2).done[0]?.undo ?? {}), 2)).toEqual(['numbers']);
    expect(parts(act(review, roster, row(review, 2), { use: '07700 900599' }), 2)).toEqual([
      'noCode',
    ]);
  });
});

describe('lines that may not be one person', () => {
  it('asks about a greeting, a heading and a person with no contact alike', () => {
    const review = readCrew(LISTS.noContact);
    expect([1, 2, 4].map((id) => parts(review, id))).toEqual([
      ['contact'],
      ['contact'],
      ['contact'],
    ]);
    expect(row(review, 2).name).toBe('Waiters:');
    expect(row(review, 2).job).toBeNull();
    const alone = act(review, roster, row(review, 4), 'alone');
    expect(needsLook(check(alone, 4))).toBe(false);
  });

  it('offers Add {name} only once a +2 row has a name', () => {
    const review = readCrew(LISTS.plusTwo);
    expect(labels(review, 2)).toEqual(['Add Ben Carter only', 'Remove this row']);
    expect(labels(review, 3)).toEqual(['Remove this row']);
    expect(labels(editRow(review, 3, { name: 'Efe Omo' }), 3)).toEqual([
      'Add Efe Omo only',
      'Remove this row',
    ]);
    const only = act(review, roster, row(review, 2), 'only');
    const alone = { ...only, rows: only.rows.filter((one) => one.id === 2) };
    expect(addCrew(alone, plan, 'k').made.map((one) => one.name)).toEqual(['Ben Carter']);
  });
});

describe('shared numbers', () => {
  it('names the person on the roster, whatever the spacing', () => {
    const review = readCrew('Kay Ajayi +44 77 00 90 05 09');
    expect(check(review, 1).issues[0]?.lines).toEqual([
      'Kunle Ajayi already uses this number. They are on this event’s roster.',
    ]);
  });

  it('flags both rows of a number twice in the paste, each confirmed by itself', () => {
    const review = readCrew(LISTS.sharedTwice);
    expect([2, 3].map((id) => parts(review, id))).toEqual([['shared'], ['shared']]);
    expect(check(review, 2).issues[0]?.lines).toEqual([
      'Bola Carter already uses this number. They are row 3 of this list.',
    ]);
    const one = act(review, roster, row(review, 2), 'anyway');
    expect([2, 3].map((id) => parts(one, id))).toEqual([[], ['shared']]);
    expect(check(one, 2).done.map((each) => each.words)).toEqual([
      'Will be added with the number Bola Carter uses',
    ]);
    const both = act(one, roster, row(one, 3), 'anyway');
    expect(openRows(both, plan, roster)).toEqual([]);
    expect(addCrew(both, plan, 'k').made).toHaveLength(3);
  });

  it('forgets the confirmation once the number changes', () => {
    const review = readCrew(LISTS.sharedRoster);
    const kept = act(review, roster, row(review, 2), 'anyway');
    expect(parts(kept, 2)).toEqual([]);
    const away = editRow(kept, 2, typeNumber(row(kept, 2), { number: '07700 900598' }));
    const back = editRow(away, 2, typeNumber(row(away, 2), { number: '07700 900509' }));
    expect(parts(back, 2)).toEqual(['shared']);
  });

  it('asks again when a third person turns up on a confirmed number', () => {
    const review = readCrew(LISTS.sharedRoster);
    const kept = act(review, roster, row(review, 2), 'anyway');
    const more = [
      ...roster,
      { ...roster[0], id: 'x', mobile: '+447700900509' } as (typeof roster)[0],
    ];
    expect(checkRow(kept, plan, more, row(kept, 2)).issues.map((one) => one.part)).toEqual([
      'shared',
    ]);
  });

  it('names the member it matches, and keeps the typed name', () => {
    const review = readCrew(LISTS.member);
    expect(check(review, 2).member).toBe('Amara Obi');
    expect(needsLook(check(review, 2))).toBe(false);
    expect(addCrew(review, plan, 'k').made[1]?.name).toBe('Mara Obi');
  });
});

describe('jobs, shifts and places', () => {
  it('offers only shifts of the job with open places, and keeps the chosen one', () => {
    expect(offered(plan, 'Waiter', '').map((one) => one.words)).toEqual([
      '17:00 to 00:00',
      '19:00 to 23:00',
    ]);
    expect(offered(plan, 'Floor lead', '')).toEqual([]);
    expect(offered(plan, 'Floor lead', 'Floor lead|16:00 to 01:00')).toHaveLength(1);
  });

  it('leaves a row’s own choice when everyone’s changes', () => {
    const all = waiters(readCrew(LISTS.crew));
    const own = chooseRowJob(all, plan, row(all, 2), 'Bar');
    const moved = chooseShift(own, LATE);
    expect(jobOfRow(row(moved, 2), moved.everyone)).toBe('Bar');
    expect(shiftOfRow(row(moved, 1), moved.everyone)).toBe(LATE);
    expect(row(followEveryone(moved, 2), 2).job).toBeNull();
  });

  it('lets a row with everyone’s job as its own follow their shift, and keeps it once the job differs', () => {
    const all = waiters(readCrew(LISTS.crew));
    const own = editRow(chooseRowJob(all, plan, row(all, 2), 'Waiter'), 2, { shift: null });
    const later = chooseShift(own, LATE);
    expect(shiftOfRow(row(later, 2), later.everyone)).toBe(LATE);
    const bar = chooseJob(later, plan, 'Bar');
    expect(row(bar, 2)).toMatchObject({ job: 'Waiter', shift: LATE, lost: null });
  });

  it('clears an incompatible shift, says so where it was set, and takes no shift as an answer', () => {
    const all = waiters(readCrew(LISTS.crew));
    const bar = chooseJob(all, plan, 'Bar');
    expect(bar.everyone.shift).toBe('');
    expect(everyoneIssue(bar, plan)?.lines[0]).toBe(
      'Changing the job cleared 17:00 to 00:00, which belongs to Waiter. Current job: Bar. Choose a Bar shift, or confirm no shift.',
    );
    expect(everyoneIssue(bar, plan)?.fixes[0]?.label).toBe('Confirm no shift for everyone');
    expect(everyoneIssue(chooseShift(bar, ''), plan)).toBeNull();
    expect(everyoneIssue(chooseJob(all, plan, 'Floor lead'), plan)?.lines[0]).toContain(
      'Floor lead has no shift with open places. Confirm no shift, or choose another job.',
    );
    expect(everyoneIssue(chooseJob(all, plan, ''), plan)?.lines[0]).toContain(
      'Current job: No job yet. Confirm no shift, or choose a job.',
    );

    const own = editRow(all, 3, { shift: LATE });
    const after = chooseJob(own, plan, 'Bar');
    expect(row(after, 3).shift).toBe('');
    expect(parts(after, 3)).toEqual(['lost']);
    expect(parts(act(after, roster, row(after, 3), 'noShift'), 3)).toEqual([]);
  });

  it('counts fifteen people for ten places, and clears once five move', () => {
    const late = waiters(readCrew(LISTS.crew), LATE);
    expect(everyoneIssue(late, plan)?.lines[0]).toBe(
      '15 people are set for Waiter, 19:00 to 23:00, and 10 places are open. Give 5 people another shift, or no shift.',
    );
    const moved = [1, 2, 3, 4, 5].reduce(
      (was, id) => editRow(was, id, { shift: id === 5 ? '' : WAITERS }),
      late,
    );
    expect(everyoneIssue(moved, plan)).toBeNull();
    expect(openRows(moved, plan, roster)).toEqual([]);
  });

  it('says it on the row when the row’s own shift is over', () => {
    const three = ['A', 'B', 'C'].map((one, at) => `${one} Bee +44 7700 90056${at}`).join('\n');
    const own = [1, 2, 3].reduce(
      (was, id) => editRow(was, id, { job: 'Door', shift: 'Door|16:30 to 21:00' }),
      readCrew(three),
    );
    expect([1, 2, 3].map((id) => parts(own, id))).toEqual([['over'], ['over'], ['over']]);
    expect(everyoneIssue(own, plan)).toBeNull();
  });
});

const refused = (review: Review, change: Change) =>
  refuse(review, { plan, entries: roster }, change) as Refusal;

describe('Add', () => {
  it('adds every kept row with its own job and shift, and no link sent', () => {
    const all = waiters(readCrew(LISTS.crew));
    const own = chooseRowJob(all, plan, row(all, 2), 'Bar');
    const answered = act(own, roster, row(own, 2), 'noShift');
    const { made, said } = addCrew(answered, plan, 'k');
    expect(made).toHaveLength(15);
    expect(new Set(made.map((one) => one.id)).size).toBe(15);
    expect(made[0]).toMatchObject({ job: 'Waiter', shift: '17:00 to 00:00', link: 'none' });
    expect(made[1]).toMatchObject({ job: 'Bar', shift: null });
    expect(said).toBe('15 people added to the roster.');
  });

  it('keeps the review when the world moved, and asks only about what it touched', () => {
    const review = waiters(readCrew(LISTS.crew));
    const after = (change: Change) => {
      const next = refused(review, change);
      return {
        shared: everyoneIssue(next.review, next.world.plan)?.part ?? null,
        rows: openRows(next.review, next.world.plan, next.world.entries).map((one) => one.id),
        names: next.review.rows.map((one) => one.name),
      };
    };
    const names = CREW.map((one) => one.name);
    expect(after('places')).toEqual({ shared: 'over', rows: [], names });
    expect(after('shiftGone')).toEqual({ shared: 'lost', rows: [], names });
    expect(after('jobGone')).toEqual({ shared: 'lost', rows: [], names });
    expect(after('match')).toEqual({ shared: null, rows: [1], names });
  });

  it('takes another job for everyone as the answer to a removed one', () => {
    const { review, world } = refused(waiters(readCrew(LISTS.crew)), 'jobGone');
    const next = chooseJob(review, world.plan, 'Runner');
    expect(next.everyone).toEqual({ job: 'Runner', shift: '', lost: null });
    expect(everyoneIssue(next, world.plan)).toBeNull();
  });

  it('marks a row’s own shift when everyone’s job is removed, and the row still follows', () => {
    const all = waiters(readCrew(LISTS.crew));
    const own = editRow(editRow(all, 3, { shift: LATE }), 4, { shift: '' });
    const { review, world } = refused(own, 'jobGone');
    const at = (now: Review, id: number) => checkRow(now, world.plan, roster, row(now, id));
    expect(row(review, 3)).toMatchObject({ job: null, shift: '' });
    expect(at(review, 3).issues.map((one) => one.lines[0])).toEqual([CW.jobGone('Waiter', true)]);
    expect(openRows(review, world.plan, roster).map((one) => one.id)).toEqual([3]);

    const runner = chooseJob(review, world.plan, 'Runner');
    expect(jobOfRow(row(runner, 3), runner.everyone)).toBe('Runner');
    expect(at(runner, 3).issues[0]?.lines[0]).toContain('19:00 to 23:00, which belongs to Waiter.');
    expect(at(runner, 4).issues).toEqual([]);
    expect(at(act(runner, roster, row(runner, 3), 'noShift'), 3).issues).toEqual([]);
  });

  it('names what changed', () => {
    const review = waiters(readCrew(LISTS.crew));
    const why = (change: Change) => refused(review, change).why;
    expect(why('places')).toBe(
      'Waiter, 17:00 to 00:00 now has 10 open places, and 15 people are set for it.',
    );
    expect(why('shiftGone')).toBe(
      'Waiter, 17:00 to 00:00 was removed from this event. 15 people were set to it.',
    );
    expect(why('jobGone')).toBe('Waiter was removed from this event. 15 people were set to it.');
    expect(why('match')).toBe('+44 7700 900521, on row 1, is now on the roster.');
    const one = editRow(readCrew(LISTS.crew), 6, { job: 'Waiter', shift: '' });
    expect(refused(one, 'jobGone').why).toBe(
      'Waiter was removed from this event. Femi Cole was set to it.',
    );
  });

  it('refuses nothing when the change touches no row in the list', () => {
    const world = { plan, entries: roster };
    const read = readCrew(LISTS.crew);
    for (const change of ['places', 'shiftGone', 'jobGone'] as const)
      expect(refuse(read, world, change)).toBeNull();
    const five = waiters(readCrew(LISTS.crew.split('\n').slice(0, 5).join('\n')));
    expect(refuse(five, world, 'places')).toBeNull();
    expect(refuse(waiters(read, LATE), world, 'shiftGone')).toBeNull();
    expect(refuse(readCrew('Mara Obi amara.obi@ireevents.com'), world, 'match')).toBeNull();
    const gone = waiters(read);
    const removed = { ...gone, rows: gone.rows.map((one) => ({ ...one, removed: true })) };
    expect(refuse(removed, world, 'jobGone')).toBeNull();
  });
});

it('links every state from the demo’s home', () => {
  const linked = ROSTER_PASTE_PAGES.flatMap((page) => page.states.map((state) => state.to));
  for (const state of PASTE_STATES)
    expect(
      linked.some((to) => to.endsWith(state === 'box' ? '/paste' : `/paste?state=${state}`)),
    ).toBe(true);
});
