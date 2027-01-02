import {
  type QueueBoardRead,
  type QueueBoardSection,
  type QueuePlaceRead,
  type SectionQueueRead,
  newerBoard,
} from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  QUEUE_PANEL,
  afterMove,
  afterSave,
  backOnline,
  buildWords,
  cancelBuild,
  chooseSection,
  moveInQueue,
  movedSaid,
  noticeShown,
  onItWords,
  noticeWords,
  pickPlace,
  placeLine,
  readAgainOn,
  serviceMessage,
  queueControls,
  rowSaid,
  saveBuilt,
  startBuild,
  withQueue,
} from './queueBoard.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

function place(key: string, extra: Partial<QueuePlaceRead> = {}): QueuePlaceRead {
  return {
    key,
    kind: 'table',
    name: key,
    seats: [],
    seated: 8,
    offered: (extra.toServe ?? 0) > 0,
    toServe: 0,
    owed: 0,
    owedSince: null,
    served: false,
    trays: [],
    course: { due: 8, served: 0, choice: 0, onTray: 0, kitchen: 0 },
    flags: [],
    ...extra,
  };
}

function section(keys: string[], version = 3): QueueBoardSection {
  return {
    id: 'D',
    name: 'Section D',
    version,
    ordered: true,
    places: keys.map((key) => place(key, { toServe: 4 })),
    people: [],
  };
}

const board = (one: QueueBoardSection): QueueBoardRead => ({ phase: 'on', sections: [one] });

const queue = (places: string[], version: number, changed: SectionQueueRead['changed'] = null) =>
  ({ section: { id: 'D', name: 'Section D' }, places, version, changed }) as SectionQueueRead;

const FIVE = ['Table 15', 'Table 16', 'Table 17', 'Table 18', 'Table 19'];

describe("the Queue's controls", () => {
  it('draws no Bring forward or Move up on the first table and no Move down on the last', () => {
    expect(queueControls(0, 5)).toEqual([null, null, 'down']);
    expect(queueControls(2, 5)).toEqual(['forward', 'up', 'down']);
    expect(queueControls(4, 5)).toEqual(['forward', 'up', null]);
  });

  it('draws none of the three on a section with one table', () => {
    expect(queueControls(0, 1)).toEqual([]);
  });

  it('says where the moved table went, in the viewer’s numbers, and reads a row as its place first', () => {
    expect(movedSaid(i18n.t, 'Table 4', 0, 6)).toBe('Table 4 moved to 1 of 6');
    expect(rowSaid(i18n.t, section(FIVE), 1).replaceAll('\u00A0', ' ')).toBe(
      '2 of 5. Table 16. 0 of 8 served · 4 to serve',
    );
  });
});

describe('a table’s line counts the guests waiting for a choice (sc-148469)', () => {
  const line = (one: QueuePlaceRead) => placeLine(i18n.t, one).replaceAll('\u00A0', ' ');
  const course = (more: Partial<QueuePlaceRead['course']>) => ({
    due: 4,
    served: 0,
    choice: 0,
    onTray: 0,
    kitchen: 0,
    ...more,
  });

  it('comes straight after served and before to serve, for one guest and for two', () => {
    expect(line(place('Table 5', { toServe: 3, course: course({ choice: 1 }) }))).toBe(
      '0 of 4 served · 1 waiting for a choice · 3 to serve',
    );
    expect(
      line(
        place('Row C', { toServe: 6, owed: 1, course: course({ due: 10, served: 2, choice: 2 }) }),
      ),
    ).toBe('2 of 10 served · 2 waiting for a choice · 6 to serve · 1 owed');
  });

  it('is never shown at 0, and a table with nobody waiting reads as before', () => {
    expect(
      line(
        place('Table 4', {
          toServe: 1,
          course: course({ due: 8, served: 3, onTray: 2, kitchen: 2 }),
        }),
      ),
    ).toBe('3 of 8 served · 1 to serve · 2 on a tray · 2 waiting on the kitchen');
  });

  it('keeps each count’s words together, so a narrow line wraps only between counts, after the dot', () => {
    expect(
      placeLine(i18n.t, place('Table 5', { toServe: 3, course: course({ choice: 1 }) })).split(' '),
    ).toEqual([
      '0\u00A0of\u00A04\u00A0served\u00A0·',
      '1\u00A0waiting\u00A0for\u00A0a\u00A0choice\u00A0·',
      '3\u00A0to\u00A0serve',
    ]);
  });
});

describe('what is not true yet is left out (sc-215894)', () => {
  const nobodyDue = { due: 0, served: 0, choice: 0, onTray: 0, kitchen: 0 };
  const person = { id: 'k', name: 'Kunle Ajayi', user: 'k', tray: null };
  const words = (one: QueueBoardSection) => onItWords(i18n.t, board(one), one, person);
  const bare = (keys: string[]): QueueBoardSection => ({
    ...section(keys),
    ordered: false,
    places: keys.map((key) => place(key, { course: nobodyDue })),
  });

  it('gives a table with nobody due no line, or only the owed plate, with no dot before it', () => {
    expect(placeLine(i18n.t, place('Table 2', { course: nobodyDue }))).toBe('');
    expect(
      placeLine(i18n.t, place('Table 10', { course: nobodyDue, owed: 1 })).replaceAll(
        '\u00A0',
        ' ',
      ),
    ).toBe('1 owed');
    expect(placeLine(i18n.t, place('Table 5')).replaceAll('\u00A0', ' ')).toBe('0 of 8 served');
  });

  it('is heard as the place and the name alone, and with an owed plate as only the parts there', () => {
    expect(rowSaid(i18n.t, bare(FIVE), 1)).toBe('2 of 5. Table 16');
    const owed = { ...bare(FIVE), places: [place('Table 10', { course: nobodyDue, owed: 1 })] };
    expect(rowSaid(i18n.t, owed, 0).replaceAll('\u00A0', ' ')).toBe(
      '1 of 1. Table 10. 1 owed. Owed · goes first',
    );
  });

  it('says nothing of a person until the section’s first order, then Nobody left to serve', () => {
    expect(words(bare(FIVE))).toBe('');
    expect(words(bare([]))).toBe('');
    expect(words({ ...bare(FIVE), ordered: true })).toBe('Nobody left to serve');
    expect(words(section(FIVE))).toBe('Next: Table 15');
  });
});

describe('a move', () => {
  it('is refused on the device offline, and nothing is sent', async () => {
    const send = vi.fn(async () => queue(FIVE, 4));
    const answer = await moveInQueue(false, 'Table 17', 'forward', send);

    expect(answer).toEqual({ kind: 'offline' });
    expect(send).not.toHaveBeenCalled();
    const panel = afterMove(QUEUE_PANEL, answer);
    expect(noticeWords(i18n.t, noticeShown(panel, 'D') ?? { kind: 'failed', did: 'move' })).toBe(
      'Changing the queue needs a connection.',
    );
    expect(backOnline(panel).notice).toBeNull();
  });

  it('keeps focus on the table: Bring forward to first moves it to Move down, the one still drawn', async () => {
    const moved = ['Table 17', 'Table 15', 'Table 16', 'Table 18', 'Table 19'];
    const answer = await moveInQueue(true, 'Table 17', 'forward', async () => queue(moved, 4));

    expect(answer).toMatchObject({ kind: 'moved', at: 0, focus: 'down' });
    expect(
      withQueue(board(section(FIVE)), queue(moved, 4)).sections[0]?.places.map((p) => p.key),
    ).toEqual(moved);
  });

  it('takes another lead’s move from the message that carries it, with no read after', () => {
    const moved = [...FIVE].reverse();

    expect(serviceMessage(JSON.stringify({ type: 'queue', queue: queue(moved, 4) }))).toEqual({
      kind: 'queue',
      queue: queue(moved, 4),
    });
    expect(serviceMessage(JSON.stringify({ type: 'heartbeat', at: 'now' }))).toEqual({
      kind: 'heartbeat',
    });
    expect(serviceMessage(JSON.stringify({ course: 'c1', patch: [] }))).toEqual({ kind: 'read' });
    expect(serviceMessage(JSON.stringify({ type: 'room', room: { queue: 1 } }))).toEqual({
      kind: 'read',
    });
    expect(serviceMessage(JSON.stringify({ type: 'queue', queue: null }))).toEqual({
      kind: 'read',
    });
    expect(serviceMessage('{"type":"queue"')).toEqual({ kind: 'read' });
    expect(serviceMessage(null)).toEqual({ kind: 'read' });
  });

  it('asks no other read again for a queue change, which carries its queue', () => {
    expect(readAgainOn(JSON.stringify({ type: 'queue', queue: queue(FIVE, 4) }))).toBe(false);
    expect(readAgainOn(JSON.stringify({ type: 'heartbeat', at: 'now' }))).toBe(false);
    expect(readAgainOn(JSON.stringify({ type: 'queue', queue: null }))).toBe(true);
    expect(readAgainOn(JSON.stringify({ type: 'room', room: { queue: 1 } }))).toBe(true);
    expect(readAgainOn(null)).toBe(true);
  });

  it('keeps a newer order when an older read lands after it', () => {
    const now = withQueue(board(section(FIVE)), queue([...FIVE].reverse(), 4));
    const older = newerBoard(now, board(section(FIVE, 3)));

    expect(older.sections[0]?.places[0]?.key).toBe('Table 19');
  });
});

describe('Build the queue', () => {
  it('numbers the tables tapped and says Save with the first, the rest after as they are', () => {
    let panel = startBuild(QUEUE_PANEL, section(FIVE), true);
    expect(buildWords(i18n.t, 'en', section(FIVE), panel.build?.picked ?? [])).toEqual({
      line: 'Tap the tables in the order trays should go to them. Any you skip go after, as they are now.',
      save: 'Tap a table to start',
      canSave: false,
    });
    panel = pickPlace(pickPlace(pickPlace(panel, 'Table 19'), 'Table 18'), 'Table 16');
    panel = pickPlace(panel, 'Table 16');

    expect(buildWords(i18n.t, 'en', section(FIVE), panel.build?.picked ?? [])).toEqual({
      line: 'Then Table 15, Table 16 and Table 17, as they are now.',
      save: 'Save the queue · Table 19 first',
      canSave: true,
    });
  });

  it('saves the whole order at the version it was built from', async () => {
    const built = pickPlace(startBuild(QUEUE_PANEL, section(FIVE, 7), true), 'Table 18');
    const send = vi.fn(async (places: string[]) => ({
      kind: 'saved' as const,
      queue: queue(places, 8),
    }));
    const answer = await saveBuilt(true, built.build!, FIVE, send);

    expect(send).toHaveBeenCalledWith(
      ['Table 18', 'Table 15', 'Table 16', 'Table 17', 'Table 19'],
      7,
    );
    expect(afterSave(built, answer)).toMatchObject({ build: null, notice: null });
  });

  it('cancelled, leaves the queue as it was and sends nothing', () => {
    const built = pickPlace(startBuild(QUEUE_PANEL, section(FIVE), true), 'Table 18');

    expect(cancelBuild(built).build).toBeNull();
  });

  it('refused with 412, shows the queue as it is now and who changed it, until another section or a new build', async () => {
    const built = pickPlace(startBuild(QUEUE_PANEL, section(FIVE), true), 'Table 18');
    const now = queue(['Table 17', ...FIVE.filter((key) => key !== 'Table 17')], 4, {
      by: { id: 'u-tobi', name: 'Tobi Adeyemi' },
      at: '2027-03-06T20:41:00Z',
    });
    const answer = await saveBuilt(true, built.build!, FIVE, async () => ({
      kind: 'changed',
      queue: now,
      by: null,
    }));
    const panel = afterSave(built, answer);

    expect(panel.build).toBeNull();
    expect(noticeWords(i18n.t, noticeShown(panel, 'D') ?? { kind: 'failed', did: 'move' })).toBe(
      'Tobi Adeyemi changed this queue while you were building it.',
    );
    expect(noticeShown(chooseSection(panel, 'B'), 'D')).toBeNull();
    expect(startBuild(panel, section(FIVE), true).notice).toBeNull();
  });

  it('is refused offline before it starts', () => {
    expect(startBuild(QUEUE_PANEL, section(FIVE), false)).toMatchObject({
      build: null,
      notice: { kind: 'offline' },
    });
  });
});
