import {
  BEAT_MS,
  LEAVING_HOLD_MS,
  NOBODY_ELSE,
  type OwnChoice,
  type PresenceState,
  SILENT_MS,
  beat,
  changed,
  chose,
  departed,
  listed,
  lostLine,
  quieted,
  unlisted,
  woke,
} from './planPresence.ts';
import {
  type PlanSubscriber,
  asColleagueChoice,
  asPlanBeat,
  asPlanSubscriber,
  asPlanSubscribers,
  subscribersUrl,
} from './seatingPresence.ts';
import { realtimeTopic } from './topics.ts';

export const WATCH_MS = 1_000;
export const LIST_RETRY_MS = 5_000;

export interface PresenceTimers {
  every: (ms: number, tick: () => void) => () => void;
  after: (ms: number, run: () => void) => () => void;
}

export const plainTimers: PresenceTimers = {
  every: (ms, tick) => {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
  after: (ms, run) => {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
};

/** One opening of a client's line to the hub: how to read who it lists, and how to replace the line. */
export interface PresenceLine {
  list: () => Promise<unknown>;
  reconnect: () => void;
  /** Opens the line again with a fresh token, no sooner than LIST_RETRY_MS after a {@link ListingRefused}. Without it the listing is asked for again on the same token. */
  refused?: () => void;
}

/** The hub's 401: the token it was asked with will not be accepted again. */
export class ListingRefused extends Error {}

export type SayPresence = (key: 'joinedPlan' | 'leftPlan', name: string) => string;

export interface PresenceWiring {
  eventId: string;
  me: string;
  editor: boolean;
  /** Answers the API's `since` for the choice, which a re-tell of the same choice sends back. */
  choose: (chosen: OwnChoice | null, since: string | null) => Promise<unknown>;
  sayHere: () => Promise<unknown>;
  say: SayPresence;
  timers: PresenceTimers;
  update: (change: (was: PresenceState) => PresenceState) => void;
  chosen?: OwnChoice | null;
  since?: string | null;
  now?: () => number;
}

/** The seating plan's presence for one open plan, whatever carries it (sc-4719, sc-60716): the client feeds it what its line hears and is told what to show. */
export interface PresenceController {
  /** Tells colleagues your choice once per change; a viewer's goes nowhere. */
  tell: (chosen: OwnChoice | null) => void;
  chosen: () => OwnChoice | null;
  /** When the API first heard your choice, for a controller made again to carry on with. */
  since: () => string | null;
  /** Beats and watches until the returned stop, which leaves the plan. */
  start: () => () => void;
  /** A line is being made: one that never opens is replaced with `reconnect` once silent for SILENT_MS. */
  connecting: (reconnect: () => void) => void;
  opened: (line: PresenceLine) => void;
  /** False for anything that is not presence, for the client to read itself. */
  heard: (raw: unknown) => boolean;
  /** The line dropped, or its subscription was refused: every colleague's choice is forgotten, since one cleared meanwhile is never told again, and the line, once open, hears them told afresh. */
  lost: () => void;
}

export function subscribersOn(hub: string, topic: string, token: string): Promise<unknown> {
  return fetch(subscribersUrl(hub, topic), { headers: { Authorization: `Bearer ${token}` } }).then(
    (answer) => {
      if (answer.ok) return answer.json();
      throw answer.status === 401 ? new ListingRefused('401') : new Error(String(answer.status));
    },
  );
}

function sinceIn(answer: unknown): string | null {
  if (typeof answer !== 'object' || answer === null || !('since' in answer)) return null;

  return typeof answer.since === 'string' ? answer.since : null;
}

export function presenceController(wiring: PresenceWiring): PresenceController {
  const { me, editor, say, timers } = wiring;
  const now = wiring.now ?? Date.now;
  const topic = realtimeTopic('EventSeating', wiring.eventId);
  let mine: OwnChoice | null = wiring.chosen ?? null;
  let since: string | null = mine == null ? null : (wiring.since ?? null);
  let told = 'null';
  let running = false;
  let line: PresenceLine | null = null;
  let reconnect: (() => void) | null = null;
  let opening = 0;
  let heardAt = now();
  let watchedAt = now();
  let stopListing = (): void => {};
  let state: PresenceState = NOBODY_ELSE;
  /** Arrivals and departures heard while a listing is out, or null with none out. */
  let meanwhile: PlanSubscriber[] | null = null;
  let listedAt = Number.NEGATIVE_INFINITY;
  const update = (change: (was: PresenceState) => PresenceState): void => {
    state = change(state);
    const shown = state;
    wiring.update(() => shown);
  };
  let stops: (() => void)[] = [];

  const send = (chosen: OwnChoice | null, again: boolean): void => {
    const key = JSON.stringify(chosen);
    if (key !== JSON.stringify(mine)) since = null;
    mine = chosen;
    if (!editor || (!again && key === told)) return;
    told = key;
    wiring.choose(chosen, since).then(
      (answer) => {
        const got = sinceIn(answer);
        if (JSON.stringify(mine) !== key || got == null) return;
        if (since == null || Date.parse(got) < Date.parse(since)) since = got;
      },
      () => {
        told = 'unsent';
      },
    );
  };
  const tellAgain = (): void => {
    if (mine != null) send(mine, true);
  };
  const sayHere = (): void => {
    if (line != null) wiring.sayHere().catch(() => undefined);
  };
  const markLost = (): void => update(lostLine);

  const list = (retell: boolean): void => {
    stopListing();
    const on = line;
    const at = opening;
    if (on == null) return;
    const heardMeanwhile: PlanSubscriber[] = [];
    meanwhile = heardMeanwhile;
    listedAt = now();
    on.list().then(
      (body) => {
        if (!running || at !== opening) return;
        meanwhile = null;
        update((was) =>
          listed(was, asPlanSubscribers(body, topic), now(), heardMeanwhile, me, say),
        );
        if (retell) tellAgain();
      },
      (failure: unknown) => {
        if (!running || at !== opening) return;
        meanwhile = null;
        markLost();
        if (failure instanceof ListingRefused && on.refused != null) return on.refused();
        stopListing = timers.after(LIST_RETRY_MS, () => list(retell));
      },
    );
  };

  const beating = (): void => {
    sayHere();
    if (told === 'unsent') send(mine, true);
  };
  /** Held back past a beat, by sleep, a hidden tab or the background, it heard nobody meanwhile: it says it is here and gives everyone the quiet time afresh, rather than letting them go. */
  const watching = (): void => {
    const at = now();
    const heldBack = at - watchedAt > BEAT_MS;
    watchedAt = at;
    if (heldBack) {
      heardAt = at;
      sayHere();
      update((was) => woke(was, at));
      return;
    }
    if (reconnect != null && at - heardAt > SILENT_MS) reconnect();
    update((was) => quieted(was, at, me, say));
  };

  const stop = (): void => {
    if (!running) return;
    running = false;
    opening += 1;
    line = null;
    reconnect = null;
    meanwhile = null;
    stopListing();
    stops.forEach((each) => each());
    stops = [];
    told = 'null';
    update(() => NOBODY_ELSE);
  };

  return {
    tell: (chosen) => send(chosen, false),
    chosen: () => mine,
    since: () => since,
    start: () => {
      if (!running) {
        running = true;
        heardAt = now();
        watchedAt = heardAt;
        stops = [timers.every(BEAT_MS, beating), timers.every(WATCH_MS, watching)];
      }
      return stop;
    },
    connecting: (replace) => {
      if (!running) return;
      reconnect = replace;
      heardAt = now();
    },
    opened: (opened) => {
      if (!running) return;
      opening += 1;
      line = opened;
      reconnect = opened.reconnect;
      heardAt = now();
      sayHere();
      list(true);
    },
    lost: () => {
      if (!running) return;
      opening += 1;
      line = null;
      reconnect = null;
      meanwhile = null;
      stopListing();
      update((was) => ({ ...lostLine(was), chosen: [] }));
    },
    heard: (raw) => {
      heardAt = now();
      const tab = asPlanSubscriber(raw, topic);
      if (!running) return tab != null || asPlanBeat(raw) != null || asColleagueChoice(raw) != null;
      if (tab != null) {
        meanwhile?.push(tab);
        update((was) => changed(was, tab, me, say, now()));
        if (!tab.active) {
          const hold = timers.after(LEAVING_HOLD_MS, () => {
            stops = stops.filter((each) => each !== hold);
            update((was) => departed(was, tab.subscriber, me, say));
          });
          stops.push(hold);
        }
        if (tab.active && tab.userId !== me) tellAgain();
        return true;
      }
      const here = asPlanBeat(raw);
      if (here != null) {
        if (here !== me) update((was) => beat(was, here, now(), say));
        if (meanwhile == null && now() - listedAt >= BEAT_MS && unlisted(state, here, me))
          list(false);
        return true;
      }
      const choice = asColleagueChoice(raw);
      if (choice == null) return false;
      if (choice.userId !== me) update((was) => chose(was, choice));
      return true;
    },
  };
}
