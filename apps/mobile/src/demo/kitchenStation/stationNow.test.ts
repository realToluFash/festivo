import { describe, expect, it } from 'vitest';

import { topOfHere } from '../../kit/kitchenStation.ts';
import { speechIn } from '../writeToGuests/writeWords.ts';
import {
  AT,
  FIVE,
  FOUR,
  HOT_EVENING,
  NINE,
  TARIQ,
  TEN,
  TWELVE,
  TWO,
  TWO_STARTS,
  at,
  kitchen,
} from './stationEvening.ts';
import {
  type Now,
  type Reply,
  answered,
  askRunOut,
  begun,
  checkAgain,
  gotIt,
  isLinked,
  itemOf,
  keepDish,
  mark,
  markAvailable,
  openStation,
  openTimes,
  passes,
  putAway,
  readsOf,
  runOut,
  takesMarks,
  undo,
  undoOf,
  viewOf,
} from './stationNow.ts';
import {
  flagAdded,
  leadChooses,
  marksElsewhere,
  offline,
  online,
  runsOutElsewhere,
  trayArrives,
  trayCarriesOn,
  trayLeaves,
  trayPaused,
} from './stationWorld.ts';
import { STATE_KEYS, startOf } from './stationStates.ts';
import { refusalLine } from './stationWords.ts';

const { t } = speechIn('en').i18n;
const hot = () => begun({ at: at('20:21'), server: kitchen(HOT_EVENING) });
const withFour = () =>
  begun({
    at: at('20:21'),
    server: kitchen({ laid: [...HOT_EVENING.laid, FOUR] }),
  });
const tables = (now: Now) => viewOf(now, t).here.map(({ tray }) => tray.table);
const heading = (now: Now) => viewOf(now, t).heading.map((tray) => tray.table);
const left = (now: Now) => Object.fromEntries(viewOf(now, t).left.map((line) => [line.key, line]));
const state = (now: Now, dish: Parameters<typeof itemOf>[1]) => itemOf(readsOf(now), dish)?.state;
const replying = (now: Now, ...replies: Reply[]): Now => ({ ...now, replies });
const pressedOut = (now: Now) => runOut(askRunOut(now, 'curry'));

describe('the evening as it is drawn', () => {
  it('has the counts of the boards', () => {
    const lines = viewOf(hot(), t).left;

    expect(
      lines.map((line) => [line.key, line.toDish, line.waiting, line.waitingForChoice]),
    ).toEqual([
      ['jollof', 7, 0, 0],
      ['curry', 4, 0, 0],
      ['plantain', 5, 3, 0],
      ['suya', 3, 3, 3],
      ['catfish', 6, 0, 0],
      ['groundnut', 4, 0, 0],
    ]);
  });

  it('has the trays of the boards, from the disher’s left', () => {
    const { here, heading: coming } = viewOf(hot(), t);

    expect(here.map(({ tray, faced }) => [tray.table, faced.map((plate) => plate.seat)])).toEqual([
      ['Table 2', ['7', '6', '5']],
      ['Table 10', ['4', '3', '2', '1']],
    ]);
    expect(coming[0]).toMatchObject({
      table: 'Table 5',
      needs: [
        { name: 'Jollof rice', count: 2 },
        { name: 'Coconut curry', count: 2 },
      ],
    });
  });
});

describe('the order of the trays', () => {
  it('puts one that arrives below those here, even one that was here earlier by its time', () => {
    const now = trayArrives(hot(), FIVE.number, at('20:20'));
    const earlier = {
      ...FIVE,
      tray: { ...FIVE.tray!, started: '20:17' },
    };
    const late = trayArrives(
      begun({ at: at('20:21'), server: kitchen({ laid: [TWO, TEN, earlier] }) }),
      FIVE.number,
      at('20:18'),
    );

    expect(tables(now)).toEqual(['Table 2', 'Table 10', 'Table 5']);
    expect(tables(late)).toEqual(['Table 2', 'Table 10', 'Table 5']);
    expect(viewOf(late, t).here[2]?.tray.hereSince).toBe(new Date(at('20:18')).toISOString());
  });

  it('puts one that carries on below, with the time it was first here, and the first loses Arrived first', () => {
    const before = withFour();
    const now = trayCarriesOn(before, FOUR.number);

    expect(heading(before)).toContain('Table 4');
    expect(topOfHere(viewOf(before, t).here).arrivedFirst).toBe(true);
    expect(tables(now)).toEqual(['Table 2', 'Table 10', 'Table 4']);
    expect(viewOf(now, t).here[2]?.tray.hereSince).toBe(new Date(at('20:18')).toISOString());
    expect(topOfHere(viewOf(now, t).here).arrivedFirst).toBe(false);
    expect(viewOf(now, t).here[0]).toEqual(viewOf(before, t).here[0]);
  });

  it('puts it among them by its time once the page opens again', () => {
    const now = trayCarriesOn(withFour(), FOUR.number);

    expect(tables(openStation(now, AT.hot))).toEqual(['Table 4', 'Table 2', 'Table 10']);
  });

  it('at the Pass puts one that carries on below those going and above those still paused', () => {
    const pass = begun({
      at: at('20:20'),
      you: TARIQ,
      stations: [AT.pass],
      server: kitchen({ laid: [NINE, TWELVE, TWO_STARTS, TEN] }),
    });
    const now = trayCarriesOn(pass, TWELVE.number);

    expect(tables(pass)).toEqual(['Table 2', 'Table 10', 'Table 9', 'Table 12']);
    expect(tables(now)).toEqual(['Table 2', 'Table 10', 'Table 12', 'Table 9']);
    expect(tables(trayPaused(now, TWO.number))).toEqual([
      'Table 10',
      'Table 12',
      'Table 9',
      'Table 2',
    ]);
  });

  it('closes up under one that leaves', () => {
    expect(tables(trayLeaves(hot(), TWO.number))).toEqual(['Table 10']);
  });
});

describe('a mark', () => {
  it('is not made by opening the times, and is by choosing one', () => {
    const asked = openTimes(hot(), 'jollof');
    const now = mark(asked, 'jollof', 'preparing', 10);

    expect(asked.choosing).toBe('jollof');
    expect(asked.writes).toEqual([]);
    expect(state(asked, 'jollof')).toBe('ready');
    expect(left(now).jollof?.item).toMatchObject({ state: 'preparing', readyIn: 10 });
    expect(now).toMatchObject({ choosing: null, writes: ['mark.jollof.preparing'] });
  });

  it('can be taken back for two minutes and no longer', () => {
    const now = mark({ ...hot(), at: at('20:21') }, 'jollof', 'preparing', 5);
    const nearly = passes(now, '2026-11-05T20:22:59.999Z');
    const over = passes(now, '2026-11-05T20:23:00.000Z');

    expect(undoOf(nearly, 'jollof')).not.toBeNull();
    expect(undoOf(over, 'jollof')).toBeNull();
    expect(state(undo(nearly, 'jollof'), 'jollof')).toBe('ready');
    expect(undo(over, 'jollof')).toBe(over);
  });

  it.each([
    ['connected', hot],
    ['with no connection', () => offline(hot())],
  ])('made twice is one, and its Undo goes back to what it was, %s', (_, begins) => {
    const once = mark(begins(), 'jollof', 'preparing', 10);
    const twice = mark(once, 'jollof', 'preparing', 10);
    const other = mark(once, 'jollof', 'preparing', 15);

    expect(twice).toBe(once);
    expect(state(undo(twice, 'jollof'), 'jollof')).toBe('ready');
    expect(itemOf(readsOf(undo(other, 'jollof')), 'jollof')?.readyIn).toBe(10);
  });

  it('gives a new estimate of the same time once its Undo has gone', () => {
    const later = passes(mark(hot(), 'jollof', 'preparing', 10), at('20:31'));
    const again = mark(later, 'jollof', 'preparing', 10);

    expect(itemOf(again.server, 'jollof')?.changedAt).toBe(at('20:31'));
    expect(undoOf(again, 'jollof')).not.toBeNull();
  });

  it('loses its Undo to somebody else’s', () => {
    const now = marksElsewhere(mark(hot(), 'jollof', 'preparing', 5), 'jollof', 'ready');

    expect(undoOf(now, 'jollof')).toBeNull();
  });
});

describe('with no connection', () => {
  it('keeps a mark, and drops it unsent when it is taken back', () => {
    const now = mark(offline(hot()), 'curry', 'preparing', 5);

    expect(now.kept).toHaveLength(1);
    expect(now.writes).toEqual([]);
    expect(undo(now, 'curry').kept).toEqual([]);
    expect(state(undo(now, 'curry'), 'curry')).toBe('ready');
  });

  it('sends it once there is one', () => {
    const now = online(mark(offline(hot()), 'curry', 'preparing', 5));

    expect(left(now).curry?.item).toMatchObject({ state: 'preparing', readyIn: 5 });
    expect(now).toMatchObject({ kept: [], box: [], writes: ['mark.curry.preparing'] });
  });

  it('turns down a mark on a dish somebody else has changed since, and says by whom', () => {
    const away = marksElsewhere(
      mark(offline(hot()), 'jollof', 'preparing', 5),
      'jollof',
      'preparing',
    );
    const now = online(away);

    expect(left(away).jollof?.item.changedBy).not.toBe(TARIQ);
    expect(now.box).toEqual([
      { dish: 'jollof', line: { kind: 'itemNow', item: 'jollof', state: 'preparing', by: TARIQ } },
    ]);
    expect(isLinked(now, 'jollof')).toBe(true);
    expect(takesMarks(now, 'jollof')).toBe(false);
    expect(mark(now, 'jollof', 'ready')).toBe(now);
    expect(askRunOut(now, 'jollof')).toBe(now);
  });

  it('puts away every refusal with one Got it, and each dish has the station’s own marks', () => {
    const three = (['jollof', 'curry', 'catfish'] as const).reduce(
      (now, dish) => marksElsewhere(mark(now, dish, 'preparing', 5), dish, 'preparing', 15),
      offline(hot()),
    );
    const now = online(three);
    const done = gotIt(now);

    expect(now.box.map((one) => one.dish)).toEqual(['jollof', 'curry', 'catfish']);
    expect(done.box).toEqual([]);
    expect(left(done).jollof?.item).toMatchObject({ state: 'preparing', readyIn: 15 });
    expect(takesMarks(done, 'curry')).toBe(true);
  });

  it('keeps the Undo of a mark already sent, and sends it once there is one', () => {
    const now = undo(offline(mark(hot(), 'jollof', 'preparing', 10)), 'jollof');

    expect(now.kept).toHaveLength(1);
    expect(now.writes).toEqual(['mark.jollof.preparing']);
    expect(state(now, 'jollof')).toBe('ready');
    expect(online(now)).toMatchObject({
      kept: [],
      box: [],
      writes: ['mark.jollof.preparing', 'undo.jollof'],
    });
    expect(state(online(now), 'jollof')).toBe('ready');
  });

  it('turns down an Undo sent after its two minutes, and one on a dish somebody else has changed', () => {
    const now = undo(offline(mark(hot(), 'jollof', 'preparing', 10)), 'jollof');
    const late = online({ ...now, at: at('20:24') });
    const changed = online(marksElsewhere(now, 'jollof', 'ready'));

    expect(late.box).toEqual([{ dish: 'jollof', line: { kind: 'undoExpired' } }]);
    expect(left(late).jollof?.item).toMatchObject({ state: 'preparing', readyIn: 10 });
    expect(refusalLine(speechIn('en'), late, late.box[0]!)).toBe(
      'Too late to undo: 2 minutes had passed.',
    );
    expect(changed.box).toEqual([
      { dish: 'jollof', line: { kind: 'itemNow', item: 'jollof', state: 'ready', by: TARIQ } },
    ]);
  });

  it('sends an Undo and the mark made after it in the order they were pressed', () => {
    const undone = undo(offline(mark(hot(), 'jollof', 'preparing', 10)), 'jollof');
    const again = mark(undone, 'jollof', 'preparing', 5);

    expect(again.kept.map((one) => one.does)).toEqual(['undo', 'mark']);
    expect(left(online(again)).jollof?.item).toMatchObject({ state: 'preparing', readyIn: 5 });
    expect(undo(again, 'jollof').kept).toEqual(undone.kept);
    expect(online({ ...again, at: at('20:24') }).box).toHaveLength(1);
  });

  it('runs nothing out, and says why in the dish’s card', () => {
    const now = askRunOut(offline(hot()), 'jollof');

    expect(now.question).toBeNull();
    expect(now.notes.jollof).toEqual({ kind: 'offline', what: 'runOut' });
    expect(markAvailable(now, 'suya').notes.suya).toEqual({
      kind: 'offline',
      what: 'markAvailable',
    });
    expect(putAway(now, 'jollof').notes).toEqual({});
  });
});

describe('Run out', () => {
  it('sends one request, however often it is pressed until the answer', () => {
    const once = pressedOut(hot());
    const again = runOut(askRunOut(runOut(once), 'curry'));

    expect(once.writes).toEqual(['runOut.curry']);
    expect(again.writes).toEqual(['runOut.curry']);
    expect(again.question).toBeNull();
    const now = answered(once, 'curry');
    expect(left(now).curry).toMatchObject({ waitingForChoice: 4, runOut: { at: at('20:21') } });
  });

  it('is left alone by Cancel', () => {
    const asked = askRunOut(hot(), 'curry');

    expect(keepDish(asked)).toMatchObject({ question: null, writes: [] });
  });

  it('with no answer reads the dish: run out, still available, or not known', () => {
    const lost = (reply: Reply) => {
      const reading = answered(replying(pressedOut(hot()), 'lost', reply), 'curry');
      expect(reading.stock.curry).toBe('reading');
      expect(reading.writes).toEqual(['runOut.curry']);

      return answered(reading, 'curry');
    };

    expect(state(lost('out'), 'curry')).toBe('runOut');
    expect(lost('still')).toMatchObject({ stock: {}, question: null });
    expect(takesMarks(lost('still'), 'curry')).toBe(true);
    expect(lost('fails').stock.curry).toBe('unconfirmed');
    expect(takesMarks(lost('fails'), 'curry')).toBe(false);
  });

  it('only reads on Check again, and a second failure leaves it to be checked again', () => {
    const unknown = answered(
      answered(replying(pressedOut(hot()), 'lost', 'fails', 'fails', 'still'), 'curry'),
      'curry',
    );
    const again = checkAgain(unknown, 'curry');
    const failed = answered(again, 'curry');

    expect(again.stock.curry).toBe('again');
    expect(checkAgain(again, 'curry')).toBe(again);
    expect(failed.stock.curry).toBe('unconfirmed');
    expect(answered(checkAgain(failed, 'curry'), 'curry')).toMatchObject({ stock: {} });
    expect(failed.writes).toEqual(['runOut.curry']);
  });

  it('is confirmed by any good read of the station, and read afresh on coming back to it', () => {
    const unknown = answered(
      answered(replying(pressedOut(hot()), 'lost', 'fails'), 'curry'),
      'curry',
    );

    expect(marksElsewhere(unknown, 'jollof', 'preparing').stock).toEqual({});
    expect(openStation(unknown, AT.hot).stock.curry).toBe('again');
  });

  it('says who was first', () => {
    const now = answered(runsOutElsewhere(pressedOut(hot()), 'curry'), 'curry');

    expect(now.notes.curry).toEqual({ kind: 'taken', by: TARIQ, at: at('20:21') });
    expect(state(now, 'curry')).toBe('runOut');
  });

  it('from somebody else closes times that were open and sends nothing', () => {
    const now = runsOutElsewhere(openTimes(hot(), 'curry'), 'curry');

    expect(now).toMatchObject({ choosing: null, writes: [], box: [] });
    expect(now.notes.curry).toEqual({ kind: 'ranOut', by: TARIQ });
    expect(state(putAway(now, 'curry'), 'curry')).toBe('runOut');
    expect(runsOutElsewhere(hot(), 'curry').notes).toEqual({});
  });

  it('counts down as the floor lead chooses for a guest', () => {
    expect(left(leadChooses(hot(), 'suya')).suya?.waitingForChoice).toBe(2);
  });

  it('ends with Mark available again', () => {
    const now = markAvailable(hot(), 'suya');

    expect(left(now).suya).toMatchObject({ runOut: null, waitingForChoice: 0 });
    expect(now.writes).toEqual(['available.suya']);
  });
});

describe('an allergy recorded once the tray is here', () => {
  it('is on its plate', () => {
    const [two] = viewOf(flagAdded(hot(), 2, 7, 'milk'), t).here;

    expect(two?.faced.map((plate) => plate.flagged)).toEqual([true, true, false]);
  });
});

describe('the clock of every state', () => {
  const times = (reads: Now['server']) =>
    JSON.stringify(reads).match(/\d{4}-\d\d-\d\dT[\d:]+\+00:00/g) ?? [];

  it('can be read from what the demo is told', () => {
    expect(times(readsOf(startOf('left-to-dish').now)).length).toBeGreaterThan(5);
  });

  it.each(STATE_KEYS)('has nothing later than the read that holds it: %s', (key) => {
    const { now, turns } = startOf(key);
    for (const one of turns.reduce((all, { does }) => [...all, does(all.at(-1) ?? now)], [now]))
      expect(times(readsOf(one)).filter((time) => time > one.at)).toEqual([]);
  });
});
