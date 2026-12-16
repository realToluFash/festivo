import { keptServiceTap } from '@soirely/api-client';
import {
  type HeldChoice,
  type NextHeld,
  type FloorRead,
  type RunOutPanelRead,
  tapNow,
} from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import {
  askCountLine,
  bulkRows,
  confirmNote,
  confirmTitle,
  heldRunOutResult,
  keptRunOutSteps,
  runOutChoices,
  runOutNow,
  runOutRest,
} from './runOutWords.ts';

describe('the offline run-out notice on Next', () => {
  it('counts only queued actions on run-out rows, and stops counting them once a replacement lands', () => {
    const mark = (item: string, trayId = 't1') =>
      keptServiceTap('e1', { kind: 'mark', trayId, plateId: 'p1', item, mark: 'notOn' }, {}, item);
    const takeOff = keptServiceTap(
      'e1',
      { kind: 'takeOff', trayId: 't1', plateId: 'p2' },
      {},
      'off',
    );
    const choice = keptServiceTap(
      'e1',
      { kind: 'choice', plateId: 'p3', choice: 'waitForAll' },
      {},
      'choice',
    );
    const check = keptServiceTap(
      'e1',
      { kind: 'check', trayId: 't1' },
      { plates: { p1: 'dishing' } },
      'check',
    );
    const taps = [mark('chicken'), mark('rice'), mark('chicken', 't2'), takeOff, choice, check];
    const read = {
      courses: [
        {
          tables: [
            {
              guests: [
                {
                  order: {
                    id: 'p1',
                    trayId: 't1',
                    items: [
                      { key: 'chicken', state: 'runOut' },
                      { key: 'rice', state: 'ready' },
                    ],
                    owed: [],
                  },
                },
                {
                  order: {
                    id: 'p2',
                    trayId: null,
                    items: [{ key: 'chicken', state: 'runOut' }],
                    owed: [],
                  },
                },
                { order: { id: 'p3', items: [], waitingForChoice: ['chicken'], owed: [] } },
              ],
            },
          ],
        },
      ],
    } as unknown as FloorRead;

    expect(keptRunOutSteps(taps, read)).toBe(3);
    expect(keptRunOutSteps(taps, { ...read, courses: [] })).toBe(0);
  });
});

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const list = (names: readonly (string | null)[]) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(names.map((one) => one ?? ''));

function femi(
  keys: readonly string[],
  choice: HeldChoice | null,
  anyReady = true,
  preparing: readonly string[] = [],
): NextHeld {
  const names: Record<string, string> = { beef: 'Beef', rice: 'Jollof rice', plantain: 'Plantain' };

  return {
    order: {
      items: keys.map((key) => ({
        key,
        name: names[key] ?? null,
        state: preparing.includes(key) ? 'preparing' : 'ready',
      })),
      holding: ['beef', ...preparing],
      waitingForChoice: ['beef'],
      choice,
    },
    runOut: ['Beef'],
    anyReady,
  } as unknown as NextHeld;
}

describe('a guest waiting for a choice on Next', () => {
  it('has the rest of the plate to choose about, leaving the run-out item out', () => {
    expect(runOutRest(femi(['beef', 'rice', 'plantain'], null))).toEqual([
      'Jollof rice',
      'Plantain',
    ]);
  });

  it('says nothing until the waiter chooses', () => {
    expect(heldRunOutResult(t, femi(['beef', 'rice'], null), list)).toBeNull();
  });

  it('sends the rest now and leaves the run-out item to follow', () => {
    expect(heldRunOutResult(t, femi(['beef', 'rice', 'plantain'], 'whatsReadyNow'), list)).toBe(
      'First on your next tray here: Jollof rice and Plantain. What replaces Beef follows once the floor lead chooses.',
    );
  });

  it('names only the Ready rest of the plate for What’s ready, now, leaving a Preparing item to follow', () => {
    const held = femi(['beef', 'rice', 'plantain'], 'whatsReadyNow', true, ['rice']);

    expect(runOutNow(held)).toEqual(['Plantain']);
    expect(heldRunOutResult(t, held, list)).toBe(
      'First on your next tray here: Plantain. What replaces Beef follows once the floor lead chooses.',
    );
  });

  it('keeps the whole plate for Wait for all', () => {
    expect(heldRunOutResult(t, femi(['beef', 'rice'], 'waitForAll'), list)).toBe(
      'The whole plate goes first on a tray here once the floor lead chooses and it’s ready.',
    );
  });

  it('offers no choice when the run-out item is all that is on the plate', () => {
    const held = femi(['beef'], null);

    expect(runOutRest(held)).toEqual([]);
    expect(heldRunOutResult(t, held, list)).toBe(
      'Beef is all that’s on the plate. It goes first on a tray here once the floor lead chooses and it’s ready.',
    );
  });

  it('offers both choices while something else on the plate is Ready', () => {
    expect(runOutChoices(femi(['beef', 'rice'], null))).toEqual(['whatsReadyNow', 'waitForAll']);
  });

  it('offers only Wait for all while the rest of the plate is all Preparing', () => {
    const held = femi(['beef', 'rice'], 'whatsReadyNow', false);

    expect(runOutChoices(held)).toEqual(['waitForAll']);
    expect(heldRunOutResult(t, held, list)).toBeNull();
  });

  it('offers no choice when the run-out item is all that is on the plate', () => {
    expect(runOutChoices(femi(['beef'], null))).toEqual([]);
  });
});

describe('asking each guest at the table, on the panel (sc-59426)', () => {
  const guest = (id: string, askedAt: string | null) => ({
    guestId: id,
    name: `Guest ${id}`,
    table: { key: 't2', name: 'Table 2' },
    seat: '1',
    flags: { allergens: [], allergenOther: null, diet: [], dietOther: null },
    has: ['chicken'],
    refused: {},
    askedAt,
  });
  const panel = (extra: Partial<RunOutPanelRead> = {}): RunOutPanelRead => ({
    item: {
      key: 'chicken',
      name: 'Chicken',
      course: { id: 'main', name: 'Main' },
      station: null,
    },
    runOut: { at: '2027-03-06T19:00:00Z', by: null },
    standing: null,
    choices: [{ key: 'beef', name: 'Beef', covers: 2 }],
    without: { covers: 2 },
    ask: { covers: 3 },
    asking: null,
    waiting: [guest('a', null), guest('b', null), guest('c', null)],
    changed: [],
    ...extra,
  });
  const askRow = (read: RunOutPanelRead) => bulkRows(t, read).find((row) => row.ask);

  it('offers Ask each guest last, as a button while it does not stand', () => {
    const rows = bulkRows(t, panel());

    expect(rows.map((row) => [row.label, row.stands])).toEqual([
      ['Serve Beef', false],
      ['Serve without Chicken', false],
      ['Ask each guest', false],
    ]);
  });

  it('shows a standing ask as the line, and only it', () => {
    const read = panel({ standing: { with: null, ask: true, at: '', by: null } });

    expect(bulkRows(t, read).map((row) => row.stands)).toEqual([false, false, true]);
    expect(
      bulkRows(t, panel({ standing: { with: null, ask: false, at: '', by: null } })).map(
        (row) => row.stands,
      ),
    ).toEqual([false, true, false]);
  });

  it('confirms with a count, or for guests still to come, never 0', () => {
    const read = panel();
    const row = askRow(read);
    if (row == null) throw new Error('no ask row');

    expect(confirmTitle(t, read, row)).toBe('Ask 3 guests at their tables?');
    expect(confirmTitle(t, read, { ...row, covers: 1 })).toBe('Ask 1 guest at their table?');
    expect(confirmTitle(t, read, { ...row, covers: 0 })).toBe(
      'Ask guests still to come at their tables?',
    );
  });

  it('says asked guests stay asked on a Serve confirmation while anyone is asked', () => {
    const asked = panel({ waiting: [guest('a', '2027-03-06T19:05:00Z'), guest('b', null)] });
    const [serve] = bulkRows(t, asked);
    const ask = askRow(asked);
    if (serve == null || ask == null) throw new Error('no rows');

    expect(confirmNote(t, asked, serve)).toBe('Guests already asked at their tables stay asked');
    expect(confirmNote(t, asked, ask)).toBe('');
    expect(confirmNote(t, panel(), serve)).toBe('');
  });

  it('refuses an ask with no connection, keeping nothing', () => {
    const now = tapNow('ask', { state: 'noConnection', asOf: null, waiting: 0 });
    if (now === 'send' || now === 'keep') throw new Error('an ask was not refused');

    expect(t(now.refused ?? '')).toBe('Needs a connection to ask. Nothing is kept to send later.');
  });

  it('counts the answers while anyone is asked', () => {
    expect(askCountLine(t, { chosen: 1, asked: 9 })).toBe('Choices at the table: 1 of 9');
    expect(askCountLine(t, { chosen: 0, asked: 1 })).toBe('Choices at the table: 0 of 1');
    expect(askCountLine(t, null)).toBe('');
  });
});
