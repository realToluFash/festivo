import { describe, expect, it } from 'vitest';

import {
  HISTORY_CAP,
  KEEP_MS,
  NO_HISTORY,
  PLACE_KEYS,
  TOOL_KEYS,
  type History,
  type Kept,
  type Step,
  isPlaceEdit,
  keptFor,
  keptKey,
  logged,
  redone,
  restored,
  stepOf,
  undone,
} from './floorHistory.ts';
import { type Item, type Party, type Plan, freedParty, samplePlan, sampleTray } from './seating.ts';

const ME = 'Folake Adeyemi';
const PRIYA = 'Priya Shah';

interface Page {
  plan: Plan;
  hist: History;
}

function page(): Page {
  return { plan: samplePlan(), hist: NO_HISTORY };
}

function item(one: Page, id: string): Item {
  const found = one.plan.items.find((each) => each.id === id);

  if (found == null) throw new Error(id);
  return found;
}

function changed(one: Page, id: string, change: Partial<Item>): Page {
  return {
    ...one,
    plan: {
      ...one.plan,
      items: one.plan.items.map((each) => (each.id === id ? { ...each, ...change } : each)),
    },
  };
}

function moveOf(one: Page, id: string, x: number, y: number): Page {
  return logged(one, changed(one, id, { x, y }), ME);
}

/** A colleague's save: a new version and their name, as sc-5028's live update brings it. */
function theirs(one: Page, id: string, change: Partial<Item>, by: string | null = PRIYA): Page {
  const now = item(one, id);

  return changed(one, id, { ...change, version: (now.version ?? 1) + 1, changedBy: by });
}

function apply(one: Page, out: ReturnType<typeof undone>): Page {
  if (out.kind === 'none') return one;
  if (out.kind !== 'done') return { ...one, hist: out.history };
  return { plan: { ...one.plan, items: out.items }, hist: out.history };
}

describe('a step (sc-5029)', () => {
  it('is where an item is, its turn and its size, never its name, seats or shape', () => {
    expect(isPlaceEdit({ x: 10, y: 20 })).toBe(true);
    expect(isPlaceEdit({ rot: 15 })).toBe(true);
    expect(isPlaceEdit({ d: 200 })).toBe(true);
    expect(isPlaceEdit({ name: 'Table 40' })).toBe(false);
    expect(isPlaceEdit({ x: 10, name: 'Table 40' })).toBe(false);
    expect(isPlaceEdit({ kind: 'rect', w: 200 })).toBe(false);
    expect(isPlaceEdit({})).toBe(false);
  });

  it('holds only the items that moved, however many', () => {
    const was = samplePlan().items;
    const now = was.map((one) => (['t1', 't2', 't3'].includes(one.id) ? { ...one, y: 500 } : one));
    const step = stepOf(was, now, 1);

    expect(Object.keys(step?.after ?? {}).sort()).toEqual(['t1', 't2', 't3']);
    expect(step?.before.t1?.y).toBe(620);
  });

  it('is nothing when only a name or the chairs changed', () => {
    const was = samplePlan().items;
    const now = was.map((one) => (one.id === 't1' ? { ...one, name: 'Family' } : one));

    expect(stepOf(was, now, 1)).toBeNull();
  });

  it('keeps the guests a deletion freed, to seat them back', () => {
    const was = samplePlan().items;
    const step = stepOf(
      was,
      was.filter((one) => one.id !== 't8'),
      1,
    );

    expect(step?.after.t8).toBeNull();
    expect(step?.freed.length).toBe(5);
  });

  it('gives each item it saved a new version, in your name', () => {
    const next = moveOf(page(), 't4', 1700, 700);

    expect(item(next, 't4').version).toBe(2);
    expect(item(next, 't4').changedBy).toBe(ME);
    expect(next.hist.past).toHaveLength(1);
  });
});

describe('the history', () => {
  it('keeps the last 100 steps', () => {
    let one = page();

    for (let n = 0; n < HISTORY_CAP + 5; n += 1) one = moveOf(one, 't1', 400 + n, 620);
    expect(one.hist.past).toHaveLength(HISTORY_CAP);
  });

  it('empties Redo with a new change', () => {
    let one = moveOf(moveOf(page(), 't1', 450, 620), 't2', 850, 620);

    one = apply(one, undone(one.hist, one.plan.items, [], ME));
    expect(one.hist.future).toHaveLength(1);
    one = moveOf(one, 't3', 1250, 620);
    expect(one.hist.future).toHaveLength(0);
  });

  it('has nothing to step to when empty', () => {
    expect(undone(NO_HISTORY, samplePlan().items, [], ME).kind).toBe('none');
    expect(redone(NO_HISTORY, samplePlan().items, [], ME).kind).toBe('none');
  });
});

describe('Undo and Redo', () => {
  it('puts a move back and offers it to Redo', () => {
    const one = moveOf(page(), 't4', 1700, 700);
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(out.items.find((each) => each.id === 't4')).toMatchObject({ x: 1590, y: 620 });
    expect(out.back).toEqual(['t4']);
    expect(out.history.past).toHaveLength(0);
    expect(out.history.future).toHaveLength(1);
  });

  it('redoes it', () => {
    let one = moveOf(page(), 't4', 1700, 700);

    one = apply(one, undone(one.hist, one.plan.items, [], ME));
    const out = redone(one.hist, one.plan.items, [], ME);

    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(out.items.find((each) => each.id === 't4')).toMatchObject({ x: 1700, y: 700 });
    expect(out.history.past).toHaveLength(1);
  });

  it('steps back through several, your own later writes never skipping the earlier', () => {
    let one = moveOf(page(), 't4', 1700, 700);

    one = moveOf(one, 't4', 1800, 800);
    one = apply(one, undone(one.hist, one.plan.items, [], ME));
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(out.items.find((each) => each.id === 't4')).toMatchObject({ x: 1590, y: 620 });
  });

  it('undoes and redoes a renumber and a section, which a tool makes one step', () => {
    for (const change of [{ name: 'Table 21' }, { sec: 'garden' }]) {
      const one = page();
      const next = logged(one, changed(one, 't4', change), ME, one.plan.items, TOOL_KEYS);
      const out = undone(next.hist, next.plan.items, [], ME);

      expect(out.kind).toBe('done');
      if (out.kind !== 'done') return;
      expect(out.items.find((each) => each.id === 't4')).toMatchObject({
        name: item(one, 't4').name,
        sec: item(one, 't4').sec,
      });
      const back = apply(next, out);
      const again = redone(back.hist, back.plan.items, [], ME);

      expect(again.kind === 'done' && again.items.find((each) => each.id === 't4')).toMatchObject(
        change,
      );
    }
  });

  it('turns back only what the step changed, keeping a later rename', () => {
    let one = moveOf(page(), 't4', 1700, 700);

    one = changed(one, 't4', { name: 'Family' });
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind === 'done' && out.items.find((each) => each.id === 't4')?.name).toBe('Family');
  });

  it('takes an add off the plan, choosing nothing', () => {
    const one = page();
    const added: Item = { ...item(one, 't10'), id: 't11', name: 'Table 11', x: 300, y: 1400 };
    const next = logged(
      one,
      { ...one, plan: { ...one.plan, items: [...one.plan.items, added] } },
      ME,
    );
    const out = undone(next.hist, next.plan.items, [], ME);

    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(out.items.some((each) => each.id === 't11')).toBe(false);
    expect(out.back).toEqual([]);
  });

  it('puts a deleted table back and seats its freed guests back', () => {
    const one = page();
    const freed = item(one, 't8').chairs.flatMap((chair) =>
      chair.who == null ? [] : [freedParty(chair.who)],
    );
    const next = logged(
      one,
      { ...one, plan: { ...one.plan, items: one.plan.items.filter((each) => each.id !== 't8') } },
      ME,
    );
    const tray = [...sampleTray(), ...freed];
    const out = undone(next.hist, next.plan.items, tray, ME);

    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(
      out.items.find((each) => each.id === 't8')?.chairs.filter((c) => c.who != null),
    ).toHaveLength(5);
    expect(out.tray).toEqual(sampleTray());
  });
});

describe('items changed since', () => {
  function aligned(): Page {
    const one = page();
    const now = one.plan.items.map((each) =>
      ['t1', 't2', 't3', 't4'].includes(each.id) ? { ...each, y: 560 } : each,
    );

    return logged(one, { ...one, plan: { ...one.plan, items: now } }, ME);
  }

  it('skips one a colleague changed and undoes the rest, naming who', () => {
    const one = theirs(aligned(), 't4', { x: 1650 });
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind).toBe('done');
    if (out.kind !== 'done') return;
    expect(out.skipped).toEqual([{ name: 'Table 4', by: PRIYA, gone: false }]);
    expect(out.back.sort()).toEqual(['t1', 't2', 't3']);
    expect(out.items.find((each) => each.id === 't4')?.x).toBe(1650);
  });

  it('skips one with no name to give when changedBy is null', () => {
    const one = theirs(aligned(), 't4', { x: 1650 }, null);
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind === 'done' && out.skipped).toEqual([
      { name: 'Table 4', by: null, gone: false },
    ]);
  });

  it('skips one a colleague deleted, with no name to give', () => {
    const one = aligned();
    const gone = {
      ...one,
      plan: { ...one.plan, items: one.plan.items.filter((each) => each.id !== 't4') },
    };
    const out = undone(gone.hist, gone.plan.items, [], ME);

    expect(out.kind === 'done' && out.skipped).toEqual([{ name: 'Table 4', by: null, gone: true }]);
  });

  it('skips several', () => {
    const one = theirs(theirs(aligned(), 't4', { x: 1650 }), 't3', { x: 1150 });
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind === 'done' && out.skipped).toHaveLength(2);
  });

  it('changes nothing when every item is skipped, and the step leaves the history', () => {
    let one = moveOf(page(), 't9', 1600, 1100);

    one = moveOf(one, 't4', 1700, 700);
    one = theirs(one, 't4', { x: 1650 });
    const out = undone(one.hist, one.plan.items, [], ME);

    expect(out.kind).toBe('skippedAll');
    if (out.kind !== 'skippedAll') return;
    expect(out.history.past).toHaveLength(1);
    expect(out.history.future).toHaveLength(0);
  });

  it('skips in the same way on Redo', () => {
    let one = moveOf(page(), 't4', 1700, 700);

    one = apply(one, undone(one.hist, one.plan.items, [], ME));
    one = theirs(one, 't4', { x: 1500 });
    expect(redone(one.hist, one.plan.items, [], ME).kind).toBe('skippedAll');
  });
});

describe('seats changed since', () => {
  it('refuses a deletion’s Undo whole when a freed guest has been seated elsewhere', () => {
    const one = page();
    const next = logged(
      one,
      { ...one, plan: { ...one.plan, items: one.plan.items.filter((each) => each.id !== 't8') } },
      ME,
    );
    const out = undone(next.hist, next.plan.items, sampleTray(), ME);

    expect(out.kind).toBe('seatsChanged');
  });

  it('refuses an add’s Undo whole once somebody sits at it', () => {
    const one = page();
    const added: Item = { ...item(one, 't10'), id: 't11', name: 'Table 11', x: 300, y: 1400 };
    let next = logged(
      one,
      { ...one, plan: { ...one.plan, items: [...one.plan.items, added] } },
      ME,
    );

    next = changed(next, 't11', {
      chairs: added.chairs.map((chair, i) =>
        i === 0 ? { state: 'taken', who: 'Ama Owusu' } : chair,
      ),
    });
    expect(undone(next.hist, next.plan.items, [], ME).kind).toBe('seatsChanged');
  });
});

describe('kept on this device', () => {
  const kept: Kept = {
    event: 'evt-wed-4',
    person: 'me',
    last: 0,
    steps: [{ id: 1, before: {}, after: {}, keys: PLACE_KEYS, freed: [] }],
  };

  it('is kept per event and person', () => {
    expect(keptKey('evt-wed-4', 'me')).toBe('soirely.seating.kept.evt-wed-4.me');
  });

  it('is offered to the person who made it, through a sign-in again', () => {
    expect(
      keptFor(kept, { event: 'evt-wed-4', person: 'me', manage: true, at: 1000 }),
    ).toHaveLength(1);
  });

  it('is never offered to anyone else signed in on this device', () => {
    expect(
      keptFor(kept, { event: 'evt-wed-4', person: 'priya', manage: true, at: 1000 }),
    ).toBeNull();
  });

  it('is dropped 7 days after the last step', () => {
    expect(
      keptFor(kept, { event: 'evt-wed-4', person: 'me', manage: true, at: KEEP_MS }),
    ).toHaveLength(1);
    expect(
      keptFor(kept, { event: 'evt-wed-4', person: 'me', manage: true, at: KEEP_MS + 1 }),
    ).toBeNull();
  });

  it('is dropped once its person has lost seating.manage', () => {
    expect(keptFor(kept, { event: 'evt-wed-4', person: 'me', manage: false, at: 1000 })).toBeNull();
  });

  it('is not offered for another event', () => {
    expect(keptFor(kept, { event: 'evt-sat-2', person: 'me', manage: true, at: 1000 })).toBeNull();
  });
});

describe('Restore', () => {
  function keptSteps(one: Page): Step[] {
    let made = moveOf(one, 't4', 1700, 700);

    made = moveOf(made, 't9', 1600, 1150);
    made = moveOf(made, 't10', 2000, 1200);
    return [...made.hist.past];
  }

  it('saves every kept step in order, as one step in the history', () => {
    const one = page();
    const out = restored(one, keptSteps(one), ME);

    expect(out.saved).toBe(3);
    expect(out.dropped).toBe(0);
    expect(out.hist.past).toHaveLength(1);
    expect(item(out, 't4')).toMatchObject({ x: 1700, y: 700 });
  });

  it('drops a step whose item a colleague changed since (412)', () => {
    const one = page();
    const steps = keptSteps(one);
    const out = restored(theirs(one, 't9', { x: 1500 }), steps, ME);

    expect(out.saved).toBe(2);
    expect(out.dropped).toBe(1);
  });

  it('drops a step whose item was deleted since', () => {
    const one = page();
    const steps = keptSteps(one);
    const gone = {
      ...one,
      plan: { ...one.plan, items: one.plan.items.filter((each) => each.id !== 't10') },
    };

    expect(restored(gone, steps, ME).dropped).toBe(1);
  });

  it('drops a step that would now sit outside a smaller room', () => {
    const one = page();
    const steps = keptSteps(one);
    const smaller = {
      ...one,
      plan: { ...one.plan, room: { name: 'Main hall', w: 2050, l: 1800 } },
    };

    expect(restored(smaller, steps, ME).dropped).toBe(1);
  });

  it('drops a deletion of an item somebody is now seated in', () => {
    const one = page();
    const del = logged(
      one,
      { ...one, plan: { ...one.plan, items: one.plan.items.filter((each) => each.id !== 't10') } },
      ME,
    );
    const seatedNow = changed(one, 't10', {
      chairs: item(one, 't10').chairs.map((chair, i) =>
        i === 0 ? { state: 'taken', who: 'Ama Owusu' } : chair,
      ),
    });

    expect(restored(seatedNow, [...del.hist.past], ME).dropped).toBe(1);
  });

  it('is undone as one step, putting back only what it saved', () => {
    const one = page();
    const steps = keptSteps(one);
    const out = restored(theirs(one, 't9', { x: 1500 }), steps, ME);
    const back = undone(out.hist, out.plan.items, [] as Party[], ME);

    expect(back.kind).toBe('done');
    if (back.kind !== 'done') return;
    expect(back.back.sort()).toEqual(['t10', 't4']);
    expect(back.items.find((each) => each.id === 't9')?.x).toBe(1500);
  });
});
