import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import {
  firedAnswer,
  DECLINE_BLANK,
  FLAGGED_KEY,
  KEY,
  OFFLINE_ACTION,
  ROOM_STATES,
  SITTING,
  alertsOf,
  ariaSort,
  decline,
  done,
  flaggedSeats,
  SECTIONS,
  goToTable,
  isBehind,
  keyOf,
  kindLine,
  onItLine,
  offered,
  openDecline,
  ownerLine,
  pressSort,
  requestsInOrder,
  room,
  roomSeed,
  sectionBehind,
  sorted,
  stateWord,
  stripLine,
  tableLabel,
  tableOf,
  take,
  waitWord,
  wordOf,
} from './ServiceRoomModel.ts';

const t = (n: number) => {
  const found = room().find((x) => x.n === n);
  if (found == null) throw new Error(`no table ${n}`);
  return found;
};

describe('the room (sc-4026)', () => {
  it('names the people on a section, or says nobody is on it', () => {
    const line = (id: string) => onItLine(SECTIONS.find((s) => s.id === id) ?? { id, people: [] });
    expect(line('B')).toBe('Funmi Bakare, Grace Okon');
    expect(line('C')).toBe('Nobody on it');
  });

  it('gives each table the first word that applies', () => {
    expect(stateWord(t(9))).toBe('Behind · 22 min');
    expect(stateWord(t(4))).toBe('On a tray');
    expect(stateWord(t(2))).toBe('To serve');
    expect(stateWord(t(6))).toBe('Waiting on the kitchen');
    expect(stateWord(t(10))).toBe('Not here yet');
    expect(stateWord(t(11))).toBe('Not here yet');
    expect(stateWord(t(14))).toBe('Not fired yet');
    expect(stateWord(t(5))).toBe('Starter · Served');
    expect(wordOf(t(8))).toBe('behind');
  });

  it('keeps a Behind table Behind while its tray is paused', () => {
    const nine = tableOf(roomSeed('panelPaused'), 9);
    expect(nine == null ? '' : stateWord(nine)).toBe('Behind · 22 min');
  });

  it('reads a tile aloud with the long flagged phrase', () => {
    expect(tableLabel(t(9))).toBe(
      'Table 9, Behind, 22 minutes, request open, 10 covers, 2 flagged guests still to serve',
    );
    expect(tableLabel(t(17))).toBe('Table 17, To serve, 8 covers, 1 flagged guest still to serve');
    expect(tableLabel(t(5))).toBe('Table 5, Starter, Served, 8 covers');
  });

  it('counts a flagged guest until their order and owed plates are served', () => {
    expect(flaggedSeats(t(9)).map((s) => s.n)).toEqual([1, 2]);
    expect(flaggedSeats(t(2)).map((s) => s.n)).toEqual([3, 5]);
    expect(flaggedSeats(t(6)).map((s) => s.n)).toEqual([3]);
    expect(flaggedSeats(t(1))).toEqual([]);
  });

  it('sorts tables numerically, sections then table, and Wait longest first with none last', () => {
    const tables = room();
    const byTable = sorted(tables, { key: 'table', reversed: false });
    expect(byTable.slice(0, 3).map((x) => x.n)).toEqual([1, 2, 3]);
    expect(byTable.at(-1)?.n).toBe(18);
    const wait = sorted(tables, { key: 'wait', reversed: false });
    expect(wait.slice(0, 3).map((x) => x.n)).toEqual([9, 4, 8]);
    expect(wait.at(-1)?.wait).toBeNull();
    expect(waitWord(t(1))).toBe('Nothing waiting');
    expect(sorted(tables, { key: 'section', reversed: true })[0]?.section).toBe('D');
  });

  it('reverses on a second press and says so in aria-sort', () => {
    const once = pressSort({ key: 'table', reversed: false }, 'wait');
    expect(ariaSort(once, 'wait')).toBe('descending');
    const twice = pressSort(once, 'wait');
    expect(ariaSort(twice, 'wait')).toBe('ascending');
    expect(ariaSort(twice, 'table')).toBe('none');
  });

  it('calls a section Behind while any of its tables is', () => {
    expect(sectionBehind(room(), 'B')).toBe(true);
    expect(sectionBehind(room(), 'A')).toBe(false);
  });

  it('has no tables without a floor plan, as tables only exist on one (epic 31)', () => {
    const r = roomSeed('noPlan');
    expect(r.hasPlan).toBe(false);
    expect(r.view).toBe('list');
    expect(r.tables).toEqual([]);
    expect(alertsOf(r.tables)).toEqual([]);
  });

  it('raises the three alerts, newest first, with no time', () => {
    const alerts = alertsOf(room());
    expect(alerts.map((a) => a.title)).toEqual([
      'A request open 5 min',
      'Section B is Behind',
      'A plate sent back · Allergy concern',
    ]);
    expect(alerts[0]?.sub).toBe('Table 9 · “Could the blind behind them come down a little?”');
    expect(alerts[1]?.sub).toBe('Table 9 has waited longest · 22 min');
    expect(alerts[2]?.flag).toBe('Tree nut allergy');
    expect(alertsOf(roomSeed('alertsEmpty').tables)).toEqual([]);
  });

  it('opens the request first from its alert', () => {
    const r = goToTable(roomSeed('populated'), 'request-blind');
    const nine = tableOf(r, 9);
    expect(nine == null ? '' : requestsInOrder(r, nine)[0]?.id).toBe('blind');
  });
});

describe('requests in the panel (sc-4026)', () => {
  const offeredOn = (name: Parameters<typeof roomSeed>[0], id: string) => {
    const r = roomSeed(name);
    const q = tableOf(r, 9)?.requests.find((x) => x.id === id);
    return q == null ? [] : offered(r, q);
  };

  it('offers I’ll do it, Done and Decline on a request nobody has, Done and Decline otherwise', () => {
    expect(offeredOn('reqNobody', 'chair')).toEqual(['take', 'done', 'decline']);
    expect(offeredOn('reqYours', 'chair')).toEqual(['done', 'decline']);
    expect(offeredOn('reqOther', 'blind')).toEqual(['done', 'decline']);
    expect(offeredOn('reqMoment', 'song')).toEqual(['done', 'decline']);
    expect(offeredOn('reqMomentNotLead', 'song')).toEqual([]);
    expect(offeredOn('reqMomentNotLead', 'chair')).toEqual(['take', 'done', 'decline']);
    expect(offeredOn('noManage', 'chair')).toEqual([]);
  });

  it('takes a request', () => {
    const r = take(roomSeed('reqNobody'), 'chair');
    expect(tableOf(r, 9)?.requests.find((q) => q.id === 'chair')?.owner).toBe('Ifeoma Nduka');
  });

  it('changes the plate to the dish already chosen on Done', () => {
    const r = done(roomSeed('panel'), 'stew');
    expect(tableOf(r, 9)?.seats[0]?.dish).toBe('Vegetable stew');
  });

  it('refuses a plate change, keeps it open and takes Done away', () => {
    const r = roomSeed('refusedStage');
    const stew = tableOf(r, 9)?.requests.find((q) => q.id === 'stew');
    expect(stew?.closed).toBeUndefined();
    expect(r.notice.stew).toMatch(/^Not changed\. Seat 1’s Mains became Dishing/);
    expect(stew == null ? [] : offered(r, stew)).toEqual(['decline']);
    expect(tableOf(r, 9)?.seats[0]?.dish).toBe('Grilled fish · pepper sauce');
    expect(roomSeed('refusedDish').notice.stew).toMatch(/rules out Vegetable stew for seat 1/);
  });

  it('moves a request somebody else closed first to Closed', () => {
    const r = roomSeed('closedFirst');
    expect(tableOf(r, 9)?.requests.find((q) => q.id === 'blind')?.closed?.by).toBe('Grace Okon');
    expect(r.notice.blind).toBe('Not closed. Grace Okon closed this request at 20:23.');
  });

  it('sends nothing on a blank decline', () => {
    const r = decline(openDecline(roomSeed('reqNobody'), 'chair'));
    expect(r.reasonWrong).toBe(true);
    expect(r.say).toBe(DECLINE_BLANK);
    expect(tableOf(r, 9)?.requests.find((q) => q.id === 'chair')?.closed).toBeUndefined();
  });

  it('refuses every request button offline', () => {
    const r = roomSeed('offline');
    expect(take(r, 'chair').refused).toBe(OFFLINE_ACTION);
    expect(done(r, 'blind').refused).toBe(OFFLINE_ACTION);
    expect(openDecline(r, 'chair').refused).toBe(OFFLINE_ACTION);
  });
});

describe('the Key in words (sc-119118)', () => {
  const lines = [...KEY.map((k) => k.label), FLAGGED_KEY];

  it('says when a table is Behind and what the flag counts, with no placeholder', () => {
    expect(KEY.find((k) => k.word === 'behind')?.label).toBe(
      'Behind: waiting 20 min or more, nothing on its way',
    );
    expect(FLAGGED_KEY).toBe('Flagged: the number of guests with a flag still to serve');
    for (const line of lines) expect(line).not.toMatch(/[{}]/);
  });

  it('keeps the other lines as they were, in their order', () => {
    expect(KEY.filter((k) => k.word !== 'behind').map((k) => k.label)).toEqual([
      'Waiting for a choice',
      'To serve',
      'On a tray',
      'Waiting on the kitchen',
      'Not here yet',
      'Not fired yet',
      'Served',
    ]);
  });
});

describe('the Key names the seven words of sc-4026 (QA #135780)', () => {
  const seven = ['behind', 'serve', 'tray', 'kitchen', 'notHere', 'notFired', 'served'];

  it('leaves out Waiting for a choice in every room state with nobody waiting for one', () => {
    for (const state of ['populated', 'noPlan', 'notStarted', 'earlier'] as const) {
      expect(keyOf(roomSeed(state).tables).map((k) => k.word)).toEqual(seven);
    }
  });

  it('adds it second, after Behind, while a table has a guest waiting for a choice (sc-59384)', () => {
    const tables = roomSeed('populated').tables.map((t, i) =>
      i === 0 ? { ...t, has: { ...t.has, choice: true } } : t,
    );
    expect(keyOf(tables).map((k) => k.word)).toEqual(['behind', 'choice', ...seven.slice(1)]);
  });
});

describe('the event overview’s dinner, at 21:20 (sc-190512)', () => {
  const r = roomSeed('weddingDinner');

  it('is eleven minutes into the main course, with its own line and minute', () => {
    expect(r.sitting).toEqual({
      now: '21:20',
      asOf: '21:18',
      course: 'Main course',
      number: 2,
      line: { of: 3, since: '21:09' },
    });
    expect(stripLine(r.strip, r.sitting)).toBe('Connected · up to date at 21:20');
    expect(stripLine('offline', r.sitting)).toBe('No connection · as of 21:18');
    expect(r.going).toBe(false);
  });

  it('has one alert, a request for the table open five minutes, and no table Behind', () => {
    expect(alertsOf(r.tables, r.sitting.now)).toEqual([
      {
        id: 'request-napkins',
        kind: 'request',
        title: 'A request open 5 min',
        sub: 'Table 3 · “More napkins, please.”',
        flag: '',
        table: 3,
        request: 'napkins',
      },
    ]);
    expect(r.tables.filter(isBehind)).toEqual([]);
    expect(Math.max(...r.tables.map((t) => t.wait ?? 0))).toBe(11);
  });

  it('opens the request’s table from the alert, with the request first and nobody on it', () => {
    const at = goToTable(r, 'request-napkins');
    const table = tableOf(at, at.open);
    const [first] = table == null ? [] : requestsInOrder(at, table);

    expect([at.open, at.first]).toEqual([3, 'napkins']);
    expect(first == null ? '' : kindLine(first)).toBe('Something for the table');
    expect(first == null ? '' : ownerLine(first, at.viewer, at.sitting.now)).toBe(
      'Nobody on it · open 5 min',
    );
    expect(tableOf(done(at, 'napkins'), 3)?.requests[0]?.closed).toEqual({
      outcome: 'Done',
      by: at.viewer,
      at: '21:20',
    });
  });

  it('answers Fire in the app’s words for a course already fired, and only for this dinner', () => {
    const run = en.service.run;
    const stays = run.choiceCurrent.replace('{{course}}', 'main course');
    const allFired = { ...r, tables: r.tables.map((t) => ({ ...t, has: { serve: true } })) };

    expect(r.tables.filter((t) => t.has.notFired === true).map((t) => t.n)).toEqual([14]);
    expect(firedAnswer(r)).toBe(`${run.offerNow_one.replace('{{count, number}}', '1')}. ${stays}`);
    expect(firedAnswer(r)).toBe(
      'Now · 1 table still to fire. Tables already fired for main course stay as they are.',
    );
    expect(firedAnswer(allFired)).toBe(`${run.scopeNone}. ${stays}`);
    for (const state of ROOM_STATES.filter((name) => name !== 'weddingDinner'))
      expect(firedAnswer(roomSeed(state))).toBeNull();
  });

  it('leaves every other room state on the first sample’s minute and course', () => {
    for (const state of ROOM_STATES.filter((name) => name !== 'weddingDinner')) {
      expect([state, roomSeed(state).sitting, roomSeed(state).going]).toEqual([
        state,
        SITTING,
        true,
      ]);
    }
    expect(stripLine('connected')).toBe('Connected · up to date at 20:24');
    expect(stripLine('offline')).toBe('No connection · as of 20:22');
    expect(SITTING).toEqual({ now: '20:24', asOf: '20:22', course: 'Mains', number: 3 });
  });
});
