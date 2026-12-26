/** What is left of a toast's lifetime counted from when it first showed, so drawing it again in another layer does not start it over (sc-186625). */
export function toastLeft(lifetime: number, since: number | undefined, now: number): number {
  return since == null ? lifetime : Math.max(0, lifetime - (now - since));
}
