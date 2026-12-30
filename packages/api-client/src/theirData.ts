/** Their data, as the API answers it (sc-30193): every record a guest's request covers, and where the reader's export and an erasure stand. */

export type TheirExportState = 'preparing' | 'ready' | 'used' | 'expired' | 'failed';

export interface TheirExport {
  id: string;
  state: TheirExportState;
  expiresAt: string | null;
  /** Written in the reader's own zone by the API (sc-868), "Sunday, Oct 18 at 14:52 WAT". */
  expires: string | null;
}

export interface CoveredRecord {
  id: string;
  name: string | null;
  eventId: string;
  eventName: string;
  /** The event's day, `YYYY-MM-DD`; null for an event with no date yet. */
  eventDate: string | null;
  /** What ties it to the guest the request starts from; null for that guest and for a companion. */
  match: 'email' | 'mobile' | null;
  /** The host's name, on a companion's record. */
  companionOf: string | null;
  deletedEvent: boolean;
}

export interface TheirDataPage {
  erased: boolean;
  erasing: boolean;
  erasedAt: string | null;
  records: CoveredRecord[];
  events: number;
  /** The reader's own latest export over these records; another Owner's or Admin's is never sent. */
  export: TheirExport | null;
}

/** Where a request starts: a guest's details, or the address or number the guest wrote from. */
export type TheirStart = { guest: string } | { contact: string };

const STATES: readonly TheirExportState[] = ['preparing', 'ready', 'used', 'expired', 'failed'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value);
}

const text = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

function asTheirExport(raw: unknown): TheirExport | null {
  if (!isRecord(raw)) return null;
  const state = STATES.find((one) => one === raw.state);

  if (state == null || typeof raw.id !== 'string' || !text(raw.expiresAt) || !text(raw.expires))
    return null;

  return { id: raw.id, state, expiresAt: raw.expiresAt, expires: raw.expires };
}

function asCoveredRecord(raw: unknown): CoveredRecord | null {
  if (!isRecord(raw)) return null;
  const match = raw.match === 'email' || raw.match === 'mobile' ? raw.match : null;

  if (
    typeof raw.id !== 'string' ||
    !text(raw.name) ||
    typeof raw.eventId !== 'string' ||
    typeof raw.eventName !== 'string' ||
    !text(raw.eventDate) ||
    !text(raw.companionOf) ||
    typeof raw.deletedEvent !== 'boolean'
  )
    return null;

  return {
    id: raw.id,
    name: raw.name,
    eventId: raw.eventId,
    eventName: raw.eventName,
    eventDate: raw.eventDate,
    match,
    companionOf: raw.companionOf,
    deletedEvent: raw.deletedEvent,
  };
}

export function asTheirDataPage(raw: unknown): TheirDataPage | null {
  if (!isRecord(raw) || typeof raw.erased !== 'boolean' || typeof raw.erasing !== 'boolean')
    return null;
  if (!text(raw.erasedAt) || typeof raw.events !== 'number' || !Array.isArray(raw.records))
    return null;
  const records = raw.records.map(asCoveredRecord);
  if (records.some((one) => one == null)) return null;
  const exported = raw.export == null ? null : asTheirExport(raw.export);
  if (raw.export != null && exported == null) return null;

  return {
    erased: raw.erased,
    erasing: raw.erasing,
    erasedAt: raw.erasedAt,
    records: records as CoveredRecord[],
    events: raw.events,
    export: exported,
  };
}
