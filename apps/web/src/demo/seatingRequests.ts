import type { Party } from './seating.ts';

/** Who a pick seats: the lead and everyone with them, or only the companions once the lead has a seat. */
export function peopleOf(party: Party): string[] {
  return party.behind === true ? party.companions : [party.name, ...party.companions];
}

/** A person's own Access, Other, or null: Can view never gets it, and nor does anyone the response left it out for. */
export function requestOf(
  ui: { readOnly: boolean; requests: Readonly<Record<string, string>> },
  who: string,
): string | null {
  const request = ui.readOnly ? '' : (ui.requests[who] ?? '').trim();

  return request === '' ? null : request;
}
