/** What the Roster is opened with from Paste a list (sc-209812): how many people it added, 0 when it was cancelled. */
export interface RosterArrival {
  pasted: number;
}

export function rosterArrival(state: unknown): number | null {
  const pasted =
    typeof state === 'object' && state != null ? (state as Partial<RosterArrival>).pasted : null;

  return typeof pasted === 'number' ? pasted : null;
}
