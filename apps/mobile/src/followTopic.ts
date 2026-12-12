import type { RealtimeSubscription } from '@soirely/api-client';
import { answeredWithin } from '@soirely/domain';
import EventSource from 'react-native-sse';

import { config } from './config.ts';

const RENEW_BEFORE_MS = 60_000;
const RETRY_MS = 5_000;
/** Android's first request after the app comes back to the front can fail at once, and a 5-second wait then keeps a tablet planner off the desk for six (sc-133063). */
const SOON_AFTER_FAILING_MS = [500, 1_500] as const;

export interface TopicFollower {
  /** Unanswered for 20 seconds, it fails as a refusal does and the signal aborts it: a request on a connection the route cut can wait for minutes. */
  subscribe: (signal?: AbortSignal) => Promise<RealtimeSubscription>;
  onData: (data: string | null) => void;
  /** At every line that opens, the first one included: what was published before it never arrives. */
  onGap: () => void;
  /** When a line drops, until the next one opens: what is published meanwhile never arrives. */
  onDrop?: () => void;
}

interface Line {
  followers: Set<TopicFollower>;
  open: boolean;
  stop: () => void;
  reconnect: () => void;
}

const lines = new Map<string, Line>();

/** One Mercure topic, or several on one line, shared by every view following the same topics: Android holds 5 requests to a host at once, and a sixth line waits unsent, open to nobody (sc-106642). The subscriber token goes in a header, renewed before it lapses; a refusal or a dropped line connects again with a fresh one. False with no hub to follow. */
export function followTopic(
  topic: string | readonly string[],
  follower: TopicFollower,
): { stop: () => void; reconnect: () => void; following: boolean } {
  const hub = config.mercureUrl;
  if (hub === '') return { stop: () => {}, reconnect: () => {}, following: false };

  const topics = (typeof topic === 'string' ? [topic] : topic)
    .map((one) => `topic=${encodeURIComponent(one)}`)
    .join('&');
  const url = `${hub}${hub.includes('?') ? '&' : '?'}${topics}`;
  let line = lines.get(url);
  if (line == null) {
    line = openLine(url);
    lines.set(url, line);
  }
  const shared = line;
  shared.followers.add(follower);
  if (shared.open) follower.onGap();
  let stopped = false;

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      shared.followers.delete(follower);
      if (shared.followers.size > 0) return;
      lines.delete(url);
      shared.stop();
    },
    reconnect: () => {
      if (!stopped) shared.reconnect();
    },
    following: true,
  };
}

function openLine(url: string): Line {
  const followers = new Set<TopicFollower>();
  const each = (tell: (follower: TopicFollower) => void) => {
    for (const follower of [...followers]) tell(follower);
  };
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let failed = 0;
  let openedAt: number | undefined;

  const line: Line = {
    followers,
    open: false,
    stop: () => {
      stopped = true;
      line.open = false;
      clearTimeout(timer);
      source?.close();
    },
    reconnect: () => {
      if (stopped) return;
      source?.close();
      source = null;
      line.open = false;
      each((follower) => follower.onDrop?.());
      again(0);
    },
  };

  const again = (after: number): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void connect(), after);
  };
  const againAfterFailing = (): void => {
    if (openedAt !== undefined && Date.now() - openedAt >= RETRY_MS) failed = 0;
    openedAt = undefined;
    again(SOON_AFTER_FAILING_MS[failed] ?? RETRY_MS);
    failed += 1;
  };

  const connect = async (): Promise<void> => {
    const asking = [...followers][0];
    if (asking == null) return;
    let subscription;
    try {
      subscription = await answeredWithin(
        (signal) => asking.subscribe(signal),
        () => new Error('The hub subscription went unanswered.'),
      );
    } catch {
      if (!stopped) againAfterFailing();
      return;
    }
    if (stopped) return;

    source?.close();
    line.open = false;
    const current = new EventSource(url, {
      headers: { Authorization: `Bearer ${subscription.token}` },
      pollingInterval: RETRY_MS,
    });
    source = current;

    current.addEventListener('open', () => {
      if (source !== current) return;
      openedAt = Date.now();
      line.open = true;
      each((follower) => follower.onGap());
    });
    current.addEventListener('message', (message) =>
      each((follower) => follower.onData(message.data)),
    );
    current.addEventListener('error', () => {
      if (stopped || source !== current) return;
      current.close();
      line.open = false;
      each((follower) => follower.onDrop?.());
      againAfterFailing();
    });

    again(Math.max(Date.parse(subscription.expiresAt) - Date.now() - RENEW_BEFORE_MS, RETRY_MS));
  };

  again(0);

  return line;
}

/** A topic whose every change means reading again: read every so often while no line is open, once at each line that opens, and, given `liveEveryMs`, that often whatever the line does, for a change that time makes and nobody publishes. */
export function followReadingAgain(
  topic: string | readonly string[],
  subscribe: (signal?: AbortSignal) => Promise<RealtimeSubscription>,
  read: () => void,
  everyMs: number,
  liveEveryMs?: number,
): () => void {
  let every: ReturnType<typeof setInterval> | undefined;
  const readEvery = () => {
    every ??= setInterval(read, everyMs);
  };
  const whileLive = liveEveryMs == null ? undefined : setInterval(read, liveEveryMs);

  readEvery();
  const live = followTopic(topic, {
    subscribe,
    onData: read,
    onGap: () => {
      clearInterval(every);
      every = undefined;
      read();
    },
    onDrop: readEvery,
  });

  return () => {
    live.stop();
    clearInterval(every);
    clearInterval(whileLive);
  };
}

/** Reads again every so often while any of the named reads last failed, whatever the line does: a read that fails while the line stays open is never followed by a publish, and nothing else would read again (sc-138230). */
export function readAgainAfterFailing<Read extends string>(
  read: () => void,
  everyMs: number,
): { failed: (which: Read) => void; answered: (which: Read) => void; stop: () => void } {
  const failing = new Set<Read>();
  let every: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearInterval(every);
    every = undefined;
  };

  return {
    failed: (which) => {
      failing.add(which);
      every ??= setInterval(read, everyMs);
    },
    answered: (which) => {
      failing.delete(which);
      if (failing.size === 0) stop();
    },
    stop,
  };
}
