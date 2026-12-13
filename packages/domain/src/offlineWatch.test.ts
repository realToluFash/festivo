import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Connection, NO_ANSWER_MS, createConnection } from './connection.ts';
import {
  NotReached,
  PRESS_ANSWER_FOLLOWS_MS,
  type OfflineWatch,
  createOfflineWatch,
  keepsWhatLoaded,
} from './offlineWatch.ts';

type Soirely = 'answers' | 'unreachable' | 'broken' | 'silent';

const TWO_MINUTES_MS = 120_000;

/** A screen with its watched loads per reload, one unless said, a read beside them answered that many ms later if given, and a Soirely the test can switch between answering and not. */
function screen(connection = createConnection(), loadsPerReload = 1, besideAfterMs?: number) {
  vi.useFakeTimers({ now: new Date('2026-11-01T20:00:00Z') });
  const soirely: { now: Soirely } = { now: 'answers' };
  const failures: unknown[] = [];
  const pressAnswered = vi.fn();
  let watch: OfflineWatch | null = null;

  const request = (): Promise<Response> => {
    const answer: Promise<Response> =
      soirely.now === 'unreachable'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : soirely.now === 'silent'
          ? new Promise(() => {})
          : Promise.resolve(new Response('{}', { status: soirely.now === 'broken' ? 503 : 200 }));
    connection.observe(answer);

    return answer;
  };

  // Like the api-client: an access token refused, then a refresh that answers 503, throws the "unreachable" error.
  const load = async () => {
    const first = await request();
    if (first.status === 503) {
      await request();
      throw new Error('ApiUnreachableError');
    }

    return 'rows';
  };

  let loaded = false;
  const reload = vi.fn(() => {
    for (let n = 0; n < loadsPerReload; n += 1) {
      watch!.watch(load()).then(
        () => {
          loaded = true;
          watch!.setScreen({ loaded, reload, pressAnswered });
        },
        (error: unknown) => failures.push(error),
      );
    }
    if (besideAfterMs != null)
      watch!
        .beside(new Promise((resolve) => setTimeout(resolve, besideAfterMs)).then(() => request()))
        .catch(() => undefined);
  });

  watch = createOfflineWatch({ connection });
  watch.setScreen({ loaded, reload, pressAnswered });
  const stop = watch.start();

  return { watch, connection, soirely, reload, failures, pressAnswered, stop };
}

async function loadedThenOffline(
  connection?: Connection,
  loadsPerReload = 1,
  besideAfterMs?: number,
) {
  const it = screen(connection, loadsPerReload, besideAfterMs);
  it.reload();
  await vi.advanceTimersByTimeAsync(0);
  it.soirely.now = 'unreachable';
  it.connection.deviceOffline();
  it.reload.mockClear();

  return it;
}

describe('the offline watch', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts the band up over a loaded screen, since the last load Soirely answered', async () => {
    const { watch } = await loadedThenOffline();

    expect(watch.state()).toMatchObject({
      stale: true,
      at: new Date('2026-11-01T20:00:00Z'),
      out: 0,
    });
  });

  it('keeps what loaded when a reload never reaches Soirely', async () => {
    const { watch, reload, failures } = await loadedThenOffline();

    reload();
    await vi.advanceTimersByTimeAsync(0);

    expect(failures).toHaveLength(1);
    expect(keepsWhatLoaded(failures[0])).toBe(true);
    expect(watch.state().stale).toBe(true);
  });

  it('stands a first load that never reached Soirely on what an earlier one kept, as of then, until a load answers (sc-65646)', async () => {
    const { watch, soirely, connection, reload, failures } = screen();
    const kept = new Date('2026-11-01T19:42:00Z');

    soirely.now = 'unreachable';
    reload();
    await vi.advanceTimersByTimeAsync(0);
    expect(keepsWhatLoaded(failures[0])).toBe(true);

    watch.keep(kept);
    expect(watch.state()).toMatchObject({ stale: true, at: kept });

    soirely.now = 'answers';
    watch.setScreen({ loaded: true, reload, pressAnswered: () => {} });
    reload.mockClear();
    connection.deviceOnline();
    connection.deviceOffline();
    connection.deviceOnline();
    await vi.advanceTimersByTimeAsync(0);

    expect(reload).toHaveBeenCalled();
    expect(watch.state()).toMatchObject({ stale: false, at: new Date('2026-11-01T20:00:00Z') });
  });

  it('never moves the time back on a screen that has already heard from Soirely', async () => {
    const { watch } = await loadedThenOffline();

    watch.keep(new Date('2026-11-01T19:00:00Z'));

    expect(watch.state().at).toEqual(new Date('2026-11-01T20:00:00Z'));
  });

  it('takes the band down when Soirely answers with a 5xx, even on the token refresh, and asks no more', async () => {
    const { watch, soirely, connection, reload, failures } = await loadedThenOffline();

    soirely.now = 'broken';
    connection.deviceOnline();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(keepsWhatLoaded(failures.at(-1))).toBe(false);
    expect(watch.state().stale).toBe(false);
  });

  it('joins a load already out when Try again is pressed again, and gives it up 20 s after the first press', async () => {
    const { watch, soirely, reload } = await loadedThenOffline();

    soirely.now = 'silent';
    watch.retry();
    expect(watch.state().out).toBe(1);

    await vi.advanceTimersByTimeAsync(5_000);
    watch.retry();
    expect(reload).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 5_000 - 1);
    expect(watch.state()).toMatchObject({ out: 1, unanswered: 0 });

    await vi.advanceTimersByTimeAsync(1);
    expect(watch.state()).toMatchObject({ out: 0, unanswered: 1, stale: true });
  });

  it('starts a fresh load on a press after the last one was given up', async () => {
    const { watch, soirely, reload } = await loadedThenOffline();

    soirely.now = 'silent';
    watch.retry();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
    watch.retry();

    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('takes the band down and hands focus on when a press is answered', async () => {
    const { watch, soirely, reload, pressAnswered } = await loadedThenOffline();

    soirely.now = 'answers';
    watch.retry();
    await vi.advanceTimersByTimeAsync(0);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(pressAnswered).toHaveBeenCalledTimes(1);
    expect(watch.state()).toMatchObject({ stale: false, unanswered: 0 });
  });

  it('loads once when the network returns to a silent Soirely, then waits, however often the device says it is connected', async () => {
    const { watch, soirely, connection, reload } = await loadedThenOffline();
    const at = watch.state().at;

    soirely.now = 'silent';
    connection.deviceOnline();
    expect(reload).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    connection.deviceOnline();

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 5_000);
    expect(watch.state()).toMatchObject({ out: 0, stale: true, unanswered: 0, at });

    connection.deviceOnline();
    await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(watch.state()).toMatchObject({ out: 0, stale: true, unanswered: 0, at });
  });

  it('follows no load with another when the same load was joined while out', async () => {
    const { watch, soirely, reload } = await loadedThenOffline();

    soirely.now = 'silent';
    watch.retry();
    await vi.advanceTimersByTimeAsync(3_000);
    watch.askAgain();
    watch.freshen();

    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 3_000);
    expect(watch.state().out).toBe(0);

    await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('gives each new event one load of its own once the last has ended', async () => {
    const { watch, soirely, connection, reload } = await loadedThenOffline();

    soirely.now = 'silent';
    connection.deviceOnline();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
    expect(reload).toHaveBeenCalledTimes(1);

    connection.deviceOffline();
    connection.deviceOnline();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS + TWO_MINUTES_MS);
    expect(reload).toHaveBeenCalledTimes(2);

    watch.askAgain();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS + TWO_MINUTES_MS);
    expect(reload).toHaveBeenCalledTimes(3);
    expect(watch.state()).toMatchObject({ out: 0, stale: true, unanswered: 0 });
  });

  it('loads again when another request is answered, and joins the load that starts', async () => {
    const { watch, soirely, connection, reload } = await loadedThenOffline();

    soirely.now = 'silent';
    connection.observe(Promise.resolve(new Response('{}')));
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);

    connection.observe(Promise.resolve(new Response('{}')));
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(watch.state().out).toBe(1);
  });

  it('freshens a screen with no band, and joins a load already out', async () => {
    const { watch, soirely, reload } = screen();

    watch.freshen();
    expect(reload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(watch.state().stale).toBe(false);

    soirely.now = 'silent';
    watch.freshen();
    watch.freshen();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('counts a press as unanswered, and an event that joined no press as nothing', async () => {
    const { watch, soirely, connection } = await loadedThenOffline();

    soirely.now = 'silent';
    connection.deviceOnline();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
    expect(watch.state().unanswered).toBe(0);

    watch.retry();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
    watch.retry();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
    expect(watch.state().unanswered).toBe(2);
  });

  it('wraps what a load threw when the connection fell silent during it', async () => {
    const { reload, failures } = await loadedThenOffline();

    reload();
    await vi.advanceTimersByTimeAsync(0);

    expect(failures[0]).toBeInstanceOf(NotReached);
    expect((failures[0] as NotReached).reason).toBeInstanceOf(TypeError);
  });

  it('stops listening, and asks nothing later, once stopped', async () => {
    const { watch, soirely, connection, reload, stop } = await loadedThenOffline();

    soirely.now = 'silent';
    reload();
    connection.deviceOnline();
    stop();
    await vi.advanceTimersByTimeAsync(NO_ANSWER_MS * 2);
    connection.deviceOnline();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(watch.state().stale).toBe(true);
  });

  it("reloads one screen on its own load's answer, not on another's on the same page, and both when the network returns", async () => {
    const page = await loadedThenOffline();
    const feed = await loadedThenOffline(page.connection);

    page.soirely.now = 'answers';
    page.watch.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(page.watch.state().stale).toBe(false);
    expect(feed.reload).not.toHaveBeenCalled();
    expect(feed.watch.state().stale).toBe(true);

    page.connection.deviceOffline();
    page.reload.mockClear();
    feed.soirely.now = 'answers';
    feed.watch.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.watch.state().stale).toBe(false);
    expect(page.reload).not.toHaveBeenCalled();
    expect(page.watch.state().stale).toBe(true);

    page.connection.deviceOffline();
    page.reload.mockClear();
    feed.reload.mockClear();
    page.connection.deviceOnline();
    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(feed.reload).toHaveBeenCalledTimes(1);
  });

  describe('when Soirely answers another screen on the same page (sc-145433)', () => {
    /** Events and the bell's feed, both under the band, neither with a load out. */
    async function bothUnderTheBand(pageLoadsPerReload = 1, pageBesideAfterMs?: number) {
      const page = await loadedThenOffline(undefined, pageLoadsPerReload, pageBesideAfterMs);
      const feed = await loadedThenOffline(page.connection);
      await vi.advanceTimersByTimeAsync(1_000);
      page.reload.mockClear();

      return { page, feed };
    }

    it('loads a screen under the band with no load of its own out once, when the other screen loaded by itself', async () => {
      const { page, feed } = await bothUnderTheBand();

      page.soirely.now = 'answers';
      feed.soirely.now = 'answers';
      feed.watch.askAgain();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);

      expect(feed.reload).toHaveBeenCalledTimes(1);
      expect(page.reload).toHaveBeenCalledTimes(1);
      expect(page.watch.state()).toMatchObject({ out: 0, stale: false });
    });

    it("loads nothing when the answer is the other screen's Try again", async () => {
      const { page, feed } = await bothUnderTheBand();

      page.soirely.now = 'answers';
      feed.soirely.now = 'answers';
      feed.watch.retry();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);

      expect(feed.reload).toHaveBeenCalledTimes(1);
      expect(page.reload).not.toHaveBeenCalled();
      expect(page.watch.state().stale).toBe(true);
    });

    it("loads nothing when the other screen's Try again is answered by a read beside its load, after that load", async () => {
      const { page, feed } = await bothUnderTheBand(1, 500);

      page.soirely.now = 'answers';
      feed.soirely.now = 'answers';
      page.watch.retry();
      await vi.advanceTimersByTimeAsync(0);
      expect(page.watch.state().stale).toBe(false);
      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);

      expect(page.reload).toHaveBeenCalledTimes(1);
      expect(feed.reload).not.toHaveBeenCalled();
      expect(feed.watch.state().stale).toBe(true);
    });

    it("loads nothing when a read beside starts from the answer to the other screen's Try again, and answers last (sc-146314)", async () => {
      const { page, feed } = await bothUnderTheBand();

      page.soirely.now = 'answers';
      feed.soirely.now = 'answers';
      page.watch.retry();
      await vi.advanceTimersByTimeAsync(0);
      expect(page.watch.state().stale).toBe(false);
      page.watch
        .beside(
          new Promise((resolve) => setTimeout(resolve, 500)).then(() =>
            page.connection.observe(Promise.resolve(new Response('{}'))),
          ),
        )
        .catch(() => undefined);
      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);

      expect(feed.reload).not.toHaveBeenCalled();
      expect(feed.watch.state().stale).toBe(true);
    });

    it("loads a screen under the band when a read beside starts a second after the other screen's Try again was answered", async () => {
      const { page, feed } = await bothUnderTheBand();

      page.soirely.now = 'answers';
      feed.soirely.now = 'answers';
      page.watch.retry();
      await vi.advanceTimersByTimeAsync(PRESS_ANSWER_FOLLOWS_MS);
      page.watch
        .beside(
          Promise.resolve().then(() =>
            page.connection.observe(Promise.resolve(new Response('{}'))),
          ),
        )
        .catch(() => undefined);
      await vi.advanceTimersByTimeAsync(0);

      expect(feed.reload).toHaveBeenCalledTimes(1);
    });

    it("lets a read beside the other screen's Try again go after 20 s with no answer, so that screen loading by itself loads this one", async () => {
      const { page, feed } = await bothUnderTheBand();

      page.soirely.now = 'answers';
      feed.soirely.now = 'answers';
      page.watch.retry();
      page.watch.beside(new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(0);
      expect(feed.reload).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
      page.watch.freshen();
      await vi.advanceTimersByTimeAsync(0);

      expect(feed.reload).toHaveBeenCalledTimes(1);
      expect(feed.watch.state().stale).toBe(false);
    });

    it('follows a load that was out when another answered, and ends unanswered, with one load and no second', async () => {
      const { page, feed } = await bothUnderTheBand();

      page.soirely.now = 'silent';
      page.watch.askAgain();
      await vi.advanceTimersByTimeAsync(3_000);
      feed.soirely.now = 'answers';
      feed.watch.askAgain();
      await vi.advanceTimersByTimeAsync(0);
      expect(feed.watch.state().stale).toBe(false);
      expect(page.reload).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 3_000);
      await vi.advanceTimersByTimeAsync(1);
      expect(page.reload).toHaveBeenCalledTimes(2);
      expect(page.watch.state().out).toBe(1);

      page.connection.observe(Promise.resolve(new Response('{}')));
      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS + TWO_MINUTES_MS);
      expect(page.reload).toHaveBeenCalledTimes(2);
      expect(page.watch.state()).toMatchObject({ out: 0, stale: true, unanswered: 0 });
    });

    it('follows a screen that starts two loads per reload with one reload and no second, while Soirely answers others during each', async () => {
      const { page, feed } = await bothUnderTheBand(2);

      page.soirely.now = 'silent';
      page.watch.askAgain();
      await vi.advanceTimersByTimeAsync(3_000);
      feed.soirely.now = 'answers';
      feed.watch.askAgain();
      await vi.advanceTimersByTimeAsync(0);
      expect(page.reload).toHaveBeenCalledTimes(1);
      expect(page.watch.state().out).toBe(2);

      for (let second = 0; second < 180; second += 1) {
        if (page.watch.state().out > 0)
          page.connection.observe(Promise.resolve(new Response('{}')));
        await vi.advanceTimersByTimeAsync(1_000);
      }

      expect(page.reload).toHaveBeenCalledTimes(2);
      expect(page.watch.state()).toMatchObject({ out: 0, stale: true, unanswered: 0 });
    });
  });

  describe('moving between Wi-Fi and mobile data (sc-27750)', () => {
    /** Loaded on Wi-Fi, then Soirely fell silent with no offline, and the band's own load has ended. */
    async function silentOnWifi() {
      const it = screen();
      it.connection.deviceOnline('wifi');
      it.reload();
      await vi.advanceTimersByTimeAsync(0);
      it.soirely.now = 'silent';
      it.watch.retry();
      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
      it.reload.mockClear();

      return it;
    }

    it('loads the screen when the move finds Soirely answering, and the band goes', async () => {
      const { watch, soirely, connection, reload } = await silentOnWifi();
      expect(watch.state().stale).toBe(true);

      soirely.now = 'answers';
      connection.deviceOnline('cellular');
      await vi.advanceTimersByTimeAsync(0);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(watch.state()).toMatchObject({ out: 0, stale: false });
    });

    it('gives a move to a silent Soirely one load and no more, and the move back one of its own', async () => {
      const { watch, connection, reload } = await silentOnWifi();
      const before = watch.state();

      connection.deviceOnline('cellular');
      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS);
      connection.deviceOnline('cellular');
      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(watch.state()).toEqual(before);

      connection.deviceOnline('wifi');
      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS + TWO_MINUTES_MS);
      expect(reload).toHaveBeenCalledTimes(2);
    });

    it('joins a load already out when the move comes during it', async () => {
      const { watch, connection, reload } = await silentOnWifi();

      watch.retry();
      await vi.advanceTimersByTimeAsync(3_000);
      connection.deviceOnline('cellular');
      await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 3_000);
      expect(watch.state().out).toBe(0);

      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('starts nothing when the connection stays on the kind in use', async () => {
      const { connection, reload } = await silentOnWifi();

      connection.deviceOnline('wifi');
      connection.deviceOnline(null);
      await vi.advanceTimersByTimeAsync(TWO_MINUTES_MS);

      expect(reload).not.toHaveBeenCalled();
    });

    it('starts no load on a screen with no band', async () => {
      const { connection, reload } = screen();
      connection.deviceOnline('wifi');
      reload();
      await vi.advanceTimersByTimeAsync(0);
      reload.mockClear();

      connection.deviceOnline('cellular');
      connection.deviceOnline('wifi');

      expect(reload).not.toHaveBeenCalled();
    });
  });
});
