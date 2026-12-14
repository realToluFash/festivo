import { copyLocale, initials, listFormat } from '@soirely/domain';

import { type ColleagueChoice, type PlanSubscriber } from './seatingPresence.ts';

const TONES = 6;
/** A renewed connection is a new subscriber, often published after the old one leaves; a departure waits this long for it. */
export const LEAVING_HOLD_MS = 1_000;
/** How often an open page says it is still here; its own stream hears that too, so a quiet stream is a dead one. */
export const BEAT_MS = 5_000;
/** A page that has heard nothing for this long takes its own connection for dead (sc-4719, #62200). */
export const SILENT_MS = 12_000;
/** A colleague unheard for this long is let go of, so a connection that died without a word goes within 30 seconds. */
export const QUIET_MS = 15_000;

export interface Colleague {
  userId: string;
  name: string;
  initials: string;
  tone: number;
  editor: boolean;
}

export interface ColleagueRing extends Colleague {
  chair: number | null;
}

export interface PresenceState {
  tabs: Record<string, PlanSubscriber>;
  /** Everyone seen, in the order they arrived, for their colour. */
  arrived: string[];
  chosen: ColleagueChoice[];
  /** Tabs closed but still counted, until {@link departed} lets them go. */
  leaving: string[];
  /** Lost only once a connection has failed, so a page still opening says nothing. */
  connection: 'opening' | 'open' | 'lost';
  /** Whether a listing has answered since the page started: until one has, the page never knew who was here, so a return from a lost connection reads nobody (sc-168701). */
  answered: boolean;
  spoken: string;
  /** When each person last said they were here, or arrived. */
  heard: Record<string, number>;
  /** People the hub still lists but who have not been heard for {@link QUIET_MS}. */
  quiet: string[];
  /** People shown when the connection was lost whom the first listing after it left out: their return, until {@link quieted} reads them as gone, is no arrival, and their absence is no departure before `until` (sc-157931, sc-168701). */
  returning: Record<string, { until: number; name: string }>;
  /** Who was shown, or held in {@link returning}, when the connection was lost, by name: the first listing after it reads arrivals against them, and nothing heard before it is read (sc-168701). */
  shown: Record<string, string>;
}

export const NOBODY_ELSE: PresenceState = {
  tabs: {},
  arrived: [],
  chosen: [],
  leaving: [],
  connection: 'opening',
  answered: false,
  spoken: '',
  heard: {},
  quiet: [],
  returning: {},
  shown: {},
};

/** The connection lost: who was shown then is kept, for the listing that brings it back to read against. */
export function lostLine(state: PresenceState): PresenceState {
  if (state.connection === 'lost') return state;
  const shown: Record<string, string> = {};
  for (const tab of Object.values(state.tabs))
    if (present(state.tabs, state.quiet, tab.userId)) shown[tab.userId] = tab.name;
  for (const [userId, held] of Object.entries(state.returning)) shown[userId] = held.name;

  return { ...state, connection: 'lost', shown };
}

/** Whatever is heard between a lost connection and the listing that ends it is read by that listing, in one read-out, against {@link PresenceState.shown}. */
function hushed(was: PresenceState, next: PresenceState): PresenceState {
  return was.connection === 'lost' && was.answered ? { ...next, spoken: was.spoken } : next;
}

function arrive(state: PresenceState, userId: string): string[] {
  return state.arrived.includes(userId) ? state.arrived : [...state.arrived, userId];
}

function hereNow(tabs: Record<string, PlanSubscriber>, userId: string): PlanSubscriber | null {
  return Object.values(tabs).find((tab) => tab.userId === userId) ?? null;
}

function present(tabs: Record<string, PlanSubscriber>, quiet: string[], userId: string): boolean {
  return hereNow(tabs, userId) != null && !quiet.includes(userId);
}

/** Everyone the hub lists. The hub answered before anything heard `meanwhile`, so those arrivals and departures stand over its answer (sc-157931). Back from a lost connection, a close heard while it was lost is read with the others the listing leaves out, or alone when it leaves out nobody else, one by someone never shown is not read, a new tab of someone quiet is a fresh opening, `say` words who arrived while it was lost, and who left is worded by {@link quieted} (sc-168701). */
export function listed(
  state: PresenceState,
  list: PlanSubscriber[],
  now: number,
  meanwhile: readonly PlanSubscriber[] = [],
  me = '',
  say?: (key: 'joinedPlan' | 'leftPlan', name: string) => string,
): PresenceState {
  const tabs: Record<string, PlanSubscriber> = Object.fromEntries(
    list.map((tab) => [tab.subscriber, tab]),
  );
  const back = state.connection === 'lost' && state.answered;
  const away = (userId: string) =>
    userId !== me &&
    !list.some((tab) => tab.userId === userId) &&
    !meanwhile.some((tab) => tab.active && tab.userId === userId);
  const carried = state.leaving.filter((held) => {
    const tab = state.tabs[held];
    if (tab == null || !back) return tab != null;

    return (
      state.shown[tab.userId] != null &&
      !Object.keys(state.shown).some((userId) => userId !== tab.userId && away(userId))
    );
  });
  for (const held of carried) tabs[held] = state.tabs[held]!;
  for (const tab of meanwhile) {
    if (tab.active) tabs[tab.subscriber] = tab;
    else if (!carried.includes(tab.subscriber)) delete tabs[tab.subscriber];
  }
  const leaving = state.leaving.filter((held) => tabs[held] != null);
  const all = Object.values(tabs);
  const arrived = all.reduce(
    (order, tab) => arrive({ ...state, arrived: order }, tab.userId),
    state.arrived,
  );
  const quiet = state.quiet.filter(
    (userId) =>
      hereNow(tabs, userId) != null &&
      !(back && all.some((tab) => tab.userId === userId && state.tabs[tab.subscriber] == null)),
  );
  const heard = { ...state.heard };
  for (const tab of list) if (!quiet.includes(tab.userId)) heard[tab.userId] = now;
  const returning: PresenceState['returning'] = {};
  for (const [userId, held] of Object.entries(state.returning))
    if (hereNow(tabs, userId) == null) returning[userId] = held;
  let { spoken } = state;
  if (back) {
    for (const [userId, name] of Object.entries(state.shown))
      if (userId !== me && hereNow(tabs, userId) == null)
        returning[userId] = { until: now + QUIET_MS, name };
    const came = [...new Set(all.map((tab) => tab.userId))].filter(
      (userId) => userId !== me && state.shown[userId] == null && present(tabs, quiet, userId),
    );
    if (say != null && came.length > 0)
      spoken = came.map((userId) => say('joinedPlan', hereNow(tabs, userId)!.name)).join(' ');
  }

  return {
    ...state,
    tabs,
    arrived,
    quiet,
    heard,
    leaving,
    returning,
    spoken,
    connection: 'open',
    answered: true,
  };
}

/** Whether someone saying they are here is missing from the page, so the hub should be asked again who is. */
export function unlisted(state: PresenceState, userId: string, me: string): boolean {
  return userId !== me && state.connection === 'open' && hereNow(state.tabs, userId) == null;
}

/** One tab arriving or leaving; `say` words the arrival or departure of a person, not of their second tab, nor of a tab they renewed. */
export function changed(
  state: PresenceState,
  tab: PlanSubscriber,
  me: string,
  say: (key: 'joinedPlan' | 'leftPlan', name: string) => string,
  now: number,
): PresenceState {
  if (!tab.active && state.leaving.includes(tab.subscriber)) return state;
  if (!tab.active && tab.userId !== me && state.tabs[tab.subscriber] != null) {
    const others = Object.values(state.tabs).filter(
      (one) =>
        one.userId === tab.userId &&
        one.subscriber !== tab.subscriber &&
        !state.leaving.includes(one.subscriber),
    );
    if (others.length === 0) return { ...state, leaving: [...state.leaving, tab.subscriber] };
  }

  const tabs = { ...state.tabs };
  let { leaving, quiet, heard, chosen } = state;
  if (tab.active) {
    if (hereNow(tabs, tab.userId) == null)
      chosen = chosen.filter((one) => one.userId !== tab.userId);
    for (const held of leaving) if (tabs[held]?.userId === tab.userId) delete tabs[held];
    leaving = leaving.filter((held) => tabs[held] != null);
    quiet = quiet.filter((userId) => userId !== tab.userId);
    heard = { ...heard, [tab.userId]: now };
  }
  const next = hushed(
    state,
    without({ ...state, tabs, leaving, quiet, heard, chosen }, tab, me, say, state),
  );
  if (!tab.active || state.returning[tab.userId] == null) return next;
  const { [tab.userId]: _, ...returning } = state.returning;

  return { ...next, returning, spoken: state.spoken };
}

/** Someone saying they still have the plan open: one who had gone quiet is back. */
export function beat(
  state: PresenceState,
  userId: string,
  now: number,
  say: (key: 'joinedPlan' | 'leftPlan', name: string) => string,
): PresenceState {
  const heard = { ...state.heard, [userId]: now };
  const tab = hereNow(state.tabs, userId);
  if (tab == null || !state.quiet.includes(userId)) return { ...state, heard };

  return hushed(state, {
    ...state,
    heard,
    quiet: state.quiet.filter((one) => one !== userId),
    spoken: say('joinedPlan', tab.name),
  });
}

/** Lets go of everyone unheard for {@link QUIET_MS}, whose connection died without a word, and says who a listing after a lost connection left out and who stayed away for {@link QUIET_MS} after it (sc-168701), each by name; nobody while your own is not open, since then you cannot hear them. */
export function quieted(
  state: PresenceState,
  now: number,
  me: string,
  say: (key: 'joinedPlan' | 'leftPlan', name: string) => string,
): PresenceState {
  if (state.connection !== 'open') return state;
  const gone = [...new Set(Object.values(state.tabs).map((tab) => tab.userId))].filter(
    (userId) =>
      userId !== me &&
      !state.quiet.includes(userId) &&
      (state.heard[userId] ?? now) < now - QUIET_MS,
  );
  const away = Object.entries(state.returning).filter(([, held]) => held.until < now);
  if (gone.length === 0 && away.length === 0) return state;
  const returning = { ...state.returning };
  for (const [userId] of away) delete returning[userId];
  const spoken = [
    ...gone.map((userId) => hereNow(state.tabs, userId)!.name),
    ...away.map(([, held]) => held.name),
  ]
    .map((name) => say('leftPlan', name))
    .join(' ');

  return { ...state, quiet: [...state.quiet, ...gone], returning, spoken };
}

/** A page held back past a beat, by sleep or a hidden tab, heard nobody while it was held: everyone not already quiet, and everyone a listing after a lost connection left out, is given {@link QUIET_MS} afresh, as on a listing. */
export function woke(state: PresenceState, now: number): PresenceState {
  const heard = { ...state.heard };
  for (const tab of Object.values(state.tabs))
    if (!state.quiet.includes(tab.userId)) heard[tab.userId] = now;
  const returning = Object.fromEntries(
    Object.entries(state.returning).map(([userId, held]) => [
      userId,
      { ...held, until: now + QUIET_MS },
    ]),
  );

  return { ...state, heard, returning };
}

/** A closed tab nobody renewed in time: its person leaves, unless another of their tabs is still here. */
export function departed(
  state: PresenceState,
  subscriber: string,
  me: string,
  say: (key: 'joinedPlan' | 'leftPlan', name: string) => string,
): PresenceState {
  const tab = state.tabs[subscriber];
  if (tab == null || !state.leaving.includes(subscriber)) return state;
  const leaving = state.leaving.filter((held) => held !== subscriber);

  return hushed(state, without({ ...state, leaving }, { ...tab, active: false }, me, say, state));
}

function without(
  next: PresenceState,
  tab: PlanSubscriber,
  me: string,
  say: (key: 'joinedPlan' | 'leftPlan', name: string) => string,
  was: PresenceState,
): PresenceState {
  const wasHere = present(was.tabs, was.quiet, tab.userId);
  const tabs = { ...next.tabs };

  if (tab.active) tabs[tab.subscriber] = tab;
  else delete tabs[tab.subscriber];

  const listedStill = hereNow(tabs, tab.userId) != null;
  const quiet = listedStill ? next.quiet : next.quiet.filter((one) => one !== tab.userId);
  const isHere = present(tabs, quiet, tab.userId);
  const chosen = listedStill ? next.chosen : next.chosen.filter((one) => one.userId !== tab.userId);
  const spoken =
    tab.userId === me || wasHere === isHere
      ? next.spoken
      : say(isHere ? 'joinedPlan' : 'leftPlan', tab.name);

  return { ...next, tabs, quiet, chosen, spoken, arrived: arrive(next, tab.userId) };
}

function compareIds(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}

function madeAt(choice: ColleagueChoice): number {
  const at = choice.since == null ? Number.NaN : Date.parse(choice.since);

  return Number.isNaN(at) ? Number.POSITIVE_INFINITY : at;
}

/** An editor's choice, in place of any earlier one of theirs; a viewer's is never shared, and is dropped should one arrive. */
export function chose(state: PresenceState, choice: ColleagueChoice): PresenceState {
  const by = hereNow(state.tabs, choice.userId);
  if (by != null && !by.editor) return state;

  return {
    ...state,
    chosen: [...state.chosen.filter((one) => one.userId !== choice.userId), choice],
  };
}

export function colleaguesOf(state: PresenceState, me: string): Colleague[] {
  const others = state.arrived.filter((userId) => userId !== me);

  return others.flatMap((userId) => {
    const tab = hereNow(state.tabs, userId);
    if (tab == null || state.quiet.includes(userId)) return [];

    return [
      {
        userId,
        name: tab.name,
        initials: initials(tab.name),
        tone: others.indexOf(userId) % TONES,
        editor: tab.editor,
      },
    ];
  });
}

/** Each item's colleagues in the order they chose it; a tie, or several choices that never said when, by name in the viewer's language, then by account, so every watcher sees one order that a re-tell never changes (sc-154013). None while your own connection is lost: a ring you cannot hear cleared is as stale as its chip (#62213). */
export function ringsOf(
  state: PresenceState,
  me: string,
  locale: string,
): Record<string, ColleagueRing[]> {
  if (state.connection === 'lost') return {};
  const editors = new Map(
    colleaguesOf(state, me)
      .filter((colleague) => colleague.editor)
      .map((colleague) => [colleague.userId, colleague]),
  );
  const byName = new Intl.Collator(copyLocale(locale));
  const rings: Record<string, ColleagueRing[]> = {};
  const ringed = state.chosen.flatMap((choice) => {
    const colleague = editors.get(choice.userId);
    if (colleague == null || choice.chosen == null) return [];

    return [{ colleague, chosen: choice.chosen, at: madeAt(choice) }];
  });
  ringed.sort(
    (one, other) =>
      (one.at === other.at ? 0 : one.at < other.at ? -1 : 1) ||
      byName.compare(one.colleague.name, other.colleague.name) ||
      compareIds(one.colleague.userId, other.colleague.userId),
  );

  for (const { colleague, chosen } of ringed)
    (rings[chosen.id] ??= []).push({ ...colleague, chair: chosen.chair });

  return rings;
}

export interface OwnChoice {
  kind: 'table' | 'row' | 'seat';
  id: string;
  chair: number | null;
}

/** Words a client gives in its own language for who chose an item, or one of its seats. */
export type SayChosen = (
  key: 'chosenBy' | 'seatChosenBy',
  words: { name: string; by: string; seat?: number },
) => string;

function namesOf(locale: string, rings: readonly ColleagueRing[]): string {
  return listFormat(locale, { type: 'conjunction' }).format(rings.map((one) => one.name));
}

/** An item's name, then who chose it whole and who chose each of its seats, in the order they chose. */
export function chosenBy(
  say: SayChosen,
  locale: string,
  name: string,
  rings: readonly ColleagueRing[],
): string {
  const whole = rings.filter((one) => one.chair == null);
  const seats = [...new Set(rings.flatMap((one) => (one.chair == null ? [] : [one.chair])))];

  return seats.reduce(
    (said, seat) =>
      say('seatChosenBy', {
        name: said,
        seat,
        by: namesOf(locale, ringsOnChair(rings, seat)),
      }),
    whole.length === 0 ? name : say('chosenBy', { name, by: namesOf(locale, whole) }),
  );
}

/** A seat's own name and who chose that seat. */
export function chairChosenBy(
  say: SayChosen,
  locale: string,
  name: string,
  rings: readonly ColleagueRing[],
  seat: number,
): string {
  const by = ringsOnChair(rings, seat);

  return by.length === 0 ? name : say('chosenBy', { name, by: namesOf(locale, by) });
}

/** A chair on a Tables card's drawing has room for three colleagues' marks: up to three are ringed, and from the fourth the first two are ringed and a "+n" in the third pill's place counts the rest (sc-139836). */
export const CHAIR_MARKS = 3;

/** Every colleague who chose one chair, uncapped, as a List row, an open row's chair line and the Seats sheet show them; only a card's drawing caps them (sc-139836). */
export function ringsOnChair<T extends { chair: number | null }>(
  rings: readonly T[],
  seat: number,
): readonly T[] {
  return rings.filter((one) => one.chair === seat);
}

/** What a chair on a Tables card's drawing marks of the colleagues who chose it, in the order they chose it. */
export function chairMarksOf<T extends { chair: number | null }>(
  rings: readonly T[],
  seat: number,
): { rings: readonly T[]; more: number } {
  const on = ringsOnChair(rings, seat);
  const ringed = on.length > CHAIR_MARKS ? CHAIR_MARKS - 1 : on.length;

  return { rings: on.slice(0, ringed), more: on.length - ringed };
}
