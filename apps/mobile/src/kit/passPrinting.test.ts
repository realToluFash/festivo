import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { NO_FLAGS, type StationTray, type TicketPlate } from './kitchenStation.ts';
import {
  NO_RECORD,
  NO_SETTINGS,
  type PrintSettings,
  afterDialogue,
  choices,
  dueToPrint,
  failed,
  failedAt,
  oneAtATime,
  printable,
  printedAt,
  printsHere,
  readRecord,
  readSettings,
  saveRecord,
  saveSettings,
  sent,
  switchedOn,
  ticketOf,
  ticketHtml,
  tried,
} from './passPrinting.ts';

async function english() {
  const i18n = createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  return i18n.t;
}

const at = (minutes: number) => new Date(Date.UTC(2027, 2, 6, 19, minutes)).toISOString();
const time = (iso: string) => iso.slice(11, 16);

const TABLE_4: StationTray = {
  id: 't4',
  table: 'Table 4',
  waiter: 'Chidi Okafor',
  plates: 3,
  flagged: 2,
  needs: [],
  startedAt: at(33),
  hereSince: at(33),
  paused: false,
};

const PLATES: TicketPlate[] = [
  {
    plateId: 'owed',
    seat: '3',
    flags: NO_FLAGS,
    items: [{ key: 'chops', name: 'Small chops', course: 'Starter' }],
    variant: null,
  },
  {
    plateId: 'p1',
    seat: '1',
    flags: { ...NO_FLAGS, allergens: ['peanuts'], diet: ['halal'] },
    items: [
      { key: 'jollof', name: 'Jollof rice', course: null },
      { key: 'chef', name: null, course: null },
    ],
    variant: 'Child’s portion',
  },
  {
    plateId: 'p2',
    seat: '2',
    flags: { ...NO_FLAGS, allergenOther: 'Kiwi, even a trace in the garnish or the dressing' },
    items: [{ key: 'moinmoin', name: 'Moin moin', course: null }],
    variant: null,
  },
];

async function ticket(asOf: string | null = null) {
  const t = await english();
  return {
    t,
    ticket: ticketOf(t, TABLE_4, PLATES, {
      course: 'Mains',
      event: 'Founders’ dinner',
      time,
      asOf,
    }),
  };
}

describe('a printed ticket is one tray (sc-4018)', () => {
  it('heads with the table, the waiter and plates, the flagged count, the course and the start', async () => {
    const { ticket: one } = await ticket();

    expect(one.byline).toMatch(/^Chidi Okafor · 3[ \u00a0]plates$/);
    expect(one).toMatchObject({
      asOf: '',
      label: 'Table 4',
      flagged: '2 flagged',
      course: 'Mains · Founders’ dinner',
      started: 'Started 19:33',
    });
  });

  it('keeps the tray’s order of plates, writes an earlier course before its item, Chef’s choice and the variant', async () => {
    const { ticket: one } = await ticket();

    expect(one.plates.map((plate) => plate.seat)).toEqual(['Seat 3', 'Seat 1', 'Seat 2']);
    expect(one.plates[0]!.items).toEqual(['Starter · Small chops']);
    expect(one.plates[1]!.items).toEqual(['Jollof rice', 'Chef’s choice']);
    expect(one.plates[1]!.variant).toBe('Child’s portion');
  });

  it('writes an allergen, a diet and an Other flag in words on their own plate', async () => {
    const { ticket: one } = await ticket();

    expect(one.plates[0]!.flags).toEqual([]);
    expect(one.plates[1]!.flags).toEqual(['Peanut allergy', 'Halal']);
    expect(one.plates[2]!.flags).toEqual([
      'Other allergy · Kiwi, even a trace in the garnish or the dressing',
    ]);
  });

  it('leaves out the flagged count at none', async () => {
    const t = await english();
    const none = ticketOf(t, { ...TABLE_4, flagged: 0 }, [], {
      course: 'Mains',
      event: 'E',
      time,
      asOf: null,
    });

    expect(none.flagged).toBe('');
  });

  it('says As of at its top only when printed with no connection', async () => {
    expect((await ticket('19:40')).ticket.asOf).toBe('As of 19:40');
    expect((await ticket(null)).ticket.asOf).toBe('');
  });

  it.each(['80', '58'] as const)('renders at %s mm', async (roll) => {
    const { t, ticket: one } = await ticket();

    const html = ticketHtml(one, roll, t('station.dishFirst'));

    expect(html).toContain(`<p class="line">${one.byline}</p>`);
    expect(html.replace(one.byline, 'BYLINE')).toMatchSnapshot();
  });

  it('renders As of in its box', async () => {
    const { t, ticket: one } = await ticket('19:40');

    expect(ticketHtml(one, '80', t('station.dishFirst'))).toContain(
      '<p class="as-of">As of 19:40</p>',
    );
  });

  it('cuts nothing at 58 mm: every line wraps', async () => {
    const { t, ticket: one } = await ticket();
    const html = ticketHtml(one, '58', t('station.dishFirst'));

    expect(html).toContain('body{width:58mm;');
    expect(html).toContain('overflow-wrap:anywhere');
    expect(html).not.toMatch(/overflow:hidden|text-overflow|white-space:nowrap/);
    expect(html).toContain('Other allergy · Kiwi, even a trace in the garnish or the dressing');
  });

  it('writes no line in capitals, no ALLERGY heading, and is pure black on white at 10 pt or more', async () => {
    const { t, ticket: one } = await ticket();
    const html = ticketHtml(one, '80', t('station.dishFirst'));
    const words = html.replaceAll(/<[^>]+>/g, '\n').replaceAll(/\{[^}]*\}/g, '');

    expect(html).not.toMatch(/text-transform|uppercase/i);
    expect(words.split('\n').filter((line) => /^[^a-z]*[A-Z]{3,}[^a-z]*$/.test(line))).toEqual([]);
    expect(html).not.toMatch(/Mark this plate|ALLERGY/);
    expect([...html.matchAll(/#[0-9a-f]{3,6}\b/gi)].map((m) => m[0].toLowerCase())).toEqual(
      expect.arrayContaining(['#000', '#fff']),
    );
    expect(html).not.toMatch(/#(?!000\b|fff\b)[0-9a-f]{3,6}\b|grey|gray|rgba?\(/i);
    expect([...html.matchAll(/font-size:(\d+)pt/g)].every((m) => Number(m[1]) >= 10)).toBe(true);
  });

  it('is one tray to a document, with no page break for a formatter to paginate', async () => {
    const { t, ticket: one } = await ticket();
    const html = ticketHtml(one, '80', t('station.dishFirst'));

    expect(html.match(/<section class="ticket">/g)).toHaveLength(1);
    expect(html.match(/<html>/g)).toHaveLength(1);
    expect(html).not.toMatch(/page-break|break-after/);
  });
});

const tray = (id: string, minute: number) => ({ id, startedAt: at(minute) });
const ON: PrintSettings = {
  roll: '80',
  auto: true,
  autoSince: at(35),
  printer: { url: 'ipp://kitchen.local', name: 'Kitchen TSP143IV' },
};

describe('Print new trays (sc-4018)', () => {
  it('prints a tray that started after it was turned on, never one started before', () => {
    expect(
      dueToPrint(ON, [tray('t4', 33), tray('rb', 37)], NO_RECORD).map((one) => one.id),
    ).toEqual(['rb']);
  });

  it('prints nothing while Off or with no printer', () => {
    expect(dueToPrint(NO_SETTINGS, [tray('rb', 37)], NO_RECORD)).toEqual([]);
    expect(dueToPrint({ ...ON, printer: null }, [tray('rb', 37)], NO_RECORD)).toEqual([]);
  });

  it('prints a tray once across a refetch, a restart and a change to the tray', async () => {
    const store = memory();
    const once = sent(tried(NO_RECORD, ['rb']), ['rb'], at(37));
    await saveRecord(store, 'e1', once);
    const reopened = await readRecord(store, 'e1');

    expect(dueToPrint(ON, [tray('rb', 37)], once)).toEqual([]);
    expect(dueToPrint(ON, [tray('rb', 37)], reopened)).toEqual([]);
    expect(dueToPrint(ON, [{ ...tray('rb', 37), plates: 1 }], reopened)).toEqual([]);
  });

  it('never prints a tray that left the Pass before this device saw it', () => {
    expect(dueToPrint(ON, [], NO_RECORD)).toEqual([]);
  });

  it('never retries a failed print, and the tray shows Print failed', () => {
    const record = failed(tried(NO_RECORD, ['t2']), 't2', at(40));

    expect(dueToPrint(ON, [tray('t2', 38)], record)).toEqual([]);
    expect(failedAt(record, 't2')).toBe(at(40));
  });

  it('stays Off with the printer kept when local network access is refused, and goes On when it is not', () => {
    const printer = { url: 'ipps://Roll._ipps._tcp.local./ipp/print', name: 'Roll' };

    expect(switchedOn(NO_SETTINGS, printer, 'refused', at(30))).toEqual({
      ...NO_SETTINGS,
      printer,
      auto: false,
      autoSince: null,
    });
    expect(switchedOn(NO_SETTINGS, printer, 'allowed', at(30))).toEqual({
      ...NO_SETTINGS,
      printer,
      auto: true,
      autoSince: at(30),
    });
  });

  it('goes On when the probe says nothing either way about local network access', () => {
    const printer = { url: 'ipps://Roll._ipps._tcp.local./ipp/print', name: 'Roll' };

    expect(switchedOn(NO_SETTINGS, printer, 'unknown', at(30))).toEqual({
      ...NO_SETTINGS,
      printer,
      auto: true,
      autoSince: at(30),
    });
  });

  it('keeps its settings on this device, Off with no printer', async () => {
    const store = memory();

    expect(await readSettings(store)).toEqual(NO_SETTINGS);
    await saveSettings(store, ON);
    expect(await readSettings(store)).toEqual(ON);
    await saveSettings(store, { ...ON, printer: null });
    expect((await readSettings(store)).auto).toBe(false);
  });
});

describe('Print tickets and Printed (sc-4018)', () => {
  const here = [{ id: 't4' }, { id: 'rb' }, { id: 't2' }];

  it('chooses Not printed yet, counting a tray that failed', () => {
    const record = failed(sent(NO_RECORD, ['t4'], at(33)), 't2', at(40));
    const c = choices(here, record, 'unprinted');

    expect(c.which).toBe('unprinted');
    expect(c.chosen.map((one) => one.id)).toEqual(['rb', 't2']);
    expect(c.failed).toBe(1);
  });

  it('chooses All, printed ones again, when none is left', () => {
    const c = choices(here, sent(NO_RECORD, ['t4', 'rb', 't2'], at(41)), 'unprinted');

    expect(c.noneLeft).toBe(true);
    expect(c.which).toBe('all');
    expect(c.chosen).toHaveLength(3);
  });

  it('records nothing on Cancel, so the tray stays unprinted', () => {
    const record = afterDialogue(NO_RECORD, false, ['t4', 'rb'], at(41));

    expect(record).toBe(NO_RECORD);
    expect(choices(here, record, 'unprinted').unprinted).toHaveLength(3);
  });

  it('records each tray Printed at the time the dialogue reports it sent', () => {
    const record = afterDialogue(NO_RECORD, true, ['t4', 'rb'], at(41));

    expect(printedAt(record, 't4')).toBe(at(41));
    expect(printedAt(record, 'rb')).toBe(at(41));
    expect(printedAt(record, 't2')).toBeNull();
  });

  it('shows Printed once a failed tray is printed by hand', () => {
    const record = sent(failed(NO_RECORD, 't2', at(40)), ['t2'], at(42));

    expect(printedAt(record, 't2')).toBe(at(42));
    expect(failedAt(record, 't2')).toBeNull();
  });
});

function memory() {
  const kept = new Map<string, string>();
  return {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      kept.set(key, value);
    },
  };
}

describe('one print at a time (sc-4018)', () => {
  it('sends an automatic print only once an open dialogue has closed', async () => {
    const lane = oneAtATime();
    let close: (done: boolean) => void = () => undefined;
    const sentTo: string[] = [];

    const dialogue = lane(
      () =>
        new Promise<boolean>((resolve) => {
          close = resolve;
        }),
    );
    const automatic = lane(async () => {
      sentTo.push('Row B');
      return true;
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(sentTo).toEqual([]);

    close(true);

    await expect(dialogue).resolves.toBe(true);
    await expect(automatic).resolves.toBe(true);
    expect(sentTo).toEqual(['Row B']);
  });

  it('still sends the next print when the one before it fails', async () => {
    const lane = oneAtATime();

    const first = lane(() => Promise.reject(new Error('unreachable')));
    const second = lane(async () => 'sent');

    await expect(first).rejects.toThrow('unreachable');
    await expect(second).resolves.toBe('sent');
  });
});

describe('only the Pass prints (sc-4015, sc-4018)', () => {
  const view = (pass: boolean, fired = true) => ({ pass, fired, here: [{ id: 't4' }] });

  it('offers every tray listed As you face it at the Pass', () => {
    expect(printsHere(view(true))).toBe(true);
    expect(printable(view(true))).toEqual([{ id: 't4' }]);
  });

  it('draws no print control and offers no tray at any other kitchen station', () => {
    expect(printsHere(view(false))).toBe(false);
    expect(printable(view(false))).toEqual([]);
    expect(printsHere(null)).toBe(false);
  });

  it('offers no tray before a course is fired, so Print tickets is disabled', () => {
    expect(printable(view(true, false))).toEqual([]);
  });
});
