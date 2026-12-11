import { describe, expect, it } from 'vitest';

import {
  PRINTERS,
  PRINT_STATES,
  PRINT_WORDS,
  type PassWorld,
  type Ticket,
  allowNetwork,
  autoPrint,
  cancelDialogue,
  changePrinter,
  choices,
  choosePrinter,
  closePanel,
  closePicker,
  demoStateOf,
  dialogueTrays,
  failedAt,
  goOnlineOn,
  openPrinting,
  openSettings,
  openTickets,
  pendingLeaves,
  pickWhich,
  platformOf,
  pressSwitch,
  printChosen,
  printTray,
  printWorld,
  printable,
  printedAt,
  refuseNetwork,
  reopen,
  seedWorld,
  sent,
  setUnreachable,
  showsPrint,
  startTrayOn,
  ticketOf,
  ticketsOff,
  worldOf,
} from './printModel.ts';
import { STATION_STATES, at, fresh, hereTrays, seed, takePlateOff, wait } from './stationModel.ts';

const trayOf = (w: PassWorld, id: string) => {
  const t = w.s.trays.find((x) => x.id === id);
  if (t == null) throw new Error(`no tray ${id}`);
  return t;
};

const words = (t: Ticket) =>
  [
    t.asOf,
    t.label,
    t.byline,
    t.flagged,
    t.course,
    t.started,
    ...t.plates.flatMap((p) => [p.seat, ...p.flags, ...p.items, p.variant]),
  ].filter((x) => x !== '');

/** On, with a printer chosen at 19:42: every tray listed now started before it. */
function turnedOn(): PassWorld {
  const asked = pressSwitch(worldOf(printWorld(), 'ios'));
  return allowNetwork(choosePrinter(asked, PRINTERS[0]));
}

const step = (w: PassWorld, f: (x: PassWorld) => PassWorld) => autoPrint(f(w));

describe('the ticket is one tray', () => {
  const s = printWorld();

  it('heads the ticket with the tray, its waiter, its flagged count, the course and when it started', () => {
    const t = ticketOf(s, trayOf(worldOf(s, 'ios'), 't4'));
    expect(t.label).toBe('Table 4');
    expect(t.byline).toBe('Kunle Ajayi · 3 plates');
    expect(t.flagged).toBe('1 flagged');
    expect(t.course).toBe('Mains · Adaeze & Tunde’s wedding');
    expect(t.started).toBe('Started 19:31');
    expect(t.asOf).toBe('');
  });

  it('lists the plates in the tray’s order, owed first, never as faced', () => {
    const t = ticketOf(s, trayOf(worldOf(s, 'ios'), 't4'));
    expect(t.plates.map((p) => p.seat)).toEqual(['Seat 6', 'Seat 1', 'Seat 3']);
  });

  it('writes every item in the menu’s order, an earlier course named, and the variant', () => {
    const [owed, child, flagged] = ticketOf(s, trayOf(worldOf(s, 'ios'), 't4')).plates;
    expect(owed?.items).toEqual(['Starter · Small chops']);
    expect(child?.items).toEqual(['Jollof rice', 'Chicken', 'Moin moin', 'Plantain']);
    expect(child?.variant).toBe('Child’s portion');
    expect(flagged?.flags).toEqual(['Peanut allergy', 'Halal', 'Other · no onions']);
    expect(flagged?.items).toEqual(['Fried rice', 'Grilled fish', 'Plantain']);
  });

  it('includes Chef’s choice, and leaves out the flagged count at none', () => {
    const t = ticketOf(s, trayOf(worldOf(s, 'ios'), 't2'));
    expect(t.plates[1]?.items).toEqual(['Chef’s choice']);
    expect(t.flagged).toBe('');
  });

  it('names no guest and carries no allergy box, no Mark this plate, no waiting time and no capitals, offline too', () => {
    const offline = { ...s, online: false, asOf: at(19, 40) };
    for (const tray of s.trays) {
      const all = [...words(ticketOf(s, tray)), ...words(ticketOf(offline, tray))].join('\n');
      expect(all).not.toMatch(/ALLERGY|Mark this plate|WAITING|\bmin\b/);
      expect(all).not.toMatch(/\b[A-Z]{2,}\b/);
    }
  });

  it('carries As of the strip’s time when printed with no connection, and none while connected', () => {
    const offline = { ...s, online: false, asOf: at(19, 40) };
    expect(ticketOf(offline, trayOf(worldOf(s, 'ios'), 't2')).asOf).toBe('As of 19:40');
    expect(ticketOf(s, trayOf(worldOf(s, 'ios'), 't2')).asOf).toBe('');
  });

  it('keeps a long block of named seats whole, for the 58 mm roll to wrap', () => {
    const w = seedWorld('ticket58Long', 'ios');
    const [block, five] = dialogueTrays(w).map((t) => ticketOf(w.s, t));
    expect(block?.label).toBe('Seats At the bar, far end to Window by the garden door');
    expect(five?.plates[2]?.flags).toEqual(['Other · no pepper, sauce on the side']);
    expect(w.print.roll).toBe('58');
  });
});

describe('Print and Print tickets', () => {
  it('opens the dialogue with one tray’s ticket, and Cancel records nothing', () => {
    const w = worldOf(printWorld(), 'ios');
    const open = printTray(w, 't4');
    expect(open.print.dialogue).toEqual(['t4']);
    expect(cancelDialogue(open).print.record).toEqual(w.print.record);
  });

  it('records Printed {time} when the job is sent, clearing Print failed', () => {
    const w = sent(printTray(seedWorld('passPrintFailed', 'ios'), 't2'));
    expect(printedAt(w.print, 't2')).toBe(at(19, 42));
    expect(failedAt(w.print, 't2')).toBeNull();
    expect(PRINT_WORDS.printed(at(19, 42))).toBe('Printed 19:42');
  });

  it('chooses Not printed yet, counting a tray that failed', () => {
    const c = choices(seedWorld('printTickets', 'ios'));
    expect(c.which).toBe('unprinted');
    expect(c.unprinted.map((t) => t.id)).toEqual(['t4', 't2']);
    expect(c.failed).toBe(1);
    expect(PRINT_WORDS.notPrintedYet(c.unprinted.length)).toBe('Not printed yet · 2 trays');
    expect(PRINT_WORDS.includesFailed(c.failed)).toBe('Includes 1 that failed to print.');
  });

  it('prints one ticket per tray in the order As you face it lists them', () => {
    const w = pickWhich(seedWorld('printTickets', 'ios'), 'all');
    expect(printChosen(w).print.dialogue).toEqual(['t4', 'rb', 't12', 't2']);
    expect(printChosen(w).print.panel).toBeNull();
  });

  it('with none left, disables Not printed yet and chooses All', () => {
    const w = seedWorld('printTicketsNoneLeft', 'ios');
    const c = choices(w);
    expect(c.noneLeft).toBe(true);
    expect(c.which).toBe('all');
    expect(c.chosen).toHaveLength(4);
    expect(pickWhich(w, 'unprinted')).toBe(w);
  });

  it('is disabled with no tray here, and its panel cannot open', () => {
    const w = seedWorld('printTicketsDisabled', 'ios');
    expect(ticketsOff(w)).toBe(true);
    expect(openTickets(w).print.panel).toBeNull();
  });

  it('records nothing when the panel’s own Cancel closes it', () => {
    const w = seedWorld('printTickets', 'ios');
    expect(closePanel(w).print.record).toEqual(w.print.record);
  });

  it('prints from the trays on screen with no connection', () => {
    const w = seedWorld('passOfflinePrint', 'ios');
    expect(w.s.online).toBe(false);
    expect(choices(w).chosen.map((t) => t.id)).toEqual(['t4', 't12', 't2']);
  });
});

describe('Print new trays', () => {
  it('opens the printer picker first, and closing it with nothing chosen leaves it Off', () => {
    const asked = pressSwitch(worldOf(printWorld(), 'ios'));
    expect(asked.print.picker).toBe('switch');
    const closed = closePicker(asked);
    expect(closed.print.auto).toBe(false);
    expect(closed.print.pickerClosed).toBe(true);
  });

  it('asks for local network access after the printer, and shows On only once it is allowed', () => {
    const chosen = choosePrinter(pressSwitch(worldOf(printWorld(), 'ios')), PRINTERS[0]);
    expect(chosen.print.networkPrompt).toBe(true);
    expect(chosen.print.auto).toBe(false);
    expect(pressSwitch(chosen)).toBe(chosen);
    const on = allowNetwork(chosen);
    expect(on.print.auto).toBe(true);
    expect(on.print.networkPrompt).toBe(false);
    const again = pressSwitch(pressSwitch(on));
    expect(again.print.auto).toBe(true);
    expect(again.print.networkPrompt).toBe(false);
  });

  it('on Don’t Allow stays Off, keeps the printer, says why, and Open Settings turns nothing on', () => {
    const chosen = choosePrinter(pressSwitch(worldOf(printWorld(), 'ios')), PRINTERS[0]);
    const refused = refuseNetwork(chosen);
    expect(refused.print.auto).toBe(false);
    expect(refused.print.printer).toBe(PRINTERS[0]);
    expect(refused.print.networkRefused).toBe(true);
    const asksNothing = pressSwitch(openPrinting(refused));
    expect(asksNothing.print.networkPrompt).toBe(false);
    expect(asksNothing.print.picker).toBeNull();
    expect(asksNothing.print.networkRefused).toBe(true);
    const back = openSettings(refused);
    expect(back.print.auto).toBe(false);
    const on = pressSwitch(back);
    expect(on.print.auto).toBe(true);
    expect(on.print.picker).toBeNull();
    expect(on.print.networkRefused).toBe(false);
  });

  it('never prints a tray started before it was turned on', () => {
    const w = autoPrint(turnedOn());
    expect(w.print.auto).toBe(true);
    expect(w.print.record.printed).toEqual({});
  });

  it('never prints while Off', () => {
    const w = step(worldOf(printWorld(), 'ios'), startTrayOn);
    expect(hereTrays(w.s).some((t) => t.id === 't5')).toBe(true);
    expect(printedAt(w.print, 't5')).toBeNull();
  });

  it('prints a new tray once, across a refetch, a restart and a plate taken off', () => {
    let w = step(turnedOn(), startTrayOn);
    expect(printedAt(w.print, 't5')).toBe(at(19, 42));
    w = step(w, (x) => ({ ...x, s: wait(x.s, 1) }));
    w = step(w, (x) => goOnlineOn(goOnlineOn(x, false), true));
    w = step(w, reopen);
    w = step(w, (x) => ({ ...x, s: takePlateOff(x.s, 't5') }));
    expect(printedAt(w.print, 't5')).toBe(at(19, 42));
    expect(w.print.record.tried.filter((id) => id === 't5')).toHaveLength(1);
  });

  it('prints a tray that arrives in the refetch after No connection', () => {
    let w = step(turnedOn(), (x) => goOnlineOn(x, false));
    w = step(w, startTrayOn);
    expect(w.pending.map((t) => t.id)).toEqual(['t5']);
    expect(printedAt(w.print, 't5')).toBeNull();
    w = step(w, (x) => ({ ...x, s: wait(x.s, 2) }));
    w = step(w, (x) => goOnlineOn(x, true));
    expect(printedAt(w.print, 't5')).toBe(at(19, 44));
  });

  it('never prints a tray that left the Pass before this device saw it', () => {
    let w = step(turnedOn(), (x) => goOnlineOn(x, false));
    w = step(w, startTrayOn);
    w = step(w, (x) => pendingLeaves(x, 't5'));
    w = step(w, (x) => goOnlineOn(x, true));
    expect(printedAt(w.print, 't5')).toBeNull();
    expect(w.print.record.tried).not.toContain('t5');
  });

  it('shows Print failed when the printer can’t be reached, says so once, and never retries', () => {
    let w = step(turnedOn(), (x) => setUnreachable(x, true));
    w = step(w, startTrayOn);
    expect(failedAt(w.print, 't5')).toBe(at(19, 42));
    expect(w.s.say).toBe(
      'The tray for Table 5 is here · 4 plates. Table 5’s ticket did not print.',
    );
    expect(choices(w).failed).toBe(1);
    w = step(w, (x) => setUnreachable(x, false));
    w = step(w, (x) => ({ ...x, s: wait(x.s, 1) }));
    expect(failedAt(w.print, 't5')).toBe(at(19, 42));
    expect(w.print.auto).toBe(true);
    w = step(w, startTrayOn);
    expect(printedAt(w.print, 't8')).toBe(at(19, 43));
  });

  it('Change printer never turns it on or off', () => {
    const on = seedWorld('printingOn', 'ios');
    expect(choosePrinter(changePrinter(on), PRINTERS[1]).print.auto).toBe(true);
    const off = { ...on, print: { ...on.print, auto: false } };
    const changed = choosePrinter(changePrinter(off), PRINTERS[1]);
    expect(changed.print.auto).toBe(false);
    expect(changed.print.printer).toBe(PRINTERS[1]);
  });

  it('is not offered on Android, and never prints there', () => {
    const w = worldOf(printWorld(), 'android', { auto: true, autoSince: 0, printer: PRINTERS[0] });
    expect(pressSwitch(w)).toBe(w);
    expect(step(w, startTrayOn).print.record.printed).toEqual({});
  });
});

describe('only the Pass prints', () => {
  it('draws no print control at any other kitchen station', () => {
    for (const name of STATION_STATES) {
      const s = seed(name);
      if (s.station === 'pass') continue;
      expect(showsPrint(s)).toBe(false);
      expect(printable(s)).toEqual([]);
    }
    expect(showsPrint({ ...fresh(), station: 'pass' })).toBe(true);
  });

  it('seeds every print state at the Pass', () => {
    for (const name of PRINT_STATES) expect(seedWorld(name, 'ios').s.station).toBe('pass');
    expect(seedWorld('printingAndroid', 'ios').print.platform).toBe('android');
    expect(seedWorld('printingOn', 'android').print.platform).toBe('ios');
  });

  it('reads ?state= and ?platform=', () => {
    expect(demoStateOf('ticket58')).toBe('ticket58');
    expect(demoStateOf('pass')).toBe('pass');
    expect(demoStateOf('nope')).toBe('here');
    expect(platformOf('android', 'ios')).toBe('android');
    expect(platformOf(undefined, 'android')).toBe('android');
    expect(platformOf(undefined, 'web')).toBe('ios');
  });
});
