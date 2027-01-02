import { describe, expect, it } from 'vitest';

import {
  type Act,
  type Flow,
  type Written,
  FRESH,
  checkFor,
  doneMessages,
  goesBack,
  heldNotices,
  maySend,
  opensAtEnd,
  nextSavedId,
  problemOf,
  reduce,
  startFlow,
  unsaved,
  writtenTo,
} from './writeFlow.ts';
import { ADDED, BALANCE, CHOSEN, SAVED, TITLE, WIRE, byName } from './writeSample.ts';
import { GOES_AT, STARTS } from './writeStates.ts';

const START = startFlow({
  people: byName(ADDED),
  added: ADDED,
  saved: SAVED,
  balance: BALANCE,
});
const SHUTTLES: Written = {
  to: { kind: 'preset', preset: 'coming' },
  title: TITLE,
  wire: WIRE,
  channels: ['email', 'sms'],
};
const AT = '2026-10-24T08:41:00Z';
const run = (flow: Flow, ...acts: readonly Act[]) => acts.reduce(reduce, flow);
const seconds = (count: number): Act[] =>
  Array.from({ length: count }, () => ({ do: 'tick' }) as const);
const wrote = (part: Partial<Written> = SHUTTLES, flow = START) =>
  run(flow, { do: 'new' }, { do: 'write', part });
const CONFIRM: Act = { do: 'confirm', at: AT, without: null };
const sending = (part: Partial<Written> = SHUTTLES, flow = START) =>
  run(wrote(part, flow), { do: 'send' }, CONFIRM);
const first = (flow: Flow) => {
  const [message] = flow.messages;
  if (message == null) throw new Error('no message');

  return message;
};
const row = (flow: Flow) => {
  const [draft] = flow.drafts;
  if (draft == null) throw new Error('no draft');

  return draft;
};

describe('a new message', () => {
  it('starts with All guests and Email', () => {
    const flow = run(START, { do: 'new' });

    expect(flow.written).toEqual(FRESH);
    expect(writtenTo(flow)).toHaveLength(105);
  });

  it('cannot be sent with a title alone', () => {
    const flow = run(wrote({ title: TITLE }), { do: 'send' });

    expect(maySend(flow.written)).toBe(false);
    expect(flow.sheet).toBeNull();
  });

  it('keeps what was typed over a limit, and says which', () => {
    const long = 'a'.repeat(151);
    const flow = run(wrote({ ...SHUTTLES, title: long }), { do: 'send' });

    expect([flow.problem, flow.sheet, flow.written.title]).toEqual(['title', null, long]);
    expect(run(flow, { do: 'write', part: { title: TITLE } }).problem).toBeNull();
    expect(problemOf(wrote({ ...SHUTTLES, wire: 'a'.repeat(10_001) }))).toBe('message');
  });

  it('is refused with nobody ticked or nobody matching', () => {
    expect(problemOf(wrote({ ...SHUTTLES, to: { kind: 'chosen', ids: [] } }))).toBe('choose');
    expect(problemOf(wrote({ ...SHUTTLES, to: { kind: 'filter', conditions: [] } }))).toBe(
      'nobody',
    );
  });
});

describe('the draft that is kept', () => {
  it('is none for a blank message, and one row for a message with words', () => {
    expect(run(START, { do: 'new' }, { do: 'new' }).drafts).toEqual([]);
    expect(run(wrote({ title: '  ', wire: '\n' }), { do: 'close' }).drafts).toEqual([]);

    const kept = run(wrote(), { do: 'new' });

    expect(kept.drafts).toHaveLength(1);
    expect(kept.written).toEqual(FRESH);
    expect(kept.page).toEqual({ kind: 'compose' });
  });

  it('comes back whole, and is saved to its own row again', () => {
    const kept = run(wrote(), { do: 'new' });
    const back = run(kept, { do: 'openDraft', id: row(kept).id });

    expect(back.written).toEqual(SHUTTLES);
    expect(back.drafts).toHaveLength(1);

    const changed = run(back, { do: 'write', part: { title: 'Buses' } }, { do: 'close' });

    expect(changed.drafts.map((one) => one.written.title)).toEqual(['Buses']);
    expect(changed.messages).toEqual([]);
  });

  it('saves the message in hand before another opens', () => {
    const one = run(wrote(), { do: 'new' }, { do: 'write', part: { wire: 'Second' } });
    const both = run(one, { do: 'openDraft', id: row(one).id });

    expect(both.drafts.map((draft) => draft.written.wire).sort()).toEqual(['Second', WIRE].sort());
    expect(both.written.wire).toBe(WIRE);
  });

  it('goes when its words are cleared, or when it is sent', () => {
    const kept = run(wrote(), { do: 'close' });
    const id = row(kept).id;

    expect(
      run(
        kept,
        { do: 'openDraft', id },
        { do: 'write', part: { title: '', wire: '' } },
        { do: 'close' },
      ).drafts,
    ).toEqual([]);
    expect(run(kept, { do: 'openDraft', id }, { do: 'send' }, CONFIRM).drafts).toEqual([]);
  });
});

describe('the ten seconds', () => {
  it('sends nothing until they end, then takes the credits', () => {
    const nine = run(sending(), ...seconds(9));

    expect([first(nine).state, first(nine).left, nine.balance]).toEqual(['counting', 1, 6]);

    const ten = run(nine, ...seconds(1));

    expect(first(ten)).toMatchObject({ state: 'sent', people: 64, reached: 63 });
    expect(first(ten).told).toEqual(['email', 'sms']);
    expect(ten.balance).toBe(0);
    expect(heldNotices(ten)).toHaveLength(52);
  });

  it('goes on while another page is open', () => {
    const away = run(sending(), { do: 'list' }, ...seconds(10));

    expect(away.page).toEqual({ kind: 'list' });
    expect(first(away).state).toBe('sent');
  });

  it('puts the whole message back on Cancel, with its row and without a send', () => {
    const kept = run(wrote(), { do: 'close' });
    const id = row(kept).id;
    const counting = run(kept, { do: 'openDraft', id }, { do: 'send' }, CONFIRM, ...seconds(4));
    const back = run(counting, { do: 'cancel', id: first(counting).id });

    expect(back).toMatchObject({
      page: { kind: 'compose' },
      written: SHUTTLES,
      draft: id,
      messages: [],
      balance: 6,
      cancelled: 1,
    });
    expect(back.drafts).toHaveLength(1);
    expect(run(back, { do: 'cancel', id: first(counting).id })).toBe(back);
  });

  it('puts every channel back after a send without SMS', () => {
    const counting = run(wrote(), { do: 'send' }, { do: 'confirm', at: AT, without: ['sms'] });

    expect(first(counting).written.channels).toEqual(['email']);
    expect(run(counting, { do: 'cancel', id: first(counting).id }).written.channels).toEqual([
      'email',
      'sms',
    ]);
    const gone = run(counting, ...seconds(10));

    expect([gone.balance, heldNotices(gone).length]).toEqual([6, 0]);
  });

  it('holds every text at no credits and reaches nobody', () => {
    const flow = run(
      sending({ ...SHUTTLES, channels: ['sms'] }, { ...START, balance: 0 }),
      ...seconds(10),
    );

    expect(first(flow)).toMatchObject({ people: 64, reached: 0, told: [] });
    expect(
      heldNotices(flow)
        .slice(0, 15)
        .map(({ person }) => person.name),
    ).toEqual([
      'Amara Okafor',
      'Kwame Mensah',
      'Abena Owusu',
      'Ifeoma Nwosu',
      'Adebayo Ogunlesi',
      'João Almeida',
      'Laila Rahman',
      'Imani Njoroge',
      'Abiodun Salako',
      'Anjali Mehta',
      'André Moreau',
      'Ayodele Fashola',
      'Amaka Eze',
      'Ifeanyi Obi',
      'Adaora Nnamdi',
    ]);
  });
});

describe('the notices that wait for credits', () => {
  const none = startFlow({ ...START, balance: 0 });
  const texted = (flow: Flow, title: string, part: Partial<Written> = {}) =>
    run(sending({ ...SHUTTLES, title, channels: ['sms'], ...part }, flow), ...seconds(10));
  const queue = (flow: Flow) =>
    heldNotices(flow).map(({ person, message }) => `${message.written.title}: ${person.name}`);
  const one: Partial<Written> = { to: { kind: 'chosen', ids: ['kwame-mensah'] } };

  it('stay in the order they were held, whatever is held after them', () => {
    const shuttles = texted(none, 'Shuttle times');
    const before = queue(shuttles);
    const byOne = queue(texted(shuttles, 'Gate update', one));
    const byAll = queue(texted(shuttles, 'Gate update', { to: { kind: 'preset', preset: 'all' } }));

    expect([before.length, byOne.length, byAll.length]).toEqual([58, 59, 150]);
    expect([before[0], before[57]]).toEqual([
      'Shuttle times: Amara Okafor',
      'Shuttle times: Yaw Darko',
    ]);
    expect(byOne.slice(0, 58)).toEqual(before);
    expect(byOne[58]).toBe('Gate update: Kwame Mensah');
    expect(byAll.slice(0, 58)).toEqual(before);
    expect(byAll.slice(58).every((row) => row.startsWith('Gate update: '))).toBe(true);
  });

  it('keep their places as some of them go', () => {
    const both = texted(texted(none, 'Shuttle times'), 'Gate update', one);
    const partly = {
      ...both,
      messages: both.messages.map((message) => ({ ...message, waits: message.waits.slice(-3) })),
    };

    expect(queue(partly)).toEqual([...queue(both).slice(55, 58), 'Gate update: Kwame Mensah']);
  });

  it('wait by when each message went, not by when it was written or listed', () => {
    const scheduled = run(
      wrote({ ...SHUTTLES, title: 'Written first', channels: ['sms'], ...one }, none),
      { do: 'send' },
      { do: 'schedule', goesAt: GOES_AT },
    );
    const other = texted(scheduled, 'Went first', one);
    const both = run(
      other,
      { do: 'sendNow', id: other.messages.find((each) => each.state === 'scheduled')?.id ?? '' },
      CONFIRM,
      ...seconds(10),
    );

    expect(queue(both)).toEqual(['Went first: Kwame Mensah', 'Written first: Kwame Mensah']);
    expect(doneMessages(both).map((each) => each.written.title)).toEqual([
      'Written first',
      'Went first',
    ]);
  });

  it('bring the way to them into sight, as Cancel is for its ten seconds', () => {
    const counting = sending({ ...SHUTTLES, channels: ['sms'], ...one }, none);
    const held = run(counting, ...seconds(10));
    const reached = run(sending({ ...SHUTTLES, channels: ['email'], ...one }), ...seconds(10));

    expect([counting, held, reached].map((flow) => opensAtEnd(first(flow)))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('wait in the order they were sent where two go in the same second', () => {
    const two = sending(
      { ...SHUTTLES, title: 'Second', channels: ['sms'], ...one },
      sending({ ...SHUTTLES, title: 'First', channels: ['sms'], ...one }, none),
    );

    expect(queue(run(two, ...seconds(10)))).toEqual([
      'First: Kwame Mensah',
      'Second: Kwame Mensah',
    ]);
  });
});

describe('a send that is refused', () => {
  it('keeps the check open with everything in it, and the same button tries again', () => {
    const refused = run(wrote(SHUTTLES, { ...START, refusals: 1 }), { do: 'send' }, CONFIRM);

    expect(refused).toMatchObject({
      sheet: 'check',
      refused: true,
      written: SHUTTLES,
      messages: [],
      balance: 6,
    });

    const again = run(refused, CONFIRM);

    expect([again.refused, first(again).state]).toEqual([false, 'counting']);
  });

  it('keeps a refused Schedule on its sheet too, and the same button tries again', () => {
    const later = { do: 'schedule', goesAt: GOES_AT } as const;
    const refused = run(
      wrote(SHUTTLES, { ...START, refusals: 1 }),
      { do: 'send' },
      { do: 'sheet', sheet: 'when' },
      later,
    );

    expect(refused).toMatchObject({
      sheet: 'when',
      refused: true,
      written: SHUTTLES,
      messages: [],
    });
    expect(run(refused, { do: 'sheet', sheet: 'check' }).refused).toBe(false);
    expect(first(run(refused, later))).toMatchObject({ state: 'scheduled', goesAt: GOES_AT });
  });

  it('is said no more once the check is left', () => {
    const refused = run(wrote(SHUTTLES, { ...START, refusals: 1 }), { do: 'send' }, CONFIRM);

    expect(run(refused, { do: 'edit' }, { do: 'send' }).refused).toBe(false);
  });
});

describe('a scheduled message', () => {
  const planned = run(wrote(), { do: 'send' }, { do: 'schedule', goesAt: GOES_AT });
  const { id } = first(planned);

  it('waits, uses no credits and leaves no draft', () => {
    const later = run(planned, ...seconds(12));

    expect(first(later)).toMatchObject({ state: 'scheduled', goesAt: GOES_AT });
    expect([later.balance, later.drafts.length]).toEqual([6, 0]);
  });

  it('goes now after the check, and Cancel leaves it scheduled', () => {
    const now = run(planned, { do: 'sendNow', id });

    expect([now.sheet, checkFor(now).people]).toEqual(['check', 64]);
    expect(run(now, { do: 'edit' })).toMatchObject({ sheet: null, scheduled: null });

    const counting = run(now, CONFIRM);

    expect(first(counting)).toMatchObject({ id, state: 'counting' });
    expect(first(run(counting, { do: 'cancel', id }))).toMatchObject({
      state: 'scheduled',
      goesAt: GOES_AT,
    });
    expect(run(counting, ...seconds(10)).messages).toHaveLength(1);
  });

  it('keeps its time through a change, and makes no draft of it', () => {
    const changed = run(
      planned,
      { do: 'change', id },
      { do: 'write', part: { title: 'Buses' } },
      { do: 'keep' },
    );

    expect(first(changed)).toMatchObject({ state: 'scheduled', goesAt: GOES_AT });
    expect(first(changed).written.title).toBe('Buses');
    const left = run(planned, { do: 'change', id }, { do: 'close' });

    expect([left.drafts.length, left.page]).toEqual([0, { kind: 'message', id }]);
  });

  it('leaves Preview for the title that stops a Save pressed there', () => {
    const title = 'a'.repeat(151);
    const stopped = run(
      planned,
      { do: 'change', id },
      { do: 'write', part: { title } },
      { do: 'preview', on: true },
      { do: 'keep' },
    );

    expect(stopped).toMatchObject({ problem: 'title', previewing: false, sheet: null });
    expect(stopped.written).toEqual({ ...first(planned).written, title });
    expect(first(stopped)).toEqual(first(planned));
  });

  it('works out who matches again when it goes', () => {
    const fewer = { ...planned, people: planned.people.filter((one) => one.id !== CHOSEN[0]) };
    const gone = run(fewer, { do: 'sendNow', id }, CONFIRM, ...seconds(10));

    expect(first(gone).people).toBe(63);
  });
});

describe('a change to a scheduled message', () => {
  const planned = run(wrote(), { do: 'send' }, { do: 'schedule', goesAt: GOES_AT });
  const { id } = first(planned);
  const later = '2026-10-31T11:00:00.000Z';
  const typed = (part: Partial<Written>, flow = planned) =>
    run(flow, { do: 'change', id }, { do: 'write', part });

  it('is unsaved while its title or its words differ from what is saved', () => {
    expect(unsaved(run(planned, { do: 'change', id }))).toBe(false);
    expect([unsaved(typed({ title: 'Buses' })), unsaved(typed({ wire: 'By the gate.' }))]).toEqual([
      true,
      true,
    ]);
    expect(unsaved(run(typed({ title: 'Buses' }), { do: 'write', part: { title: TITLE } }))).toBe(
      false,
    );
  });

  it('is asked about before any page is gone back to: the two never meet', () => {
    const asked: Flow = { ...planned, page: { kind: 'compose', asked: true }, written: FRESH };
    const emptied = typed({ title: '', wire: '' }, asked);

    expect([goesBack(asked), unsaved(asked)]).toEqual([true, false]);
    expect([goesBack(emptied), unsaved(emptied)]).toEqual([false, true]);
  });

  it('is never unsaved in a new message, which is kept as a draft', () => {
    expect([unsaved(wrote()), run(wrote(), { do: 'close' }).drafts.length]).toEqual([false, 1]);
  });

  it('stays on the edit with the words typed where Save is refused, and the next Save goes', () => {
    const refused = run(
      typed({ title: 'Buses' }, { ...planned, refusals: 1 }),
      { do: 'preview', on: true },
      { do: 'sheet', sheet: 'leaving' },
      { do: 'keep' },
    );

    expect(refused).toMatchObject({
      page: { kind: 'compose' },
      sheet: null,
      previewing: false,
      refused: true,
      written: { ...SHUTTLES, title: 'Buses' },
    });
    expect(first(refused)).toEqual(first(planned));

    const saved = run(refused, { do: 'keep' });

    expect([saved.page, first(saved).written.title]).toEqual([{ kind: 'message', id }, 'Buses']);
  });

  it('takes the refusal away as the words are typed again', () => {
    const refused = run(typed({ title: 'Buses' }, { ...planned, refusals: 1 }), { do: 'keep' });

    expect(run(refused, { do: 'write', part: { title: 'Bus' } }).refused).toBe(false);
  });

  it('moves the send at once with the words as they were saved, and keeps what is typed', () => {
    const moved = run(
      typed({ title: 'Buses' }),
      { do: 'sheet', sheet: 'when' },
      { do: 'move', goesAt: later },
    );

    expect(moved).toMatchObject({
      page: { kind: 'compose' },
      sheet: null,
      written: { ...SHUTTLES, title: 'Buses' },
      scheduled: { goesAt: later },
    });
    expect(first(moved)).toEqual({ ...first(planned), goesAt: later });
    expect(unsaved(moved)).toBe(true);
  });

  it('goes with the saved words at the new time once it is discarded, or the new ones once saved', () => {
    const moved = run(typed({ title: 'Buses' }), { do: 'move', goesAt: later });

    expect(first(run(moved, { do: 'close' }))).toEqual({ ...first(planned), goesAt: later });
    expect(first(run(moved, { do: 'keep' }))).toMatchObject({
      goesAt: later,
      written: { ...SHUTTLES, title: 'Buses' },
    });
  });

  it('leaves the time alone where the move is refused, on the sheet it was asked in', () => {
    const refused = run(
      typed({ title: 'Buses' }, { ...planned, refusals: 1 }),
      { do: 'sheet', sheet: 'when' },
      { do: 'move', goesAt: later },
    );

    expect(refused).toMatchObject({ sheet: 'when', refused: true, scheduled: { goesAt: GOES_AT } });
    expect(first(refused).goesAt).toBe(GOES_AT);
  });

  it('closes its Cancel question with the message', () => {
    const asked = run(planned, { do: 'sheet', sheet: 'cancelling' }, { do: 'drop', id });

    expect([asked.sheet, asked.messages, asked.page]).toEqual([null, [], { kind: 'list' }]);
  });
});

describe('saving an audience', () => {
  const save = (flow: Flow, name: string, type: 'coming' | 'notComing') =>
    run(flow, { do: 'save', id: nextSavedId(flow), name, conditions: [{ type }] });

  it('gives each its own id, after one is deleted too', () => {
    const one = save(START, 'A', 'coming');
    const both = save(run(one, { do: 'forget', id: 'evening' }), 'B', 'notComing');

    expect(both.saved.map(({ name }) => name)).toEqual(['A', 'B']);
    expect(new Set(both.saved.map(({ id }) => id)).size).toBe(2);
  });

  it('leaves who the message is to for the picker to say', () => {
    const flow = save(wrote(), 'A', 'coming');

    expect(flow.written.to).toEqual(SHUTTLES.to);
  });
});

it('goes back to the box from the check, where Send was pressed in Preview', () => {
  const back = run(wrote(), { do: 'preview', on: true }, { do: 'send' }, { do: 'edit' });

  expect(back).toMatchObject({ sheet: null, previewing: false, written: SHUTTLES });
});

it('keeps a deleted audience’s conditions on the messages that used it', () => {
  const flow = run(wrote({ ...SHUTTLES, to: { kind: 'saved', id: 'evening' } }), {
    do: 'forget',
    id: 'evening',
  });

  expect(flow.saved).toEqual([]);
  expect(flow.written.to).toEqual({
    kind: 'filter',
    conditions: [{ type: 'inGroup', groupId: 'evening' }],
  });
});

it('cancels to the conditions of an audience deleted in the ten seconds', () => {
  const flow = sending({ to: { kind: 'saved', id: 'evening' } });
  const back = run(
    flow,
    { do: 'new' },
    { do: 'forget', id: 'evening' },
    { do: 'cancel', id: first(flow).id },
  );

  expect(back.written.to).toEqual({
    kind: 'filter',
    conditions: [{ type: 'inGroup', groupId: 'evening' }],
  });
  expect(writtenTo(back)).toHaveLength(
    writtenTo(wrote({ to: { kind: 'saved', id: 'evening' } })).length,
  );
});

describe('a message to guests who still owe a meal choice (sc-216614)', () => {
  it('goes to those who owe one when it goes, not when it was sent', () => {
    const { flow } = STARTS['meal-check']();
    const confirmed = reduce(flow, { do: 'confirm', at: '2026-10-24T08:41:00Z', without: null });
    const chosen = {
      ...confirmed,
      people: confirmed.people.map((one) =>
        one.name === 'Kwame Mensah' ? { ...one, mealPending: false } : one,
      ),
    };
    let gone: Flow = chosen;
    for (let second = 0; second < 10; second += 1) gone = reduce(gone, { do: 'tick' });

    expect(confirmed.messages[0]?.people).toBe(7);
    expect(gone.messages[0]?.state).toBe('sent');
    expect(gone.messages[0]?.outcome?.to).toHaveLength(6);
    expect(gone.messages[0]?.outcome?.to).not.toContain('kwame-mensah');
  });

  it('opens no check while access is lost, and keeps the message and its conditions', () => {
    const { flow } = STARTS['meal-lost']();
    const pressed = reduce({ ...flow, sheet: null }, { do: 'send' });

    expect([pressed.problem, pressed.sheet]).toEqual(['meals', null]);
    expect(pressed.written).toEqual(flow.written);
    const { to } = pressed.written;
    const rest = to.kind === 'filter' ? to.conditions.filter((one) => one.type === 'inGroup') : [];
    const taken = reduce(pressed, {
      do: 'write',
      part: { to: { kind: 'filter', conditions: rest } },
    });
    expect(taken.problem).toBeNull();
    expect(reduce(taken, { do: 'send' }).sheet).toBe('check');
  });
});
