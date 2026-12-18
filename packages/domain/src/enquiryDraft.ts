import { isEventType, startMoved } from './events.ts';

/** What Draft with the assistant may propose, in New event's order (sc-31233). */
export const DRAFT_FIELDS = [
  'name',
  'type',
  'host',
  'start',
  'end',
  'venueName',
  'timeZone',
] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];

export interface DraftWall {
  date: string;
  time: string;
}

export interface DraftValues {
  name: string;
  type: string;
  host: string;
  start: DraftWall;
  end: DraftWall;
  venueName: string;
  timeZone: string;
}

export type DraftSource = { noteId: string; writtenAt: string; quote: string } | 'enquiry';

export interface FieldProposal {
  field: DraftField;
  value: string | DraftWall;
  source: DraftSource;
}

export interface ProposedPart {
  field: string;
  value: string;
  noteId: string;
  writtenAt: string;
  quote: string;
}

export interface DeliveredDraft {
  parts: readonly ProposedPart[];
  notesRead: number;
  notesNotRead: number;
  stillToSettle: readonly string[];
  callId: string;
}

export interface DraftAllowance {
  on: boolean;
  includedLeft: number | 'unlimited';
  includedTotal: number | 'unlimited';
  creditsPerDraft: number;
  creditsLeft: number;
}

export type DraftCost =
  | { kind: 'included'; left: number; total: number }
  | { kind: 'credits'; credits: number; left: number }
  | null;

export function draftCost(allowance: DraftAllowance): DraftCost {
  const { includedLeft, includedTotal } = allowance;
  if (includedTotal === 'unlimited' || includedLeft === 'unlimited') return null;
  if (includedLeft > 0) return { kind: 'included', left: includedLeft, total: includedTotal };

  return { kind: 'credits', credits: allowance.creditsPerDraft, left: allowance.creditsLeft };
}

export function draftSpent(allowance: DraftAllowance): boolean {
  return !allowance.on;
}

export type DraftMark = 'proposed' | 'accepted' | 'dismissed' | 'edited';
export type DraftPhase = 'ready' | 'drafting' | 'drafted' | 'failed' | 'off';

export interface DraftState {
  phase: DraftPhase;
  drafts: number;
  /** What Dismiss puts back. */
  before: DraftValues;
  marks: Partial<Record<DraftField, DraftMark>>;
  proposals: Partial<Record<DraftField, FieldProposal>>;
  changing: readonly DraftField[];
  callIds: Partial<Record<DraftField, string>>;
  calls: readonly string[];
  notesRead: number;
  notesNotRead: number;
  settle: readonly string[];
  proposedCount: number;
}

const FIELD_OF: Record<string, DraftField> = {
  name: 'name',
  type: 'type',
  host: 'host',
  startsAt: 'start',
  endsAt: 'end',
  venueName: 'venueName',
  timeZone: 'timeZone',
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_AND_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;

function wallOf(value: string): DraftWall | null {
  if (DAY.test(value)) return { date: value, time: '' };
  const timed = DAY_AND_TIME.exec(value);

  return timed == null ? null : { date: timed[1] ?? '', time: timed[2] ?? '' };
}

export function sameDraftValue(one: string | DraftWall, other: string | DraftWall): boolean {
  return typeof one === 'string' || typeof other === 'string'
    ? one === other
    : one.date === other.date && one.time === other.time;
}

export function proposalsOf(
  parts: readonly ProposedPart[],
  now: DraftValues,
  zones: readonly string[],
): FieldProposal[] {
  const kept: FieldProposal[] = [];
  for (const part of parts) {
    const field = FIELD_OF[part.field];
    if (field == null || kept.some((one) => one.field === field)) continue;
    if (field === 'type' && !isEventType(part.value)) continue;
    if (field === 'timeZone' && !zones.includes(part.value)) continue;
    const value = field === 'start' || field === 'end' ? wallOf(part.value) : part.value;
    if (value == null || sameDraftValue(value, now[field])) continue;
    const source: DraftSource =
      part.noteId === ''
        ? 'enquiry'
        : { noteId: part.noteId, writtenAt: part.writtenAt, quote: part.quote };
    kept.push({ field, value, source });
  }

  return withoutBackwardEnd(kept, now);
}

function backward(start: DraftWall, end: DraftWall): boolean {
  if (start.date === '' || end.date === '') return false;
  if (end.date !== start.date) return end.date < start.date;

  return start.time !== '' && end.time !== '' && end.time < start.time;
}

function withoutBackwardEnd(kept: FieldProposal[], now: DraftValues): FieldProposal[] {
  const start = kept.find((one) => one.field === 'start');
  const end = kept.find((one) => one.field === 'end')?.value as DraftWall | undefined;
  const startWall = (start?.value ?? now.start) as DraftWall;
  if (!backward(startWall, end ?? now.end)) return kept;
  if (end != null) return kept.filter((one) => one.field !== 'end');

  const carried = carriedEnd(startWall, now, kept);
  if (start == null || backward(startWall, carried)) return kept.filter((one) => one !== start);

  const withEnd: FieldProposal[] = [
    ...kept,
    { field: 'end', value: carried, source: start.source },
  ];

  return withEnd.sort(
    (one, other) => DRAFT_FIELDS.indexOf(one.field) - DRAFT_FIELDS.indexOf(other.field),
  );
}

/** A proposed start carries the end with it, as New event's moveStart does. */
function carriedEnd(start: DraftWall, now: DraftValues, kept: FieldProposal[]): DraftWall {
  const zone = kept.find((one) => one.field === 'timeZone')?.value ?? now.timeZone;
  const moved = startMoved(
    {
      name: '',
      type: '',
      startDate: now.start.date,
      startTime: now.start.time,
      endDate: now.end.date,
      endTime: now.end.time,
    },
    { startDate: start.date, startTime: start.time },
    false,
    zone as string,
  );

  return { date: moved.endDate, time: moved.endTime };
}

export function draftFor(before: DraftValues): DraftState {
  return {
    phase: 'ready',
    drafts: 0,
    before,
    marks: {},
    proposals: {},
    changing: [],
    callIds: {},
    calls: [],
    notesRead: 0,
    notesNotRead: 0,
    settle: [],
    proposedCount: 0,
  };
}

export function draftStarted(state: DraftState): DraftState {
  return { ...state, phase: 'drafting', changing: [] };
}

/** Draft again leaves what the person accepted or edited. */
export function draftDelivered(
  state: DraftState,
  now: DraftValues,
  draft: DeliveredDraft,
  zones: readonly string[],
): { state: DraftState; values: DraftValues } {
  const open = (field: DraftField) =>
    state.marks[field] !== 'accepted' &&
    state.marks[field] !== 'edited' &&
    !state.changing.includes(field);
  const marks: Partial<Record<DraftField, DraftMark>> = { ...state.marks };
  const callIds: Partial<Record<DraftField, string>> = { ...state.callIds };
  const base: DraftValues = { ...now };
  for (const field of DRAFT_FIELDS) {
    if (marks[field] === 'proposed' && open(field)) {
      Object.assign(base, { [field]: state.before[field] });
      delete marks[field];
      delete callIds[field];
    }
  }
  const proposals = proposalsOf(draft.parts, base, zones).filter((one) => open(one.field));
  const values: DraftValues = { ...base };
  const shown: Partial<Record<DraftField, FieldProposal>> = {};
  for (const one of proposals) {
    Object.assign(values, { [one.field]: one.value });
    marks[one.field] = 'proposed';
    shown[one.field] = one;
    callIds[one.field] = draft.callId;
  }

  return {
    values,
    state: {
      ...state,
      phase: 'drafted',
      drafts: state.drafts + 1,
      marks,
      proposals: { ...state.proposals, ...shown },
      changing: [],
      callIds,
      calls: [...state.calls, draft.callId],
      notesRead: draft.notesRead,
      notesNotRead: draft.notesNotRead,
      settle: draft.stillToSettle,
      proposedCount: proposals.length,
    },
  };
}

export function draftFailed(state: DraftState, off: boolean): DraftState {
  return { ...state, phase: off ? 'off' : 'failed', changing: [] };
}

/** A read that finds drafting allowed again brings back what a refusal turned off. */
export function draftAllowedAgain(state: DraftState): DraftState {
  return state.phase === 'off' ? { ...state, phase: 'failed' } : state;
}

export function draftAccepted(state: DraftState, field: DraftField): DraftState {
  return { ...state, marks: { ...state.marks, [field]: 'accepted' } };
}

export function draftDismissed(
  state: DraftState,
  field: DraftField,
): { state: DraftState; value: DraftValues[DraftField] } {
  const callIds = { ...state.callIds };
  delete callIds[field];

  return {
    state: { ...state, marks: { ...state.marks, [field]: 'dismissed' }, callIds },
    value: state.before[field],
  };
}

export function draftEdited(state: DraftState, field: DraftField): DraftState {
  const callIds = { ...state.callIds };
  delete callIds[field];

  return {
    ...state,
    marks: { ...state.marks, [field]: 'edited' },
    callIds,
    changing:
      state.phase === 'drafting' && !state.changing.includes(field)
        ? [...state.changing, field]
        : state.changing,
  };
}

export function draftStillProposed(state: DraftState): DraftField[] {
  return DRAFT_FIELDS.filter((field) => state.marks[field] === 'proposed');
}

export function draftProposalOf(state: DraftState, field: DraftField): FieldProposal | null {
  return state.marks[field] === 'proposed' ? (state.proposals[field] ?? null) : null;
}

/** The latest draft a saved field holds unedited (sc-31233, 10 Dec). */
export function draftCallToName(state: DraftState): string | null {
  const held = DRAFT_FIELDS.flatMap((field) => {
    const mark = state.marks[field];
    const callId = state.callIds[field];

    return (mark === 'proposed' || mark === 'accepted') && callId != null ? [callId] : [];
  });

  return [...state.calls].reverse().find((callId) => held.includes(callId)) ?? null;
}
