/** How it's going (sc-34107, HowItsGoing.dc.html on page 35): the floor lead's view of the current course, on the API's service summary read. */

import { type QueueState, seed as seedQueue } from './queue.ts';
import { countsQueue, countsSummary } from './sectionCounts.ts';
import {
  type RunOut,
  answer,
  askBulk,
  askOne,
  chooseFor,
  confirmBulk,
  lateArrival,
  markAvailable,
  openChoose,
  openPanel,
  options,
  runOutSample,
  SMALL_CHOPS,
  waiting,
} from './runOut.ts';

export type SectionId = 'A' | 'B' | 'C' | 'D' | 'E';
export type TrayStage = 'Dishing' | 'Checked' | 'On its way';
export type AlertKind =
  | 'allergy'
  | 'paused'
  | 'leftBehind'
  | 'heldUp'
  | 'behind'
  | 'station'
  | 'request'
  | 'nobody'
  | 'runOut';
export type AlertButton = 'Team' | 'Go to table' | 'Give to…' | 'Choose';

export interface Tray {
  table: string;
  section: SectionId;
  plates: number;
  stage: TrayStage;
  pausedBy: string | null;
}

export interface Waiter {
  name: string;
  home: SectionId;
  asWell: SectionId | null;
  tray: Tray | null;
}

export interface Section {
  id: SectionId;
  name: string;
  people: number;
  served: number;
  due: number;
  behind: boolean;
  leftEach: number;
  toServe: number;
}

export interface KitchenItem {
  item: string;
  course?: string | undefined;
  station: string | null;
  people: string;
  state: 'Ready' | 'Preparing' | null;
  readyIn: number | null;
  heldUpMin: number | null;
  waiting: number;
}

export interface Alert {
  id: string;
  kind: AlertKind;
  title: string;
  sub: string;
  flag: string;
  button: AlertButton;
  table: string;
  waiter: string;
}

export interface Course {
  name: string;
  served: number;
  due: number;
  onTray: number;
  kitchen: number;
  toServe: number;
  notHere: number;
  choice?: number;
}

export interface Earlier {
  course: string;
  served: number;
  due: number;
  minutes: number;
}

export interface GiveSheet {
  waiter: string;
  table: string;
  section: SectionId;
  pausedBy: string;
}

export interface Summary {
  course: Course;
  sections: Section[];
  waiters: Waiter[];
  kitchen: KitchenItem[];
  alerts: Alert[];
  earlier: Earlier[];
}

export interface ServiceState {
  summary: Summary;
  started: boolean;
  manage: boolean;
  online: boolean;
  teamLanded: boolean;
  give: GiveSheet | null;
  refused: string;
  say: string;
  runOut: RunOut | null;
}

export const LEAD = 'Ifeoma Nduka';
export const RIVAL = 'Tobi Adeyemi';
export const EVENT = 'Adaeze & Tunde’s wedding';
export const NOW = '20:24';
export const AS_OF = '20:22';
export const OFFLINE_LINE =
  'Pausing a tray and Give to… need a connection. Nothing is kept to send later.';

const SECTIONS: readonly Section[] = [
  {
    id: 'C',
    name: 'Section C',
    people: 0,
    served: 0,
    due: 18,
    behind: true,
    leftEach: 0,
    toServe: 18,
  },
  {
    id: 'A',
    name: 'Section A',
    people: 1,
    served: 20,
    due: 42,
    behind: false,
    leftEach: 14,
    toServe: 11,
  },
  {
    id: 'D',
    name: 'Section D',
    people: 2,
    served: 22,
    due: 40,
    behind: false,
    leftEach: 7,
    toServe: 10,
  },
  {
    id: 'B',
    name: 'Section B',
    people: 3,
    served: 30,
    due: 50,
    behind: true,
    leftEach: 6,
    toServe: 11,
  },
  {
    id: 'E',
    name: 'Section E',
    people: 1,
    served: 36,
    due: 44,
    behind: false,
    leftEach: 4,
    toServe: 0,
  },
];

const WAITERS: readonly Waiter[] = [
  {
    name: 'Kunle Ajayi',
    home: 'A',
    asWell: null,
    tray: { table: 'Table 4', section: 'A', plates: 3, stage: 'Dishing', pausedBy: null },
  },
  {
    name: 'Chidi Okafor',
    home: 'D',
    asWell: null,
    tray: { table: 'Table 16', section: 'D', plates: 3, stage: 'On its way', pausedBy: null },
  },
  {
    name: 'Bisi Lawal',
    home: 'B',
    asWell: null,
    tray: { table: 'Table 6', section: 'B', plates: 2, stage: 'Checked', pausedBy: null },
  },
  {
    name: 'Funmi Bakare',
    home: 'B',
    asWell: null,
    tray: {
      table: 'Table 9',
      section: 'B',
      plates: 3,
      stage: 'On its way',
      pausedBy: 'Funmi Bakare',
    },
  },
  { name: 'Grace Udo', home: 'D', asWell: 'B', tray: null },
  {
    name: 'Yinka Hassan',
    home: 'E',
    asWell: null,
    tray: { table: 'Table 22', section: 'E', plates: 4, stage: 'Checked', pausedBy: null },
  },
];

const KITCHEN: readonly KitchenItem[] = [
  {
    item: 'Jollof rice',
    station: 'Rice · Jollof',
    people: 'Bisi Okon',
    state: 'Ready',
    readyIn: null,
    heldUpMin: null,
    waiting: 0,
  },
  {
    item: 'Fried rice',
    station: 'Rice · Fried',
    people: 'Ada Nnaji',
    state: 'Preparing',
    readyIn: 5,
    heldUpMin: null,
    waiting: 7,
  },
  {
    item: 'Chicken',
    station: 'Grill',
    people: 'Tayo Bamidele',
    state: 'Ready',
    readyIn: null,
    heldUpMin: null,
    waiting: 0,
  },
  {
    item: 'Grilled fish',
    station: 'Grill',
    people: 'Tayo Bamidele',
    state: 'Preparing',
    readyIn: null,
    heldUpMin: 18,
    waiting: 14,
  },
  {
    item: 'Plantain',
    station: 'Fryer',
    people: '',
    state: 'Ready',
    readyIn: null,
    heldUpMin: null,
    waiting: 0,
  },
  {
    item: 'Coleslaw',
    station: null,
    people: '',
    state: null,
    readyIn: null,
    heldUpMin: null,
    waiting: 0,
  },
];

const ALERTS: readonly Alert[] = [
  alert('allergy', 'A plate sent back · Allergy concern', 'Table 3 · Adaora Eze', {
    flag: 'Peanut allergy',
    button: 'Go to table',
    table: 'Table 3',
  }),
  alert('paused', 'Funmi Bakare’s tray is paused', 'Table 9 · paused by Funmi Bakare', {
    button: 'Give to…',
    table: 'Table 9',
    waiter: 'Funmi Bakare',
  }),
  alert('leftBehind', 'Left behind · Musa Bello', 'Table 14', {
    flag: 'Halal',
    button: 'Go to table',
    table: 'Table 14',
  }),
  alert('heldUp', 'Grilled fish is Held up in the kitchen', 'Grill · Held up · 18 min', {
    button: 'Team',
  }),
  alert('behind', 'Section B is Behind', 'Table 8 has waited longest', {
    button: 'Go to table',
    table: 'Table 8',
  }),
  alert('request', 'A request open 5 min', 'Table 21 · “More water for the table, please.”', {
    button: 'Go to table',
    table: 'Table 21',
  }),
  alert('station', 'Nobody on the Fryer', 'Plantain is on orders to serve', { button: 'Team' }),
  alert('behind', 'Section C is Behind', 'Table 12 has waited longest', {
    button: 'Go to table',
    table: 'Table 12',
  }),
  alert('nobody', 'Nobody on Section C', 'Its guests are in “To serve”', { button: 'Team' }),
];

function alert(
  kind: AlertKind,
  title: string,
  sub: string,
  more: Partial<Pick<Alert, 'flag' | 'button' | 'table' | 'waiter'>> & { button: AlertButton },
): Alert {
  return {
    id: `${kind}:${more.table ?? more.waiter ?? title}`,
    kind,
    title,
    sub,
    flag: more.flag ?? '',
    button: more.button,
    table: more.table ?? '',
    waiter: more.waiter ?? '',
  };
}

export function sample(): Summary {
  return {
    course: {
      name: 'Mains',
      served: 108,
      due: 194,
      onTray: 15,
      kitchen: 21,
      toServe: 50,
      notHere: 6,
    },
    sections: SECTIONS.map((s) => ({ ...s })),
    waiters: WAITERS.map((w) => ({ ...w, tray: w.tray == null ? null : { ...w.tray } })),
    kitchen: KITCHEN.map((k) => ({ ...k })),
    alerts: ALERTS.map((a) => ({ ...a })),
    earlier: [
      { course: 'Pepper soup', served: 191, due: 191, minutes: 28 },
      { course: 'Small chops', served: 190, due: 190, minutes: 22 },
    ],
  };
}

export function fresh(): ServiceState {
  return {
    summary: sample(),
    started: true,
    manage: true,
    online: true,
    teamLanded: true,
    give: null,
    refused: '',
    say: '',
    runOut: null,
  };
}

function copy(s: ServiceState): ServiceState {
  return structuredClone(s);
}

const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The order the API returns: a section with nobody on it and guests To serve first, then left each, most first, ties by name. */
export function sectionOrder(a: Section, b: Section): number {
  const nobody = (s: Section) => (s.people === 0 && s.toServe > 0 ? 0 : 1);
  return nobody(a) - nobody(b) || b.leftEach - a.leftEach || COLLATOR.compare(a.name, b.name);
}

export function waitersOn(s: Summary, id: SectionId): Waiter[] {
  return s.waiters.filter((w) => w.home === id || w.asWell === id);
}

export function waiterOf(s: Summary, name: string): Waiter | undefined {
  return s.waiters.find((w) => w.name === name);
}

export type LineKind = 'started' | 'paused' | 'none';

export function lineKind(w: Waiter): LineKind {
  if (w.tray == null) return 'none';
  return w.tray.pausedBy == null ? 'started' : 'paused';
}

export function plates(n: number): string {
  return n === 1 ? '1 plate' : `${n} plates`;
}

export function waiterLine(w: Waiter): string {
  if (w.tray == null) return `${w.name} · No tray`;
  return `${w.name} · ${w.tray.table} · ${plates(w.tray.plates)} · ${w.tray.stage}`;
}

export function people(n: number): string {
  if (n === 0) return 'Nobody on it';
  return n === 1 ? '1 person' : `${n} people`;
}

export function heldUp(k: KitchenItem): boolean {
  return k.heldUpMin != null;
}

/** By station in the kitchen's walking order, then the menu's order, as the API sends them; No station last. */
export function kitchenRows(s: Summary): KitchenItem[] {
  return [
    ...s.kitchen.filter((k) => k.station != null),
    ...s.kitchen.filter((k) => k.station == null),
  ];
}

export function buttonOf(st: ServiceState, a: Alert): AlertButton | null {
  return a.button === 'Team' && !st.teamLanded ? null : a.button;
}

function refuse(s0: ServiceState): ServiceState {
  const s = copy(s0);
  s.refused = OFFLINE_LINE;
  s.say = OFFLINE_LINE;
  return s;
}

/** The lead's Pause the tray, on a started tray that isn't paused: the tray stays its waiter's, and the paused tray alert is raised at once. */
export function pause(s0: ServiceState, waiter: string): ServiceState {
  if (!s0.online) return refuse(s0);
  const s = copy(s0);
  const w = waiterOf(s.summary, waiter);
  if (w?.tray == null || w.tray.pausedBy != null) return s;
  w.tray.pausedBy = LEAD;
  s.summary.alerts.unshift(
    alert('paused', `${w.name}’s tray is paused`, `${w.tray.table} · paused by ${LEAD}`, {
      button: 'Give to…',
      table: w.tray.table,
      waiter: w.name,
    }),
  );
  s.refused = '';
  s.say = `${w.name}’s tray for ${w.tray.table} is paused.`;
  return s;
}

export interface Candidate {
  name: string;
  asWell: boolean;
  inHand: string;
}

/** The other waiters on the tray's section, As well included, each saying whether they have a tray in hand. */
export function candidates(s: Summary, give: GiveSheet): Candidate[] {
  return waitersOn(s, give.section)
    .filter((w) => w.name !== give.waiter)
    .map((w) => ({
      name: w.name,
      asWell: w.asWell === give.section,
      inHand: w.tray == null ? 'No tray in hand' : `Tray in hand · ${w.tray.table}`,
    }));
}

export function nobodyElse(section: string): string {
  return `Nobody else is on ${section}.`;
}

export function giveLine(s: Summary, give: GiveSheet): string {
  return `${give.waiter} · ${sectionName(s, give.section)} · paused by ${give.pausedBy}`;
}

export function sectionName(s: Summary, id: SectionId): string {
  return s.sections.find((x) => x.id === id)?.name ?? `Section ${id}`;
}

export function openGive(s0: ServiceState, alertId: string): ServiceState {
  if (!s0.online) return refuse(s0);
  const s = copy(s0);
  const a = s.summary.alerts.find((x) => x.id === alertId);
  const w = a == null ? undefined : waiterOf(s.summary, a.waiter);
  if (a == null || w?.tray?.pausedBy == null) return s;
  s.give = {
    waiter: w.name,
    table: w.tray.table,
    section: w.tray.section,
    pausedBy: w.tray.pausedBy,
  };
  s.refused = '';
  return s;
}

export function closeGive(s0: ServiceState): ServiceState {
  return { ...copy(s0), give: null };
}

/** Give to…: the tray keeps its stops, marks and stages, its pause ends and its alert leaves. A second give of the same tray is refused (409) naming who has it. */
export function giveTo(s0: ServiceState, to: string, taken: string | null = null): ServiceState {
  if (!s0.online) return refuse(s0);
  const s = copy(s0);
  const g = s.give;
  if (g == null) return s;
  if (taken != null) {
    s.refused = `${taken} has this tray now. ${RIVAL} gave it first.`;
    s.say = s.refused;
    return s;
  }
  const from = waiterOf(s.summary, g.waiter);
  const next = waiterOf(s.summary, to);
  if (from?.tray == null || next == null) return s;
  const tray = { ...from.tray, pausedBy: null };
  from.tray = null;
  if (next.tray == null) next.tray = tray;
  s.summary.alerts = s.summary.alerts.filter(
    (a) => !(a.kind === 'paused' && a.waiter === g.waiter),
  );
  s.give = null;
  s.refused = '';
  s.say = `${tray.table}’s tray is ${to}’s now.`;
  return s;
}

export const SERVICE_STATES = [
  'populated',
  'noTeam',
  'paused',
  'giveTo',
  'given',
  'giveNobody',
  'giveTaken',
  'offline',
  'notStarted',
  'firstCourse',
  'noManage',
  'runOutAlert',
  'runOutPanel',
  'runOutConfirm',
  'runOutConfirmLater',
  'runOutStands',
  'runOutWithout',
  'runOutChooseFor',
  'runOutChanged',
  'runOutNobodyWaiting',
  'runOutAvailable',
  'runOutPlan',
  'runOutNoManage',
  'runOutOffline',
  'runOutOfflineUnloaded',
  'runOutEarlier',
  'runOutAskConfirm',
  'runOutAsking',
  'runOutAskAnswered',
  'runOutAskStands',
  'runOutAskLater',
  'runOutServeWhileAsked',
  'runOutAskOffline',
  'queue',
  'queueNotStarted',
  'sectionServed',
  'nobodyDue',
] as const;

export type ServiceStateName = (typeof SERVICE_STATES)[number];

export function serviceStateOf(raw: string | null | undefined): ServiceStateName {
  return SERVICE_STATES.find((s) => s === raw) ?? 'populated';
}

export const SERVICE_STATE_WHAT: Record<ServiceStateName, string> = {
  populated: 'Mains, 12 min in: the four counts, sections by left each, the kitchen, eight alerts',
  noTeam: 'Before sc-36034 lands: no Team tab, and the three Team alerts with no button',
  paused: 'After the lead’s Pause the tray on Kunle Ajayi’s line: Paused, and the alert at once',
  giveTo: 'Give to… on Funmi Bakare’s paused tray: Bisi Lawal with a tray, Grace Udo As well',
  given: 'Given to Bisi Lawal: Funmi has No tray, the alert has left',
  giveNobody: 'Give to… on Kunle’s paused tray: nobody else is on Section A, Team one press away',
  giveTaken: 'Give to… after another lead gave the tray first: refused, naming who has it',
  offline:
    'No connection · as of 20:22: the figures as last read, Pause and Give to… refused when pressed',
  notStarted: 'Before service starts: sc-4009’s not-started state and nothing else',
  firstCourse:
    'The first course under way: no course has finished, so Earlier courses is not drawn',
  noManage: 'Without service.manage: no How it’s going, Service opens on Plan',
  runOutAlert:
    'Run out (sc-59384): Chicken has run out with Choose, Waiting for a choice first, the kitchen line',
  runOutPanel:
    'Run out: the choice panel from Choose, flagged guests first, guests already changed',
  runOutConfirm: 'Run out: Serve Beef pressed, “Serve Beef to 4 guests instead of Chicken?”',
  runOutConfirmLater:
    'Run out: only flagged guests wait, Serve Grilled fish confirms for guests still to come',
  runOutStands:
    'Run out: Serve Beef stands, a line reading “Applies to guests still to come”, not a button',
  runOutWithout: 'Run out: after Serve without Chicken, Bayo Ojo still listed for his own choice',
  runOutChooseFor:
    'Run out: Choose for Funke Adeyemi, Beef and Grilled fish not for her · Fish allergy',
  runOutChanged:
    'Run out: guests already changed, Sola Martins with Choose for, and the 409 when Dishing wins',
  runOutNobodyWaiting:
    'Run out: everyone chosen for, Waiting for a choice with no count, “Nobody is waiting for a choice now.”',
  runOutAvailable:
    'Run out: after Mark available again, Chicken Ready, alert and count gone, changes kept',
  runOutPlan: 'Run out: Plan and List, tables 9, 12, 14 and 3 read Waiting for a choice',
  runOutNoManage:
    'Run out without service.manage: no alert, no panel, Plan, a choice by link refused (403)',
  runOutOffline: 'Run out with no connection: the panel opens, Serve Beef refused, nothing kept',
  runOutOfflineUnloaded:
    'Run out with no connection before the details arrived: the alert’s count, a line, Mark available again refused',
  runOutEarlier:
    'Run out: Starter · Small chops run out at the Fryer too, its line after the Fryer’s Plantain',
  runOutAskConfirm:
    'Asked at the table (sc-59426): Ask each guest pressed, “Ask 9 guests at their tables?”',
  runOutAsking:
    'Asked at the table: 9 rows read Asking at the table, “Choices at the table: 0 of 9”',
  runOutAskAnswered:
    'Asked at the table: Tunde Bakare answered Beef, 1 of 9 chosen, he is in Already changed',
  runOutAskStands:
    'Asked at the table: Ask each guest stands, Bola Ige arrives late and is asked, no alert raised',
  runOutAskLater:
    'Asked at the table: everyone asked one by one, Ask each guest confirms for guests still to come',
  runOutServeWhileAsked:
    'Asked at the table: two guests asked, Serve Beef counts 2, and asked guests stay asked',
  runOutAskOffline: 'Asked at the table with no connection: Ask Tunde Bakare refused, nothing kept',
  queue:
    'Queue beside Sections (sc-156471): Section A’s tables, one waiting for a choice and one on the kitchen, Chicken run out',
  queueNotStarted:
    'Before service starts, with Queue under it and its own section list (sc-156471)',
  sectionServed:
    'Mains (sc-223966): Section A reads 8 of 8 and 0 left each, Section D 0 of 8, Section E has no tables and no counts',
  nobodyDue:
    'Dessert (sc-223966): nobody due in Sections A and C, so neither has a count; Section D reads 0 of 8',
};

export type OpeningView = 'going' | 'plan';

/** The lead's section queue on How it's going (sc-156471): beside Sections once service has started, under the page before. */
export function queueOf(name: ServiceStateName): QueueState | null {
  if (name === 'queue') return seedQueue('choice');
  if (name === 'queueNotStarted') return seedQueue('beforeStart');
  if (name === 'sectionServed') return countsQueue('Mains');
  if (name === 'nobodyDue') return countsQueue('Dessert');
  return null;
}

export function openingView(name: ServiceStateName): OpeningView {
  return name === 'noManage' || name === 'runOutNoManage' || name === 'runOutPlan'
    ? 'plan'
    : 'going';
}

const LEAD_ACCESS = { online: true, manage: true };

const FISH_READY_TO_SERVE: Readonly<Record<string, number>> = { A: 5, B: 5, D: 4 };

/** The run-out sample matches RunOutChoice: Grilled fish is Ready, so its guests are To serve and nothing is Held up. */
export function grilledFishReady(summary: Summary): Summary {
  const fish = summary.kitchen.find((k) => k.item === 'Grilled fish');
  if (fish == null || fish.state === 'Ready') return summary;
  const moved = fish.waiting;
  return {
    ...summary,
    course: {
      ...summary.course,
      kitchen: summary.course.kitchen - moved,
      toServe: summary.course.toServe + moved,
    },
    sections: summary.sections.map((sec) => ({
      ...sec,
      toServe: sec.toServe + (FISH_READY_TO_SERVE[sec.id] ?? 0),
    })),
    kitchen: summary.kitchen.map((k) =>
      k === fish
        ? { ...k, state: 'Ready' as const, readyIn: null, heldUpMin: null, waiting: 0 }
        : k,
    ),
    alerts: summary.alerts.filter((a) => !(a.kind === 'heldUp' && a.title.startsWith(fish.item))),
  };
}

const ASK = { kind: 'ask' } as const;

function askEach(ro: RunOut): RunOut {
  return confirmBulk(askBulk(ro, ASK, LEAD_ACCESS), LEAD_ACCESS);
}

function runOutSeed(name: ServiceStateName): RunOut | null {
  const base = runOutSample();
  const open = (ro: RunOut) => openPanel(ro, 'choose', LEAD_ACCESS);
  const settle = (ro: RunOut): RunOut => ({ ...ro, say: '' });
  const serveBeef = (ro: RunOut) =>
    confirmBulk(askBulk(ro, { kind: 'serve', item: 'Beef' }, LEAD_ACCESS), LEAD_ACCESS);
  switch (name) {
    case 'runOutAlert':
    case 'queue':
    case 'runOutPlan':
    case 'runOutNoManage':
      return base;
    case 'runOutEarlier':
      return { ...base, earlier: SMALL_CHOPS };
    case 'runOutPanel':
      return open(base);
    case 'runOutConfirm':
      return askBulk(open(base), { kind: 'serve', item: 'Beef' }, LEAD_ACCESS);
    case 'runOutConfirmLater': {
      const chosen = chooseFor(serveBeef(open(base)), 'mb', 'Grilled fish', LEAD_ACCESS);
      return settle(askBulk(chosen, { kind: 'serve', item: 'Grilled fish' }, LEAD_ACCESS));
    }
    case 'runOutStands':
      return settle(serveBeef(open(base)));
    case 'runOutWithout':
      return settle(
        confirmBulk(askBulk(open(base), { kind: 'without' }, LEAD_ACCESS), LEAD_ACCESS),
      );
    case 'runOutChooseFor':
      return openChoose(open(base), 'fa', LEAD_ACCESS);
    case 'runOutChanged':
      return { ...open(base), race: 'sm' };
    case 'runOutNobodyWaiting': {
      const beef = serveBeef(open(base));
      return settle(
        waiting(beef).reduce((ro, x) => {
          const ok = options(ro, x).find((o) => o.no == null);
          return ok == null ? ro : chooseFor(ro, x.id, ok.to, LEAD_ACCESS);
        }, beef),
      );
    }
    case 'runOutAvailable':
      return settle(markAvailable(serveBeef(open(base)), LEAD_ACCESS));
    case 'runOutOffline':
      return askBulk(open(base), { kind: 'serve', item: 'Beef' }, { online: false, manage: true });
    case 'runOutOfflineUnloaded':
      return markAvailable({ ...open(base), unloaded: true }, { online: false, manage: true });
    case 'runOutAskConfirm':
      return askBulk(open(base), ASK, LEAD_ACCESS);
    case 'runOutAsking':
      return settle(askEach(open(base)));
    case 'runOutAskAnswered':
      return settle(answer(askEach(open(base)), 'tb', 'Beef', LEAD_ACCESS));
    case 'runOutAskStands':
      return settle(lateArrival(askEach(open(base))));
    case 'runOutAskLater': {
      const one = open(base);
      const all = waiting(one).reduce((ro, x) => askOne(ro, x.id, LEAD_ACCESS), one);
      return settle(askBulk(all, ASK, LEAD_ACCESS));
    }
    case 'runOutServeWhileAsked': {
      const two = askOne(askOne(open(base), 'tb', LEAD_ACCESS), 'ya', LEAD_ACCESS);
      return settle(askBulk(two, { kind: 'serve', item: 'Beef' }, LEAD_ACCESS));
    }
    case 'runOutAskOffline':
      return askOne(open(base), 'tb', { online: false, manage: true });
    default:
      return null;
  }
}

export function seed(name: ServiceStateName): ServiceState {
  const runOut = runOutSeed(name);
  const start = fresh();
  const s = runOut == null ? start : { ...start, summary: grilledFishReady(start.summary), runOut };
  const settle = (x: ServiceState): ServiceState => ({ ...x, say: '' });
  switch (name) {
    case 'populated':
      return s;
    case 'noTeam':
      return { ...s, teamLanded: false };
    case 'paused':
      return settle(pause(s, 'Kunle Ajayi'));
    case 'giveTo':
      return openGive(s, 'paused:Table 9');
    case 'given':
      return settle(giveTo(openGive(s, 'paused:Table 9'), 'Bisi Lawal'));
    case 'giveNobody':
      return openGive(pause(s, 'Kunle Ajayi'), 'paused:Table 4');
    case 'giveTaken':
      return settle(giveTo(openGive(s, 'paused:Table 9'), 'Grace Udo', 'Bisi Lawal'));
    case 'offline':
      return { ...s, online: false };
    case 'notStarted':
    case 'queueNotStarted':
      return { ...s, started: false };
    case 'firstCourse':
      return { ...s, summary: { ...s.summary, earlier: [] } };
    case 'sectionServed':
      return { ...s, summary: countsSummary('Mains') };
    case 'nobodyDue':
      return { ...s, summary: countsSummary('Dessert') };
    case 'noManage':
    case 'runOutNoManage':
      return { ...s, manage: false };
    case 'runOutOffline':
    case 'runOutOfflineUnloaded':
    case 'runOutAskOffline':
      return { ...s, online: false };
    default:
      return s;
  }
}

export type NextStateName = 'nextPaused' | 'nextGiven' | 'nextRefused';
export const NEXT_STATES: readonly NextStateName[] = ['nextPaused', 'nextGiven', 'nextRefused'];

export const NEXT_STATE_WHAT: Record<NextStateName, readonly [string, string]> = {
  nextPaused: ['Kunle Ajayi’s Next · the lead paused the tray', 'Carry on, and who paused it'],
  nextGiven: [
    'Bisi Lawal’s Next · a tray given to Bisi',
    'After the tray in hand, ahead of owed plates',
  ],
  nextRefused: [
    'Funmi Bakare’s Next · Carry on refused',
    '409: Bisi Lawal has the tray now, then the next tray',
  ],
};

export function nextStateOf(raw: string | null | undefined): NextStateName {
  return NEXT_STATES.find((s) => s === raw) ?? 'nextPaused';
}

export interface NextRow {
  kind: 'inHand' | 'given' | 'owed' | 'offered';
  table: string;
  plates: number;
  line: string;
}

export interface NextState {
  name: NextStateName;
  waiter: string;
  paused: boolean;
  pausedLine: string;
  rows: NextRow[];
  refused: string;
  say: string;
}

export function nextSeed(name: NextStateName): NextState {
  switch (name) {
    case 'nextPaused':
      return {
        name,
        waiter: 'Kunle Ajayi',
        paused: true,
        pausedLine: `Paused since 13:11 · ${LEAD}`,
        rows: [{ kind: 'inHand', table: 'Table 4', plates: 3, line: 'Dishing' }],
        refused: '',
        say: '',
      };
    case 'nextGiven':
      return {
        name,
        waiter: 'Bisi Lawal',
        paused: false,
        pausedLine: '',
        rows: [
          { kind: 'inHand', table: 'Table 6', plates: 2, line: 'Checked · take it to the table' },
          {
            kind: 'given',
            table: 'Table 9',
            plates: 3,
            line: `Table 9’s tray, given to you by ${LEAD}.`,
          },
          { kind: 'owed', table: 'Table 7', plates: 1, line: 'Owed plate · Grilled fish' },
        ],
        refused: '',
        say: `Table 9’s tray, given to you by ${LEAD}.`,
      };
    case 'nextRefused':
      return {
        name,
        waiter: 'Funmi Bakare',
        paused: true,
        pausedLine: 'Paused since 13:04 · Funmi Bakare',
        rows: [{ kind: 'inHand', table: 'Table 9', plates: 3, line: 'On its way' }],
        refused: '',
        say: '',
      };
  }
}

/** Carry on: the pause ends, unless the tray was given meanwhile, when it is refused (409) naming who has it and Next goes on to the next tray. */
export function carryOn(s0: NextState): NextState {
  const s = structuredClone(s0);
  if (s.name === 'nextRefused' && s.refused === '') {
    s.paused = false;
    s.refused = 'Bisi Lawal has this tray now.';
    s.say = `${s.refused} Your next tray is Table 11.`;
    s.rows = [{ kind: 'offered', table: 'Table 11', plates: 3, line: 'Next · Start the tray' }];
    return s;
  }
  s.paused = false;
  s.pausedLine = '';
  s.say = 'Carrying on.';
  return s;
}
