import {
  type Pad,
  type Point,
  type View,
  centreOn,
  filled,
  firstEmpty,
  fit,
  free,
  feetInches,
  heldInside,
  inside,
  nearestFree,
  overlapping,
  parseMetres,
  parseWhole,
  sideBySide,
  snapped,
  zoomStep,
} from './SeatingGeometry.ts';
import {
  type ArrangeShows,
  type Ask,
  type Bar,
  type Doc,
  type FileKind,
  type ListTab,
  NO_FIELDS,
  type Pop,
  type Seat,
  type Seating,
  type Sheet,
  type Snapshot,
  type Tab,
  type ViewName,
  SHAPE_CHOICES,
  SHAPE_KIND,
  handlesLive,
  isTable,
  itemOf,
  length as shown,
  listed,
  leastUsed,
  nextRowLabel,
  nextSeatName,
  nextTableName,
  partyOf,
  seatOfPick,
  isPickedChair,
  partySize,
  sameName,
  sectionOf,
  editable,
} from './SeatingModel.ts';
import { type Mark, markedOn, membersOf, seatedOn, unseatedOn } from '../assistant/seatProposal.ts';
import { type LayoutAction, layoutAct } from './SeatingLayouts.ts';
import type { Chair, ColourName, Item, Kind, Party } from './SeatingSample.ts';
import { W, say } from './SeatingWords.ts';

/** sc-147449: the assistant's proposal, held with the conversation above the areas, drawn on the plan and seated from the card. */
export type AssistAction =
  | { type: 'assistMarks'; marks: readonly Mark[] }
  | { type: 'assistSeat'; marks: readonly Mark[] }
  | { type: 'assistUnseat'; marks: readonly Mark[]; parties: readonly Party[] };

export type Action =
  | AssistAction
  | { type: 'laid'; w: number; h: number; pad: Pad }
  | { type: 'view'; view: View }
  | { type: 'fit' }
  | { type: 'zoomStep'; up: boolean }
  | { type: 'setView'; view: ViewName }
  | { type: 'tab'; tab: Tab }
  | { type: 'tapItem'; id: string }
  | { type: 'tapChair'; id: string; chair: number }
  | { type: 'tapFloor'; at: Point }
  | { type: 'letGo' }
  | { type: 'moved'; id: string; at: Point }
  | { type: 'resized'; id: string; d?: number; w?: number; l?: number }
  | { type: 'turned'; id: string; rot: number }
  | { type: 'saved' }
  | { type: 'draft'; key: string; text: string }
  | { type: 'apply'; key: string }
  | { type: 'choose'; field: 'Section' | 'Shape' | 'Rotation'; value: string }
  | { type: 'pop'; pop: Pop | null }
  | { type: 'duplicate' }
  | { type: 'ask'; ask: Ask | null }
  | { type: 'confirm' }
  | { type: 'mark'; id: string; chair: number }
  | { type: 'startPlacing'; kind: Kind }
  | { type: 'placeCentre' }
  | { type: 'stopPlacing' }
  | { type: 'another' }
  | { type: 'addRow' }
  | { type: 'addSeat' }
  | { type: 'arrange'; shows: ArrangeShows; key?: string | undefined }
  | { type: 'roomDraft'; key: 'name' | 'width' | 'length'; text: string }
  | { type: 'roomApply' }
  | { type: 'sectionName'; name: string }
  | { type: 'sectionColour'; colour: ColourName }
  | { type: 'sectionAdd' }
  | { type: 'sectionApply' }
  | { type: 'snap' }
  | { type: 'openStart' }
  | { type: 'startDraft'; key: 'name' | 'width' | 'length'; text: string }
  | { type: 'startPlan' }
  | LayoutAction
  | { type: 'pick'; id: string }
  | { type: 'cancelPick' }
  | { type: 'closeChoice' }
  | { type: 'seatAt'; id: string; chair?: number }
  | { type: 'seatJust' }
  | { type: 'swapDo'; id: string; chair: number }
  | { type: 'undo' }
  | { type: 'unseat'; id: string; chair: number }
  | { type: 'moveTo'; id: string; chair: number; to: string }
  | { type: 'sheet'; sheet: Sheet | null }
  | { type: 'sheetChair'; chair: number | null }
  | { type: 'listTab'; tab: ListTab }
  | { type: 'listOpen'; id: string | null }
  | { type: 'tableFilter'; key: string | null }
  | { type: 'trayOpen' }
  | { type: 'search'; text: string }
  | { type: 'group'; group: string | null }
  | { type: 'notYet' }
  | { type: 'clearSearch' }
  | { type: 'paper'; paper: 'A4' | 'Letter' }
  | { type: 'printDoc'; doc: Doc; as?: FileKind }
  | { type: 'printed' }
  | { type: 'retry' }
  | { type: 'loaded' }
  | { type: 'refresh' }
  | { type: 'refreshed' }
  | { type: 'online' }
  | { type: 'offline' }
  | { type: 'arrive' }
  | { type: 'tryAgain' }
  | { type: 'dismissBar' }
  | { type: 'fromGuest'; pick: string; seated: boolean }
  | { type: 'closeGuest' };

const TIMERS = new Set<Action['type']>([
  'saved',
  'printed',
  'loaded',
  'refreshed',
  'laid',
  'online',
  'offline',
  'arrive',
]);
const LOOKS = new Set<Action['type']>([
  ...TIMERS,
  'view',
  'fit',
  'zoomStep',
  'setView',
  'tab',
  'listTab',
  'listOpen',
  'tableFilter',
  'trayOpen',
  'search',
  'group',
  'notYet',
  'clearSearch',
  'sheet',
  'sheetChair',
  'pop',
  'paper',
  'draft',
  'dismissBar',
]);

/** Offline, a form stays open with what was typed in it, and nothing in it is sent (ux, 12 Dec 2026, #154413). */
const WRITES = new Set<Action['type']>([
  'confirm',
  'roomDraft',
  'roomApply',
  'sectionName',
  'sectionColour',
  'sectionAdd',
  'sectionApply',
  'openStart',
  'startDraft',
  'startPlan',
  'openLayouts',
  'useLayout',
  'layoutsRetry',
  'apply',
  'choose',
  'startPlacing',
]);

/** Offline, the plan itself never changes: a seat, a table or an Undo a drop interrupts saves nothing (lead, PR #6271). */
const planMoved = (m: Seating, next: Seating): boolean =>
  next.items !== m.items ||
  next.tray !== m.tray ||
  next.room !== m.room ||
  next.sections !== m.sections;

/** The card's Accept and Undo reach the plan as a colleague's seat does, so they land offline only if the card let them, which it does not (sc-147449). */
function assisted(m: Seating, a: AssistAction): Seating {
  if (a.type === 'assistMarks') {
    const items = markedOn(m.items, a.marks);
    return items.every((it, at) => it === m.items[at]) ? m : { ...m, items };
  }
  const plan =
    a.type === 'assistSeat'
      ? seatedOn({ items: m.items, tray: m.tray }, a.marks)
      : unseatedOn({ items: m.items, tray: m.tray }, a.marks, a.parties);
  return { ...m, items: plan.items, tray: plan.tray };
}

/** A deep link holds its moment (Saving…, Preparing…) until the first thing the person does; Undo lasts until the next thing they do. */
export function reduce(m: Seating, a: Action): Seating {
  if (a.type === 'assistMarks' || a.type === 'assistSeat' || a.type === 'assistUnseat')
    return assisted(m, a);
  if (m.offline && WRITES.has(a.type)) return m;
  const next = stillListed(m, act(TIMERS.has(a.type) ? m : { ...m, held: false }, a));
  if (m.offline && planMoved(m, next)) return m;
  if (LOOKS.has(a.type) || a.type === 'undo' || next.undo !== m.undo || m.undo == null) return next;
  return { ...next, undo: null, bar: next.bar?.undo === true ? null : next.bar };
}

/** The tab's empty line, as the place a screen reader goes when the last row leaves it. */
export const LIST_EMPTY = 'empty';

/** An open row that leaves the List (another tab, deleted, or no longer matching its tab) closes, and none opens in its place (sc-138425). */
function stillListed(was: Seating, m: Seating): Seating {
  const shown = listed(m.items, m.listTab);
  if (m.listOpen == null || shown.some((it) => it.id === m.listOpen)) return m;
  const closed = { ...m, listOpen: null, chair: m.view === 'List' ? null : m.chair };
  if (m.view !== 'List' || m.listTab !== was.listTab) return closed;
  const to = focusAfter(listed(was.items, was.listTab), shown, m.listOpen);
  return { ...closed, listFocus: { to, n: (m.listFocus?.n ?? 0) + 1 } };
}

/** The next row on the tab, or the one before when the row was last, or the tab's empty line (WCAG 2.2 §2.4.3). */
function focusAfter(before: readonly Item[], shown: readonly Item[], gone: string): string {
  const still = new Set(shown.map((it) => it.id));
  const at = before.findIndex((it) => it.id === gone);
  const after = before.slice(at + 1).find((it) => still.has(it.id));
  const earlier = before
    .slice(0, Math.max(at, 0))
    .reverse()
    .find((it) => still.has(it.id));
  return after?.id ?? earlier?.id ?? LIST_EMPTY;
}

/** Closing Move to… from an open List row leaves the chair chosen (pm, 8 Dec, #138456). */
function closesListMove(m: Seating, next: Seating['sheet']): boolean {
  return next == null && m.sheet?.kind === 'move' && m.view === 'List' && m.listOpen === m.sheet.id;
}

function serial(m: Seating, prefix: string): [string, Seating] {
  return [`${prefix}-${m.serial}`, { ...m, serial: m.serial + 1 }];
}

/** A change that saves leaves no earlier refusal on screen: that refusal changed nothing (ux, 10 Dec 2026). */
function saving(m: Seating): Seating {
  return { ...m, save: 'saving', bar: m.bar?.kind === 'amber' ? null : m.bar };
}

function snapshot(m: Seating): Seating['undo'] {
  return { items: m.items, tray: m.tray, notYet: m.notYet };
}

function patch(m: Seating, id: string, change: (it: Item) => Item): Seating {
  return { ...m, items: m.items.map((it) => (it.id === id ? change(it) : it)) };
}

function letGo(m0: Seating): Seating {
  const m = flush(m0, null);
  return {
    ...m,
    chosen: null,
    chair: null,
    arrange: 'room',
    backToSection: null,
    fields: NO_FIELDS,
    ghost: null,
    tip: null,
    outside: [],
    wallAt: null,
  };
}

/** Choosing something else is leaving the field: what was typed applies first (pm, 7 Nov 2026). */
function flush(m: Seating, id: string | null): Seating {
  if (unsavedSectionName(m)) return sectionApply(m);
  if (m.chosen == null || m.chosen === id) return m;
  return Object.keys(m.fields.drafts).reduce(applyField, m);
}

/** A refusal first met on leaving keeps the item chosen with the refusal beside its field; leaving again drops the typing, nothing saved. */
function refusedOnLeaving(m: Seating, to: string | null): Seating | null {
  const section = refusedSectionName(m);
  if (section != null) return section;
  if (m.chosen == null || m.chosen === to || Object.keys(m.fields.drafts).length === 0) return null;
  const tried = flush(m, to);
  const fresh = Object.keys(tried.fields.errors).some((key) => m.fields.errors[key] == null);
  return fresh ? tried : null;
}

/** A resize or a turn by finger is held inside the walls, as a drag is; one that cannot fit is refused. */
function heldAtWall(m: Seating, id: string, change: (it: Item) => Item): Seating {
  const it = itemOf(m, id);
  if (it == null) return m;
  const next = change(it);
  const held = { ...next, ...heldInside(next, m.room) };
  if (!inside(held, m.room))
    return { ...m, bar: { kind: 'amber', words: say.outsideRoom(it.name) } };
  return saving(patch(m, id, () => held));
}

function choose(m0: Seating, id: string, tab: Tab = 'Arrange'): Seating {
  const m = flush(m0, id);
  return {
    ...letGo(m),
    chosen: id,
    tab,
    pop: null,
    bar: m.bar?.kind === 'tint' && m.bar.placing !== true ? null : m.bar,
  };
}

function personBack(who: string, id: string, reply: Party['reply'] = null): Party {
  return { id, lead: who, plus: 0, group: '', reply, companions: [] };
}

/** Those who leave their chairs go back where their reply lists them: Coming to the tray, the undecided to Also show's list. */
function waiting(m: Seating, back: readonly Party[]): Pick<Seating, 'tray' | 'notYet'> {
  return {
    tray: [...m.tray, ...back.filter((p) => p.reply == null)],
    notYet: [...m.notYet, ...back.filter((p) => p.reply != null)],
  };
}

function sitting(who: string | null, reply: Party['reply']): Chair {
  return reply == null ? { state: 'taken', who } : { state: 'taken', who, reply };
}

/** Seats `n` of the party in `chairs`; anyone left stays without a seat as "Guest of …". */
function placeParty(m: Seating, party: Party, id: string, chairs: number[]): Seating {
  const names = membersOf(party);
  const seatedNames = names.slice(0, chairs.length);
  const left = names.length - seatedNames.length;
  const [restId, counted] = serial(m, `${party.id}-rest`);
  const restNames = names.slice(seatedNames.length);
  const rest: Party[] =
    left > 0
      ? [
          {
            ...party,
            id: restId,
            lead: restNames[0] ?? '',
            companions: restNames.slice(1),
            plus: left - 1,
          },
        ]
      : [];
  const tray = m.tray.flatMap((p) => (p.id === party.id ? rest : [p]));
  const notYet = m.notYet.flatMap((p) => (p.id === party.id ? rest : [p]));
  return {
    ...counted,
    items: patch(m, id, (it) => ({
      ...it,
      chairs: it.chairs.map((c, i) => {
        const k = chairs.indexOf(i);
        return k < 0 ? c : sitting(seatedNames[k] ?? null, party.reply);
      }),
    })).items,
    tray,
    notYet,
    picked: null,
  };
}

function seatedBar(party: Party, table: string, count: number, apart: boolean): Bar {
  return { kind: 'white', words: say.seatedParty(party.lead, count - 1, table, apart), undo: true };
}

function vacate(m: Seating, to: Chair = { state: 'empty', who: null }): Seating {
  const seat = seatOfPick(m.picked);
  if (seat == null) return m;
  return patch(m, seat.item, (one) => ({
    ...one,
    chairs: one.chairs.map((c, i) => (i === seat.chair ? to : c)),
  }));
}

function seatAt(m: Seating, id: string, at?: number): Seating {
  const party = partyOf(m, m.picked);
  const it = itemOf(m, id);
  if (party == null || it == null || m.offline) return m;
  const size = partySize(party);
  const room = free(it);
  if (room <= 0)
    return { ...m, bar: { kind: 'amber', words: say.full(it.name) }, lit: [], pop: null };
  if (room < size)
    return m.layout === 'phone'
      ? { ...m, sheet: { kind: 'short', id }, lit: [id] }
      : { ...m, pop: { kind: 'short', id }, lit: [id] };
  let chairs = sideBySide(it, size);
  const apart = chairs == null && size > 1;
  if (at != null && it.chairs[at]?.state === 'empty') {
    const order = it.chairs.map((_, k) => (at + k) % it.chairs.length);
    chairs = order.filter((i) => it.chairs[i]?.state === 'empty').slice(0, size);
  }
  const placed = placeParty(
    vacate({ ...m, undo: snapshot(m) }),
    party,
    id,
    chairs ?? firstEmpty(it, size),
  );
  return {
    ...placed,
    lit: [id],
    pop: null,
    sheet: m.sheet?.kind === 'short' ? null : m.sheet,
    bar: seatedBar(party, it.name, size, apart),
  };
}

/** A colleague's seat lands on the plan as it is now and on the plan Undo returns to, so your own changes, Undo and pick survive it (sc-5034). */
function landed(m: Seating, theirs: Seat): Seating {
  const on = (plan: Snapshot): Snapshot => {
    if (!plan.tray.some((p) => p.id === theirs.party)) return plan;
    const done = seatAt({ ...m, ...plan, picked: theirs.party }, theirs.at);
    return { items: done.items, tray: done.tray, notYet: done.notYet };
  };
  const now = on(m);
  const pickGone = m.picked === theirs.party && now.tray !== m.tray;
  return {
    ...m,
    ...now,
    undo: m.undo == null ? null : on(m.undo),
    incoming: null,
    ...(pickGone ? { picked: null, lit: [], bar: null } : {}),
  };
}

function seatJust(m: Seating, id: string): Seating {
  const party = partyOf(m, m.picked);
  const it = itemOf(m, id);
  if (party == null || it == null) return m;
  const placed = placeParty(vacate({ ...m, undo: snapshot(m) }), party, id, firstEmpty(it, 1));
  return { ...placed, lit: [id], pop: null, sheet: null, bar: seatedBar(party, it.name, 1, false) };
}

function swapDo(m: Seating, id: string, chair: number): Seating {
  const party = partyOf(m, m.picked);
  const it = itemOf(m, id);
  const there = it?.chairs[chair];
  const who = there?.who;
  if (party == null || it == null || there == null || who == null || isPickedChair(m, id, chair))
    return m;
  const cleared = patch({ ...m, undo: snapshot(m) }, id, (one) => ({
    ...one,
    chairs: one.chairs.map((c, i) => (i === chair ? { state: 'empty', who: null } : c)),
  }));
  const [backId, counted] = serial(cleared, 'back');
  const swapped =
    seatOfPick(m.picked) == null
      ? { ...counted, ...waiting(counted, [personBack(who, backId, there.reply ?? null)]) }
      : vacate(counted, sitting(who, there.reply ?? null));
  const placed = placeParty(swapped, party, id, [chair]);
  return { ...placed, lit: [id], pop: null, ask: null, bar: seatedBar(party, it.name, 1, false) };
}

function unseatChairs(m: Seating, id: string, which: (c: Chair, i: number) => boolean): Seating {
  const it = itemOf(m, id);
  if (it == null) return m;
  const going = it.chairs.filter((c, i) => which(c, i) && c.state === 'taken');
  const back = going.map((c, k) =>
    personBack(c.who ?? W.taken, `back-${m.serial + k}`, c.reply ?? null),
  );
  return {
    ...patch({ ...m, serial: m.serial + going.length }, id, (one) => ({
      ...one,
      chairs: one.chairs.map((c, i) =>
        which(c, i) && c.state === 'taken' ? { state: 'empty', who: null } : c,
      ),
    })),
    ...waiting(m, back),
  };
}

function moveTo(m: Seating, id: string, chair: number, to: string): Seating {
  const it = itemOf(m, id);
  const dest = itemOf(m, to);
  const was = it?.chairs[chair];
  const who = was?.who;
  if (it == null || dest == null || was == null || who == null || free(dest) <= 0) return m;
  const target = firstEmpty(dest, 1)[0] ?? 0;
  const out = patch({ ...m, undo: snapshot(m) }, id, (one) => ({
    ...one,
    chairs: one.chairs.map((c, i) => (i === chair ? { state: 'empty', who: null } : c)),
  }));
  return {
    ...patch(out, to, (one) => ({
      ...one,
      chairs: one.chairs.map((c, i) => (i === target ? sitting(who, was.reply ?? null) : c)),
    })),
    sheet: null,
    chair: null,
    lit: [to],
    bar: { kind: 'white', words: say.seatedParty(who, 0, dest.name, false), undo: true },
  };
}

function unseatOne(m: Seating, id: string, chair: number): Seating {
  const who = itemOf(m, id)?.chairs[chair]?.who;
  if (who == null) return m;
  const out = unseatChairs({ ...m, undo: snapshot(m) }, id, (_, i) => i === chair);
  return {
    ...out,
    chair: null,
    sheet: m.layout === 'phone' ? null : m.sheet,
    lit: [id],
    bar: { kind: 'white', words: say.noSeatNow(who), undo: true },
  };
}

const ROUND_DEFAULT = { d: 180 };
const SHAPE_DEFAULT: Record<Kind, Partial<Item>> = {
  round: ROUND_DEFAULT,
  cocktail: { d: 60 },
  rect: { w: 180, l: 76, ends: 0 },
  head: { w: 240, l: 76, ends: 0 },
  row: {},
  single: {},
};
const SHAPE_ADJECTIVE: Record<Kind, string> = {
  round: 'round',
  rect: 'rectangular',
  head: 'head table',
  cocktail: 'cocktail',
  row: 'row',
  single: 'seat',
};

export function sizeWords(it: Item, units: Seating['units'] = 'metric'): string {
  const us = units === 'us';
  if (it.kind === 'round' || it.kind === 'cocktail') return us ? feetInches(it.d) : `${it.d} cm`;
  return us ? `${feetInches(it.w)} × ${feetInches(it.l)}` : `${it.w} × ${it.l} cm`;
}

/** A chair needs about 55 cm of edge; under that the seats are tight (sc-4000), saved all the same. */
export function tight(it: Item): boolean {
  const n = it.chairs.length;
  if (it.kind === 'round') return (Math.PI * it.d) / n < 55;
  if (it.kind !== 'rect' && it.kind !== 'head') return false;
  const side = n - it.ends;
  const longest = it.kind === 'rect' ? Math.ceil(side / 2) : side;
  return it.w / Math.max(1, longest) < 55 || (it.ends > 0 && it.l / Math.ceil(it.ends / 2) < 55);
}

function squeezeWarn(it: Item, units: Seating['units']): string | null {
  return tight(it) ? say.squeeze(it.chairs.length, sizeWords(it, units)) : null;
}

function resizeChairs(chairs: readonly Chair[], n: number): Chair[] {
  if (n >= chairs.length)
    return [
      ...chairs,
      ...Array.from({ length: n - chairs.length }, (): Chair => ({ state: 'empty', who: null })),
    ];
  const out = [...chairs];
  for (let i = out.length - 1; out.length > n && i >= 0; i -= 1)
    if (out[i]?.state === 'empty' || out[i]?.state === 'unusable') out.splice(i, 1);
  return out;
}

function refuse(m: Seating, key: string, words: string): Seating {
  return {
    ...m,
    fields: { ...m.fields, errors: { ...m.fields.errors, [key]: words }, focus: key },
  };
}

function cleared(m: Seating, key: string): Seating {
  const drafts = { ...m.fields.drafts };
  const errors = { ...m.fields.errors };
  delete drafts[key];
  delete errors[key];
  return { ...m, fields: { ...m.fields, drafts, errors, focus: null } };
}

const TABLE_SEATS = 30;
const TABLE_SIZE_CM = { min: 40, max: 1000 };
const TABLE_SIZE_FEET = { min: 16 * 2.54, max: 393 * 2.54 };

function unitWords(value: number, unit: 'centimeter' | 'meter' | 'foot' | 'inch'): string {
  return new Intl.NumberFormat('en', { style: 'unit', unit, maximumFractionDigits: 2 }).format(
    value,
  );
}

function limitWords(cm: number, us: boolean): string {
  if (!us) return cm < 100 ? unitWords(cm, 'centimeter') : unitWords(cm / 100, 'meter');
  const inches = Math.round(cm / 2.54);
  const feet = unitWords(Math.floor(inches / 12), 'foot');
  return inches % 12 === 0 ? feet : say.feetInches(feet, unitWords(inches % 12, 'inch'));
}

export function tableSizeRefusal(us: boolean): string {
  const range = us ? TABLE_SIZE_FEET : TABLE_SIZE_CM;
  return say.tableSize(limitWords(range.min, us), limitWords(range.max, us));
}

function tableSizeFits(cm: number, us: boolean): boolean {
  const range = us ? TABLE_SIZE_FEET : TABLE_SIZE_CM;
  return cm >= range.min - 1e-6 && cm <= range.max + 1e-6;
}

function length(m: Seating, text: string): number | null {
  return m.units === 'metric' ? parseMetres(text) : parseFeet(text);
}

function parseFeet(text: string): number | null {
  const ft = /^\s*(\d+(?:\.\d+)?)\s*(?:′|'|ft)\s*(?:(\d+)\s*(?:″|"|in))?\s*$/u.exec(text);
  if (ft?.[1] != null) return (Number(ft[1]) * 12 + Number(ft[2] ?? 0)) * 2.54;
  const inches = /^\s*(\d+)\s*in\s*$/u.exec(text);
  return inches?.[1] == null ? null : Number(inches[1]) * 2.54;
}

/** A table's field applies as it is entered (Enter, or leaving it): refused beside the field, and nothing saved (pm, 7 Nov 2026). */
function applyField(m: Seating, key: string): Seating {
  const it = itemOf(m, m.chosen);
  const text = m.fields.drafts[key];
  if (it == null || text == null || m.offline) return m;
  const done = (change: Partial<Item>, extra: Partial<Seating['fields']> = {}) => {
    const next = patch(cleared(m, key), it.id, (one) => ({ ...one, ...change }));
    const now = itemOf(next, it.id) ?? it;
    if (!inside(now, m.room)) return refuse(m, key, say.outsideRoom(it.name));
    return saving({
      ...next,
      fields: { ...next.fields, warn: squeezeWarn(now, m.units), ...extra },
    });
  };
  const whole = parseWhole(text);
  const size = m.units === 'us' && key !== 'Ends' ? length(m, text) : whole;
  switch (key) {
    case 'Name':
    case 'Label': {
      const name = key === 'Label' ? text.trim().toLocaleUpperCase() : text.trim();
      const rows = it.kind === 'row';
      if (name === '')
        return rows || it.kind === 'single' ? cleared(m, key) : refuse(m, key, W.tableBlank);
      const clash = m.items.some(
        (other) =>
          other.id !== it.id &&
          (rows
            ? other.kind === 'row' && sameName(other.label, name)
            : (it.kind === 'single') === (other.kind === 'single') && sameName(other.name, name)),
      );
      if (clash)
        return refuse(
          m,
          key,
          rows
            ? say.rowTaken(name)
            : it.kind === 'single'
              ? say.seatTaken(name)
              : say.tableTaken(name),
        );
      return done(rows ? { label: name, name: `Row ${name}` } : { name });
    }
    case 'Seats': {
      if (it.kind !== 'row' && (whole == null || whole < 1))
        return refuse(m, key, it.kind === 'cocktail' ? W.placesRange : W.seatsRange);
      if (whole == null || whole < 1) return cleared(m, key);
      if (it.kind === 'row') {
        const last = it.chairs.reduce((n, c, i) => (c.state === 'taken' ? i + 1 : n), 0);
        const who = it.chairs[last - 1]?.who ?? W.taken;
        if (whole < last) return refuse(m, key, say.rowBelow(who, last, last));
        return done({ chairs: resizeChairs(it.chairs.slice(0, Math.max(whole, last)), whole) });
      }
      if (whole > TABLE_SEATS)
        return refuse(m, key, it.kind === 'cocktail' ? W.placesRange : W.seatsRange);
      const seated = filled(it);
      if (whole < seated) return refuse(m, key, say.belowSeated(seated, seated));
      return done({ chairs: resizeChairs(it.chairs, whole) });
    }
    case 'Diameter':
    case 'Width':
    case 'Length':
    case 'Spacing':
    case 'Ends': {
      const us = m.units === 'us';
      if (key === 'Ends' && (size == null || size > it.chairs.length))
        return refuse(m, key, say.endsRange(it.chairs.length));
      const table = key !== 'Spacing' && key !== 'Ends';
      if (size == null)
        return refuse(m, key, us ? W.usHint : table ? tableSizeRefusal(false) : W.sizeMin);
      if (table && !tableSizeFits(size, us)) return refuse(m, key, tableSizeRefusal(us));
      if (key !== 'Ends' && size < (us ? 30.48 : 30))
        return refuse(m, key, us ? W.sizeMinFeet : W.sizeMin);
      const field = { Diameter: 'd', Width: 'w', Length: 'l', Spacing: 'spacing', Ends: 'ends' }[
        key
      ];
      return done({
        [field]: key === 'Ends' ? size : Math.round(size),
      });
    }
    case 'Across':
    case 'Down': {
      const cm = length(m, text);
      if (cm == null) return cleared(m, key);
      const moved = { ...it, [key === 'Across' ? 'x' : 'y']: Math.round(cm) };
      if (!inside(moved, m.room)) return refuse(m, key, say.outsideRoom(it.name));
      return done({ x: moved.x, y: moved.y });
    }
    default:
      return cleared(m, key);
  }
}

function chooseField(m: Seating, field: 'Section' | 'Shape' | 'Rotation', value: string): Seating {
  const it = itemOf(m, m.chosen);
  if (it == null) return { ...m, pop: null };
  const base = { ...m, pop: null };
  if (field === 'Section') {
    const sec = m.sections.find((s) => s.name === value)?.key ?? null;
    return saving(patch(base, it.id, (one) => ({ ...one, sec })));
  }
  if (field === 'Rotation') {
    const rot = parseWhole(value) ?? 0;
    if (!inside({ ...it, rot }, m.room)) return refuse(base, 'Rotation', say.outsideRoom(it.name));
    return saving(patch(base, it.id, (one) => ({ ...one, rot })));
  }
  const kind = SHAPE_KIND[value as (typeof SHAPE_CHOICES)[number]];
  if (kind == null || kind === it.kind) return base;
  const changed = {
    ...it,
    kind,
    rot: kind === 'rect' || kind === 'head' ? it.rot : 0,
    ...SHAPE_DEFAULT[kind],
  };
  if (!inside(changed, m.room)) return refuse(base, 'Shape', say.outsideRoom(it.name));
  const note = say.shapeReset(
    SHAPE_ADJECTIVE[kind],
    sizeWords(changed, m.units),
    changed.chairs.length,
  );
  return saving({
    ...patch(base, it.id, () => changed),
    fields: { ...NO_FIELDS, note, warn: squeezeWarn(changed, m.units) },
  });
}

function newItem(m: Seating, kind: Kind, at: Point): Item {
  const seats = { round: 10, rect: 6, head: 4, cocktail: 4, row: 10, single: 1 }[kind];
  const label = kind === 'row' ? nextRowLabel(m.items) : '';
  const name =
    kind === 'row'
      ? `Row ${label}`
      : kind === 'single'
        ? nextSeatName(m.items)
        : nextTableName(m.items);
  const it: Item = {
    id: `item-${m.serial}`,
    kind,
    name,
    label,
    x: at.x,
    y: at.y,
    d: 0,
    w: 0,
    l: 0,
    ends: 0,
    spacing: kind === 'row' ? 50 : 0,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: seats }, () => ({ state: 'empty', who: null })),
    ...SHAPE_DEFAULT[kind],
  };
  return { ...it, ...nearestFree(it, m.items, m.room, at) };
}

/** The placing bar names the grid only while Snap to grid is on (sc-215443). */
function placingBar(kind: Kind, snap: boolean): Seating['bar'] {
  return { kind: 'tint', words: say.placeBar(SHAPE_WORD[kind], snap), placing: true };
}

function keepsPlacing(m: Seating, kind: Kind): boolean {
  return kind !== 'row' && kind !== 'single' && m.placeAnother && m.placing != null;
}

function add(m: Seating, kind: Kind, at: Point): Seating {
  const it = newItem(m, kind, at);
  const words = kind === 'row' ? say.rowAdded(it.label, it.chairs.length) : say.added(it.name);
  const next = saving({ ...m, items: [...m.items, it], serial: m.serial + 1, pop: null });
  if (keepsPlacing(m, kind)) return next;
  return {
    ...choose({ ...next, placing: null, bar: null }, it.id),
    fields: { ...NO_FIELDS, added: words },
  };
}

function centre(m: Seating): Point {
  return { x: m.room.w / 2, y: m.room.l / 2 };
}

const FEET_RANGE = { min: 7, max: 1640 } as const;

/** The room's width or length in the plan's units, as the web reads it: metres, or feet (a bare number is feet). */
export function readRoom(
  text: string,
  which: 'width' | 'length',
  units: Seating['units'],
): { cm: number } | { refused: string } {
  const typed = text.trim();
  if (typed === '') return { refused: which === 'width' ? W.enterWidth : W.enterLength };
  if (units === 'us') {
    const cm = parseFeet(typed) ?? parseFeet(`${typed} ft`);
    const ft = cm == null ? null : cm / 30.48;
    return cm == null || ft == null || ft < FEET_RANGE.min || ft > FEET_RANGE.max + 0.99
      ? { refused: say.roomRangeFeet(FEET_RANGE.min, FEET_RANGE.max) }
      : { cm: Math.round(cm) };
  }
  const cm = parseMetres(typed);
  return cm == null || cm < 200 || cm > 50000 ? { refused: W.roomRange } : { cm };
}

function roomText(m: Seating, cm: number): string {
  return m.units === 'us' ? feetInches(cm) : `${cm / 100}`;
}

function applyRoom(m: Seating): Seating {
  const d = m.roomDraft;
  const name = d.name.trim() === '' ? m.room.name : d.name.trim();
  const w =
    d.width.trim() === roomText(m, m.room.w)
      ? { cm: m.room.w }
      : readRoom(d.width, 'width', m.units);
  const l =
    d.length.trim() === roomText(m, m.room.l)
      ? { cm: m.room.l }
      : readRoom(d.length, 'length', m.units);
  if ('refused' in w) return { ...m, roomDraft: { ...d, error: w.refused } };
  if ('refused' in l) return { ...m, roomDraft: { ...d, error: l.refused } };
  const room = { name, w: w.cm, l: l.cm };
  const out = m.items.filter((it) => !inside(it, room));
  if (out.length > 0)
    return {
      ...m,
      roomDraft: { ...d, error: say.outside(out.length, shown(m, room.w), shown(m, room.l)) },
      outside: out.map((it) => it.id),
      wallAt: room.w < m.room.w ? room.w : null,
    };
  return saving({ ...m, room, roomDraft: { ...d, error: null }, outside: [], wallAt: null });
}

/** The connection drops: whatever is open stays open, with what was typed in it, and nothing is sent (ux, 12 Dec 2026, #154413); placing stops, its bar gone under the offline one, and Add table's menu closes with its button off. */
function wentOff(m: Seating): Seating {
  return {
    ...m,
    offline: true,
    goingOff: false,
    people: [],
    placing: null,
    pop: m.pop?.kind === 'addMenu' ? null : m.pop,
    bar: { kind: 'white', words: W.changesNeedConnection, glyph: 'offline' },
  };
}

function startPlan(m: Seating): Seating {
  const s = m.start;
  const width = readRoom(s.width, 'width', m.units);
  const length = readRoom(s.length, 'length', m.units);
  const errors: Record<string, string> = {
    ...('refused' in width ? { width: width.refused } : {}),
    ...('refused' in length ? { length: length.refused } : {}),
  };
  if ('refused' in width || 'refused' in length) return { ...m, start: { ...s, errors } };
  const w = width.cm;
  const l = length.cm;
  return {
    ...m,
    load: 'ready',
    room: { name: s.name.trim() === '' ? W.room : s.name.trim(), w, l },
    items: [],
    sections: [],
    shown: m.size == null ? null : fit(m.size.w, m.size.h, { name: '', w, l }, m.size.pad),
    zoom: null,
    bar: { kind: 'tint', words: W.firstTable },
    save: 'saving',
  };
}

function sectionSubmit(m: Seating): Seating {
  const f = m.sectionForm;
  const name = f.name.trim();
  if (name === '') return { ...m, sectionForm: { ...f, error: W.enterSectionName } };
  if ([...name].length > 40) return { ...m, sectionForm: { ...f, error: W.sectionTooLong } };
  if (m.sections.some((s) => sameName(s.name, name)))
    return { ...m, sectionForm: { ...f, error: say.sectionTaken(name) } };
  const key = `sec-${m.serial}`;
  return saving({
    ...m,
    serial: m.serial + 1,
    sections: [...m.sections, { key, name, colour: f.colour }],
    arrange: 'room',
    sectionForm: { name: '', colour: f.colour, error: null },
  });
}

/** A tap on Close or on the plan can leave Name without taking its focus, so what was typed is still to apply. One already refused is let go. */
function unsavedSectionName(m: Seating): boolean {
  const saved = sectionOf(m, m.sectionKey)?.name;

  return (
    m.arrange === 'sectionEdit' &&
    editable(m) &&
    m.sectionForm.error == null &&
    saved != null &&
    m.sectionForm.name.trim() !== saved
  );
}

function refusedSectionName(m: Seating): Seating | null {
  if (!unsavedSectionName(m)) return null;
  const tried = sectionApply(m);
  return tried.sectionForm.error == null ? null : tried;
}

function sectionApply(m: Seating): Seating {
  const f = m.sectionForm;
  const name = f.name.trim();
  const key = m.sectionKey;
  if (key == null) return m;
  if (name === '') return { ...m, sectionForm: { ...f, error: W.enterSectionName } };
  if ([...name].length > 40) return { ...m, sectionForm: { ...f, error: W.sectionTooLong } };
  if (m.sections.some((s) => s.key !== key && sameName(s.name, name)))
    return { ...m, sectionForm: { ...f, error: say.sectionTaken(name) } };
  return saving({
    ...m,
    sections: m.sections.map((s) => (s.key === key ? { ...s, name, colour: f.colour } : s)),
    sectionForm: { ...f, error: null },
  });
}

function confirm(m: Seating): Seating {
  const ask = m.ask;
  if (ask == null) return m;
  if (ask.kind === 'deletePlan') {
    const going = m.items.flatMap((it) => it.chairs.filter((c) => c.state === 'taken'));
    const back = going.map((c, k) =>
      personBack(c.who ?? W.taken, `back-${m.serial + k}`, c.reply ?? null),
    );
    return {
      ...letGo({ ...m, serial: m.serial + going.length }),
      ask: null,
      load: 'noPlan',
      items: [],
      ...waiting(m, back),
      bar: null,
    };
  }
  if (ask.kind === 'deleteSection')
    return saving({
      ...m,
      ask: null,
      arrange: 'room',
      sectionKey: null,
      sections: m.sections.filter((s) => s.key !== ask.key),
      items: m.items.map((it) => (it.sec === ask.key ? { ...it, sec: null } : it)),
    });
  if (ask.kind === 'deleteItem') {
    const gone = unseatChairs(m, ask.id, () => true);
    return saving({
      ...letGo(gone),
      ask: null,
      items: gone.items.filter((it) => it.id !== ask.id),
    });
  }
  return swapDo({ ...m, ask: null }, ask.id, ask.chair);
}

function tapChair(m: Seating, id: string, chair: number): Seating {
  const it = itemOf(m, id);
  const c = it?.chairs[chair];
  if (it == null || c == null) return m;
  if (m.picked != null) {
    if (isPickedChair(m, id, chair)) return m;
    if (c.state === 'taken') return { ...m, pop: { kind: 'swap', id, chair }, lit: [id] };
    if (c.state === 'empty') return seatAt(m, id, chair);
    return m;
  }
  if (!handlesLive(m)) return opened(m, id, chair);
  return refusedSectionName(m) ?? { ...choose(m, id), chair };
}

/** With nobody picked, outside Arrange on the Floor plan, a tap opens the table's sheet and the tab stays (sc-5033, 6 Dec). */
function opened(m: Seating, id: string, chair: number | null): Seating {
  return { ...m, sheet: { kind: 'table', id }, chair, pop: null, fields: NO_FIELDS };
}

function mark(m: Seating, id: string, chair: number): Seating {
  const it = itemOf(m, id);
  const c = it?.chairs[chair];
  if (it == null || c == null) return m;
  if (c.state === 'taken' || c.state === 'held')
    return { ...m, fields: { ...m.fields, errors: { chair: say.inThisSeat(c.who ?? W.taken) } } };
  const state = c.state === 'unusable' ? 'empty' : 'unusable';
  return saving({
    ...patch(m, id, (one) => ({
      ...one,
      chairs: one.chairs.map((k, i) => (i === chair ? { state, who: null } : k)),
    })),
    fields: NO_FIELDS,
  });
}

function act(m: Seating, a: Exclude<Action, AssistAction>): Seating {
  switch (a.type) {
    case 'laid': {
      if (m.size?.w === a.w && m.size.h === a.h && m.size.pad === a.pad && m.shown != null)
        return m;
      const shown =
        m.zoom != null
          ? centreOn(m.zoom.centre, m.zoom.s, a.w, a.h, m.zoom.from)
          : fit(a.w, a.h, m.room, a.pad);
      return { ...m, size: { w: a.w, h: a.h, pad: a.pad }, shown };
    }
    case 'view':
      return { ...m, shown: a.view, zoom: null };
    case 'fit':
      return m.size == null
        ? m
        : { ...m, zoom: null, shown: fit(m.size.w, m.size.h, m.room, m.size.pad) };
    case 'zoomStep':
      return m.size == null || m.shown == null
        ? m
        : { ...m, zoom: null, shown: zoomStep(m.shown, a.up, m.size.w, m.size.h) };
    case 'setView':
      return { ...m, view: a.view, pop: null, listOpen: null };
    case 'tab':
      return (
        refusedSectionName(m) ?? {
          ...flush(m, m.chosen),
          tab: a.tab,
          backToSection: null,
          pop: null,
        }
      );
    case 'tapItem':
      if (m.picked != null) return seatAt(m, a.id);
      if (!handlesLive(m)) return opened(m, a.id, null);
      return refusedOnLeaving(m, a.id) ?? choose(m, a.id);
    case 'tapChair':
      return tapChair(m, a.id, a.chair);
    case 'tapFloor':
      if (m.placing != null)
        return (
          (keepsPlacing(m, m.placing) ? null : refusedSectionName(m)) ??
          add(m, m.placing, { x: snapped(a.at.x, m.snap), y: snapped(a.at.y, m.snap) })
        );
      return (
        refusedOnLeaving(m, null) ?? { ...letGo(m), pop: null, lit: m.picked == null ? [] : m.lit }
      );
    case 'letGo':
      return refusedOnLeaving(m, null) ?? letGo(m);
    case 'moved': {
      const it = itemOf(m, a.id);
      if (it == null) return m;
      const at = heldInside(
        { ...it, x: snapped(a.at.x, m.snap), y: snapped(a.at.y, m.snap) },
        m.room,
      );
      const put = patch(m, a.id, (one) => ({ ...one, ...at }));
      return saving(refusedSectionName(put) ?? choose(put, a.id));
    }
    case 'resized':
      return heldAtWall(m, a.id, (one) => ({
        ...one,
        d: a.d != null ? snapped(a.d, true) : one.d,
        w: a.w != null ? snapped(a.w, true) : one.w,
        l: a.l != null ? snapped(a.l, true) : one.l,
      }));
    case 'turned':
      return heldAtWall(m, a.id, (one) => ({
        ...one,
        rot: (((Math.round(a.rot / 15) * 15) % 360) + 360) % 360,
      }));
    case 'saved':
      return m.save === 'saving' ? { ...m, save: 'saved' } : m;
    case 'draft':
      return { ...m, fields: { ...m.fields, drafts: { ...m.fields.drafts, [a.key]: a.text } } };
    case 'apply':
      return applyField(m, a.key);
    case 'choose':
      return chooseField(m, a.field, a.value);
    case 'pop':
      return { ...m, pop: a.pop };
    case 'duplicate': {
      const it = itemOf(m, m.chosen);
      if (it == null) return m;
      const copy: Item = {
        ...it,
        id: `copy-${m.serial}`,
        name: isTable(it)
          ? nextTableName(m.items)
          : it.kind === 'row'
            ? `Row ${nextRowLabel(m.items)}`
            : nextSeatName(m.items),
        label: it.kind === 'row' ? nextRowLabel(m.items) : '',
        chairs: it.chairs.map((c) => (c.state === 'unusable' ? c : { state: 'empty', who: null })),
      };
      const placed = { ...copy, ...nearestFree(copy, m.items, m.room, { x: it.x, y: it.y + 400 }) };
      const next = saving({ ...m, items: [...m.items, placed], serial: m.serial + 1 });
      return {
        ...choose(next, placed.id),
        fields: { ...NO_FIELDS, added: say.copied(placed.name, it.name) },
      };
    }
    case 'ask':
      return { ...m, ask: a.ask, pop: null };
    case 'confirm':
      return confirm(m);
    case 'mark':
      return mark(m, a.id, a.chair);
    case 'startPlacing':
      return (
        refusedSectionName(m) ?? {
          ...letGo(m),
          pop: null,
          placing: a.kind,
          bar: placingBar(a.kind, m.snap),
        }
      );
    case 'placeCentre':
      if (m.placing == null) return m;
      return refusedSectionName(m) ?? add({ ...m, placeAnother: false }, m.placing, centre(m));
    case 'stopPlacing':
      return { ...m, placing: null, bar: null };
    case 'another':
      return { ...m, placeAnother: !m.placeAnother };
    case 'addRow':
      return refusedSectionName(m) ?? add({ ...m, placing: null, bar: null }, 'row', centre(m));
    case 'addSeat':
      return refusedSectionName(m) ?? add({ ...m, placing: null, bar: null }, 'single', centre(m));
    case 'arrange': {
      const refused = refusedSectionName(m);
      if (refused != null) return refused;
      const base = {
        ...letGo(m),
        tab: 'Arrange' as const,
        arrange: a.shows,
        sectionKey: a.key ?? null,
        backToSection: a.shows === 'room' && m.arrange === 'sectionEdit' ? m.sectionKey : null,
      };
      if (a.shows === 'roomSettings')
        return {
          ...base,
          roomDraft: {
            name: m.room.name,
            width: roomText(m, m.room.w),
            length: roomText(m, m.room.l),
            error: null,
          },
        };
      if (a.shows === 'sectionAdd') {
        if (m.sections.length >= 30) return { ...base, arrange: 'sectionLimit' };
        return { ...base, sectionForm: { name: '', colour: leastUsed(m.sections), error: null } };
      }
      if (a.shows === 'sectionEdit') {
        const s = sectionOf(m, a.key ?? null);
        return s == null
          ? base
          : { ...base, sectionForm: { name: s.name, colour: s.colour, error: null } };
      }
      return base;
    }
    case 'roomDraft':
      return { ...m, roomDraft: { ...m.roomDraft, [a.key]: a.text } };
    case 'roomApply':
      return applyRoom(m);
    case 'sectionName':
      return { ...m, sectionForm: { ...m.sectionForm, name: a.name, error: null } };
    case 'sectionColour': {
      const next = { ...m, sectionForm: { ...m.sectionForm, colour: a.colour } };
      return m.arrange === 'sectionEdit' ? sectionApply(next) : next;
    }
    case 'sectionAdd':
      return sectionSubmit(m);
    case 'sectionApply':
      return sectionApply(m);
    case 'snap':
      return {
        ...m,
        snap: !m.snap,
        bar: m.placing != null && m.bar?.placing === true ? placingBar(m.placing, !m.snap) : m.bar,
      };
    case 'openStart':
      return { ...m, load: 'start', start: { name: '', width: '', length: '', errors: {} } };
    case 'startDraft':
      return {
        ...m,
        start: { ...m.start, [a.key]: a.text, errors: { ...m.start.errors, [a.key]: '' } },
      };
    case 'startPlan':
      return startPlan(m);
    case 'openLayouts':
    case 'chooseLayout':
    case 'useLayout':
    case 'layoutsRetry':
    case 'closeLayouts':
      return layoutAct(m, a);
    case 'pick': {
      if (m.picked === a.id) return { ...m, picked: null, bar: null, lit: [] };
      const party = partyOf(m, a.id);
      if (party == null) return m;
      const lead = party.lead;
      return {
        ...m,
        picked: a.id,
        lit: [],
        pop: null,
        bar: { kind: 'tint', words: say.pick(lead, party.plus), cancel: true },
      };
    }
    case 'closeChoice': {
      const party = partyOf(m, m.picked);
      return party == null
        ? { ...m, pop: null, lit: [] }
        : {
            ...m,
            pop: null,
            lit: [],
            bar: { kind: 'tint', words: say.pick(party.lead, party.plus), cancel: true },
          };
    }
    case 'cancelPick':
      return {
        ...m,
        picked: null,
        bar: null,
        lit: [],
        pop: null,
        sheet: m.sheet?.kind === 'short' ? null : m.sheet,
      };
    case 'seatAt':
      return seatAt(m, a.id, a.chair);
    case 'seatJust':
      return seatJust(
        m,
        m.pop?.kind === 'short' ? m.pop.id : m.sheet?.kind === 'short' ? m.sheet.id : '',
      );
    case 'swapDo':
      return swapDo(m, a.id, a.chair);
    case 'undo':
      if (m.undoRefuses) return { ...m, bar: { kind: 'amber', words: W.undidRefused }, undo: null };
      return m.undo == null
        ? m
        : saving({
            ...m,
            items: m.undo.items,
            tray: m.undo.tray,
            notYet: m.undo.notYet,
            undo: null,
            bar: { kind: 'white', words: W.undone },
            lit: [],
          });
    case 'unseat':
      return unseatOne(m, a.id, a.chair);
    case 'moveTo':
      return moveTo(m, a.id, a.chair, a.to);
    case 'sheet':
      return {
        ...m,
        sheet: a.sheet,
        chair: a.sheet?.kind === 'move' || closesListMove(m, a.sheet) ? m.chair : null,
        fields: NO_FIELDS,
      };
    case 'sheetChair':
      return { ...m, chair: m.chair === a.chair ? null : a.chair, fields: NO_FIELDS };
    case 'listTab':
      return { ...m, listTab: a.tab, chair: null, fields: NO_FIELDS };
    case 'listOpen':
      return { ...m, listOpen: m.listOpen === a.id ? null : a.id, chair: null, fields: NO_FIELDS };
    case 'tableFilter':
      return { ...m, tableFilter: a.key };
    case 'trayOpen':
      return { ...m, trayOpen: !m.trayOpen };
    case 'search':
      return { ...m, search: a.text };
    case 'group':
      return { ...m, group: m.group === a.group ? null : a.group };
    case 'notYet': {
      const off = { ...m, showNotYet: !m.showNotYet };
      return m.picked != null && partyOf(off, m.picked) == null
        ? { ...off, picked: null, bar: null, lit: [], pop: null }
        : off;
    }
    case 'clearSearch':
      return { ...m, search: '', group: null };
    case 'paper':
      return { ...m, paper: a.paper };
    case 'printDoc':
      return m.offline ? m : { ...m, preparing: a.doc, printAs: a.as ?? 'pdf', printFailed: null };
    case 'printed':
      return m.preparing == null
        ? m
        : {
            ...m,
            preparing: null,
            sheet: null,
            bar: { kind: 'white', words: say.ready(m.preparing), glyph: 'tick' },
          };
    case 'retry':
      return { ...m, load: 'loading' };
    case 'loaded':
      return m.load === 'loading' ? { ...m, load: 'ready' } : m;
    case 'refresh':
      return { ...m, refreshing: true };
    case 'refreshed':
      return { ...m, refreshing: false };
    case 'online':
      return m.offline
        ? {
            ...m,
            offline: false,
            comingBack: false,
            refreshing: true,
            bar: m.bar?.glyph === 'offline' ? null : m.bar,
          }
        : m;
    case 'offline':
      return m.offline ? m : wentOff(m);
    case 'arrive':
      return m.incoming == null || m.offline ? m : landed(m, m.incoming);
    case 'tryAgain':
      return { ...m, save: 'saving', presence: 'chips' };
    case 'dismissBar':
      return { ...m, bar: null };
    case 'fromGuest': {
      const base = { ...m, guest: null, sheet: null, chair: null, pop: null };
      if (m.layout === 'phone')
        return act({ ...base, trayOpen: !a.seated }, { type: 'pick', id: a.pick });
      const kept = { ...base, tab: 'Seat' as const, chosen: null, listOpen: null, listFocus: null };
      return act(kept, { type: 'pick', id: a.pick });
    }
    case 'closeGuest':
      return { ...m, guest: null };
  }
}

const SHAPE_WORD: Record<Kind, string> = {
  round: 'Round table',
  rect: 'Rectangular table',
  head: 'Head table',
  cocktail: 'Cocktail table',
  row: 'Row',
  single: 'Single seat',
};

export const overlapsOf = (m: Seating, id: string | null): Item[] => {
  const it = itemOf(m, id);
  return it == null ? [] : overlapping(it, m.items);
};
