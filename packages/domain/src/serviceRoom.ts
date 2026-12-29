import type { ServicePhase } from './serviceFreshness.ts';

/** Service's room as `GET /api/events/{id}/service` answers it (sc-4009): the phase, the course it is on, and which tables each course is fired at. */
export interface ServiceRoom {
  phase: ServicePhase;
  startedAt: string | null;
  endedAt: string | null;
  course: { id: string; name: string; number: number; since: string } | null;
  courses: ServiceRoomCourse[];
  tables: ServiceRoomTable[];
  sections: { id: string; name: string }[];
  suggestion: ServiceSuggestion | null;
  prompt: ServicePrompt | null;
}

export interface ServiceRoomCourse {
  id: string;
  name: string;
  number: number;
  suggestAt: number;
  firedAt: string | null;
}

export interface ServiceRoomTable {
  key: string;
  kind: string;
  /** Null for a block of single seats; its seats name it. */
  name: string | null;
  seats: string[];
  section: { id: string; name: string } | null;
  seated: number;
  /** When each course was fired here, by course id. */
  fired: Record<string, string>;
}

export interface ServiceSuggestion {
  course: { id: string; name: string };
  after: { id: string; name: string };
  served: number;
  of: number;
  /** Set while Not yet, or the prompt's Not now, holds it back. */
  heldUntil: string | null;
}

export interface ServicePrompt {
  course: { id: string; name: string };
  item: { id: string; title: string };
}

export interface FireResult {
  fired: string[];
  already: string[];
  refused: { table: string; reason: string }[];
  movedTo: string | null;
}

export type FireScope = { kind: 'all' } | { kind: 'section'; id: string } | { kind: 'choose' };

export const SUGGEST_AT_MIN = 50;
export const SUGGEST_AT_MAX = 100;
export const SUGGEST_AT_STEP = 10;

export interface RoomControls {
  start: boolean;
  noMenu: boolean;
  fire: boolean;
  next: boolean;
  end: boolean;
}

/** `happening`: the event is Happening now or Paused, the only time service can start. */
export function roomControls(room: ServiceRoom, manage: boolean, happening = true): RoomControls {
  const none = { start: false, noMenu: false, fire: false, next: false, end: false };

  if (!manage) return none;
  if (room.phase === 'notStarted') {
    if (room.courses.length === 0) return { ...none, noMenu: true };

    return { ...none, start: happening };
  }
  if (room.phase === 'ended') return none;

  const last = isLastCourse(room);

  return { ...none, fire: true, next: !last, end: last };
}

export function isLastCourse(room: ServiceRoom): boolean {
  return room.course != null && room.course.number >= room.courses.length;
}

export function nextCourse(room: ServiceRoom): ServiceRoomCourse | null {
  return room.course == null ? null : (room.courses[room.course.number] ?? null);
}

export function isFiredAt(table: ServiceRoomTable, courseId: string): boolean {
  return table.fired[courseId] != null;
}

export function canFireAt(table: ServiceRoomTable, courseId: string): boolean {
  return table.seated > 0 && !isFiredAt(table, courseId);
}

export function tablesInScope(room: ServiceRoom, scope: FireScope): ServiceRoomTable[] {
  return scope.kind === 'section'
    ? room.tables.filter((table) => table.section?.id === scope.id)
    : room.tables;
}

/** The tables a fire would reach: never one already fired for the course, nor one with no one seated. */
export function fireTargets(
  room: ServiceRoom,
  courseId: string,
  scope: FireScope,
  ticked: readonly string[] = [],
): ServiceRoomTable[] {
  const reach = tablesInScope(room, scope).filter((table) => canFireAt(table, courseId));

  return scope.kind === 'choose' ? reach.filter((table) => ticked.includes(table.key)) : reach;
}

export function refusedInScope(
  room: ServiceRoom,
  courseId: string,
  scope: FireScope,
): ServiceRoomTable[] {
  if (scope.kind === 'choose') return [];

  return tablesInScope(room, scope).filter(
    (table) => table.seated === 0 && !isFiredAt(table, courseId),
  );
}

export type CourseRelation = 'earlier' | 'current' | 'later';

export function courseRelation(room: ServiceRoom, courseId: string): CourseRelation {
  const number = room.courses.find((course) => course.id === courseId)?.number ?? 0;
  const current = room.course?.number ?? 0;

  if (number === current) return 'current';

  return number < current ? 'earlier' : 'later';
}

export function stillToFire(room: ServiceRoom, courseId: string): number {
  return room.tables.filter((table) => canFireAt(table, courseId)).length;
}

export interface ShownCues {
  prompt: ServicePrompt | null;
  suggestion: ServiceSuggestion | null;
  /** The held suggestion's course and when it comes back, while it is held. */
  held: { course: string; until: string } | null;
}

/** The two cues, as a Service view shows them: only to the floor lead, only with a connection, and the suggestion not while it is held or while the prompt names its course. */
export function shownCues(
  room: ServiceRoom,
  { manage, online, now }: { manage: boolean; online: boolean; now: Date },
): ShownCues {
  const none = { prompt: null, suggestion: null, held: null };

  if (!manage || !online || room.phase !== 'on') return none;

  const prompt = room.prompt;
  const suggestion = room.suggestion;
  const held =
    suggestion?.heldUntil != null && new Date(suggestion.heldUntil).getTime() > now.getTime()
      ? suggestion.heldUntil
      : null;
  const sameCourse = prompt != null && prompt.course.id === suggestion?.course.id;

  return {
    prompt,
    suggestion: suggestion == null || held != null || sameCourse ? null : suggestion,
    held:
      suggestion != null && held != null ? { course: suggestion.course.name, until: held } : null,
  };
}

export function steppableCourses(room: ServiceRoom): ServiceRoomCourse[] {
  return room.courses.filter((course) => course.firedAt == null);
}

export function steppedSuggestAt(value: number, by: 1 | -1): number {
  return Math.min(SUGGEST_AT_MAX, Math.max(SUGGEST_AT_MIN, value + by * SUGGEST_AT_STEP));
}
