import {
  type FloorReversed,
  type HeldChoice,
  type ItemMark,
  type ItemState,
  KEPT_TAPS,
  type KeptTap,
  type ReadyIn,
  type ServiceFreshness,
  type SentBackReason,
  type TapExpected,
  type TapRefusal,
  tapOutcome,
  tapRefusals,
} from '@soirely/domain';

import { ApiError } from './problem.ts';

/** A service tap kept until the API has it (sc-4028): saved before the screen updates, sent in order with its own key however often it is retried. */
export interface KeptServiceTap {
  key: string;
  eventId: string;
  kind: KeptTap;
  method: 'POST' | 'PUT' | 'DELETE';
  /** Under the event's service path, as `/trays/{id}/check`. */
  path: string;
  body: Record<string, unknown>;
  expected: TapExpected;
  tappedAt: string;
  /** What a Floor Undo takes back, so it shows before it is sent; never sent. */
  reverses?: FloorReversed;
  replacedNotOn?: true;
}

export type ServiceTapStep =
  | { kind: 'mark'; trayId: string; plateId: string; item: string; mark: ItemMark | null }
  | { kind: 'check' | 'takeToTable' | 'allServed'; trayId: string }
  | { kind: 'takeOff' | 'tick'; trayId: string; plateId: string }
  | { kind: 'sendBack'; plateId: string; reason: SentBackReason }
  | { kind: 'choice'; plateId: string; choice: HeldChoice }
  | { kind: 'pauseTray' | 'carryOn'; trayId: string }
  | { kind: 'platesPerTrip'; waiterId: string; plates: number }
  | {
      kind: 'itemState';
      courseId: string;
      item: string;
      state: ItemState;
      readyIn?: ReadyIn | null;
    }
  | { kind: 'undo'; subject: string; reverses?: FloorReversed };

/** Floor's steps: its Undo has to say what it takes back. */
export type FloorTapStep =
  | Exclude<ServiceTapStep, { kind: 'undo' }>
  | { kind: 'undo'; subject: string; reverses: FloorReversed };

const id = encodeURIComponent;

function request(step: ServiceTapStep): Pick<KeptServiceTap, 'method' | 'path' | 'body'> {
  switch (step.kind) {
    case 'mark':
      return {
        method: 'PUT',
        path: `/trays/${id(step.trayId)}/marks`,
        body: { plateId: step.plateId, item: step.item, mark: step.mark },
      };
    case 'check':
      return { method: 'POST', path: `/trays/${id(step.trayId)}/check`, body: {} };
    case 'takeToTable':
      return { method: 'POST', path: `/trays/${id(step.trayId)}/take-to-table`, body: {} };
    case 'allServed':
      return { method: 'POST', path: `/trays/${id(step.trayId)}/all-served`, body: {} };
    case 'takeOff':
      return {
        method: 'DELETE',
        path: `/trays/${id(step.trayId)}/plates/${id(step.plateId)}`,
        body: {},
      };
    case 'tick':
      return {
        method: 'POST',
        path: `/trays/${id(step.trayId)}/plates/${id(step.plateId)}/served`,
        body: {},
      };
    case 'sendBack':
      return {
        method: 'POST',
        path: `/plates/${id(step.plateId)}/sent-back`,
        body: { reason: step.reason },
      };
    case 'pauseTray':
      return { method: 'POST', path: `/trays/${id(step.trayId)}/pause`, body: {} };
    case 'carryOn':
      return { method: 'DELETE', path: `/trays/${id(step.trayId)}/pause`, body: {} };
    case 'platesPerTrip':
      return {
        method: 'PUT',
        path: `/waiters/${id(step.waiterId)}/plates-per-trip`,
        body: { plates: step.plates },
      };
    case 'choice':
      return {
        method: 'PUT',
        path: `/plates/${id(step.plateId)}/choice`,
        body: { choice: step.choice },
      };
    case 'itemState':
      return {
        method: 'PUT',
        path: `/course/${id(step.courseId)}/items`,
        body: {
          item: step.item,
          state: step.state,
          ...(step.readyIn === undefined ? {} : { readyIn: step.readyIn }),
        },
      };
    case 'undo':
      return { method: 'POST', path: '/undo', body: { subject: step.subject } };
  }
}

/** The tap as it is kept, with a fresh key from the platform (expo-crypto in the app) and what the device saw when it was tapped. */
export function keptServiceTap(
  eventId: string,
  step: ServiceTapStep,
  expected: TapExpected,
  key: string,
  tappedAt: Date = new Date(),
): KeptServiceTap {
  return {
    key,
    eventId,
    kind: step.kind,
    expected,
    tappedAt: tappedAt.toISOString(),
    ...request(step),
    ...(step.kind === 'undo' && step.reverses != null ? { reverses: step.reverses } : {}),
  };
}

export interface ServiceTapStore {
  load(): Promise<KeptServiceTap[]>;
  save(taps: KeptServiceTap[]): Promise<void>;
}

export function memoryServiceTapStore(initial: KeptServiceTap[] = []): ServiceTapStore {
  let taps = [...initial];

  return {
    load: async () => [...taps],
    save: async (next) => {
      taps = [...next];
    },
  };
}

export async function keepServiceTap(
  store: ServiceTapStore,
  tap: KeptServiceTap,
  { replaceNotOn = false }: { replaceNotOn?: boolean } = {},
): Promise<KeptServiceTap[]> {
  const taps = [...(await store.load())];
  const previous = taps.at(-1);
  if (
    replaceNotOn &&
    !sending.has(store) &&
    tap.kind === 'mark' &&
    tap.body.mark === 'bringAfter' &&
    previous?.kind === 'mark' &&
    previous.body.mark === 'notOn' &&
    previous.eventId === tap.eventId &&
    previous.path === tap.path &&
    previous.body.plateId === tap.body.plateId &&
    previous.body.item === tap.body.item
  ) {
    taps.pop();
    tap = { ...tap, replacedNotOn: true };
  }
  taps.push(tap);

  await store.save(taps);

  return taps;
}

export function asKeptServiceTaps(raw: unknown): KeptServiceTap[] {
  if (!Array.isArray(raw)) return [];

  return raw.filter((one): one is KeptServiceTap => {
    if (typeof one !== 'object' || one == null) return false;
    const tap = one as Partial<KeptServiceTap>;

    return (
      typeof tap.key === 'string' &&
      typeof tap.eventId === 'string' &&
      (KEPT_TAPS as readonly unknown[]).includes(tap.kind) &&
      ['POST', 'PUT', 'DELETE'].includes(tap.method as string) &&
      typeof tap.path === 'string' &&
      typeof tap.body === 'object' &&
      tap.body != null &&
      typeof tap.expected === 'object' &&
      tap.expected != null &&
      typeof tap.tappedAt === 'string'
    );
  });
}

/** One kept tap sent: rejects with the ApiError it was refused with, or whatever a failed fetch throws. */
export type SendServiceTap = (tap: KeptServiceTap) => Promise<unknown>;

export interface ServiceTapRefused {
  tap: KeptServiceTap;
  lines: TapRefusal[];
}

export interface ServiceTapsSent {
  /** Answered by the server, in the order sent: a view still shows each as made until a read that started after its answer lands (sc-123009). */
  accepted: KeptServiceTap[];
  refused: ServiceTapRefused[];
  /** Dropped unsent because a tap before them was refused or dropped, and they rested on what it acted on (sc-97571). They add no line of their own. */
  dropped: KeptServiceTap[];
  /** Still kept: the send stopped with no answer. */
  left: KeptServiceTap[];
  /** Every kept tap was answered, so the view reads once now to replace what it shows. */
  refetch: boolean;
}

/** The keys of taps that never landed, with this send's refused and dropped ones added: a step whose tap is among them offers no Undo (sc-97571, sc-126043). */
export function goneAfter(gone: ReadonlySet<string>, sent: ServiceTapsSent): ReadonlySet<string> {
  return new Set([
    ...gone,
    ...sent.refused.map((one) => one.tap.key),
    ...sent.dropped.map((tap) => tap.key),
  ]);
}

export interface SendServiceTapsOptions {
  wait?: (seconds: number) => Promise<void>;
  /** The view's freshness, told of each send and whether it was answered, so a send with no answer turns its strip (sc-106642). */
  freshness?: Pick<ServiceFreshness, 'sending' | 'sent'> | null;
}

const wait = (seconds: number) =>
  new Promise<void>((done) => setTimeout(done, Math.max(1, seconds) * 1_000));

const sending = new WeakMap<ServiceTapStore, Promise<ServiceTapsSent>>();
const hearing = new WeakMap<ServiceTapStore, Set<(sent: ServiceTapsSent) => void>>();

/** Tells a view what each send on its store came to, whichever view sent it: Floor and a station, or two Floors, share one store, and the one in front is not always the one that sent (sc-106642). */
export function hearServiceTaps(
  store: ServiceTapStore,
  heard: (sent: ServiceTapsSent) => void,
): () => void {
  const views = hearing.get(store) ?? new Set();
  views.add(heard);
  hearing.set(store, views);

  return () => {
    views.delete(heard);
  };
}

/** Oldest first, a tap kept mid-send going too; a second call while one runs waits and sends nothing, so no tap or refusal line comes twice. Every view hearing the store is told what the send came to. */
export async function sendServiceTaps(
  store: ServiceTapStore,
  send: SendServiceTap,
  options: SendServiceTapsOptions = {},
): Promise<ServiceTapsSent> {
  const running = sending.get(store);

  if (running != null) {
    await running.catch(() => undefined);

    return { accepted: [], refused: [], dropped: [], left: await store.load(), refetch: false };
  }

  const run = sendInOrder(store, send, options).then((sent) => {
    for (const heard of hearing.get(store) ?? []) heard(sent);

    return sent;
  });
  sending.set(store, run);

  try {
    return await run;
  } finally {
    sending.delete(store);
  }
}

async function sendInOrder(
  store: ServiceTapStore,
  send: SendServiceTap,
  options: SendServiceTapsOptions,
): Promise<ServiceTapsSent> {
  const pause = options.wait ?? wait;
  const accepted: KeptServiceTap[] = [];
  const refused: ServiceTapRefused[] = [];
  const dropped: KeptServiceTap[] = [];
  const touched = new Set<string>();
  let sent = false;

  for (;;) {
    const [tap] = await store.load();

    if (tap == null) break;

    let error: unknown = null;

    options.freshness?.sending();

    try {
      await send(tap);
    } catch (thrown) {
      error = thrown;
    }

    const outcome = tapOutcome(
      error == null ? 200 : error instanceof ApiError ? error.status : null,
    );

    options.freshness?.sent(outcome !== 'keep');

    if (outcome === 'keep') break;
    if (outcome === 'wait') {
      const after = Number((error as ApiError).response?.headers.get('Retry-After'));

      await pause(Number.isFinite(after) && after > 0 ? after : 1);
      continue;
    }

    if (outcome === 'refused') {
      const problem = (error as ApiError).problem as ApiError['problem'] & {
        changed?: unknown;
        waiter?: unknown;
      };

      refused.push({ tap, lines: tapRefusals(problem) });

      for (const name of actedOn(tap)) touched.add(name);
    } else {
      accepted.push(tap);
    }

    sent = true;

    const rest = (await store.load()).filter((one) => one.key !== tap.key);
    const kept: KeptServiceTap[] = [];

    for (const next of rest) {
      if (touched.size > 0 && restsOn(next, touched)) {
        dropped.push(next);

        for (const name of actedOn(next)) touched.add(name);
      } else {
        kept.push(next);
      }
    }

    await store.save(kept);
  }

  const left = await store.load();

  return { accepted, refused, dropped, left, refetch: sent && left.length === 0 };
}

const PLATE = /\/plates\/([^/]+)/;
const TRAY = /^\/trays\/([^/]+)/;
const COURSE = /^\/course\/([^/]+)\/items$/;

/** The plates and the item a kept tap acted on, as names to compare; a tray's step acts on every plate it saw. An undo names the id it undoes. */
function actedOn(tap: KeptServiceTap): string[] {
  const names = Object.keys(tap.expected.plates ?? {}).map((plate) => `plate:${plate}`);
  const plate = PLATE.exec(tap.path)?.[1];
  const course = COURSE.exec(tap.path)?.[1];

  if (plate != null) names.push(`plate:${decodeURIComponent(plate)}`);
  if (typeof tap.body.plateId === 'string') names.push(`plate:${tap.body.plateId}`);
  if (course != null && typeof tap.body.item === 'string') {
    names.push(`item:${decodeURIComponent(course)}/${tap.body.item}`);
  }
  if (tap.kind === 'undo' && typeof tap.body.subject === 'string') {
    names.push(`plate:${tap.body.subject}`, `tray:${tap.body.subject}`);
  }
  if (tap.kind === 'undo' && tap.expected.of != null) {
    names.push(`item:${tap.expected.of.courseId}/${tap.expected.of.item}`);
  }

  const tray = TRAY.exec(tap.path)?.[1];

  if (tray != null) names.push(`tray:${decodeURIComponent(tray)}`);

  return names;
}

/** A tray's name alone is not enough to rest on: a tray's step acts on every plate it saw, so a tap on one of them rests on the plate names, and only an undo names a tray by id. */
function restsOn(tap: KeptServiceTap, touched: ReadonlySet<string>): boolean {
  if (tap.kind === 'undo') return actedOn(tap).some((name) => touched.has(name));

  return actedOn(tap).some((name) => !name.startsWith('tray:') && touched.has(name));
}
