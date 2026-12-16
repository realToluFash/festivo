/** Whether a failed read shows "The messages did not load." in place of what it read: only when none of it has ever loaded. What has loaded stays, and a message the host has just sent counts as loaded, from Send's answer (Decided, 8 Dec, sc-138230). */
export function showsFailedRead(read: {
  failed: boolean;
  ids: readonly string[];
  loaded: readonly (string | null | undefined)[];
}): boolean {
  return read.failed && read.ids.length > 0 && !read.ids.some((id) => read.loaded.includes(id));
}
