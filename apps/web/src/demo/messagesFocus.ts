/** The element a focus key names; a row that is gone gives the Messages title instead (sc-131250). */
export function focusTarget(root: ParentNode, key: string): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>(`[data-focus="${key}"]`) ??
    (key.startsWith('row:') ? root.querySelector<HTMLElement>('[data-focus="title"]') : null)
  );
}

/** A message's bubble, by its place in the inbox's `outs`. */
export function saidKey(at: number): string {
  return `said:${at}`;
}
