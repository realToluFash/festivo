import { W } from '../whosHere/WhosHereModel.ts';
import {
  type Staffer,
  cover,
  staffFacts,
  staffNames,
  standsIn,
  timeWords,
  vacancies,
} from './overviewStagesRules.ts';

export type Standing = 'need' | 'part' | 'full';

export const STANDING_WORDS: Record<Standing, string> = {
  need: 'Unstaffed',
  part: 'Partially staffed',
  full: 'Fully staffed',
};

export const PANEL_WORDS = {
  everyoneElse: 'Everyone else here',
  noStation: 'No station',
  whatItDoes: 'What this move does',
  cancel: 'Cancel',
} as const;

export interface Count {
  here: number;
  due: number;
}

function standingOf({ here, due }: Count): Standing {
  return here === 0 ? 'need' : here < due ? 'part' : 'full';
}

/** A station's people here of the places it has: those here, those due and not here, and the places left by people moved off it. Somebody standing in fills one of those places, and leaves none behind when they move on. A station a move emptied has one place open, however many were moved off it, unless somebody is still due there. */
export function stationCount(staff: readonly Staffer[], station: string, now: string): Count {
  const here = staff.filter((one) => one.here && one.station === station);
  const due = staffFacts(staff, now).notHere.map((one) => one.id);
  const absent = staff.filter((one) => one.station === station && due.includes(one.id)).length;
  const away = staff.filter((one) => one.home === station && one.station !== station).length;
  const emptied = staff.some((one) =>
    one.movedOff.some((off) => off.station === station && off.emptied),
  );
  const left = emptied && absent === 0 ? Number(away > 0 || here.length === 0) : away;
  const covering = Math.min(here.filter(standsIn).length, absent + left);

  return { here: here.length, due: here.length - covering + absent + left };
}

export interface Candidate {
  id: string;
  name: string;
  line: string;
  warnings: readonly string[];
  heard: string;
}

export interface CoverPanel {
  station: string;
  title: string;
  line: string;
  candidates: readonly Candidate[];
}

function countWords({ here, due }: Count): string {
  return `${here} of ${due}`;
}

/** Cover's panel for a station with nobody on it: who it waits on or who was moved off it, then everyone else here, the moves that cost nothing first and the ones that leave a station with nobody or without its lead last. Null where the station has nobody missing: a station somebody is covering for an absent person can still take another. */
export function coverPanelOf(
  staff: readonly Staffer[],
  station: string,
  now: string,
  zone: string,
): CoverPanel | null {
  const names = staffNames(staff);
  const empty = vacancies(staff, now).find((one) => one.station === station);
  const absent = staffFacts(staff, now).notHere.map((one) => one.id);
  const target =
    empty == null
      ? staff.find((one) => one.station === station && absent.includes(one.id))
      : staff.find((one) => one.id === empty.due?.id);
  const waits =
    empty?.moved != null
      ? `${empty.moved.name} was moved to ${empty.moved.to} at ${timeWords(empty.moved.at, zone)}`
      : target == null
        ? null
        : `${whoAndJob(target, names)} · ${timeWords(target.starts, zone)} to ${timeWords(target.ends, zone)}`;
  if (waits == null) return null;
  const ranked = staff
    .filter((one) => one.here && one.station !== station)
    .map((one) => {
      const count = one.station == null ? null : stationCount(staff, one.station, now);
      const leads = one.station != null && one.leads === one.station;
      const alone = count?.here === 1;
      const line =
        one.station == null || count == null
          ? PANEL_WORDS.noStation
          : `${one.station} · ${countWords(count)} here`;
      const warnings = [
        ...(leads && one.station != null ? [W.leads(one.station)] : []),
        ...(alone && one.station != null ? [W.leaves(one.station)] : []),
      ];

      return {
        rank: count == null ? 0 : alone || leads ? 3 : standingOf(count) === 'full' ? 1 : 2,
        on: count?.here ?? 0,
        row: {
          id: one.id,
          name: names.get(one.id)?.seen ?? one.name,
          line,
          warnings,
          heard: heardRow(names.get(one.id)?.heard ?? one.name, line, warnings),
        },
      };
    });

  return {
    station,
    title: W.cover(station),
    line: waits,
    candidates: ranked
      .sort(
        (one, other) =>
          one.rank - other.rank ||
          other.on - one.on ||
          one.row.name.localeCompare(other.row.name) ||
          one.row.id.localeCompare(other.row.id),
      )
      .map((one) => one.row),
  };
}

/** The line under the panel's title: a name nobody shares, then the job; a shared name as its full label, which carries the job. */
function whoAndJob(one: Staffer, names: ReturnType<typeof staffNames>): string {
  const seen = names.get(one.id)?.seen ?? one.name;

  return seen === one.name ? `${one.name} · ${one.job}` : seen;
}

function heardRow(name: string, line: string, warnings: readonly string[]): string {
  return [
    `${name}, ${line}.`,
    ...warnings.map((one) => (one.endsWith('.') ? one : `${one}.`)),
  ].join(' ');
}

export interface Change {
  station: string;
  before: string;
  after: string;
  was: string;
  becomes: string;
  standing: Standing;
  heard: string;
}

function changeOf(station: string, before: Count, after: Count, noLead: boolean): Change {
  const standing = standingOf(after);
  const becomes = `${STANDING_WORDS[standing]}${noLead ? ', no lead' : ''}`;
  const was = STANDING_WORDS[standingOf(before)];

  return {
    station,
    before: countWords(before),
    after: `${countWords(after)} here`,
    was,
    becomes,
    standing,
    heard: `${station}: ${countWords(before)}, then ${countWords(after)} here. ${was}, then ${becomes}.`,
  };
}

/** What a move does, before it is made: the station covered, then the one the person leaves, which still counts them among those due on it. Nobody chosen, or nobody who can be moved, changes nothing. */
export function coverChanges(
  staff: readonly Staffer[],
  station: string,
  id: string | null,
  now: string,
): readonly Change[] {
  const person = staff.find((one) => one.id === id);
  const moved = person == null ? null : cover(staff, person.id, station, now);
  if (person == null || moved == null) return [];
  const covered = changeOf(
    station,
    stationCount(staff, station, now),
    stationCount(moved.staff, station, now),
    false,
  );
  if (person.station == null) return [covered];

  return [
    covered,
    changeOf(
      person.station,
      stationCount(staff, person.station, now),
      stationCount(moved.staff, person.station, now),
      person.leads === person.station,
    ),
  ];
}

export function moveWords(staff: readonly Staffer[], station: string, id: string | null): string {
  return W.moveTo(station, id == null ? null : (staffNames(staff).get(id)?.seen ?? null));
}
