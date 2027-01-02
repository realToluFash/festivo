import { linkedPath } from '../linkedPath.ts';
import { type Route, isOpener, overOf } from './openedFrom.ts';

type Keyed = Route & { key?: string };

const outside = new Set<string>();
let awaited: { path: string; known: ReadonlySet<string | undefined> } | null = null;

/** Where a link goes inside the demo, or null where it goes elsewhere in the app. */
function pathOf(link: string): string | null {
  const path = linkedPath(link).split(/[?#]/u)[0] ?? '';
  const inside = /^\/demo(?:\/(.*?))?\/*$/u.exec(path);

  return inside == null ? null : (inside[1] ?? '');
}

const isGroup = (segment: string): boolean => /^\(.*\)$/u.test(segment);

/** The path a page stands at: the router names it by its file, as `events/index` or `events/[id]`. */
function standsAt({ name, params }: Route): string {
  const given = (params ?? {}) as Record<string, unknown>;

  return name
    .split('/')
    .map((segment) => {
      const param = /^\[(.+)\]$/u.exec(segment)?.[1];

      return param == null ? segment : String(given[param] ?? segment);
    })
    .filter((segment, at, all) => !(segment === 'index' && at === all.length - 1))
    .join('/');
}

function mark({ key, name }: Keyed): void {
  if (key != null && !isOpener(name)) outside.add(key);
}

/** Called with the pages open as a link from outside the app arrives. It opens a page of its own, or the one in front again where that stands at its path. */
export function linkArrived(link: string, routes: readonly Keyed[]): void {
  awaited = null;
  const path = pathOf(link);
  const front = routes.at(-1);
  if (path == null || front == null) return;
  if (standsAt(front) === path) mark(front);
  else awaited = { path, known: new Set(routes.map(({ key }) => key)) };
}

/** The first page to open since the link is the link's only where it stands at its path. A group of steps names no path of its own. */
function settle(routes: readonly Keyed[]): void {
  if (awaited == null) return;
  const { path, known } = awaited;
  const opened = routes.find(({ key }) => !known.has(key));
  if (opened == null) return;
  awaited = null;
  if (isGroup(opened.name) || standsAt(opened) === path) mark(opened);
}

/** Called each time the demo's pages change. A change that opens no page ends the wait: the link was refused, or went to a page already open. */
export function pagesChanged(routes: readonly Keyed[]): void {
  settle(routes);
  awaited = null;
}

/** The pages open, each one a link from outside opened saying so, as its link cannot: a press in the app has the same address (sc-190507). */
export function withOutside<R extends Keyed>(routes: readonly R[]): readonly R[] {
  settle(routes);
  if (outside.size === 0) return routes;

  return routes.map((route) =>
    route.key != null && outside.has(route.key) && overOf(route) == null
      ? { ...route, params: { ...route.params, over: 'outside' } }
      : route,
  );
}
