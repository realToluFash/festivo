import {
  type FireResult,
  type QueueMove,
  type RoomSort,
  type RoomSortKey,
  type ServiceRoom,
  builtQueue,
  isFiredAt,
  isLastCourse,
  nextCourse,
  pressSort,
  stillToFire,
} from '@soirely/domain';

import {
  QUEUE_PANEL,
  type QueuePanel,
  cancelBuild,
  pickPlace,
  startBuild,
} from '../../kit/queueBoard.ts';
import {
  type FireAsk,
  ask as askGuests,
  askEach,
  chooseFor,
  end,
  fire,
  giveTray,
  holdBack,
  markAvailable,
  moveOn,
  moveTable,
  pauseTray,
  saveQueue,
  serveAll,
  start,
  stepThreshold,
  targetsOf,
} from './leadActs.ts';
import { type Course, type Guest, MAIN } from './leadEvening.ts';
import { type World, boardOf, isCourse, roomOf } from './leadWorld.ts';
import type { Step } from './leadWords.ts';

export type View = 'going' | 'plan' | 'list';

/** What becomes of a step that is sent: a lost one is done, left undone or done in part, and nobody is told which. */
export type Answer = 'done' | 'refused' | 'lost' | 'lostUndone' | 'lostPartly';
export type Read = 'done' | 'failed' | 'held';

export interface Bulk {
  with: string | null;
  ask: boolean;
}

export type Open =
  | ({ kind: 'fire'; error: boolean } & FireAsk)
  | { kind: 'confirm'; step: 'next' | 'end' }
  | { kind: 'queue' }
  | { kind: 'runOut'; over: { kind: 'all'; choice: Bulk } | { kind: 'one'; guest: string } | null }
  | { kind: 'give'; tray: string }
  | { kind: 'table'; table: string };

export interface Sent {
  step: Step;
  targets: readonly string[];
  stage: 'sent' | 'checking' | 'unknown';
  ask: FireAsk | null;
  /** The evening as it was last read when the step was sent. */
  before: World;
}

export type Result =
  | ({ kind: 'fired'; course: Course; scope: FireAsk['scope'] } & FireResult)
  | { kind: 'refused'; step: Step; table: string | null }
  /** Read again after a lost answer: in the card, in the room kept for it. */
  | { kind: 'found'; step: Step; course: Course | null; tables: readonly string[] };

export interface Now {
  at: string;
  server: World;
  kept: World | null;
  offlineSince: string | null;
  fails: 'room' | 'going' | null;
  view: View;
  section: string | null;
  sort: RoomSort;
  open: Open | null;
  sent: Sent | null;
  result: Result | null;
  keeps: Sent | null;
  thresholds: boolean;
  queue: QueuePanel;
  failed: 'pause' | 'give' | 'choice' | null;
  answers: readonly Answer[];
  reads: readonly Read[];
}

export function begun(more: Partial<Now> & Pick<Now, 'at' | 'server'>): Now {
  return {
    kept: null,
    offlineSince: null,
    fails: null,
    view: 'going',
    section: null,
    sort: { key: 'table', reversed: false },
    open: null,
    sent: null,
    result: null,
    keeps: null,
    thresholds: false,
    queue: QUEUE_PANEL,
    failed: null,
    answers: [],
    reads: [],
    ...more,
  };
}

/** What an unanswered step could have changed stays as it was last read; the rest is as the server has it. */
function unanswered(server: World, { step, targets, ask, before }: Sent): World {
  const { phase, startedAt, endedAt, course, since, suggests, prompt, fired } = before;
  const here = new Map(before.guests.map((guest) => [guest.id, guest.here]));
  const unfired = (guest: Guest): Guest['plates'] =>
    ask != null && targets.includes(guest.table)
      ? Object.fromEntries(Object.entries(guest.plates).filter(([id]) => id !== ask.course))
      : guest.plates;

  return {
    ...server,
    ...{ phase, startedAt, endedAt, course, since, suggests, prompt, fired },
    guests: server.guests.map((guest) => ({
      ...guest,
      here: step === 'start' ? (here.get(guest.id) ?? guest.here) : guest.here,
      plates: unfired(guest),
    })),
  };
}

/** The evening as the screen has it, which with no connection is all as it was last read. */
export const shownOf = ({ kept, sent, server }: Now): World =>
  kept ?? (sent == null ? server : unanswered(server, sent));
export const isOnline = (now: Now) => now.offlineSince == null;
export const canStep = (now: Now) => isOnline(now) && now.sent == null;

const withServer = (now: Now, server: World): Now => ({ ...now, server, kept: null });

export function fireOpens(room: ServiceRoom): Extract<Open, { kind: 'fire' }> {
  const current = room.course?.id ?? MAIN;
  const left = stillToFire(room, current) > 0 ? null : nextCourse(room);
  const course = left?.id ?? current;

  return {
    kind: 'fire',
    course: isCourse(course) ? course : MAIN,
    scope: { kind: 'all' },
    ticked: [],
    error: false,
  };
}

export const openFire = (now: Now): Now =>
  canStep(now) ? { ...now, open: fireOpens(roomOf(shownOf(now))), result: null, keeps: null } : now;

export function changeFire(now: Now, change: Partial<FireAsk>): Now {
  const { open } = now;

  return open?.kind === 'fire' && now.sent == null
    ? { ...now, open: { ...open, ...change, error: false } }
    : now;
}

export function tick(now: Now, table: string): Now {
  if (now.open?.kind !== 'fire') return now;
  const { ticked } = now.open;

  return changeFire(now, {
    ticked: ticked.includes(table) ? ticked.filter((one) => one !== table) : [...ticked, table],
  });
}

/** Sends a step once: while it is unanswered nothing else can be sent, and what it was asked in stays open. */
function send(now: Now, step: Step, targets: readonly string[], ask: FireAsk | null): Now {
  const sent: Sent = { step, targets, stage: 'sent', ask, before: shownOf(now) };

  return { ...now, result: null, kept: null, sent, keeps: sent };
}

const unasked = ({ open }: Now) =>
  open?.kind === 'fire' || open?.kind === 'confirm' ? null : open;

export const isGoing = (now: Now) => now.sent?.stage === 'sent' && unasked(now) !== now.open;

export function sendStep(now: Now, step: Step): Now {
  if (!canStep(now)) return now;
  if (step !== 'fire') return send(now, step, [], null);
  if (now.open?.kind !== 'fire') return now;
  const { course, scope, ticked } = now.open;
  const ask: FireAsk = { course, scope, ticked };
  const targets = targetsOf(shownOf(now), ask);
  if (targets.length === 0 && scope.kind === 'choose')
    return { ...now, open: { ...now.open, error: true } };

  return send(now, 'fire', targets, ask);
}

function act(world: World, sent: Sent, at: string, only?: readonly string[]) {
  if (sent.step === 'fire' && sent.ask != null) return fire(world, sent.ask, at, only);
  const does = { start, next: moveOn, end, fire: (one: World) => one }[sent.step];

  return { world: does(world, at), result: null };
}

const answered = { sent: null, kept: null } as const;

/** The answer to a step, or the moment it is clear that none will come. */
export function answer(now: Now, at: string): Now {
  const { sent } = now;
  if (sent == null || sent.stage !== 'sent') return now;
  const [to = 'done', ...answers] = now.answers;
  const next = { ...now, answers, open: unasked(now) };
  if (to === 'lostUndone') return { ...next, sent: { ...sent, stage: 'checking' } };
  if (to === 'refused')
    return {
      ...next,
      ...answered,
      keeps: null,
      result: { kind: 'refused', step: sent.step, table: sent.targets[0] ?? null },
    };
  const only = to === 'lostPartly' ? sent.targets.slice(0, 1) : undefined;
  const { world, result } = act(now.server, sent, at, only);
  if (to !== 'done') return { ...next, server: world, sent: { ...sent, stage: 'checking' } };

  return {
    ...next,
    ...answered,
    server: world,
    keeps: null,
    result:
      result == null || sent.ask == null
        ? null
        : { kind: 'fired', course: sent.ask.course, scope: sent.ask.scope, ...result },
  };
}

export const readsNow = (now: Now) =>
  now.sent?.stage === 'checking' && (!isOnline(now) || now.reads[0] !== 'held');

/** The room as it is, read after a lost answer, which takes a connection; the step itself is never sent again. */
export function read(now: Now): Now {
  const { sent } = now;
  if (sent?.stage !== 'checking') return now;
  if (!isOnline(now)) return { ...now, sent: { ...sent, stage: 'unknown' } };
  const [to = 'done', ...reads] = now.reads;
  if (to === 'held') return now;
  if (to === 'failed') return { ...now, reads, sent: { ...sent, stage: 'unknown' } };

  return { ...now, ...answered, reads, result: found(now, sent) };
}

function found(now: Now, sent: Sent): Result | null {
  const before = shownOf(now);
  const room = roomOf(now.server);
  const course = now.server.course;
  const { ask } = sent;
  if (sent.step === 'fire' && ask != null) {
    const tables = sent.targets.filter((key) =>
      room.tables.some((table) => table.key === key && isFiredAt(table, ask.course)),
    );

    return tables.length === 0 ? null : { kind: 'found', step: 'fire', course: ask.course, tables };
  }

  return before.course === course && before.phase === now.server.phase
    ? null
    : { kind: 'found', step: sent.step, course, tables: [] };
}

export const checkAgain = (now: Now): Now =>
  isOnline(now) && now.sent?.stage === 'unknown'
    ? { ...now, sent: { ...now.sent, stage: 'checking' } }
    : now;

export interface Steps {
  start: boolean;
  fire: 'course' | 'another' | null;
  next: boolean;
  end: boolean;
}

export function stepsOf(now: Now): Steps {
  const world = shownOf(now);
  const room = roomOf(world);
  const on = room.phase === 'on' && world.manage;
  const left = room.course == null ? 0 : stillToFire(room, room.course.id);
  const other = room.courses.some((one) => stillToFire(room, one.id) > 0);

  return {
    start: room.phase === 'notStarted' && world.menu && world.happening && world.manage,
    fire: !on ? null : left > 0 ? 'course' : other ? 'another' : null,
    next: on && !isLastCourse(room),
    end: on && isLastCourse(room),
  };
}

export function passes(now: Now, at: string): Now {
  const until = now.server.suggests?.heldUntil;
  const server =
    until != null && Date.parse(until) <= Date.parse(at)
      ? { ...now.server, suggests: { heldUntil: null } }
      : now.server;
  const same = Math.floor(Date.parse(now.at) / 60_000) === Math.floor(Date.parse(at) / 60_000);

  return same && server === now.server ? now : { ...now, at, server };
}

export const notYet = (now: Now, at: string): Now =>
  canStep(now) ? withServer(now, holdBack(now.server, at)) : now;

export const notNow = (now: Now): Now =>
  canStep(now) ? withServer(now, { ...now.server, prompt: false }) : now;

export function fireSuggested(now: Now): Now {
  const next = nextCourse(roomOf(shownOf(now)));
  if (next == null || !isCourse(next.id) || !canStep(now)) return now;

  const ask: FireAsk = { course: next.id, scope: { kind: 'all' }, ticked: [] };

  return send(now, 'fire', targetsOf(shownOf(now), ask), ask);
}

export const threshold = (now: Now, course: Course, by: 1 | -1): Now =>
  isOnline(now) ? withServer(now, stepThreshold(now.server, course, by)) : now;

export const close = (now: Now): Now =>
  isGoing(now)
    ? now
    : {
        ...now,
        open:
          now.open?.kind === 'runOut' && now.open.over != null
            ? { kind: 'runOut', over: null }
            : null,
        queue: cancelBuild(now.queue),
        failed: null,
      };

export const pause = (now: Now, tray: string, at: string): Now =>
  isOnline(now)
    ? withServer({ ...now, failed: null }, pauseTray(now.server, tray, at))
    : { ...now, failed: 'pause' };

export const give = (now: Now, tray: string, to: string): Now =>
  isOnline(now)
    ? withServer({ ...now, open: null, failed: null }, giveTray(now.server, tray, to))
    : { ...now, failed: 'give' };

export const move = (now: Now, section: string, key: string, to: QueueMove): Now =>
  isOnline(now)
    ? {
        ...withServer(now, moveTable(now.server, section, key, to)),
        queue: { ...now.queue, notice: null },
      }
    : { ...now, queue: { ...now.queue, notice: { kind: 'offline' } } };

export function build(now: Now, section: string): Now {
  const of = boardOf(shownOf(now)).sections.find((one) => one.id === section);

  return of == null ? now : { ...now, queue: startBuild(now.queue, of, isOnline(now)) };
}

export const pick = (now: Now, key: string): Now => ({ ...now, queue: pickPlace(now.queue, key) });
export const leaveBuild = (now: Now): Now => ({ ...now, queue: cancelBuild(now.queue) });

/** The queue as it was built; somebody else's change since then stands, and is said. */
export function save(now: Now): Now {
  const { build: built } = now.queue;
  const queue = built == null ? null : now.server.queues[built.section];
  if (built == null || queue == null || built.picked.length === 0) return now;
  if (!isOnline(now)) return { ...now, queue: { ...now.queue, notice: { kind: 'offline' } } };
  if (queue.version !== built.version)
    return {
      ...now,
      queue: {
        ...now.queue,
        build: null,
        notice: { kind: 'conflict', section: built.section, by: queue.by },
      },
    };

  return {
    ...withServer(
      now,
      saveQueue(now.server, built.section, builtQueue(queue.places, built.picked)),
    ),
    queue: { ...now.queue, build: null, notice: null },
  };
}

export const choose = (now: Now, guest: string, dish: string | null, at: string): Now =>
  isOnline(now)
    ? withServer(
        { ...now, open: { kind: 'runOut', over: null }, failed: null },
        chooseFor(now.server, [guest], dish, at),
      )
    : { ...now, failed: 'choice' };

export const chooseAll = (now: Now, choice: Bulk, at: string): Now =>
  isOnline(now)
    ? withServer(
        { ...now, open: { kind: 'runOut', over: null }, failed: null },
        choice.ask ? askEach(now.server, at) : serveAll(now.server, choice.with, at),
      )
    : { ...now, failed: 'choice' };

export const askOne = (now: Now, guest: string, at: string): Now =>
  isOnline(now)
    ? withServer({ ...now, failed: null }, askGuests(now.server, [guest], at))
    : { ...now, failed: 'choice' };

export const available = (now: Now): Now =>
  isOnline(now)
    ? withServer({ ...now, open: null, failed: null }, markAvailable(now.server))
    : { ...now, failed: 'choice' };

export const sortBy = (now: Now, key: RoomSortKey): Now => ({
  ...now,
  sort: pressSort(now.sort, key),
});

const LOST: Readonly<Record<Answer, Answer>> = {
  done: 'lost',
  refused: 'lostUndone',
  lost: 'lost',
  lostUndone: 'lostUndone',
  lostPartly: 'lostPartly',
};

/** The connection goes, and with it the answer to a step that is on its way. */
export function dropOffline(now: Now, at: string): Now {
  if (!isOnline(now)) return now;
  const [to = 'done', ...rest] = now.answers;
  const answers = now.sent?.stage === 'sent' ? [LOST[to], ...rest] : now.answers;

  return { ...now, answers, kept: shownOf(now), offlineSince: at };
}

export const comeBack = (now: Now): Now => ({
  ...now,
  kept: null,
  offlineSince: null,
  failed: null,
  queue: now.queue.notice?.kind === 'offline' ? { ...now.queue, notice: null } : now.queue,
});
