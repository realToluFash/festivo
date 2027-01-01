import { type NextTray, servedByAll } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { WATER, at, plateOf, tonight } from './nextEvening.ts';
import {
  type Now,
  allServed,
  answer,
  begun,
  bringAfter,
  carryOn,
  check,
  choose,
  closeAsk,
  declineRequest,
  doneRequest,
  floorNow,
  goOn,
  kitchenRows,
  leadPauses,
  legOf,
  loses,
  mark,
  openAsk,
  openStopAt,
  passes,
  pause,
  perTrip,
  pressedAt,
  reconnects,
  rowsIn,
  sendBack,
  setDown,
  settledAt,
  start,
  startDecline,
  stillWaiting,
  takeOff,
  takeRequest,
  takeToTable,
  tick,
  turns,
  undo,
  undoOver,
  viewNow,
  writeReason,
} from './nextNow.ts';
import { STATE_KEYS, startOf } from './nextStates.ts';

const [HALIMA, MUSA, AISHA] = [plateOf('halima'), plateOf('musa'), plateOf('aisha')];

const trayIn = (now: Now): NextTray => {
  const { tray } = viewNow(now);
  if (tray == null) throw new Error('no tray in hand');

  return tray;
};
const stagesIn = (now: Now) =>
  Object.fromEntries(trayIn(now).plates.map((one) => [one.guest.id, one.plate.stage]));
const hotIn = (now: Now) => {
  const stop = trayIn(now).stops.find((one) => settledAt(one) != null);
  if (stop == null) throw new Error('nothing to mark');

  return stop;
};
const orderIn = (now: Now) => rowsIn(now, hotIn(now)).map((row) => row.plate.guest.id);

const evening = () => begun(tonight(), at('20:16'));
const state = (key: Parameters<typeof startOf>[0]) => startOf(key).now;
const settled = () =>
  bringAfter(
    mark(
      mark(mark(start(evening()), HALIMA, 'jollof', 'on'), MUSA, 'jollof', 'on'),
      AISHA,
      'jollof',
      'on',
    ),
    AISHA,
    'plantain',
  );

describe('every state of the demo', () => {
  it.each(STATE_KEYS)('%s is an evening the app itself can read', (key) => {
    const { now } = startOf(key);

    expect(viewNow(now).onSection).toBe(key !== 'no-section');
    expect(
      now.steps.every((step, index) => index === 0 || step.at >= (now.steps[index - 1]?.at ?? '')),
    ).toBe(true);
  });
});

describe('the tray being filled', () => {
  it('folds a stop once every dish is answered for, and shuts its answers', () => {
    const done = settled();

    expect(settledAt(hotIn(done))).toBe(true);
    expect(done.opened).toBeNull();
    expect(done.changes).toBe(start(evening()).changes + 1);
  });

  it('does not fold while one dish is Not on', () => {
    const left = mark(
      mark(mark(start(evening()), HALIMA, 'jollof', 'on'), MUSA, 'jollof', 'on'),
      AISHA,
      'plantain',
      'notOn',
    );

    expect(settledAt(hotIn(left))).toBe(false);
  });

  it('keeps the rows where they are as they are answered, and sorts them again only on Check', () => {
    const first = mark(start(evening()), HALIMA, 'jollof', 'on');
    expect(orderIn(first)).toEqual(['halima', 'musa', 'aisha']);

    const failed = check(first);
    expect(failed.failed).toBe(true);
    expect(orderIn(failed)).toEqual(['musa', 'aisha', 'halima']);
    expect(legOf(failed, trayIn(failed))).toBe('filling');
  });

  it('opens a folded stop again and folds it again', () => {
    const done = settled();
    const open = openStopAt(done, hotIn(done));

    expect(open.opened).toBe(hotIn(done).id);
    expect(openStopAt(open, hotIn(open)).opened).toBeNull();
  });

  it('takes a plate off and keeps the rest', () => {
    const left = takeOff(start(evening()), AISHA);

    expect(trayIn(left).plates.map((one) => one.guest.id)).toEqual(['halima', 'musa']);
  });

  it.each(['on', 'notOn'] as const)('has one change and one Undo for %s pressed twice', (to) => {
    const once = mark(start(evening()), HALIMA, 'jollof', to);
    const twice = mark(once, HALIMA, 'jollof', to);

    expect(twice.steps).toEqual(once.steps);
    expect(twice.undo).toEqual(once.undo);
  });

  it('has one change for a dish to bring after, pressed twice, and a new one for another answer', () => {
    const once = bringAfter(start(evening()), AISHA, 'plantain');

    expect(bringAfter(once, AISHA, 'plantain')).toBe(once);
    expect(mark(once, AISHA, 'plantain', 'notOn').steps).toHaveLength(once.steps.length + 1);
  });

  it('takes no mark while it is paused', () => {
    const paused = pause(start(evening()));

    expect(mark(paused, HALIMA, 'jollof', 'on')).toBe(paused);
  });
});

describe('the tray at the table', () => {
  const down = () => setDown(takeToTable(check(settled())));

  it('records nothing when it is set down', () => {
    const away = takeToTable(check(settled()));
    const there = setDown(away);

    expect(there.steps).toBe(away.steps);
    expect(legOf(there, trayIn(there))).toBe('down');
    expect(Object.values(stagesIn(there))).toEqual(['onItsWay', 'onItsWay', 'onItsWay']);
  });

  it('sets down with no connection', () => {
    const there = setDown(loses(takeToTable(check(settled()))));

    expect(legOf(there, trayIn(there))).toBe('down');
    expect(there.kept).toEqual([]);
  });

  it('serves everyone but the guest with an allergy by All served', () => {
    const all = allServed(down());

    expect(servedByAll(trayIn(down()).plates).map((one) => one.guest.id)).toEqual([
      'halima',
      'aisha',
    ]);
    expect(stagesIn(all)).toEqual({ halima: 'served', musa: 'onItsWay', aisha: 'served' });
  });

  it('asks for a connection before a guest with an allergy is ticked', () => {
    const refused = tick(loses(down()), MUSA);

    expect(refused.refused).toEqual({ kind: 'tick', plate: MUSA });
    expect(stagesIn(refused).musa).toBe('onItsWay');
    expect(stagesIn(tick(loses(down()), HALIMA)).halima).toBe('served');
  });

  it('serves nobody while it is paused, and serves again once it goes on', () => {
    const paused = leadPauses(down());
    expect(tick(paused, HALIMA)).toBe(paused);
    expect(allServed(paused)).toBe(paused);

    expect(stagesIn(tick(carryOn(paused), HALIMA)).halima).toBe('served');
  });

  it('sends one plate back and leaves the others', () => {
    const back = sendBack(down(), HALIMA, 'wrongDish');

    expect(trayIn(back).plates.map((one) => one.guest.id)).toEqual(['musa', 'aisha']);
  });
});

describe('after the last plate', () => {
  it('shows who the table still waits for in the tray’s place', () => {
    const after = state('after');

    expect(viewNow(after).tray).toBeNull();
    expect(stillWaiting(after).map((row) => [row.guest.id, row.held != null])).toEqual([
      ['aisha', false],
      ['tobi', true],
    ]);
    expect(stillWaiting(goOn(after))).toEqual([]);
  });

  it('takes back only the last tick', () => {
    const after = state('after');
    const back = undo(after);

    expect(stagesIn(back)).toEqual({ halima: 'served', musa: 'onItsWay', aisha: 'served' });
    expect(legOf(back, trayIn(back))).toBe('down');
    expect(floorNow(back).requests).toEqual(floorNow(after).requests);
  });

  it('gives both rows back when a choice among them is taken back', () => {
    const waiting = (now: Now) => stillWaiting(now).map((row) => row.guest.id);
    const chosen = choose(state('after'), plateOf('tobi'), 'whatsReadyNow');
    expect(waiting(chosen)).toEqual(['aisha']);

    expect(waiting(undo(chosen))).toEqual(['aisha', 'tobi']);
  });

  it('keeps what was done since when an earlier step is taken back', () => {
    const taken = takeRequest(state('after'), WATER.id);
    const back = undo(taken);

    expect(stagesIn(back).musa).toBe('onItsWay');
    expect(floorNow(back).requests?.[0]?.takenBy?.you).toBe(true);
  });

  it('lets the Undo line go at its own time, and nothing else with it', () => {
    const after = state('after');
    const before = passes(after, at('20:19:59'));
    const gone = passes(before, at('20:20'));

    expect(before.undo).not.toBeNull();
    expect(gone.undo).toBeNull();
    expect(gone.gone).toBe(after.gone + 1);
    expect(gone.changes).toBe(after.changes);
    expect(gone.moves).toBe(after.moves);
    expect(gone.steps).toBe(after.steps);
  });

  it('lasts two whole minutes from a press late in its minute', () => {
    const late = allServed(pressedAt(state('down'), '2026-11-05T20:16:40.000Z'));

    expect(late.undo?.until).toBe('2026-11-05T20:18:40.000Z');
    expect(passes(late, '2026-11-05T20:18:39.999Z').undo).not.toBeNull();
    expect(passes(late, '2026-11-05T20:18:40.000Z').undo).toBeNull();
  });

  it('does nothing when Undo is pressed after it has gone', () => {
    const gone = undoOver(state('after'));

    expect(undo(gone)).toBe(gone);
  });

  it('makes the plate that followed the next tray, before the guest who waited', () => {
    expect(viewNow(state('ready')).offer?.plates.map((one) => [one.guest.id, one.owed])).toEqual([
      ['aisha', true],
      ['tobi', false],
    ]);
  });

  it('offers what is ready once Tobi takes it now', () => {
    const waits = goOn(state('undo-gone'));
    expect(viewNow(waits).offer).toBeNull();

    const now = choose(waits, plateOf('tobi'), 'whatsReadyNow');
    expect(viewNow(now).offer?.plates.map((one) => one.guest.id)).toEqual(['tobi']);
  });
});

describe('a question at the table', () => {
  const asking = () => {
    const now = state('on-its-way');
    const [ask] = viewNow(now).asks;
    if (ask == null) throw new Error('nothing to ask');

    return openAsk(now, ask);
  };
  const leadChooses = (now: Now, guest: string) =>
    turns(now, { kind: 'leadChose', guest, item: 'suya', with: 'jollof' });

  it('closes on the last answer', () => {
    const one = answer(asking(), 'kunle', 'jollof');
    expect(one.ask).not.toBeNull();
    const two = answer(answer(one, 'remi', null), 'eleven-six', 'curry');

    expect(two.ask).toBeNull();
    expect(two.told).toBeNull();
    expect(viewNow(two).asks).toEqual([]);
  });

  it('closes on the last answer though the floor lead chose for somebody before it, and says nothing again', () => {
    const late = answer(leadChooses(asking(), 'kunle'), 'kunle', 'curry');
    const one = answer(late, 'remi', null);
    expect(one.ask?.late.kunle).toBeDefined();
    const two = answer(one, 'eleven-six', 'curry');

    expect(two.ask).toBeNull();
    expect(two.told).toBeNull();
    expect(two.changes).toBe(one.changes + 1);
    expect(trayIn(two)).toEqual(trayIn(one));
  });

  it('says what a guest is getting when the floor lead chose first, and records no second choice', () => {
    const late = answer(leadChooses(asking(), 'kunle'), 'kunle', 'curry');

    expect(late.ask?.late.kunle?.with).toBe('jollof');
    expect(late.steps.some((step) => 'turn' in step && step.turn.kind === 'answer')).toBe(false);
  });

  it('keeps that on the page when it was the last guest, until another question opens', () => {
    const told = state('last-answer-late');
    expect(told.ask).toBeNull();
    expect(told.told?.guest).toBe('remi');
    expect(passes(told, at('20:30')).told?.guest).toBe('remi');
    expect(setDown(told).told?.guest).toBe('remi');
  });

  it('needs a connection, and keeps nothing for later', () => {
    const offline = answer(loses(asking()), 'kunle', 'jollof');

    expect(offline.refused).toEqual({ kind: 'answer', guest: 'kunle' });
    expect(offline.kept).toEqual([]);
  });

  it('goes back to the tray as it was', () => {
    const was = state('on-its-way');

    expect(closeAsk(asking()).steps).toEqual(was.steps);
  });
});

describe('a request', () => {
  it('is taken, then done', () => {
    const taken = takeRequest(evening(), WATER.id);
    expect(viewNow(taken).requests[0]?.takenBy?.you).toBe(true);

    expect(viewNow(doneRequest(taken, WATER.id)).requests).toEqual([]);
  });

  it('is not declined without a reason', () => {
    const empty = declineRequest(startDecline(evening(), WATER.id));
    expect(empty.declining?.wrong).toBe(true);
    expect(viewNow(empty).requests).toHaveLength(1);

    const said = declineRequest(writeReason(empty, 'None left'));
    expect(said.declining).toBeNull();
    expect(viewNow(said).requests).toEqual([]);
  });

  it('needs a connection', () => {
    const offline = takeRequest(loses(evening()), WATER.id);

    expect(offline.refused).toEqual({ kind: 'request', request: WATER.id });
    expect(offline.steps).toEqual([]);
  });
});

describe('with no connection', () => {
  it('keeps the steps on the tray, and sends them when it is back', () => {
    const offline = mark(loses(start(evening())), HALIMA, 'jollof', 'on');
    expect(offline.kept).toHaveLength(1);

    const back = reconnects(offline);
    expect(back.kept).toEqual([]);
    expect(back.steps).toBe(offline.steps);
  });

  it('starts no tray', () => {
    const offline = start(loses(evening()));

    expect(offline.refused).toEqual({ kind: 'start' });
    expect(viewNow(offline).tray).toBeNull();
  });
});

it('carries from one plate to eight a trip', () => {
  const few = Array.from({ length: 12 }).reduce<Now>((now) => perTrip(now, -1), evening());
  const many = Array.from({ length: 12 }).reduce<Now>((now) => perTrip(now, 1), evening());

  expect([viewNow(few).platesPerTrip, viewNow(many).platesPerTrip]).toEqual([1, 8]);
  expect(viewNow(few).offer?.plates).toHaveLength(1);
});

it('lists what the kitchen owes, oldest first', () => {
  const after = state('after');

  expect(kitchenRows(floorNow(after), viewNow(after)).map((row) => row.guest.id)).toEqual([
    'tobi',
    'aisha',
  ]);
});
