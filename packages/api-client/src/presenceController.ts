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
  quieted,
  woke,
} from './planPresence.ts';
import {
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
}

export type SayPresence = (key: 'joinedPlan' | 'leftPlan', name: string) => string;

export interface PresenceWiring {
  eventId: string;
  me: string;
  editor: boolean;
  choose: (chosen: OwnChoice | null) => Promise<unknown>;
  sayHere: () => Promise<unknown>;
  say: SayPresence;
  timers: PresenceTimers;
  update: (change: (was: PresenceState) => PresenceState) => void;
  /** The choice the controller this one replaces held, told again once the line opens. */
  chosen?: OwnChoice | null;
  now?: () => number;
}

/** The seating plan's presence for one open plan, whatever carries it (sc-4719, sc-60716): the client feeds it what its line hears and is told what to show. */
export interface PresenceController {
  /** Tells colleagues your choice once per change; a viewer's goes nowhere. */
  tell: (chosen: OwnChoice | null) => void;
  chosen: () => OwnChoice | null;
  /** Beats and watches until the returned stop, which leaves the plan. */
  start: () => () => void;
  /** A line is being made: one that never opens is replaced with `reconnect` once silent for SILENT_MS. */
  connecting: (reconnect: () => void) => void;
  opened: (line: PresenceLine) => void;
  /** False for anything that is not presence, for the client to read itself. */
  heard: (raw: unknown) => boolean;
  /** The line dropped, or its subscription or list was refused. */
  lost: () => void;
}

export function subscribersOn(hub: string, topic: string, token: string): Promise<unknown> {
  return fetch(subscribersUrl(hub, topic), { headers: { Authorization: `Bearer ${token}` } }).then(
    (answer) => (answer.ok ? answer.json() : Promise.reject(new Error(String(answer.status)))),
  );
}

export function presenceController(wiring: PresenceWiring): PresenceController {
  const { me, editor, say, timers, update } = wiring;
  const now = wiring.now ?? Date.now;
  const topic = realtimeTopic('EventSeating', wiring.eventId);
  let mine: OwnChoice | null = wiring.chosen ?? null;
  let told = 'null';
  let running = false;
  let line: PresenceLine | null = null;
  let reconnect: (() => void) | null = null;
  let opening = 0;
  let heardAt = now();
  let watchedAt = now();
  let stopListing = (): void => {};
  let stops: (() => void)[] = [];

  const send = (chosen: OwnChoice | null, again: boolean): void => {
    mine = chosen;
    const key = JSON.stringify(chosen);
    if (!editor || (!again && key === told)) return;
    told = key;
    wiring.choose(chosen).catch(() => {
      told = 'unsent';
    });
  };
  const tellAgain = (): void => {
    if (mine != null) send(mine, true);
  };
  const sayHere = (): void => {
    if (line != null) wiring.sayHere().catch(() => undefined);
  };
  const markLost = (): void =>
    update((was) => (was.connection === 'lost' ? was : { ...was, connection: 'lost' }));

  const list = (): void => {
    stopListing();
    const on = line;
    const at = opening;
    if (on == null) return;
    on.list().then(
      (body) => {
        if (!running || at !== opening) return;
        update((was) => listed(was, asPlanSubscribers(body, topic), now()));
        tellAgain();
      },
      () => {
        if (!running || at !== opening) return;
        markLost();
        stopListing = timers.after(LIST_RETRY_MS, list);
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
    stopListing();
    stops.forEach((each) => each());
    stops = [];
    told = 'null';
    update(() => NOBODY_ELSE);
  };

  return {
    tell: (chosen) => send(chosen, false),
    chosen: () => mine,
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
      list();
    },
    lost: () => {
      if (!running) return;
      opening += 1;
      line = null;
      reconnect = null;
      stopListing();
      markLost();
    },
    heard: (raw) => {
      heardAt = now();
      const tab = asPlanSubscriber(raw, topic);
      if (!running) return tab != null || asPlanBeat(raw) != null || asColleagueChoice(raw) != null;
      if (tab != null) {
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
        return true;
      }
      const choice = asColleagueChoice(raw);
      if (choice == null) return false;
      if (choice.userId !== me) update((was) => chose(was, choice));
      return true;
    },
  };
}
