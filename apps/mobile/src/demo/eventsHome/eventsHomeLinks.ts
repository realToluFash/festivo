import { type StateName, isStateName } from './eventsHomeStates.ts';

/** What opens the look Events had before sc-204075, which keeps its own states there. */
export const OLDER = ['deleted', 'switcher', 'reach', 'sidebar'] as const;

export type EventsLink = Partial<Record<(typeof OLDER)[number] | 'state' | 'words' | 'n', string>>;

/** The state a link opens in the approved look, or null for the older one. */
export function eventsStateOf(link: EventsLink): StateName | null {
  if (OLDER.some((name) => link[name] != null)) return null;
  if (isStateName(link.state)) return link.state;

  return link.state == null ? 'upcomingTab' : null;
}
