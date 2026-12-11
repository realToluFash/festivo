import type { TFunction } from 'i18next';

import { flagWords } from './flagWords.ts';
import type { StationTray, StationView, TicketPlate } from './kitchenStation.ts';

export type Roll = '80' | '58';
export type Which = 'unprinted' | 'all';

export interface ChosenPrinter {
  url: string;
  name: string;
}

export interface PrintSettings {
  roll: Roll;
  auto: boolean;
  /** When Print new trays was turned on, by the server's clock: a tray started before it is never printed by itself. */
  autoSince: string | null;
  printer: ChosenPrinter | null;
}

/** What this device has sent to print at one event, by tray: Printed belongs to the device. */
export interface PrintRecord {
  printed: Readonly<Record<string, string>>;
  failed: Readonly<Record<string, string>>;
  tried: readonly string[];
}

export interface PrintStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export const NO_SETTINGS: PrintSettings = {
  roll: '80',
  auto: false,
  autoSince: null,
  printer: null,
};
export const NO_RECORD: PrintRecord = { printed: {}, failed: {}, tried: [] };

const settingsKey = 'soirely.passPrinting';
const recordKey = (eventId: string) => `soirely.passPrinting.${eventId}`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const strings = (value: unknown): Record<string, string> =>
  isObject(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, string] => typeof pair[1] === 'string',
        ),
      )
    : {};

async function readJson(store: PrintStore, key: string): Promise<unknown> {
  try {
    const raw = await store.getItem(key);
    return raw == null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function readSettings(store: PrintStore): Promise<PrintSettings> {
  const raw = await readJson(store, settingsKey);
  if (!isObject(raw)) return NO_SETTINGS;
  const printer = isObject(raw.printer) ? raw.printer : null;
  const chosen =
    printer != null && typeof printer.url === 'string' && typeof printer.name === 'string'
      ? { url: printer.url, name: printer.name }
      : null;
  const since = typeof raw.autoSince === 'string' ? raw.autoSince : null;
  const auto = raw.auto === true && chosen != null && since != null;
  return {
    roll: raw.roll === '58' ? '58' : '80',
    auto,
    autoSince: auto ? since : null,
    printer: chosen,
  };
}

export function saveSettings(store: PrintStore, settings: PrintSettings): Promise<void> {
  return store.setItem(settingsKey, JSON.stringify(settings));
}

export async function readRecord(store: PrintStore, eventId: string): Promise<PrintRecord> {
  const raw = await readJson(store, recordKey(eventId));
  if (!isObject(raw)) return NO_RECORD;
  return {
    printed: strings(raw.printed),
    failed: strings(raw.failed),
    tried: Array.isArray(raw.tried) ? raw.tried.filter((id) => typeof id === 'string') : [],
  };
}

export function saveRecord(store: PrintStore, eventId: string, record: PrintRecord): Promise<void> {
  return store.setItem(recordKey(eventId), JSON.stringify(record));
}

export function printedAt(record: PrintRecord, trayId: string): string | null {
  return record.printed[trayId] ?? null;
}

export function failedAt(record: PrintRecord, trayId: string): string | null {
  return printedAt(record, trayId) == null ? (record.failed[trayId] ?? null) : null;
}

export function sent(record: PrintRecord, trayIds: readonly string[], at: string): PrintRecord {
  const printed = { ...record.printed };
  const failed = { ...record.failed };
  for (const id of trayIds) {
    printed[id] = at;
    delete failed[id];
  }
  return { ...record, printed, failed };
}

export function afterDialogue(
  record: PrintRecord,
  done: boolean,
  trayIds: readonly string[],
  at: string,
): PrintRecord {
  return done ? sent(record, trayIds, at) : record;
}

/** Both kinds of print go through the one system print controller, so each waits for the one before it. */
export function oneAtATime(): <T>(job: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (job) => {
    const next = last.then(job, job);
    last = next.catch(() => undefined);
    return next;
  };
}

export function failed(record: PrintRecord, trayId: string, at: string): PrintRecord {
  return { ...record, failed: { ...record.failed, [trayId]: at } };
}

export function tried(record: PrintRecord, trayIds: readonly string[]): PrintRecord {
  return {
    ...record,
    tried: [...record.tried, ...trayIds.filter((id) => !record.tried.includes(id))],
  };
}

export type NetworkAccess = 'allowed' | 'refused' | 'unknown';

/** Print new trays goes On only once iOS has not refused local network access; refused, it stays Off and keeps the printer. */
export function switchedOn(
  settings: PrintSettings,
  printer: ChosenPrinter,
  access: NetworkAccess,
  at: string,
): PrintSettings {
  return access === 'refused'
    ? { ...settings, printer, auto: false, autoSince: null }
    : { ...settings, printer, auto: true, autoSince: at };
}

/** Only the Pass prints (sc-4015: "this view prints nothing"). */
export function printsHere(view: Pick<StationView, 'pass'> | null): boolean {
  return view?.pass === true;
}

/** The trays Print and Print tickets offer: those listed As you face it at the Pass. */
export function printable<T>(
  view: (Pick<StationView, 'pass' | 'fired'> & { here: readonly T[] }) | null,
): readonly T[] {
  return view != null && printsHere(view) && view.fired ? view.here : [];
}

export interface Choices<T extends { id: string }> {
  unprinted: readonly T[];
  noneLeft: boolean;
  which: Which;
  failed: number;
  chosen: readonly T[];
}

export function choices<T extends { id: string }>(
  here: readonly T[],
  record: PrintRecord,
  which: Which,
): Choices<T> {
  const unprinted = here.filter((tray) => printedAt(record, tray.id) == null);
  const noneLeft = unprinted.length === 0;
  const chosenWhich = noneLeft ? 'all' : which;
  return {
    unprinted,
    noneLeft,
    which: chosenWhich,
    failed: unprinted.filter((tray) => failedAt(record, tray.id) != null).length,
    chosen: chosenWhich === 'all' ? here : unprinted,
  };
}

/** Print new trays: a tray listed here that started after it was turned on, tried once and never again. */
export function dueToPrint<T extends { id: string; startedAt: string }>(
  settings: PrintSettings,
  here: readonly T[],
  record: PrintRecord,
): T[] {
  if (!settings.auto || settings.printer == null || settings.autoSince == null) return [];
  const since = Date.parse(settings.autoSince);
  return here.filter(
    (tray) =>
      Date.parse(tray.startedAt) >= since &&
      !record.tried.includes(tray.id) &&
      printedAt(record, tray.id) == null,
  );
}

export interface Ticket {
  asOf: string;
  label: string;
  byline: string;
  flagged: string;
  course: string;
  started: string;
  plates: {
    seat: string;
    flags: string[];
    items: string[];
    variant: string;
  }[];
}

/** One tray on paper: its plates in the tray's order, flags in words, and no guest named. */
export function ticketOf(
  t: TFunction,
  tray: StationTray,
  plates: readonly TicketPlate[],
  {
    course,
    event,
    time,
    asOf,
  }: { course: string; event: string; time: (at: string) => string; asOf: string | null },
): Ticket {
  return {
    asOf: asOf == null ? '' : t('station.print.asOf', { time: asOf }),
    label: tray.table,
    byline: t('station.trayLine', { waiter: tray.waiter, count: tray.plates }),
    flagged: tray.flagged > 0 ? t('station.flagged', { count: tray.flagged }) : '',
    course: t('station.print.courseLine', { course, event }),
    started: t('station.print.started', { time: time(tray.startedAt) }),
    plates: plates.map((plate) => ({
      seat: t('station.seat', { seat: plate.seat }),
      flags: flagWords(t, plate.flags, 'name'),
      items: plate.items.map((item) => {
        const name = item.name ?? t('station.chefsChoice');
        return item.course == null
          ? name
          : t('station.courseItem', { course: item.course, item: name });
      }),
      variant: plate.variant ?? '',
    })),
  };
}

const ROLL_MM: Record<Roll, number> = { '80': 80, '58': 58 };

export function rollWidth(roll: Roll): number {
  return ROLL_MM[roll];
}

const escape = (words: string) =>
  words
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const FLAG =
  '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5" fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** TrayTicket.dc.html: pure black on white, nothing under 10 pt, every line wrapping and none cut; one tray to a page. */
export function ticketsHtml(tickets: readonly Ticket[], roll: Roll, dishFirst: string): string {
  const wide = roll === '80';
  const line = (words: string, cls = 'line') => `<p class="${cls}">${escape(words)}</p>`;
  const flag = (words: string, cls: string) =>
    `<p class="${cls} flag">${FLAG}<span>${escape(words)}</span></p>`;
  const one = (ticket: Ticket) =>
    [
      '<section class="ticket">',
      ticket.asOf === '' ? '' : `<p class="as-of">${escape(ticket.asOf)}</p>`,
      line(ticket.label, 'label'),
      line(ticket.byline),
      ticket.flagged === '' ? '' : flag(ticket.flagged, 'line bold'),
      line(ticket.course),
      line(ticket.started),
      '<hr class="rule">',
      ticket.plates
        .map((plate) =>
          [
            '<div class="plate">',
            line(plate.seat, 'seat'),
            plate.flags.length === 0
              ? ''
              : `<div class="flags">${plate.flags.map((f) => flag(f, 'line bold')).join('')}${line(dishFirst, 'small')}</div>`,
            ...plate.items.map((item) => line(item)),
            plate.variant === '' ? '' : line(plate.variant),
            '</div>',
          ].join(''),
        )
        .join('<hr class="dash">'),
      '<hr class="rule">',
      '</section>',
    ].join('');

  return [
    '<!doctype html><html><head><meta charset="utf-8"><style>',
    `@page{size:${rollWidth(roll)}mm auto;margin:0}`,
    'html,body{margin:0;padding:0;background:#fff;color:#000}',
    `body{width:${rollWidth(roll)}mm;font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.3}`,
    `.ticket{box-sizing:border-box;width:100%;padding:6mm ${wide ? 4 : 5}mm 8mm;page-break-after:always;break-after:page}`,
    '.ticket:last-child{page-break-after:auto;break-after:auto}',
    'p{margin:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal}',
    `.label{font-size:${wide ? 22 : 18}pt;font-weight:700;margin-bottom:1.6mm}`,
    '.seat{font-size:13pt;font-weight:700}',
    '.bold{font-weight:700}',
    '.small{font-size:10pt}',
    '.flag{display:flex;align-items:flex-start;gap:1.2mm}',
    '.glyph{width:11pt;height:11pt;flex:none;margin-top:1pt}',
    '.flags{border-left:1.2mm solid #000;padding-left:2.2mm;margin:0.6mm 0}',
    '.plate{padding:2.4mm 0;display:flex;flex-direction:column;gap:0.8mm}',
    '.rule{border:0;border-top:0.6mm solid #000;margin:2.6mm 0 0}',
    '.dash{border:0;border-top:0.3mm dashed #000;margin:0}',
    '.as-of{border:0.6mm solid #000;padding:1.4mm 2mm;margin-bottom:3mm;font-size:13pt;font-weight:700}',
    '</style></head><body>',
    tickets.map(one).join(''),
    '</body></html>',
  ].join('');
}
