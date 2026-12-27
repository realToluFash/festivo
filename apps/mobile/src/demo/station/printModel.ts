/** Printing at the Pass (sc-4018, PassPrinting.dc.html and TrayTicket.dc.html on page 35): a ticket is a tray, and what this device has printed and how it prints. */

import {
  EVENT,
  ITEMS,
  STARTS,
  type StationState,
  type StationStateName,
  type Tray,
  at,
  blocksWorld,
  fresh,
  goOnline,
  hereTrays,
  hm,
  itemsOf,
  plural,
  seed,
  startTray,
  stationStateOf,
} from './stationModel.ts';

export type PrintPlatform = 'ios' | 'android';
export type Roll = '80' | '58';
export type Which = 'unprinted' | 'all';
/** iOS's answer to its local network prompt, asked once per install. */
export type NetworkAccess = 'unasked' | 'allowed' | 'refused';

export interface PrintRecord {
  printed: Readonly<Record<string, number>>;
  failed: Readonly<Record<string, number>>;
  /** Trays Print new trays has tried once: never tried again. */
  tried: readonly string[];
}

export interface PrintState {
  platform: PrintPlatform;
  record: PrintRecord;
  panel: 'tickets' | 'printing' | null;
  which: Which;
  roll: Roll;
  auto: boolean;
  autoSince: number | null;
  autoBefore: readonly string[];
  printer: string | null;
  picker: 'switch' | 'change' | null;
  pickerClosed: boolean;
  dialogue: readonly string[] | null;
  unreachable: boolean;
  network: NetworkAccess;
  networkPrompt: boolean;
  networkRefused: boolean;
}

export interface PassWorld {
  s: StationState;
  print: PrintState;
  /** Trays started while this device had no connection: it learns of them with the refetch. */
  pending: readonly Tray[];
}

export const PRINTERS = ['Kitchen TSP143IV', 'Bar mC-Print3'] as const;

export const PRINT_WORDS = {
  print: 'Print',
  printTickets: 'Print tickets',
  printing: 'Printing',
  autoOn: 'Print new trays · On',
  printAria: (label: string) => `Print ${label}’s ticket`,
  printed: (t: number) => `Printed ${hm(t)}`,
  failed: (t: number) => `Print failed ${hm(t)}`,
  which: 'Which trays',
  notPrintedYet: (n: number) => `Not printed yet · ${plural(n, 'tray', 'trays')}`,
  notPrintedNone: 'Not printed yet',
  noneLeft: 'None left to print.',
  includesFailed: (n: number) => `Includes ${n} that failed to print.`,
  all: (n: number) => `All ${plural(n, 'tray', 'trays')} here`,
  allAgain: 'Including ones already printed',
  printN: (n: number) => `Print ${plural(n, 'ticket', 'tickets')}`,
  cancel: 'Cancel',
  close: 'Close',
  stale: (t: number) =>
    `These print as this screen shows them, as of ${hm(t)}. Each ticket says so at the top.`,
  opens: (roll: Roll) => `Opens the print options, set for the ${roll} mm roll.`,
  thisDevice: 'This device only. Saved as you change it.',
  paperRoll: 'Paper roll',
  roll: (roll: Roll) => `${roll} mm`,
  autoTitle: 'Print new trays',
  autoHint: 'Prints each new tray’s ticket once, as the tray starts, without asking.',
  on: 'On',
  off: 'Off',
  printer: 'Printer',
  changePrinter: 'Change printer',
  asksForPrinter:
    'Turning it on asks which AirPrint printer to use, and lets Soirely find it on your network.',
  pickerClosed: 'No printer chosen, so Print new trays stays Off.',
  networkRefused: 'Soirely cannot reach printers on your network, so Print new trays stays Off.',
  openSettings: 'Open Settings',
  chosen: 'Chosen',
  needsIos: 'Print new trays needs the Soirely app on an iPhone or iPad.',
  failedToPrint: (label: string) => `${label}’s ticket did not print.`,
} as const;

export const STAND_IN = {
  picker: 'iOS’s printer picker · a plain stand-in, not Soirely’s',
  network: 'iOS’s local network prompt · a plain stand-in, not Soirely’s',
  networkAsk: '“Soirely” would like to find and connect to devices on your local network.',
  /** NSLocalNetworkUsageDescription in apps/mobile/locales/en.json (sc-4018, PR #6010). */
  networkWhy:
    'Soirely checks your ticket printer over your local network, so a ticket that does not print shows as Print failed.',
  dontAllow: 'Don’t Allow',
  allow: 'Allow',
  dialogue: {
    ios: 'iOS’s print dialogue · a plain stand-in, not Soirely’s',
    android: 'Android’s print dialogue · a plain stand-in, not Soirely’s',
  } satisfies Record<PrintPlatform, string>,
  what: (labels: readonly string[]) =>
    labels.length === 1
      ? `${labels[0]} · 1 ticket`
      : `${plural(labels.length, 'ticket', 'tickets')} · ${labels.join(', ')}`,
  paper: (roll: Roll) => `${roll} mm roll, one ticket for each tray`,
};

export function noPrint(platform: PrintPlatform): PrintState {
  return {
    platform,
    record: { printed: {}, failed: {}, tried: [] },
    panel: null,
    which: 'unprinted',
    roll: '80',
    auto: false,
    autoSince: null,
    autoBefore: [],
    printer: null,
    picker: null,
    pickerClosed: false,
    dialogue: null,
    unreachable: false,
    network: 'unasked',
    networkPrompt: false,
    networkRefused: false,
  };
}

export function worldOf(
  s: StationState,
  platform: PrintPlatform,
  print: Partial<PrintState> = {},
): PassWorld {
  return { s, print: { ...noPrint(platform), ...print }, pending: [] };
}

function setPrint(w: PassWorld, p: Partial<PrintState>): PassWorld {
  return { ...w, print: { ...w.print, ...p } };
}

export function printedAt(p: PrintState, id: string): number | null {
  return p.record.printed[id] ?? null;
}

export function failedAt(p: PrintState, id: string): number | null {
  return printedAt(p, id) == null ? (p.record.failed[id] ?? null) : null;
}

export function showsPrint(s: StationState): boolean {
  return s.station === 'pass';
}

export function printable(s: StationState): readonly Tray[] {
  return showsPrint(s) && s.fired != null ? hereTrays(s) : [];
}

export interface Choices {
  here: readonly Tray[];
  unprinted: readonly Tray[];
  noneLeft: boolean;
  which: Which;
  failed: number;
  chosen: readonly Tray[];
}

/** Not printed yet counts a tray that failed; with none left, All is chosen. */
export function choices(w: PassWorld): Choices {
  const here = printable(w.s);
  const unprinted = here.filter((t) => printedAt(w.print, t.id) == null);
  const noneLeft = unprinted.length === 0;
  const which = noneLeft ? 'all' : w.print.which;
  return {
    here,
    unprinted,
    noneLeft,
    which,
    failed: unprinted.filter((t) => failedAt(w.print, t.id) != null).length,
    chosen: which === 'all' ? here : unprinted,
  };
}

export function ticketsOff(w: PassWorld): boolean {
  return printable(w.s).length === 0;
}

export function openTickets(w: PassWorld): PassWorld {
  return ticketsOff(w) ? w : setPrint(w, { panel: 'tickets', which: 'unprinted' });
}

const NOTHING_SAID = { pickerClosed: false, networkRefused: false } as const;

export function openPrinting(w: PassWorld): PassWorld {
  return setPrint(w, { panel: 'printing', ...NOTHING_SAID });
}

export function closePanel(w: PassWorld): PassWorld {
  return setPrint(w, { panel: null, picker: null, networkPrompt: false, ...NOTHING_SAID });
}

export function pickWhich(w: PassWorld, which: Which): PassWorld {
  return which === 'unprinted' && choices(w).noneLeft ? w : setPrint(w, { which });
}

function openDialogue(w: PassWorld, ids: readonly string[]): PassWorld {
  return ids.length === 0 ? w : setPrint(w, { dialogue: ids, panel: null });
}

export function printTray(w: PassWorld, id: string): PassWorld {
  return openDialogue(w, [id]);
}

export function printChosen(w: PassWorld): PassWorld {
  return openDialogue(
    w,
    choices(w).chosen.map((t) => t.id),
  );
}

export function sent(w: PassWorld): PassWorld {
  const ids = w.print.dialogue;
  if (ids == null) return w;
  const printed = { ...w.print.record.printed };
  const failed = { ...w.print.record.failed };
  for (const id of ids) {
    printed[id] = w.s.now;
    delete failed[id];
  }
  return setPrint(w, { record: { ...w.print.record, printed, failed }, dialogue: null });
}

export function cancelDialogue(w: PassWorld): PassWorld {
  return setPrint(w, { dialogue: null });
}

export function setRoll(w: PassWorld, roll: Roll): PassWorld {
  return setPrint(w, { roll });
}

function turnOn(w: PassWorld): PassWorld {
  return setPrint(w, {
    auto: true,
    autoSince: w.s.now,
    autoBefore: w.s.trays.map((t) => t.id),
    picker: null,
    networkPrompt: false,
    ...NOTHING_SAID,
  });
}

/** Local network access comes after the printer: allowed turns it on, refused keeps it Off and says why, unasked brings up iOS's prompt. */
function askNetwork(w: PassWorld): PassWorld {
  switch (w.print.network) {
    case 'allowed':
      return turnOn(w);
    case 'refused':
      return setPrint(w, { picker: null, pickerClosed: false, networkRefused: true });
    default:
      return setPrint(w, { picker: null, networkPrompt: true, ...NOTHING_SAID });
  }
}

export function pressSwitch(w: PassWorld): PassWorld {
  const p = w.print;
  if (p.platform !== 'ios' || p.networkPrompt) return w;
  if (p.auto) return setPrint(w, { auto: false, autoSince: null, autoBefore: [] });
  if (p.printer == null) return setPrint(w, { picker: 'switch', ...NOTHING_SAID });
  return askNetwork(w);
}

export function changePrinter(w: PassWorld): PassWorld {
  return setPrint(w, { picker: 'change', pickerClosed: false });
}

/** Change printer never turns Print new trays on or off; a printer chosen from the switch goes on to local network access. */
export function choosePrinter(w: PassWorld, name: string): PassWorld {
  const fromSwitch = w.print.picker === 'switch' && !w.print.auto;
  const chosen = setPrint(w, { printer: name, picker: null, pickerClosed: false });
  return fromSwitch ? askNetwork(chosen) : chosen;
}

export function allowNetwork(w: PassWorld): PassWorld {
  return turnOn(setPrint(w, { network: 'allowed' }));
}

/** Don't Allow keeps the chosen printer and the switch Off, and Printing says why. */
export function refuseNetwork(w: PassWorld): PassWorld {
  return setPrint(w, { network: 'refused', networkPrompt: false, networkRefused: true });
}

/** The demo cannot open iOS Settings: Open Settings stands in for the host allowing access there and coming back, which turns nothing on. */
export function openSettings(w: PassWorld): PassWorld {
  return setPrint(w, { network: 'allowed' });
}

export function closePicker(w: PassWorld): PassWorld {
  const p = w.print;
  return setPrint(w, { picker: null, pickerClosed: p.picker === 'switch' && p.printer == null });
}

/** Print new trays: a tray listed here that started after it was turned on prints once, and one tried is never tried again. */
export function autoPrint(w: PassWorld): PassWorld {
  const p = w.print;
  if (!p.auto || p.platform !== 'ios' || p.printer == null || p.autoSince == null) return w;
  const since = p.autoSince;
  const due = printable(w.s).filter(
    (t) =>
      !p.autoBefore.includes(t.id) &&
      t.startedAt >= since &&
      !p.record.tried.includes(t.id) &&
      printedAt(p, t.id) == null,
  );
  if (due.length === 0) return w;
  const printed = { ...p.record.printed };
  const failed = { ...p.record.failed };
  const fails: string[] = [];
  for (const t of due) {
    if (p.unreachable) {
      failed[t.id] = w.s.now;
      fails.push(PRINT_WORDS.failedToPrint(t.label));
    } else {
      printed[t.id] = w.s.now;
    }
  }
  const record = { printed, failed, tried: [...p.record.tried, ...due.map((t) => t.id)] };
  const said = [w.s.say === '' ? '' : w.s.say.replace(/\.?$/, '.'), ...fails]
    .filter((x) => x !== '')
    .join(' ');
  return {
    ...w,
    s: fails.length === 0 ? w.s : { ...w.s, say: said },
    print: { ...p, record },
  };
}

export function startTrayOn(w: PassWorld): PassWorld {
  if (w.s.online) return { ...w, s: startTray(w.s) };
  const next = STARTS.find(
    (t) => !w.s.trays.some((x) => x.id === t.id) && !w.pending.some((x) => x.id === t.id),
  );
  if (next == null) return w;
  return { ...w, pending: [...w.pending, { ...next, startedAt: w.s.now }] };
}

export function goOnlineOn(w: PassWorld, online: boolean): PassWorld {
  if (!online) return { ...w, s: goOnline(w.s, false) };
  return { ...w, s: goOnline({ ...w.s, trays: [...w.s.trays, ...w.pending] }, true), pending: [] };
}

export function pendingLeaves(w: PassWorld, id: string): PassWorld {
  return { ...w, pending: w.pending.map((t) => (t.id === id ? { ...t, taken: true } : t)) };
}

export function reopen(w: PassWorld): PassWorld {
  return {
    ...setPrint(w, {
      panel: null,
      dialogue: null,
      picker: null,
      networkPrompt: false,
      ...NOTHING_SAID,
    }),
    s: { ...w.s, say: '' },
  };
}

export function otherPlatform(w: PassWorld): PassWorld {
  return w.print.platform === 'ios'
    ? setPrint(w, {
        platform: 'android',
        auto: false,
        autoSince: null,
        autoBefore: [],
        picker: null,
        networkPrompt: false,
        ...NOTHING_SAID,
      })
    : setPrint(w, { platform: 'ios' });
}

export function setUnreachable(w: PassWorld, unreachable: boolean): PassWorld {
  return setPrint(w, { unreachable });
}

export const TICKET = {
  plates: (n: number) => plural(n, 'plate', 'plates'),
  flagged: (n: number) => `${n} flagged`,
  started: (t: number) => `Started ${hm(t)}`,
  dishFirst: 'Dish first · clean tools',
  asOf: (t: number) => `As of ${hm(t)}`,
} as const;

export interface TicketPlate {
  seat: string;
  flags: readonly string[];
  items: readonly string[];
  variant: string;
}

export interface Ticket {
  asOf: string;
  label: string;
  byline: string;
  flagged: string;
  course: string;
  started: string;
  plates: readonly TicketPlate[];
}

const menuOrder = (name: string) => ITEMS.findIndex((i) => i.name === name);

/** One tray on paper: its plates in the tray's order, never the facing order, and no guest named. */
export function ticketOf(s: StationState, tray: Tray): Ticket {
  const flagged = tray.plates.filter((p) => p.flags.length > 0).length;
  return {
    asOf: s.online ? '' : TICKET.asOf(s.asOf),
    label: tray.label,
    byline: `${tray.waiter} · ${TICKET.plates(tray.plates.length)}`,
    flagged: flagged > 0 ? TICKET.flagged(flagged) : '',
    course: `${s.fired ?? ''} · ${EVENT}`,
    started: TICKET.started(tray.startedAt),
    plates: tray.plates.map((p) => ({
      seat: p.seat,
      flags: p.flags,
      items: itemsOf(p)
        .slice()
        .sort((a, b) => menuOrder(a.name) - menuOrder(b.name))
        .map((i) => (i.course === s.fired ? i.name : `${i.course} · ${i.name}`)),
      variant: p.variant ?? '',
    })),
  };
}

export function dialogueTrays(w: PassWorld): readonly Tray[] {
  const ids = w.print.dialogue ?? [];
  return ids.flatMap((id) => {
    const t = w.s.trays.find((x) => x.id === id);
    return t == null ? [] : [t];
  });
}

export const PRINT_STATES = [
  'passPrinted',
  'passPrintFailed',
  'printDialogue',
  'printTickets',
  'printTicketsAll',
  'printTicketsNoneLeft',
  'printTicketsDisabled',
  'printingIos',
  'printingPicker',
  'printingPickerClosed',
  'printingNetworkPrompt',
  'printingNetworkRefused',
  'printingOn',
  'printingAndroid',
  'passOfflinePrint',
  'ticket80',
  'ticket58',
  'ticket58Long',
  'ticketOffline',
] as const;

export type PrintStateName = (typeof PRINT_STATES)[number];
export type DemoStateName = StationStateName | PrintStateName;

export const PRINT_STATE_WHAT: Record<PrintStateName, readonly [string, string]> = {
  passPrinted: [
    'Printed',
    'Table 4 printed by hand at 19:33 and Row B at 19:38, each with the printer',
  ],
  passPrintFailed: [
    'Print failed',
    'Print new trays on since 19:35: Row B and Table 12 printed; Table 2 failed at 19:40, dashed, and is not tried again',
  ],
  printDialogue: [
    'Print on a tray',
    'Table 4’s ticket in the print dialogue: Print records Printed 19:42, Cancel records nothing',
  ],
  printTickets: [
    'Print tickets · Not printed yet',
    'Not printed yet · 2 trays, chosen, with Includes 1 that failed to print.',
  ],
  printTicketsAll: ['Print tickets · All', 'All 4 trays here, printed ones again'],
  printTicketsNoneLeft: [
    'Print tickets · none left',
    'Every tray here printed: Not printed yet disabled, All chosen',
  ],
  printTicketsDisabled: ['Print tickets disabled', 'No tray here, so its panel cannot open'],
  printingIos: ['Printing on iOS', 'Paper roll 80 mm, Print new trays Off, no printer chosen'],
  printingPicker: [
    'Printing · the printer picker',
    'Turning Print new trays on with no printer opens iOS’s picker, a plain stand-in',
  ],
  printingPickerClosed: [
    'Printing · picker closed',
    'Nothing chosen: Print new trays stays Off, and Printing says why',
  ],
  printingNetworkPrompt: [
    'Printing · local network prompt',
    'Kitchen TSP143IV just chosen: iOS asks for local network access, a plain stand-in, before the switch shows On. In the demo only, the scrim or Escape counts as Don’t Allow; iOS’s own alert has no scrim',
  ],
  printingNetworkRefused: [
    'Printing · local network refused',
    'Don’t Allow: Print new trays stays Off, the printer is kept, and Printing says why with Open Settings',
  ],
  printingOn: [
    'Printing · Print new trays on',
    'Kitchen TSP143IV with Change printer; the header says it is on',
  ],
  printingAndroid: ['Printing on Android', 'The paper roll, and one line in place of the switch'],
  passOfflinePrint: [
    'No connection · Print tickets',
    'The trays on screen, each ticket with As of 19:40',
  ],
  ticket80: ['The ticket · 80 mm', 'Table 4: an owed Starter, a child’s portion, three flags'],
  ticket58: ['The ticket · 58 mm', 'Table 4 at 58 mm: every line wraps, nothing cut'],
  ticket58Long: [
    'The ticket · 58 mm, long lines',
    'A block of named seats and Table 5’s long Other flag, wrapping at 58 mm',
  ],
  ticketOffline: [
    'The ticket · No connection',
    'Table 2 printed offline, with As of 19:40 at its top',
  ],
};

export function demoStateOf(raw: string | undefined): DemoStateName {
  return PRINT_STATES.find((x) => x === raw) ?? stationStateOf(raw);
}

export function platformOf(raw: string | undefined, os: string): PrintPlatform {
  if (raw === 'ios' || raw === 'android') return raw;
  return os === 'android' ? 'android' : 'ios';
}

const ANDROID_STATES: ReadonlySet<DemoStateName> = new Set(['printingAndroid']);
const IOS_STATES: ReadonlySet<DemoStateName> = new Set([
  'passPrintFailed',
  'printTickets',
  'printTicketsAll',
  'printingIos',
  'printingPicker',
  'printingPickerClosed',
  'printingNetworkPrompt',
  'printingNetworkRefused',
  'printingOn',
]);

/** The Pass with Table 4 still owing its Moin moin, so four trays are listed As you face it. */
export function printWorld(): StationState {
  const s: StationState = { ...fresh(), station: 'pass', you: 'Ronke Alade' };
  return {
    ...s,
    trays: s.trays.map((t) =>
      t.id !== 't4'
        ? t
        : {
            ...t,
            plates: t.plates.map((p) =>
              p.seat !== 'Seat 1'
                ? p
                : {
                    ...p,
                    marks: {
                      'Jollof rice': { v: 'on', at: at(19, 33) },
                      Chicken: { v: 'on', at: at(19, 35) },
                    },
                  },
            ),
          },
    ),
  };
}

const BY_HAND: PrintRecord = { printed: { t4: at(19, 33), rb: at(19, 38) }, failed: {}, tried: [] };
const AUTO: Partial<PrintState> = {
  auto: true,
  network: 'allowed',
  autoSince: at(19, 35),
  autoBefore: ['t4', 't7', 't9'],
  printer: PRINTERS[0],
  record: {
    printed: { rb: at(19, 37), t12: at(19, 38) },
    failed: { t2: at(19, 40) },
    tried: ['rb', 't12', 't2'],
  },
};
const ALL: PrintRecord = {
  printed: { t4: at(19, 33), rb: at(19, 38), t12: at(19, 39), t2: at(19, 41) },
  failed: {},
  tried: [],
};

function longWorld(): StationState {
  const block = blocksWorld(false).trays.find((t) => t.id === 'b3');
  const t5 = STARTS.find((t) => t.id === 't5');
  const trays = [block, t5 == null ? undefined : { ...t5, startedAt: at(19, 42) }].filter(
    (t): t is Tray => t != null,
  );
  return { ...printWorld(), trays };
}

export function seedWorld(name: DemoStateName, given: PrintPlatform): PassWorld {
  const platform = ANDROID_STATES.has(name) ? 'android' : IOS_STATES.has(name) ? 'ios' : given;
  const w = printWorld();
  const offline: StationState = { ...w, online: false, asOf: at(19, 40) };
  switch (name) {
    case 'passPrinted':
      return worldOf(w, platform, { record: BY_HAND });
    case 'passPrintFailed':
      return worldOf(w, platform, AUTO);
    case 'printDialogue':
      return worldOf(w, platform, { dialogue: ['t4'] });
    case 'printTickets':
      return worldOf(w, platform, { ...AUTO, panel: 'tickets' });
    case 'printTicketsAll':
      return worldOf(w, platform, { ...AUTO, panel: 'tickets', which: 'all' });
    case 'printTicketsNoneLeft':
      return worldOf(w, platform, { record: ALL, panel: 'tickets' });
    case 'printTicketsDisabled':
      return worldOf({ ...w, trays: [] }, platform);
    case 'printingIos':
      return worldOf(w, platform, { panel: 'printing' });
    case 'printingPicker':
      return worldOf(w, platform, { panel: 'printing', picker: 'switch' });
    case 'printingPickerClosed':
      return worldOf(w, platform, { panel: 'printing', pickerClosed: true });
    case 'printingNetworkPrompt':
      return worldOf(w, platform, {
        panel: 'printing',
        printer: PRINTERS[0],
        networkPrompt: true,
      });
    case 'printingNetworkRefused':
      return worldOf(w, platform, {
        panel: 'printing',
        printer: PRINTERS[0],
        network: 'refused',
        networkRefused: true,
      });
    case 'printingOn':
      return worldOf(w, platform, { ...AUTO, panel: 'printing' });
    case 'printingAndroid':
      return worldOf(w, platform, { panel: 'printing' });
    case 'passOfflinePrint':
      return worldOf(offline, platform, {
        record: { printed: { rb: at(19, 38) }, failed: {}, tried: [] },
        panel: 'tickets',
      });
    case 'ticket80':
      return worldOf(w, platform, { dialogue: ['t4'] });
    case 'ticket58':
      return worldOf(w, platform, { dialogue: ['t4'], roll: '58' });
    case 'ticket58Long':
      return worldOf(longWorld(), platform, { dialogue: ['b3', 't5'], roll: '58' });
    case 'ticketOffline':
      return worldOf(offline, platform, { dialogue: ['t2'] });
    default:
      return worldOf(seed(name), platform);
  }
}
