import {
  type FireState,
  type FireTable,
  OFFLINE_LINE,
  isFired,
  openFire,
} from './ServiceFireModel.ts';
import { type Room, type RoomTable, SECTIONS } from './ServiceRoomModel.ts';

export const ELSEWHERE =
  'Firing and moving the room on are sc-4009’s, in their own demo (/demo/service-fire).';

const COURSES = ['Starter', 'Main course', 'Dessert'];
const STARTER_AT = '20:31';

function fireTable(t: RoomTable, current: number, since: string): FireTable {
  const here = t.seats.filter((seat) => seat.state !== 'Not here yet');

  return {
    name: `Table ${t.n}`,
    section: t.section,
    seated: t.covers,
    arrived: here.length,
    fired: {
      0: STARTER_AT,
      ...(t.has.notFired === true ? {} : { [current]: t.firedAt ?? since }),
    },
    served: here.filter((seat) => seat.state === 'Served').length,
    owed: t.seats.some((seat) => seat.owed.length > 0),
  };
}

/** The wedding's dinner as sc-4009's Fire sheet reads it. Every other room of this demo keeps the note that names that demo, so it has no sheet. */
export function roomFire(r: Room): FireState | null {
  if (r.name !== 'weddingDinner') return null;
  const current = r.sitting.number - 1;
  const since = r.sitting.line?.since ?? r.sitting.now;

  return {
    phase: 'on',
    paused: false,
    menu: true,
    manage: r.manage,
    online: r.strip !== 'offline',
    current,
    since,
    tables: r.tables.map((t) => fireTable(t, current, since)),
    thresholds: [],
    notYetUntil: null,
    runStarted: false,
    promptDone: true,
    fire: r.fire,
    confirm: null,
    thresholdsOpen: false,
    result: r.fired,
    offlineTried: false,
    refusing: false,
    refusal: null,
    say: '',
    meal: { courses: COURSES, sections: SECTIONS.map((section) => section.id), now: r.sitting.now },
  };
}

export function fireOpened(r: Room): Room {
  const s = roomFire(r);
  if (s == null || !s.manage) return r;
  if (!s.online) return { ...r, say: OFFLINE_LINE };

  return { ...r, fire: openFire(s).fire, fired: [], say: '' };
}

function firedNow(t: RoomTable, at: string): RoomTable {
  return {
    ...t,
    has: { kitchen: true },
    firedAt: at,
    seats: t.seats.map((seat) =>
      seat.state === 'Not fired yet' ? { ...seat, state: 'Waiting on the kitchen' } : seat,
    ),
  };
}

/** What the sheet did, taken back into the room: its choice as it stands, each table it fired now waiting on the kitchen, and what it said. A later course moves the room on, which this room leaves to sc-4009's demo as Next course does. */
export function fireApplied(r: Room, next: FireState): Room {
  const was = roomFire(r);
  if (was == null) return r;
  if (next.current !== was.current) return { ...r, fire: null, fired: [ELSEWHERE], say: ELSEWHERE };
  const before = new Set(was.tables.filter((t) => isFired(t, was.current)).map((t) => t.name));
  const now = new Set(
    next.tables.filter((t) => isFired(t, was.current) && !before.has(t.name)).map((t) => t.name),
  );

  return {
    ...r,
    tables:
      now.size === 0
        ? r.tables
        : r.tables.map((t) => (now.has(`Table ${t.n}`) ? firedNow(t, r.sitting.now) : t)),
    fire: next.fire,
    fired: next.result,
    say: next.say,
  };
}
