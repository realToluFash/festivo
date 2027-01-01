import type { Role } from './events.ts';

const SAYS: Readonly<Record<Role, readonly [title: string, what: string]>> = {
  waiter: [
    'Two events: the waiter',
    'Two taps wait to send at the wedding. Go back, open your other event, and nothing of theirs is there; come back and they still wait',
  ],
  disher: [
    'Two events: the disher',
    'The Not sent box stays with the wedding. The other event’s Table 9 has its own guests',
  ],
  lead: [
    'Two events: the floor lead',
    'The last Fire and the alerts stay with the wedding. The other event has not started',
  ],
};

export const SERVICE_EVENTS_BOARDS = (Object.keys(SAYS) as Role[]).map((role) => {
  const [title, what] = SAYS[role];

  return { title, what, href: `/demo/service-events?state=${role}` as const };
});
