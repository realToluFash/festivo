import {
  type FireResult,
  SERVICE_PHASES,
  type ServicePhase,
  type ServicePrompt,
  type ServiceRoom,
  type ServiceRoomCourse,
  type ServiceRoomTable,
  type ServiceSuggestion,
} from '@soirely/domain';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value);
}

const text = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

function named(value: unknown): { id: string; name: string } | null {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string'
    ? { id: value.id, name: value.name }
    : null;
}

function phaseOf(value: unknown): ServicePhase | null {
  return (SERVICE_PHASES as readonly unknown[]).includes(value) ? (value as ServicePhase) : null;
}

function courseOf(value: unknown): ServiceRoomCourse | null {
  const course = named(value);

  if (course == null || !isRecord(value)) return null;
  if (typeof value.number !== 'number' || typeof value.suggestAt !== 'number') return null;
  if (!text(value.firedAt)) return null;

  return { ...course, number: value.number, suggestAt: value.suggestAt, firedAt: value.firedAt };
}

function tableOf(value: unknown): ServiceRoomTable | null {
  if (!isRecord(value) || typeof value.key !== 'string' || typeof value.kind !== 'string') {
    return null;
  }
  if (!text(value.name) || typeof value.seated !== 'number') return null;

  const section = value.section == null ? null : named(value.section);
  const fired = isRecord(value.fired) ? value.fired : {};

  if (value.section != null && section == null) return null;
  if (!Object.values(fired).every((at) => typeof at === 'string')) return null;

  return {
    key: value.key,
    kind: value.kind,
    name: value.name,
    seats: strings(value.seats) ? value.seats : [],
    section,
    seated: value.seated,
    fired: fired as Record<string, string>,
  };
}

function suggestionOf(value: unknown): ServiceSuggestion | null | undefined {
  if (value == null) return null;
  if (!isRecord(value) || typeof value.served !== 'number' || typeof value.of !== 'number') {
    return undefined;
  }

  const course = named(value.course);
  const after = named(value.after);

  if (course == null || after == null || !text(value.heldUntil)) return undefined;

  return { course, after, served: value.served, of: value.of, heldUntil: value.heldUntil };
}

function promptOf(value: unknown): ServicePrompt | null | undefined {
  if (value == null) return null;
  if (!isRecord(value) || !isRecord(value.item)) return undefined;

  const course = named(value.course);
  const { id, title } = value.item;

  if (course == null || typeof id !== 'string' || typeof title !== 'string') return undefined;

  return { course, item: { id, title } };
}

/** Service's room (sc-4009), or null for a shape this client does not know. */
export function asServiceRoom(value: unknown): ServiceRoom | null {
  if (!isRecord(value)) return null;

  const phase = phaseOf(value.phase);
  const courses = Array.isArray(value.courses) ? value.courses.map(courseOf) : null;
  const tables = Array.isArray(value.tables) ? value.tables.map(tableOf) : null;
  const sections = Array.isArray(value.sections) ? value.sections.map(named) : null;
  const suggestion = suggestionOf(value.suggestion);
  const prompt = promptOf(value.prompt);
  const current = value.course;

  if (phase == null || !text(value.startedAt) || !text(value.endedAt)) return null;
  if (courses == null || courses.some((one) => one == null)) return null;
  if (tables == null || tables.some((one) => one == null)) return null;
  if (sections == null || sections.some((one) => one == null)) return null;
  if (suggestion === undefined || prompt === undefined) return null;

  let course: ServiceRoom['course'] = null;

  if (current != null) {
    const one = named(current);
    if (one == null || !isRecord(current)) return null;
    if (typeof current.number !== 'number' || typeof current.since !== 'string') return null;
    course = { ...one, number: current.number, since: current.since };
  }

  return {
    phase,
    startedAt: value.startedAt,
    endedAt: value.endedAt,
    course,
    courses: courses as ServiceRoomCourse[],
    tables: tables as ServiceRoomTable[],
    sections: sections as { id: string; name: string }[],
    suggestion,
    prompt,
  };
}

/** What a fire did, by table key (sc-4009), or null for a shape this client does not know. */
export function asFireResult(value: unknown): FireResult | null {
  if (!isRecord(value) || !strings(value.fired) || !strings(value.already)) return null;
  if (!Array.isArray(value.refused) || !text(value.movedTo)) return null;

  const refused = value.refused.map((one) =>
    isRecord(one) && typeof one.table === 'string' && typeof one.reason === 'string'
      ? { table: one.table, reason: one.reason }
      : null,
  );

  if (refused.some((one) => one == null)) return null;

  return {
    fired: value.fired,
    already: value.already,
    refused: refused as FireResult['refused'],
    movedTo: value.movedTo,
  };
}
