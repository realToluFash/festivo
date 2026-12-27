import type { Guest } from '../guestList/guestListRules.ts';

export interface CountedGroup {
  id: string;
  name: string;
  people: number;
}

/** The event's groups with everybody in each, companions too. A group is its name here, as the guest list holds it. */
export function groupsOf(guests: readonly Guest[]): CountedGroup[] {
  const people = new Map<string, number>();
  for (const { group, companions } of guests)
    if (group != null) people.set(group, (people.get(group) ?? 0) + 1 + companions.length);

  return [...people].map(([name, count]) => ({ id: name, name, people: count }));
}
