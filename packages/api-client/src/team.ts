/** Team (sc-36034): service.manage's tab, where the floor lead moves someone in Here onto a section or a kitchen station mid-service. */

export type TeamPlaceKind = 'section' | 'kitchen';

export interface TeamStation {
  id: string;
  name: string;
}

export interface TeamPerson {
  id: string;
  name: string;
  you: boolean;
  stations: TeamStation[];
}

export interface TeamPlace {
  id: string;
  kind: TeamPlaceKind;
  name: string;
  people: TeamPerson[];
}

export interface TeamHere extends TeamPerson {
  /** The halves of the service their access works: a section needs the floor, a kitchen station the pass. */
  works: TeamPlaceKind[];
  tray: { table: string } | null;
}

export interface TeamRead {
  /** Tonight's sections in the seating plan's order, then the kitchen in the walking order, the Pass first. */
  places: TeamPlace[];
  here: TeamHere[];
}

/** What a move answers: Team as it is now, or a 409 naming who moved the person first and where they are. */
export type TeamMoveResult =
  | { kind: 'moved'; team: TeamRead }
  | { kind: 'beaten'; by: string | null; stations: TeamStation[] };

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value != null;
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function stationsOf(value: unknown): TeamStation[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((one) => {
    if (!isRaw(one)) return [];
    const id = text(one.id);
    const name = text(one.name);

    return id == null || name == null ? [] : [{ id, name }];
  });
}

function personOf(one: unknown): TeamPerson | null {
  if (!isRaw(one)) return null;
  const id = text(one.id);
  const name = text(one.name);

  return id == null || name == null
    ? null
    : { id, name, you: one.you === true, stations: stationsOf(one.stations) };
}

const KINDS: readonly TeamPlaceKind[] = ['section', 'kitchen'];
const kindOf = (value: unknown): TeamPlaceKind | null =>
  KINDS.find((kind) => kind === value) ?? null;

export function teamOf(raw: unknown): TeamRead {
  const read = isRaw(raw) ? raw : {};
  const places = (Array.isArray(read.places) ? read.places : []).flatMap((one): TeamPlace[] => {
    if (!isRaw(one)) return [];
    const id = text(one.id);
    const name = text(one.name);
    const kind = kindOf(one.kind);
    if (id == null || name == null || kind == null) return [];
    const people = (Array.isArray(one.people) ? one.people : []).flatMap((person) => {
      const read = personOf(person);

      return read == null ? [] : [read];
    });

    return [{ id, kind, name, people }];
  });
  const here = (Array.isArray(read.here) ? read.here : []).flatMap((one): TeamHere[] => {
    const person = personOf(one);
    if (person == null || !isRaw(one)) return [];
    const works = (Array.isArray(one.works) ? one.works : []).flatMap((kind) => {
      const read = kindOf(kind);

      return read == null ? [] : [read];
    });
    const table = isRaw(one.tray) ? text(one.tray.table) : null;

    return [{ ...person, works, tray: table == null ? null : { table } }];
  });

  return { places, here };
}

export function beatenOf(problem: Raw): { by: string | null; stations: TeamStation[] } {
  const by = isRaw(problem.movedBy) ? text(problem.movedBy.name) : null;

  return { by, stations: stationsOf(problem.stations) };
}
