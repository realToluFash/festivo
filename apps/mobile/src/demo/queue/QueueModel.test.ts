import { describe, expect, it } from 'vitest';

import {
  QUEUE_STATES,
  advance,
  buildWords,
  builtOrder,
  drawn,
  focusAfter,
  fresh,
  goOnline,
  heard,
  move,
  onIt,
  onWords,
  pick,
  placeLine,
  placedOn,
  save,
  seed,
  startBuild,
  startOrder,
  startTray,
  tagsFor,
  trayToFinish,
  waiterNext,
} from './QueueModel.ts';

describe('the starting order', () => {
  it('puts tables by number value, then rows, then seat blocks', () => {
    expect(fresh().queues.A).toEqual([
      'Table 2',
      'Table 4',
      'Table 5',
      'Table 10',
      'Row C',
      'Seats 1 to 10',
    ]);
    expect(startOrder([])).toEqual([]);
  });
});

describe('the controls', () => {
  it('draws none of the three on a one-table section', () => {
    expect(['front', 'up', 'down'].some((c) => drawn(c as 'up', 0, 1))).toBe(false);
  });

  it('draws no Bring forward or Move up first, and no Move down last', () => {
    expect([drawn('front', 0, 6), drawn('up', 0, 6), drawn('down', 0, 6)]).toEqual([
      false,
      false,
      true,
    ]);
    expect([drawn('front', 5, 6), drawn('up', 5, 6), drawn('down', 5, 6)]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('keeps focus on the moved table, or its next drawn control at an end', () => {
    expect(focusAfter('up', 2, 6)).toBe('up');
    expect(focusAfter('front', 0, 6)).toBe('down');
    expect(focusAfter('down', 5, 6)).toBe('up');
  });
});

describe('a move', () => {
  it('brings a table forward and says where it went', () => {
    const s = move(fresh(), 'A', 'Row C', 'front');
    expect(s.queues.A[0]).toBe('Row C');
    expect(s.say).toBe('Row C moved to 1 of 6');
    expect(s.focus).toEqual({ place: 'Row C', control: 'down' });
  });

  it('moves one place up and down', () => {
    expect(move(fresh(), 'A', 'Table 5', 'up').queues.A.slice(0, 3)).toEqual([
      'Table 2',
      'Table 5',
      'Table 4',
    ]);
    expect(move(fresh(), 'A', 'Table 5', 'down').queues.A[3]).toBe('Table 5');
  });

  it('changes nothing when another lead already made it', () => {
    const s = move({ ...fresh(), rivalFirst: true }, 'A', 'Row C', 'front');
    expect(s.queues.A[0]).toBe('Row C');
    expect(s.queues.A).toHaveLength(6);
    expect(s.notice).toBeNull();
  });

  it('is refused offline, and nothing changes', () => {
    const before = goOnline(fresh(), false);
    const s = move(before, 'A', 'Row C', 'front');
    expect(s.queues.A).toEqual(before.queues.A);
    expect(s.say).toBe('Changing the queue needs a connection.');
  });
});

describe('build the queue', () => {
  it('saves the placed tables first and the rest in their present order', () => {
    expect(builtOrder(['T1', 'T2', 'T3', 'T4'], ['T3', 'T1'])).toEqual(['T3', 'T1', 'T2', 'T4']);
    let s = startBuild({ ...fresh(), selected: 'D' }, 'D');
    s = pick(pick(s, 'Table 19'), 'Table 18');
    expect(save(s).queues.D).toEqual(['Table 19', 'Table 18', 'Table 15', 'Table 16', 'Table 17']);
  });

  it('takes a second tap out', () => {
    const s = pick(pick(startBuild(fresh(), 'D'), 'Table 19'), 'Table 19');
    expect(s.build?.picked).toEqual([]);
  });

  it('keeps Save off until one table is placed', () => {
    expect(buildWords(['T1', 'T2'], []).canSave).toBe(false);
    expect(buildWords(['T1', 'T2'], ['T2'])).toEqual({
      line: 'Then T1, as they are now.',
      saveLabel: 'Save the queue · T2 first',
      canSave: true,
    });
  });

  it('is refused with the other lead named when the queue changed since', () => {
    const s = save(pick(startBuild({ ...fresh(), rivalFirst: true }, 'D'), 'Table 19'));
    expect(s.notice).toEqual({ kind: 'conflict', by: 'Tobi Adeyemi', section: 'D' });
    expect(s.queues.D).toEqual(['Table 17', 'Table 15', 'Table 16', 'Table 18', 'Table 19']);
    expect(s.build).toBeNull();
  });
});

describe('the tags', () => {
  it('tags a table whose orders are all served Served, and keeps its place', () => {
    const s = fresh();
    expect(tagsFor(s, 'A', 'Table 2').map((t) => t.label)).toEqual(['Served']);
    expect(s.queues.A.indexOf('Table 2')).toBe(0);
  });

  it('names whose tray is out, and the next table', () => {
    const s = fresh();
    expect(tagsFor(s, 'A', 'Table 4')[0]?.label).toBe('Now · Kunle’s tray');
    expect(tagsFor(s, 'A', 'Table 5')[0]?.label).toBe('Up next');
  });
});

describe('the waiter’s Next', () => {
  it('offers an owed plate first', () => {
    expect(waiterNext(fresh())).toEqual({ place: 'Table 10', section: 'A', owed: true });
  });

  it('tells the waiter when a lead’s change moves their next table', () => {
    const s = seed('waiterNotice');
    expect(s.waiterToast).toBe('Ifeoma Nduka changed your queue · Table 5 is next');
    expect(s.moved).toEqual({ place: 'Table 5', by: 'Ifeoma Nduka' });
  });

  it('shows nothing when their next table stays', () => {
    expect(seed('waiterSame').waiterToast).toBe('');
  });

  it('drops Moved up by once its tray starts', () => {
    expect(startTray(seed('waiterNotice')).moved).toBeNull();
  });

  it('takes owed plates across both sections oldest first, then a tie to their own', () => {
    expect(waiterNext(seed('asWell'))?.place).toBe('Table 6');
    expect(waiterNext(seed('asWellTie'))).toEqual({ place: 'Table 5', section: 'A', owed: false });
  });

  it('says where the waiter is, and keeps a tray left in a section they are off', () => {
    expect(onWords(['A'])).toBe('Section A');
    expect(onWords(['A', 'B'])).toBe('Section A, and Section B as well');
    expect(onWords([])).toBe('On no section');
    expect(trayToFinish(fresh())).toBeNull();
    expect(trayToFinish(placedOn(['C'], ''))?.place.name).toBe('Table 4');
  });
});

it('seeds every state', () => {
  for (const name of QUEUE_STATES) expect(seed(name).queues.A).toHaveLength(6);
});

describe('on it', () => {
  it('gives each person their tray, else the next table, and a section with no tables no line', () => {
    expect(onIt(fresh(), 'A')).toEqual([
      { name: 'Kunle Ajayi', initials: 'KA', line: 'Serving Table 4 · 3 plates' },
    ]);
    expect(onIt(fresh(), 'B').map((p) => p.line)).toEqual([
      'Serving Table 9 · 2 plates',
      expect.stringMatching(/^Next: /),
    ]);
    expect(onIt(fresh(), 'E')).toEqual([{ name: 'Yinka Hassan', initials: 'YH', line: '' }]);
  });

  it('names an owed table first, while Queue keeps Up next on its order', () => {
    const s = fresh();
    Object.assign(s.places['Table 8'] ?? {}, { owed: 1, owedAt: '20:40' });
    expect(onIt(s, 'B')[1]?.line).toBe('Next: Table 8');
    expect(tagsFor(s, 'B', 'Table 8').map((t) => t.label)).toEqual(['Owed · goes first']);
    expect(tagsFor(s, 'B', 'Table 6')[0]?.label).toBe('Up next');
  });

  it('says when nobody is on the section', () => {
    expect(onIt(fresh(), 'C')).toEqual([
      { name: 'Nobody on Section C', initials: '–', line: 'Put someone on it from Team' },
    ]);
  });
});

describe('before Start service', () => {
  const lineAt = (s: ReturnType<typeof seed>, name: string): string => {
    const p = s.places[name];
    if (p == null) throw new Error(`No place ${name}`);
    return placeLine(p).replaceAll('\u00A0', ' ');
  };
  const person = (s: ReturnType<typeof seed>, id: 'A' | 'B' | 'E') => onIt(s, id)[0]?.line;

  it('has nothing to serve: no tag, no count and no line for a person', () => {
    const s = seed('beforeStart');
    const a = s.queues.A;
    expect(a.map((n) => tagsFor(s, 'A', n))).toEqual(a.map(() => []));
    expect(a.map((n) => lineAt(s, n))).toEqual(a.map(() => ''));
    expect(onIt(s, 'A')).toEqual([{ name: 'Kunle Ajayi', initials: 'KA', line: '' }]);
    expect(Object.values(s.places).filter((x) => x.flag !== '')).toEqual([]);
  });

  it('still says when nobody is on the section', () => {
    expect(onIt(seed('beforeNobody'), 'C')[0]).toMatchObject({
      name: 'Nobody on Section C',
      line: 'Put someone on it from Team',
    });
  });

  it('keeps a person’s name alone until their own section’s first order', () => {
    const started = seed('justStarted');
    expect(started.started).toBe(true);
    expect([person(started, 'A'), person(started, 'B')]).toEqual(['', '']);
    const elsewhere = advance(started);
    expect([person(elsewhere, 'A'), person(elsewhere, 'B')]).toEqual(['', 'Next: Table 6']);
    const first = advance(elsewhere);
    expect(person(first, 'A')).toBe('Next: Table 2');
    expect(lineAt(first, 'Table 2')).toBe('0 of 8 served · 8 to serve');
    expect(first.places['Table 5']?.flag).toBe('1 nut allergy');
    expect(first.places['Row C']?.flag).toBe('2 vegan');
  });

  it('says Nobody left to serve once served, and on a later course with nothing here', () => {
    const served = seed('allServed');
    expect(person(served, 'A')).toBe('Nobody left to serve');
    expect(lineAt(served, 'Table 2')).toBe('8 of 8 served');
    const later = advance(served);
    expect(person(later, 'A')).toBe('Nobody left to serve');
    expect(lineAt(later, 'Table 2')).toBe('');
    for (const name of later.queues.A)
      expect(tagsFor(later, 'A', name).map((t) => t.label)).toEqual(['Served']);
    expect(advance(later)).toBe(later);
  });

  it('never gives a section with no tables a line', () => {
    for (const name of ['beforeStart', 'justStarted', 'laterCourse', 'noTables'] as const)
      expect(person(seed(name), 'E')).toBe('');
  });

  it('keeps the section, the order and a queue being built when service starts elsewhere', () => {
    const building = move(seed('beforeBuild'), 'A', 'Row C', 'front');
    const s = advance(building);
    expect(s.build).toEqual({ section: 'A', picked: ['Table 5'] });
    expect(s.queues).toEqual(building.queues);
    expect(s.selected).toBe('A');
  });

  it('leaves the count out with nobody due, and keeps an owed plate with no dot before it', () => {
    const s = seed('nobodyDue');
    expect(lineAt(s, 'Table 2')).toBe('');
    expect(lineAt(s, 'Table 10')).toBe('1 owed');
    expect(lineAt(s, 'Table 5')).toBe('0 of 8 served · 8 to serve');
  });

  it('is heard as its place and name, with no empty sentence', () => {
    expect(heard(seed('beforeStart'), 'A', 'Table 4')).toBe('2 of 6. Table 4');
    expect(heard(seed('nobodyDue'), 'A', 'Table 10').replaceAll('\u00A0', ' ')).toBe(
      '4 of 6. Table 10. 1 owed. Owed · goes first',
    );
  });
});

describe('a guest waiting for a choice', () => {
  const at = (s: ReturnType<typeof seed>, name: string) => {
    const p = s.places[name];
    if (p == null) throw new Error(`No place ${name}`);
    return p;
  };
  const line = (s: ReturnType<typeof seed>, name: string): string =>
    placeLine(at(s, name)).replaceAll('\u00A0', ' ');
  const sum = (p: ReturnType<typeof at>): number =>
    p.served + p.choice + p.toServe + p.onTray + p.kitchen;

  it('comes straight after served, one or two, and never at 0', () => {
    const s = seed('choice');
    expect(line(s, 'Table 5')).toBe('0 of 8 served · 1 waiting for a choice · 7 to serve');
    expect(line(s, 'Seats 1 to 10')).toBe(
      '0 of 10 served · 2 waiting for a choice · 5 to serve · 3 waiting on the kitchen',
    );
    expect(line(s, 'Row C')).toBe('0 of 10 served · 1 waiting for a choice · 9 to serve');
    expect(line(fresh(), 'Table 5')).toBe('0 of 8 served · 8 to serve');
  });

  it('counts a guest from a started tray once, and the line adds up to due', () => {
    const s = seed('choice');
    expect(line(s, 'Table 4')).toBe(
      '3 of 8 served · 1 waiting for a choice · 2 on a tray · 2 waiting on the kitchen',
    );
    for (const p of Object.values(s.places)) if (p.owed === 0) expect(sum(p)).toBe(p.total);
  });

  it('holds an owed run-out plate out of owed', () => {
    const s = seed('choiceOwed');
    expect(line(s, 'Table 10')).toBe('2 of 6 served · 1 waiting for a choice · 3 to serve');
    expect(tagsFor(s, 'A', 'Table 10').map((t) => t.kind)).not.toContain('owed');
    expect(at(s, 'Table 10').owedAt).toBe('20:31');
  });

  it('keeps the tag for a table with another owed plate, and counts that plate', () => {
    const s = seed('choiceOwed');
    expect(line(s, 'Row C')).toBe('2 of 10 served · 1 waiting for a choice · 6 to serve · 1 owed');
    expect(tagsFor(s, 'A', 'Row C').map((t) => t.kind)).toContain('owed');
    expect(waiterNext(s)).toEqual({ place: 'Row C', section: 'A', owed: true });
  });

  it('brings the tag back once chosen, owed from when it was first owed', () => {
    const s = seed('choiceOwedMade');
    expect(line(s, 'Table 10')).toBe('2 of 6 served · 3 to serve · 1 owed');
    expect(tagsFor(s, 'A', 'Table 10').map((t) => t.kind)).toContain('owed');
    expect(waiterNext(s)).toEqual({ place: 'Table 10', section: 'A', owed: true });
  });

  it('moves a guest to to serve, or to the kitchen when the replacement is Preparing', () => {
    const s = seed('choiceMade');
    expect(line(s, 'Table 5')).toBe('0 of 8 served · 8 to serve');
    expect(line(s, 'Seats 1 to 10')).toBe('0 of 10 served · 5 to serve · 5 waiting on the kitchen');
  });

  it('wraps only between counts, the dot ending the line it follows', () => {
    const l = placeLine(at(seed('choice'), 'Table 4'));
    const pieces = l.split(' ');
    expect(pieces).toHaveLength(4);
    for (const piece of pieces.slice(0, -1)) expect(piece.endsWith('\u00A0·')).toBe(true);
  });
});
