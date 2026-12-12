/** Team (sc-36034): who the floor lead may move onto a section or a kitchen station, and what a move asks and leaves behind. Team changes who is on a station, and nothing else. */

export type TeamKind = 'section' | 'kitchen';

export type TeamMode = 'asWell' | 'instead';

export interface TeamStationRef {
  id: string;
  name: string;
}

export interface TeamPersonLike {
  id: string;
  name: string;
  you: boolean;
  stations: TeamStationRef[];
}

export interface TeamPlaceLike {
  id: string;
  kind: TeamKind;
  name: string;
  people: TeamPersonLike[];
}

export interface TeamHereLike extends TeamPersonLike {
  works: TeamKind[];
  tray: { table: string } | null;
}

export interface TeamReadLike {
  places: TeamPlaceLike[];
  here: TeamHereLike[];
}

export const TEAM_MOST = 2;

/** The people in Here whose access works the place, those on no station first. Someone on one station is not offered on it; someone on two is, since Instead there undoes an As well. */
export function teamCandidates<H extends TeamHereLike>(
  read: { places: TeamPlaceLike[]; here: H[] },
  placeId: string,
): H[] {
  const place = read.places.find((one) => one.id === placeId);
  if (place == null) return [];
  const able = read.here.filter(
    (one) =>
      one.works.includes(place.kind) &&
      (one.stations.length >= TEAM_MOST || !one.stations.some((s) => s.id === placeId)),
  );

  return [
    ...able.filter((one) => one.stations.length === 0),
    ...able.filter((one) => one.stations.length > 0),
  ];
}

/** On no station there is no question; on two it is Instead only; on one it is what the lead chose, As well until they choose Instead. */
export function teamModeOf(person: TeamPersonLike, chosen: TeamMode): TeamMode | null {
  if (person.stations.length === 0) return null;
  if (person.stations.length >= TEAM_MOST) return 'instead';

  return chosen;
}

export function teamModes(person: TeamPersonLike): readonly TeamMode[] {
  if (person.stations.length === 0) return [];

  return person.stations.length >= TEAM_MOST ? ['instead'] : ['asWell', 'instead'];
}

/** The stations a move takes the person off on Instead: all of theirs but the one they are put on. */
export function teamLeft(person: TeamPersonLike, placeId: string): TeamStationRef[] {
  return person.stations.filter((station) => station.id !== placeId);
}

export function teamEmptied(
  read: { places: TeamPlaceLike[] },
  person: TeamPersonLike,
  placeId: string,
  mode: TeamMode | null,
): TeamStationRef[] {
  if (mode !== 'instead') return [];

  return person.stations.filter((station) => {
    if (station.id === placeId) return false;
    const place = read.places.find((one) => one.id === station.id);

    return place == null || place.people.every((one) => one.id === person.id);
  });
}

/** What the API is sent: `instead` null for someone on no station, who is asked nothing. */
export function teamMoveOf(
  person: TeamPersonLike,
  placeId: string,
  chosen: TeamMode,
): { person: string; station: string; instead: boolean | null; seen: string[] } {
  const mode = teamModeOf(person, chosen);

  return {
    person: person.id,
    station: placeId,
    instead: mode == null ? null : mode === 'instead',
    seen: person.stations.map((one) => one.id),
  };
}

export function teamPeopleCount(read: { places: TeamPlaceLike[] }): number {
  return new Set(read.places.flatMap((place) => place.people.map((one) => one.id))).size;
}

/** The moved person's one line: the station added, and the one kept as well; null when nothing was added. */
export function movedTo(
  before: readonly TeamStationRef[],
  after: readonly TeamStationRef[],
): { to: TeamStationRef; asWellAs: TeamStationRef | null } | null {
  const was = new Set(before.map((one) => one.id));
  const added = after.find((one) => !was.has(one.id));
  if (added == null) return null;
  const kept = after.find((one) => one.id !== added.id && was.has(one.id)) ?? null;

  return { to: added, asWellAs: kept };
}
