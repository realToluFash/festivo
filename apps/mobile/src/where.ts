let here: string | null = null;
let hereWithQuery: string | null = null;

/** The screen the person is on, null on Today: read by a change heard back in the foreground, which restarts onto it. The query rides along for a link that opens the place already showing. */
export function noteWhere(path: string, query = ''): void {
  here = path === '/' ? null : path;
  hereWithQuery = query === '' ? here : `${path}?${query}`;
}

export function whereNow(): string | null {
  return here;
}

export function wherePlaceNow(): string | null {
  return hereWithQuery;
}

/** The query alone: `useGlobalSearchParams` also returns the route's own segments (`id` of `[id]`), which are in the path already. */
export function searchOf(
  params: Record<string, string | string[] | undefined>,
  segments: readonly string[],
): string {
  const own = new Set(
    segments.flatMap((segment) => {
      const named = /^\[(?:\.\.\.)?(.+)\]$/u.exec(segment);
      return named?.[1] == null ? [] : [named[1]];
    }),
  );

  return new URLSearchParams(
    Object.entries(params)
      .filter(([key]) => !own.has(key))
      .flatMap(([key, value]) =>
        (Array.isArray(value) ? value : [value]).flatMap((one): [string, string][] =>
          one == null ? [] : [[key, one]],
        ),
      ),
  ).toString();
}
