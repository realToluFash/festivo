import { HOT, SUNDAY, WEDDING, at } from '../serviceNext/nextEvening.ts';

export const ROLES = ['waiter', 'disher', 'lead'] as const;
export type Role = (typeof ROLES)[number];
export type EventKey = 'wedding' | 'sunday';

export const roleOf = (key: string | undefined): Role =>
  ROLES.find((role) => role === key) ?? 'waiter';
export const otherOf = (event: EventKey): EventKey => (event === 'wedding' ? 'sunday' : 'wedding');

/** One person's night at an event, as the roster has it. */
export interface Night {
  event: string;
  job: string;
  /** The station they dish at, which is their way in. */
  station: string | null;
  starts: string;
  ends: string;
  clockedIn: string;
  /** The floor lead has no lead. */
  led: boolean;
}

const EVENTS: Readonly<Record<EventKey, string>> = { wedding: WEDDING, sunday: SUNDAY };
const JOBS: Readonly<Record<Role, Pick<Night, 'job' | 'station' | 'led'>>> = {
  waiter: { job: 'Waiter', station: null, led: true },
  disher: { job: HOT.name, station: HOT.name, led: true },
  lead: { job: 'Floor lead', station: null, led: false },
};

export const nightOf = (role: Role, event: EventKey): Night => ({
  ...JOBS[role],
  event: EVENTS[event],
  starts: at('18:00'),
  ends: at('23:30'),
  clockedIn: at('18:31'),
});
