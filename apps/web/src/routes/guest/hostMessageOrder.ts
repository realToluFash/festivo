export function inMessageOrder<T extends { id: string; at: string; follows?: string | null }>(
  entries: readonly T[],
): T[] {
  const byTime = (left: T, right: T) =>
    Date.parse(left.at) - Date.parse(right.at) || left.id.localeCompare(right.id);
  const groups = new Map<string, { first: T; followUps: T[] }>();
  for (const entry of entries) {
    if (entry.follows == null) groups.set(entry.id, { first: entry, followUps: [] });
  }
  for (const entry of entries) {
    if (entry.follows != null) groups.get(entry.follows)?.followUps.push(entry);
  }

  return Array.from(groups.values(), ({ first, followUps }) => [first, ...followUps.sort(byTime)])
    .sort((left, right) => byTime(left.at(-1)!, right.at(-1)!))
    .flat();
}
