import type { Section, Summary, Waiter } from './HowItsGoingModel.ts';
import { NOTHING_DUE, type QueueState, fresh } from '../queue/QueueModel.ts';

/** Sections' counts when nobody is due (sc-223966): Mains, where Section A is all served, then Dessert, where nobody there is due. */
export type CountsCourse = 'Mains' | 'Dessert';

export const DESSERT_SINCE = '20:24';

/** Whether a section has guests due on the current course: without any, "0 of 0" and "0 left each" say nothing. */
export function hasDue(sec: Pick<Section, 'due'>): boolean {
  return sec.due > 0;
}

function section(
  id: Section['id'],
  people: number,
  served: number,
  due: number,
  leftEach: number,
  toServe: number,
): Section {
  return { id, name: `Section ${id}`, people, served, due, behind: false, leftEach, toServe };
}

const SECTIONS: Record<CountsCourse, readonly Section[]> = {
  Mains: [
    section('C', 0, 0, 10, 0, 10),
    section('B', 2, 16, 46, 15, 28),
    section('D', 1, 0, 8, 8, 8),
    section('A', 1, 8, 8, 0, 0),
    section('E', 1, 0, 0, 0, 0),
  ],
  Dessert: [
    section('B', 2, 0, 46, 23, 46),
    section('D', 1, 0, 8, 8, 8),
    section('A', 1, 0, 0, 0, 0),
    section('C', 0, 0, 0, 0, 0),
    section('E', 1, 0, 0, 0, 0),
  ],
};

const ON: readonly (readonly [string, Section['id']])[] = [
  ['Kunle Ajayi', 'A'],
  ['Funmi Bakare', 'B'],
  ['Grace Udo', 'B'],
  ['Chidi Okafor', 'D'],
  ['Yinka Hassan', 'E'],
];

function waiters(course: CountsCourse): Waiter[] {
  return ON.map(([name, home]) => ({
    name,
    home,
    asWell: null,
    tray:
      course === 'Mains' && name === 'Funmi Bakare'
        ? { table: 'Table 9', section: 'B', plates: 2, stage: 'On its way', pausedBy: null }
        : null,
  }));
}

const DISHED: Record<CountsCourse, readonly (readonly [string, string, string])[]> = {
  Mains: [
    ['Jollof rice', 'Rice · Jollof', 'Bisi Okon'],
    ['Chicken', 'Grill', 'Tayo Bamidele'],
  ],
  Dessert: [['Ice cream', 'Dessert table', 'Ada Nnaji']],
};

export function countsSummary(course: CountsCourse): Summary {
  const sections = SECTIONS[course].map((sec) => ({ ...sec }));
  const total = (of: 'served' | 'due' | 'toServe') => sections.reduce((n, x) => n + x[of], 0);
  const mains = course === 'Mains';

  return {
    course: {
      name: course,
      served: total('served'),
      due: total('due'),
      onTray: mains ? 2 : 0,
      kitchen: 0,
      toServe: total('toServe'),
      notHere: 6,
      choice: 0,
    },
    sections,
    waiters: waiters(course),
    kitchen: DISHED[course].map(([item, station, people]) => ({
      item,
      station,
      people,
      state: 'Ready',
      readyIn: null,
      heldUpMin: null,
      waiting: 0,
    })),
    alerts: mains
      ? [
          {
            id: 'nobody:Section C',
            kind: 'nobody',
            title: 'Nobody on Section C',
            sub: 'Its guests are in “To serve”',
            flag: '',
            button: 'Team',
            table: '',
            waiter: '',
          },
        ]
      : [],
    earlier: [
      ...(mains ? [] : [{ course: 'Mains', served: 72, due: 72, minutes: 12 }]),
      { course: 'Pepper soup', served: 191, due: 191, minutes: 28 },
      { course: 'Small chops', served: 190, due: 190, minutes: 22 },
    ],
  };
}

const DUE_IN_PART: Partial<Record<Section['id'], string>> = { A: 'Table 2', D: 'Table 15' };

/** The same sections' queues. A move to Dessert keeps the section shown and each queue's order. */
export function countsQueue(course: CountsCourse, from: QueueState | null = null): QueueState {
  const s = fresh();
  for (const id of ['A', 'B', 'C', 'D'] as const)
    for (const name of s.queues[id]) {
      const p = s.places[name];
      if (p == null) continue;
      const only = DUE_IN_PART[id];
      const due =
        course === 'Mains'
          ? only == null || name === only
          : id === 'B' || (id === 'D' && name === only);
      if (!due)
        Object.assign(p, NOTHING_DUE, {
          servedEarlier: course === 'Dessert' && (only == null || name === only),
        });
      else if (course === 'Dessert' || id === 'D')
        Object.assign(p, NOTHING_DUE, { total: p.total, toServe: p.total });
    }

  return {
    ...s,
    course,
    ...(from == null ? {} : { selected: from.selected, queues: from.queues, online: from.online }),
  };
}
