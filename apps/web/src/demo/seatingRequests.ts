/** A person's own Access, Other, or null: Can view never gets it, and nor does anyone the response left it out for. */
export function requestOf(
  ui: { readOnly: boolean; requests: Readonly<Record<string, string>> },
  who: string,
): string | null {
  const request = ui.readOnly ? '' : (ui.requests[who] ?? '').trim();

  return request === '' ? null : request;
}
