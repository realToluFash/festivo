/** The element a focus key names; a row that is gone gives the Messages title instead (sc-131250). */
export function focusTarget(root: ParentNode, key: string): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>(`[data-focus="${key}"], [data-cancels="${key}"]`) ??
    (key.startsWith('row:') ? root.querySelector<HTMLElement>('[data-focus="title"]') : null)
  );
}

/** A message's bubble, by its place in the inbox's `outs`. */
export function saidKey(at: number): string {
  return `said:${at}`;
}

/** A counting message's Cancel, by the same place: every one of them also answers to `cancel`. */
export function cancelKey(at: number): string {
  return `cancel:${at}`;
}

/** The bubble or Cancel that has focus, by its key once the message at `gone` has left `outs`; null for that message's own, and for anything else. */
export function keyOnceGone(held: Element | null, gone: number): string | null {
  const key = held?.getAttribute('data-cancels') ?? held?.getAttribute('data-focus') ?? '';
  const [, kind, place] = /^(said|cancel):(\d+)$/.exec(key) ?? [];
  const at = Number(place);

  if (kind == null || at === gone) return null;

  return `${kind}:${at > gone ? at - 1 : at}`;
}
