import { describe, expect, it } from 'vitest';

import {
  BEAT_MS,
  LEAVING_HOLD_MS,
  NOBODY_ELSE,
  type OwnChoice,
  type PresenceState,
  QUIET_MS,
  SILENT_MS,
  colleaguesOf,
  ringsOf,
} from './planPresence.ts';
import {
  LIST_RETRY_MS,
  ListingRefused,
  type PresenceTimers,
  WATCH_MS,
  presenceController,
} from './presenceController.ts';
import { realtimeTopic } from './topics.ts';

const ME = 'u_me';
const TOPIC = realtimeTopic('EventSeating', 'e1');
const TABLE: OwnChoice = { kind: 'table', id: 't1', chair: null };

function subscription(userId: string, name: string, active = true, subscriber = `urn:${userId}`) {
  return {
    type: 'Subscription',
    topic: TOPIC,
    subscriber,
    active,
    payload: { userId, name, editor: true },
  };
}

/** A clock and timers the test moves by hand, so a held-back tick is one the clock jumped past. */
function fakeTime() {
  let clock = 0;
  let next = 0;
  const due = new Map<number, { at: number; every: number | null; run: () => void }>();
  const add = (ms: number, run: () => void, every: number | null) => {
    const id = next++;
    due.set(id, { at: clock + ms, every, run });
    return () => {
      due.delete(id);
    };
  };
  const timers: PresenceTimers = {
    every: (ms, tick) => add(ms, tick, ms),
    after: (ms, run) => add(ms, run, null),
  };
  const advance = (ms: number) => {
    const until = clock + ms;
    for (;;) {
      const [id, first] =
        [...due.entries()]
          .filter(([, one]) => one.at <= until)
          .sort((a, b) => a[1].at - b[1].at)[0] ?? [];
      if (first == null || id == null) break;
      clock = first.at;
      if (first.every == null) due.delete(id);
      else first.at += first.every;
      first.run();
    }
    clock = until;
  };
  /** The clock moves on with no timer firing, as in a sleeping laptop. */
  const sleep = (ms: number) => {
    clock += ms;
    for (const one of due.values()) one.at = Math.max(one.at, clock);
  };

  return { timers, advance, sleep, now: () => clock };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
}

function answered(send: number): string {
  return new Date(Date.UTC(2026, 11, 8, 17, 0, send)).toISOString();
}

function wired(
  options: {
    editor?: boolean;
    chooseFails?: () => boolean;
    chosen?: OwnChoice | null;
    since?: string | null;
  } = {},
) {
  const time = fakeTime();
  let state: PresenceState = NOBODY_ELSE;
  const sent: (OwnChoice | null)[] = [];
  const sinces: (string | null)[] = [];
  const said = { here: 0 };
  const controller = presenceController({
    eventId: 'e1',
    me: ME,
    editor: options.editor ?? true,
    choose: (chosen, since) => {
      sent.push(chosen);
      sinces.push(since);
      return options.chooseFails?.() === true
        ? Promise.reject(new Error('down'))
        : Promise.resolve({ since: chosen == null ? null : answered(sent.length) });
    },
    sayHere: () => {
      said.here += 1;
      return Promise.resolve();
    },
    say: (key, name) => `${key} ${name}`,
    timers: time.timers,
    update: (change) => {
      state = change(state);
    },
    chosen: options.chosen ?? null,
    since: options.since ?? null,
    now: time.now,
  });
  const line = {
    listing: [] as unknown[],
    listFails: false,
    lists: 0,
    reconnects: 0,
    /** While true, a listing waits for {@link answer}, as the hub's answer on its way. */
    holding: false,
    held: [] as (() => void)[],
  };
  const answer = async () => {
    const waiting = line.held;
    line.held = [];
    waiting.forEach((each) => each());
    await settle();
  };
  const open = async (listing: unknown[] = []) => {
    line.listing = listing;
    controller.opened({
      list: () => {
        line.lists += 1;
        if (line.holding) {
          const body = { subscriptions: line.listing };
          return new Promise((resolve) => line.held.push(() => resolve(body)));
        }
        return line.listFails
          ? Promise.reject(new Error('404'))
          : Promise.resolve({ subscriptions: line.listing });
      },
      reconnect: () => {
        line.reconnects += 1;
      },
    });
    await settle();
  };

  return {
    controller,
    time,
    sent,
    sinces,
    said,
    line,
    open,
    answer,
    state: () => state,
    people: () => colleaguesOf(state, ME).map((one) => one.name),
  };
}

describe('the plan’s presence, whatever line carries it (sc-133063)', () => {
  it('sends your choice once per change', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open();

    plan.controller.tell(TABLE);
    plan.controller.tell(TABLE);
    plan.controller.tell(null);
    plan.controller.tell(null);

    expect(plan.sent).toEqual([TABLE, null]);
  });

  it('never sends a viewer’s choice', async () => {
    const plan = wired({ editor: false });
    plan.controller.start();
    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

    plan.controller.tell(TABLE);
    plan.controller.heard(subscription('u_priya', 'Priya Shah'));
    plan.time.advance(BEAT_MS);

    expect(plan.sent).toEqual([]);
  });

  it('tells your choice again once the list is read', async () => {
    const plan = wired();
    plan.controller.start();
    plan.controller.tell(TABLE);

    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

    expect(plan.sent).toEqual([TABLE, TABLE]);
  });

  it('tells your choice again when a colleague arrives, not when you do', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open();
    plan.controller.tell(TABLE);

    plan.controller.heard(subscription(ME, 'Me', true, 'urn:me-2'));
    expect(plan.sent).toEqual([TABLE]);

    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi'));
    expect(plan.sent).toEqual([TABLE, TABLE]);
  });

  it('holds a colleague who left for LEAVING_HOLD_MS before letting them go', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
    plan.time.advance(LEAVING_HOLD_MS - 1);
    expect(plan.people()).toEqual(['Kemi Adeyemi']);

    plan.time.advance(1);
    expect(plan.people()).toEqual([]);
    expect(plan.state().spoken).toBe('leftPlan Kemi Adeyemi');
  });

  it('says it is here every beat while the line is open, and not before', async () => {
    const plan = wired();
    plan.controller.start();
    plan.time.advance(BEAT_MS);
    expect(plan.said.here).toBe(0);

    await plan.open();
    expect(plan.said.here).toBe(1);
    plan.time.advance(BEAT_MS);
    expect(plan.said.here).toBe(2);
    plan.time.advance(BEAT_MS);
    expect(plan.said.here).toBe(3);
  });

  it('sends a choice whose send failed again at the next beat', async () => {
    let fails = true;
    const plan = wired({ chooseFails: () => fails });
    plan.controller.start();
    await plan.open();
    plan.controller.tell(TABLE);
    await settle();
    fails = false;

    plan.time.advance(BEAT_MS);

    expect(plan.sent).toEqual([TABLE, TABLE]);
  });

  it('gives everyone the quiet time afresh when its timers were held back past a beat', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);
    const said = plan.said.here;

    plan.time.sleep(QUIET_MS + BEAT_MS);
    plan.time.advance(WATCH_MS);

    expect(plan.people()).toEqual(['Kemi Adeyemi']);
    expect(plan.said.here).toBeGreaterThan(said);
    expect(plan.line.reconnects).toBe(0);
  });

  it('lets go of a colleague unheard for QUIET_MS, hearing the line all the while', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

    for (let at = 0; at <= QUIET_MS; at += WATCH_MS) {
      plan.controller.heard({ here: true, userId: ME });
      plan.time.advance(WATCH_MS);
    }

    expect(plan.people()).toEqual([]);
    expect(plan.state().spoken).toBe('leftPlan Kemi Adeyemi');
  });

  it('reconnects a line it has heard nothing on for SILENT_MS', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open();

    plan.time.advance(SILENT_MS);
    expect(plan.line.reconnects).toBe(0);

    plan.time.advance(WATCH_MS);
    expect(plan.line.reconnects).toBe(1);
  });

  it('replaces a line that never opens once silent for SILENT_MS', () => {
    const plan = wired();
    plan.controller.start();
    let replaced = 0;
    plan.time.advance(SILENT_MS);
    plan.controller.connecting(() => {
      replaced += 1;
    });

    plan.time.advance(SILENT_MS);
    expect(replaced).toBe(0);

    plan.time.advance(WATCH_MS);
    expect(replaced).toBe(1);
  });

  it('tells a choice again with when the API first heard it, so colleagues keep the order people chose in (sc-60717)', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open();
    plan.controller.tell(TABLE);
    await settle();

    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi'));
    plan.controller.heard(subscription('u_priya', 'Priya Shah'));
    await settle();

    expect(plan.sent).toEqual([TABLE, TABLE, TABLE]);
    expect(plan.sinces).toEqual([null, answered(1), answered(1)]);
    expect(plan.controller.since()).toBe(answered(1));
  });

  it('tells a new choice as new, and clears when it was made with it (sc-60717)', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open();
    plan.controller.tell(TABLE);
    await settle();

    plan.controller.tell({ kind: 'row', id: 'r1', chair: null });
    plan.controller.tell(null);
    await settle();

    expect(plan.sinces).toEqual([null, null, null]);
    expect(plan.controller.since()).toBeNull();
  });

  it('carries on with when the choice of the controller it replaces was made (sc-60717)', async () => {
    const plan = wired({ chosen: TABLE, since: answered(1) });
    plan.controller.start();
    await plan.open();

    expect(plan.sinces).toEqual([answered(1)]);
  });

  it('tells the choice of the controller it replaces once its line opens', async () => {
    const was = wired({ editor: false });
    was.controller.tell(TABLE);

    const plan = wired({ chosen: was.controller.chosen() });
    plan.controller.start();
    await plan.open();

    expect(plan.sent).toEqual([TABLE]);
  });

  it('reads who arrives, who beats and who chooses, ignoring your own', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([subscription(ME, 'Me')]);

    expect(plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi'))).toBe(true);
    expect(plan.people()).toEqual(['Kemi Adeyemi']);

    expect(plan.controller.heard({ here: true, userId: 'u_kemi' })).toBe(true);
    expect(plan.state().heard['u_kemi']).toBe(plan.time.now());

    expect(plan.controller.heard({ userId: 'u_kemi', chosen: TABLE })).toBe(true);
    expect(Object.keys(ringsOf(plan.state(), ME, 'en'))).toEqual(['t1']);

    plan.time.advance(WATCH_MS);
    plan.controller.heard({ userId: ME, chosen: { ...TABLE, id: 't2' } });
    plan.controller.heard({ here: true, userId: ME });
    expect(plan.state().chosen.map((one) => one.userId)).toEqual(['u_kemi']);
    expect(plan.state().heard[ME]).toBe(0);

    expect(plan.controller.heard({ tables: [] })).toBe(false);
  });

  it('is lost once the line drops or its subscription is refused', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

    plan.controller.lost();
    expect(plan.state().connection).toBe('lost');
    expect(ringsOf(plan.state(), ME, 'en')).toEqual({});

    const said = plan.said.here;
    plan.time.advance(BEAT_MS);
    expect(plan.said.here).toBe(said);
  });

  it('forgets every choice when the line drops, so one cleared meanwhile is not ringed after reconnecting (sc-140932)', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([
      subscription('u_kemi', 'Kemi Adeyemi'),
      subscription('u_priya', 'Priya Shah'),
    ]);
    plan.controller.heard({ userId: 'u_kemi', chosen: TABLE, since: answered(1) });
    plan.controller.heard({ userId: 'u_priya', chosen: TABLE, since: answered(2) });

    plan.controller.lost();
    await plan.open([
      subscription('u_kemi', 'Kemi Adeyemi'),
      subscription('u_priya', 'Priya Shah'),
    ]);
    expect(ringsOf(plan.state(), ME, 'en')).toEqual({});

    plan.controller.heard({ userId: 'u_priya', chosen: TABLE, since: answered(2) });
    expect(ringsOf(plan.state(), ME, 'en')['t1']?.map((one) => one.name)).toEqual(['Priya Shah']);
  });

  it('is lost when the list fails, and asks again every 5 seconds while the line stays open', async () => {
    const plan = wired();
    plan.controller.start();
    plan.line.listFails = true;
    await plan.open();
    expect(plan.state().connection).toBe('lost');
    expect(plan.line.lists).toBe(1);

    plan.time.advance(LIST_RETRY_MS);
    await settle();
    expect(plan.line.lists).toBe(2);

    plan.line.listFails = false;
    plan.time.advance(LIST_RETRY_MS);
    await settle();
    expect(plan.state().connection).toBe('open');

    plan.line.listFails = true;
    await plan.open();
    plan.controller.lost();
    plan.time.advance(LIST_RETRY_MS * 2);
    await settle();
    expect(plan.line.lists).toBe(4);
  });

  it('leaves a refused listing to its line, never asking again on the same token (sc-212279)', async () => {
    const plan = wired();
    plan.controller.start();
    let lists = 0;
    let refusals = 0;
    plan.controller.opened({
      list: () => {
        lists += 1;
        return Promise.reject(new ListingRefused('401'));
      },
      reconnect: () => {},
      refused: () => {
        refusals += 1;
      },
    });
    await settle();
    expect(plan.state().connection).toBe('lost');

    plan.time.advance(LIST_RETRY_MS);
    plan.controller.heard({ userId: 'u_kemi' });
    plan.time.advance(LIST_RETRY_MS);
    await settle();
    expect([lists, refusals]).toEqual([1, 1]);

    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);
    expect(plan.state().connection).toBe('open');
    expect(plan.people()).toEqual(['Kemi Adeyemi']);
  });

  it('leaves the plan when stopped, and hears nothing after', async () => {
    const plan = wired();
    const stop = plan.controller.start();
    await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

    stop();
    plan.controller.heard(subscription('u_priya', 'Priya Shah'));

    expect(plan.state()).toEqual(NOBODY_ELSE);
  });

  describe('a colleague heard while the hub is asked who is here (sc-157931)', () => {
    const KEMI_TABLE = {
      userId: 'u_kemi',
      chosen: { kind: 'table' as const, id: 't2', chair: null },
      since: answered(1),
    };

    it('keeps one who arrived while the listing was out once it returns', async () => {
      const plan = wired();
      plan.controller.start();
      plan.line.holding = true;
      await plan.open([subscription('u_priya', 'Priya Shah')]);

      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi'));
      plan.controller.heard(KEMI_TABLE);
      await plan.answer();

      expect(plan.state().connection).toBe('open');
      expect(plan.people()).toEqual(['Kemi Adeyemi', 'Priya Shah']);
      expect(ringsOf(plan.state(), ME, 'en')['t2']?.map((one) => one.name)).toEqual([
        'Kemi Adeyemi',
      ]);
    });

    it('keeps one who left while the listing was out gone once it returns, within 2 seconds', async () => {
      const plan = wired();
      plan.controller.start();
      await plan.open([
        subscription('u_kemi', 'Kemi Adeyemi'),
        subscription('u_priya', 'Priya Shah'),
      ]);
      plan.line.holding = true;
      plan.controller.lost();
      await plan.open([
        subscription('u_kemi', 'Kemi Adeyemi'),
        subscription('u_priya', 'Priya Shah'),
      ]);

      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
      await plan.answer();
      plan.time.advance(LEAVING_HOLD_MS);
      expect(plan.people()).toEqual(['Priya Shah']);
      expect(plan.state().spoken).toBe('leftPlan Kemi Adeyemi');
    });

    it('holds one who left before the hub was asked, though its answer leaves their tab out, then says once that they left', async () => {
      const plan = wired();
      plan.controller.start();
      await plan.open([
        subscription('u_kemi', 'Kemi Adeyemi'),
        subscription('u_priya', 'Priya Shah'),
      ]);
      const spoken = plan.state().spoken;

      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
      await plan.open([subscription('u_priya', 'Priya Shah')]);
      plan.time.advance(LEAVING_HOLD_MS - 1);
      expect(plan.people()).toEqual(['Kemi Adeyemi', 'Priya Shah']);
      expect(plan.state().spoken).toBe(spoken);

      plan.time.advance(1);
      expect(plan.people()).toEqual(['Priya Shah']);
      expect(plan.state().spoken).toBe('leftPlan Kemi Adeyemi');

      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2'));
      expect(plan.state().spoken).toBe('joinedPlan Kemi Adeyemi');
    });

    it('keeps one gone once it returns though their hold ran out before it did', async () => {
      const plan = wired();
      plan.controller.start();
      plan.line.holding = true;
      await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);
      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi'));

      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
      plan.time.advance(LEAVING_HOLD_MS);
      await plan.answer();

      expect(plan.people()).toEqual([]);
    });

    it('shows again within 15 seconds, with their choice, one missing whose page keeps saying it is here, and says nothing of it', async () => {
      const plan = wired();
      plan.controller.start();
      plan.controller.heard(KEMI_TABLE);
      await plan.open([subscription('u_priya', 'Priya Shah')]);
      plan.controller.heard(KEMI_TABLE);
      expect(plan.people()).toEqual(['Priya Shah']);
      const spoken = plan.state().spoken;

      plan.line.listing = [
        subscription('u_kemi', 'Kemi Adeyemi'),
        subscription('u_priya', 'Priya Shah'),
      ];
      for (let waited = 0; waited < QUIET_MS; waited += BEAT_MS) {
        plan.time.advance(BEAT_MS);
        plan.controller.heard({ here: true, userId: 'u_kemi' });
        plan.controller.heard({ here: true, userId: 'u_priya' });
        await settle();
      }

      expect(plan.people()).toEqual(['Priya Shah', 'Kemi Adeyemi']);
      expect(ringsOf(plan.state(), ME, 'en')['t2']?.map((one) => one.name)).toEqual([
        'Kemi Adeyemi',
      ]);
      expect(plan.state().spoken).toBe(spoken);
      expect(plan.line.lists).toBe(2);
    });

    it('after a lost connection, says nothing of one shown before it whom the first listing left out and who returns within 15 seconds, and still says one not shown before has joined', async () => {
      const plan = wired();
      plan.controller.start();
      await plan.open([
        subscription('u_kemi', 'Kemi Adeyemi'),
        subscription('u_priya', 'Priya Shah'),
        subscription('u_tunde', 'Tunde Bello'),
      ]);
      const spoken = plan.state().spoken;

      plan.controller.lost();
      await plan.open([subscription('u_priya', 'Priya Shah')]);
      expect(plan.people()).toEqual(['Priya Shah']);

      plan.time.advance(QUIET_MS - 1);
      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2'));
      expect(plan.people()).toEqual(['Kemi Adeyemi', 'Priya Shah']);
      expect(plan.state().spoken).toBe(spoken);

      plan.controller.heard(subscription('u_ngozi', 'Ngozi Eze'));
      expect(plan.state().spoken).toBe('joinedPlan Ngozi Eze');
      expect(plan.people()).toEqual(['Kemi Adeyemi', 'Priya Shah', 'Ngozi Eze']);
    });

    it('says one shown again by a listing after a lost connection has left, and then joined, when they leave and come back within 15 seconds', async () => {
      const plan = wired();
      plan.controller.start();
      await plan.open([
        subscription('u_kemi', 'Kemi Adeyemi'),
        subscription('u_priya', 'Priya Shah'),
      ]);

      plan.controller.lost();
      await plan.open([subscription('u_priya', 'Priya Shah')]);
      const spoken = plan.state().spoken;

      plan.line.listing = [
        subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2'),
        subscription('u_priya', 'Priya Shah'),
      ];
      plan.time.advance(BEAT_MS);
      plan.controller.heard({ here: true, userId: 'u_kemi' });
      await settle();
      expect(plan.people()).toEqual(['Kemi Adeyemi', 'Priya Shah']);
      expect(plan.state().spoken).toBe(spoken);

      plan.time.advance(3_000);
      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false, 'urn:kemi-2'));
      plan.time.advance(LEAVING_HOLD_MS);
      expect(plan.people()).toEqual(['Priya Shah']);
      expect(plan.state().spoken).toBe('leftPlan Kemi Adeyemi');

      plan.time.advance(1_000);
      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-3'));
      expect(plan.state().spoken).toBe('joinedPlan Kemi Adeyemi');
    });

    it('says one shown before a lost connection has left once 15 seconds pass without them, and joined when they return after', async () => {
      const plan = wired();
      plan.controller.start();
      await plan.open([subscription('u_kemi', 'Kemi Adeyemi')]);

      plan.controller.lost();
      await plan.open([]);
      plan.time.advance(QUIET_MS + WATCH_MS);
      expect(plan.state().spoken).toBe('leftPlan Kemi Adeyemi');
      plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2'));

      expect(plan.state().spoken).toBe('joinedPlan Kemi Adeyemi');
    });

    it('tells your choice again after a listing your line opened with, not after one a beat asked for', async () => {
      const plan = wired();
      plan.controller.start();
      plan.controller.tell(TABLE);
      await plan.open();
      expect(plan.sent).toEqual([TABLE, TABLE]);

      for (let waited = 0; waited < 30_000; waited += BEAT_MS) {
        plan.time.advance(BEAT_MS);
        plan.controller.heard({ here: true, userId: 'u_kemi' });
        await settle();
      }

      expect(plan.line.lists).toBe(7);
      expect(plan.sent).toEqual([TABLE, TABLE]);
    });

    it('asks the hub again at most once a beat for one it cannot find', async () => {
      const plan = wired();
      plan.controller.start();
      await plan.open();

      plan.controller.heard({ here: true, userId: 'u_kemi' });
      plan.controller.heard({ here: true, userId: 'u_kemi' });
      expect(plan.line.lists).toBe(1);

      plan.time.advance(BEAT_MS);
      plan.controller.heard({ here: true, userId: 'u_kemi' });
      plan.controller.heard({ here: true, userId: 'u_kemi' });
      await settle();
      expect(plan.line.lists).toBe(2);
    });
  });
});

describe('who arrived or left while the connection was lost, read once it is back (sc-168701)', () => {
  const KEMI = subscription('u_kemi', 'Kemi Adeyemi');
  const PRIYA = subscription('u_priya', 'Priya Shah');
  const TUNDE = subscription('u_tunde', 'Tunde Bello');

  /** Moves the clock on while those named keep saying they are here, noting each read-out. */
  function waited(plan: ReturnType<typeof wired>, ms: number, here: string[]): string[] {
    const heard: string[] = [];
    for (let gone = 0; gone < ms; gone += WATCH_MS) {
      plan.time.advance(WATCH_MS);
      if (gone % BEAT_MS === 0)
        for (const userId of here) plan.controller.heard({ here: true, userId });
      const { spoken } = plan.state();
      if (spoken !== heard.at(-1)) heard.push(spoken);
    }
    return heard;
  }

  it('reads one who arrived meanwhile as soon as the listing is back', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA]);

    plan.controller.lost();
    await plan.open([PRIYA, KEMI]);

    expect(plan.state().spoken).toBe('joinedPlan Kemi Adeyemi');
    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual(['joinedPlan Kemi Adeyemi']);
  });

  it('reads one who left meanwhile once 15 seconds pass without them, within 20', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    expect(plan.state().spoken).toBe(spoken);

    expect(waited(plan, QUIET_MS, ['u_priya'])).toEqual([spoken]);
    expect(waited(plan, 20_000 - QUIET_MS, ['u_priya'])).toEqual(['leftPlan Kemi Adeyemi']);
    expect(waited(plan, 20_000, ['u_priya'])).toEqual(['leftPlan Kemi Adeyemi']);
  });

  it('reads two arrivals in one read-out, and two departures in another', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);

    plan.controller.lost();
    await plan.open([subscription('u_ngozi', 'Ngozi Eze'), TUNDE]);
    expect(plan.state().spoken).toBe('joinedPlan Ngozi Eze joinedPlan Tunde Bello');

    expect(waited(plan, 20_000, ['u_ngozi', 'u_tunde']).at(-1)).toBe(
      'leftPlan Priya Shah leftPlan Kemi Adeyemi',
    );
  });

  it('reads nothing for one the first listing left out who is shown again within 15 seconds', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    waited(plan, QUIET_MS - WATCH_MS, ['u_priya']);
    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2'));

    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual([spoken]);
    expect(plan.people()).toEqual(['Priya Shah', 'Kemi Adeyemi']);
  });

  it('reads nothing when nobody arrived or left meanwhile, nor for your own second tab or a colleague’s', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, subscription(ME, 'Ngozi Eze')]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([
      PRIYA,
      subscription('u_priya', 'Priya Shah', true, 'urn:priya-2'),
      subscription(ME, 'Ngozi Eze'),
      subscription(ME, 'Ngozi Eze', true, 'urn:me-2'),
    ]);

    expect(waited(plan, 20_000, ['u_priya'])).toEqual([spoken]);
  });

  it('reads nobody as arriving when no listing had answered before the line was lost', async () => {
    const plan = wired();
    plan.controller.start();
    plan.controller.lost();
    await plan.open([PRIYA, KEMI]);

    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual(['']);
  });

  it('reads nobody as arriving when the first listing failed and its retry answers', async () => {
    const plan = wired();
    plan.controller.start();
    plan.line.listFails = true;
    await plan.open([PRIYA, KEMI]);
    expect(plan.state().connection).toBe('lost');
    plan.line.listFails = false;
    plan.time.advance(LIST_RETRY_MS);
    await settle();
    expect(plan.state().connection).toBe('open');

    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual(['']);
    expect(plan.people()).toEqual(['Priya Shah', 'Kemi Adeyemi']);
  });

  it('reads nothing for one held from a first listing who is shown again after a second loss', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    waited(plan, 4_000, ['u_priya']);
    plan.controller.lost();
    waited(plan, 1_000, ['u_priya']);
    await plan.open([PRIYA, KEMI]);

    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual([spoken]);
  });

  it('gives one held from a first listing 15 seconds afresh from a later return, though a second loss outlasted their hold', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    waited(plan, 10_000, ['u_priya']);
    plan.controller.lost();
    waited(plan, 20_000, ['u_priya']);
    await plan.open([PRIYA]);

    expect(waited(plan, QUIET_MS, ['u_priya'])).toEqual([spoken]);
    expect(waited(plan, 20_000 - QUIET_MS, ['u_priya'])).toEqual(['leftPlan Kemi Adeyemi']);
  });

  it('reads nothing for one held from a first listing heard back while a later listing is out, though a second loss outlasted their hold', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    waited(plan, 10_000, ['u_priya']);
    plan.controller.lost();
    waited(plan, 8_000, ['u_priya']);
    plan.line.holding = true;
    await plan.open([PRIYA, KEMI]);
    plan.controller.heard(KEMI);
    expect(plan.state().spoken).toBe(spoken);
    await plan.answer();

    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual([spoken]);
    expect(plan.people()).toEqual(['Priya Shah', 'Kemi Adeyemi']);
  });

  it('reads nothing for one held from a first listing heard just after their hold ran out, before the next tick', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    waited(plan, QUIET_MS, ['u_priya']);
    plan.time.advance(200);
    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2'));
    expect(plan.state().spoken).toBe(spoken);

    expect(waited(plan, 20_000, ['u_priya', 'u_kemi'])).toEqual([spoken]);
    expect(plan.people()).toEqual(['Priya Shah', 'Kemi Adeyemi']);
  });

  it('reads one heard arriving while the listing is out with the others it brings, in one read-out', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA]);

    plan.controller.lost();
    plan.line.holding = true;
    await plan.open([PRIYA, KEMI, TUNDE]);
    plan.controller.heard(KEMI);
    expect(plan.state().spoken).toBe('');
    await plan.answer();

    expect(plan.state().spoken).toBe('joinedPlan Kemi Adeyemi joinedPlan Tunde Bello');
  });

  it('reads one who left while the listing is out with the others gone, once 15 seconds pass', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI, TUNDE]);

    plan.controller.lost();
    plan.line.holding = true;
    await plan.open([PRIYA]);
    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
    plan.time.advance(LEAVING_HOLD_MS);
    expect(plan.state().spoken).toBe('');
    await plan.answer();

    expect(waited(plan, 20_000, ['u_priya']).at(-1)).toBe(
      'leftPlan Kemi Adeyemi leftPlan Tunde Bello',
    );
  });

  it('reads nothing for yourself when the first listing leaves your own page out', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, subscription(ME, 'Ngozi Eze')]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);

    expect(waited(plan, 20_000, ['u_priya'])).toEqual([spoken]);
  });

  it('gives one held from a first listing 15 seconds afresh when the page wakes from sleep', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([PRIYA]);
    waited(plan, 2_000, ['u_priya']);
    plan.time.sleep(60_000);

    expect(waited(plan, QUIET_MS - WATCH_MS, ['u_priya'])).toEqual([spoken]);
    expect(waited(plan, 20_000, ['u_priya']).at(-1)).toBe('leftPlan Kemi Adeyemi');
  });

  it('reads nothing for one who opened and closed the plan meanwhile, nor for a colleague who closed and reopened it', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    await plan.open([subscription('u_priya', 'Priya Shah', true, 'urn:priya-2')]);

    expect(waited(plan, 20_000, ['u_priya'])).toEqual([spoken]);
    expect(plan.people()).toEqual(['Priya Shah']);
  });

  it('reads nothing for one who opened and closed the plan while the listing is out', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA]);
    const spoken = plan.state().spoken;

    plan.controller.lost();
    plan.line.holding = true;
    await plan.open([PRIYA]);
    plan.controller.heard(KEMI);
    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
    plan.time.advance(200);
    await plan.answer();

    expect(waited(plan, 20_000, ['u_priya'])).toEqual([spoken]);
  });

  it('reads one whose close is heard while the listing is out with the others gone, in one read-out', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI, TUNDE]);

    plan.controller.lost();
    plan.line.holding = true;
    await plan.open([PRIYA, KEMI]);
    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
    plan.time.advance(200);
    await plan.answer();

    expect(waited(plan, 20_000, ['u_priya']).filter((one) => one.includes('leftPlan'))).toEqual([
      'leftPlan Kemi Adeyemi leftPlan Tunde Bello',
    ]);
  });

  it('reads nothing for one whose close is heard while the listing is out and who opens the plan again soon after', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    const { spoken } = plan.state();

    plan.controller.lost();
    plan.line.holding = true;
    await plan.open([PRIYA]);
    plan.controller.heard(subscription('u_kemi', 'Kemi Adeyemi', false));
    plan.time.advance(200);
    await plan.answer();
    const before = waited(plan, 3_000, ['u_priya']);
    plan.controller.heard(KEMI);

    const heard = [...before, ...waited(plan, 20_000, ['u_priya', 'u_kemi'])];

    expect(heard.filter((one) => one !== spoken && one.includes('Kemi'))).toEqual([]);
  });

  it('reads one gone quiet before the loss who opens the plan afresh meanwhile as soon as the listing is back', async () => {
    const plan = wired();
    plan.controller.start();
    await plan.open([PRIYA, KEMI]);
    expect(waited(plan, 20_000, ['u_priya']).at(-1)).toBe('leftPlan Kemi Adeyemi');

    plan.controller.lost();
    await plan.open([PRIYA, KEMI, subscription('u_kemi', 'Kemi Adeyemi', true, 'urn:kemi-2')]);

    expect(plan.state().spoken).toBe('joinedPlan Kemi Adeyemi');
    expect(plan.people()).toEqual(['Priya Shah', 'Kemi Adeyemi']);
  });
});
