/** sc-147454: the Overrides card on support's Billing page (SupportOverrideController). */
export type OverrideLimit =
  | 'live_events'
  | 'guests_per_event'
  | 'team_seats'
  | 'email'
  | 'ai_requests'
  | 'storage_bytes'
  | 'credits';

export type OverrideTarget =
  { kind: 'limit'; key: OverrideLimit } | { kind: 'feature'; key: string };

export interface SupportOverride {
  id: string;
  target: OverrideTarget;
  /** The current plan's, so it follows a plan change during the override: a number, `unlimited`, or whether a feature is on. */
  planValue: number | 'unlimited' | boolean;
  /** A limit's new number, or true for a feature turned on. */
  value: number | true;
  /** Its last day, in UTC. */
  endsOn: string;
  agent: string;
  reason: string;
  /** Null while it runs; `by` is null when it ended on its date. */
  ended: { by: string | null; at: string; reason: string | null } | null;
}

export interface SupportOverrides {
  offered: { limits: { key: OverrideLimit; planValue: number }[]; features: string[] };
  /** Null when the organisation's plans version predates overrides, so none can be added. */
  window: { first: string; last: string; days: number } | null;
  active: SupportOverride[];
  ended: SupportOverride[];
}

export interface SupportOverrideAdd {
  limit: OverrideLimit | null;
  feature: string | null;
  value: string | null;
  endsOn: string;
  reason: string;
}

const LIMITS: readonly OverrideLimit[] = [
  'live_events',
  'guests_per_event',
  'team_seats',
  'email',
  'ai_requests',
  'storage_bytes',
  'credits',
];

const record = (value: unknown): Record<string, unknown> =>
  value != null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const limitOf = (value: unknown): OverrideLimit | null =>
  LIMITS.find((one) => one === value) ?? null;

function shapeError(): Error {
  return new Error(
    'The API answered support overrides in a shape this client does not know. Check SupportOverrideController in services/api.',
  );
}

export function asSupportOverride(raw: unknown): SupportOverride {
  const row = record(raw);
  const key = text(row.key);
  const limit = limitOf(key);
  const target: OverrideTarget | null =
    row.kind === 'limit' && limit != null
      ? { kind: 'limit', key: limit }
      : row.kind === 'feature' && key != null
        ? { kind: 'feature', key }
        : null;
  const planValue = row.planValue;
  const id = text(row.id);
  const endsOn = text(row.endsOn);
  const ended = row.ended == null ? null : record(row.ended);
  const at = ended == null ? null : text(ended.at);
  const value = row.value === true ? true : typeof row.value === 'number' ? row.value : null;
  if (
    target == null ||
    id == null ||
    endsOn == null ||
    value == null ||
    !(
      typeof planValue === 'number' ||
      typeof planValue === 'boolean' ||
      planValue === 'unlimited'
    ) ||
    (ended != null && at == null)
  )
    throw shapeError();

  return {
    id,
    target,
    planValue,
    value,
    endsOn,
    agent: text(row.agent) ?? '',
    reason: text(row.reason) ?? '',
    ended:
      ended == null || at == null ? null : { by: text(ended.by), at, reason: text(ended.reason) },
  };
}

export function asSupportOverrides(raw: unknown): SupportOverrides {
  const body = record(raw);
  const offered = record(body.offered);
  const window = body.window == null ? null : record(body.window);
  if (
    !Array.isArray(offered.limits) ||
    !Array.isArray(offered.features) ||
    !Array.isArray(body.active) ||
    !Array.isArray(body.ended)
  )
    throw shapeError();
  const first = window == null ? null : text(window.first);
  const last = window == null ? null : text(window.last);
  const days = window == null ? null : window.days;

  return {
    offered: {
      limits: offered.limits.flatMap((one) => {
        const line = record(one);
        const key = limitOf(line.key);

        return key == null || typeof line.planValue !== 'number'
          ? []
          : [{ key, planValue: line.planValue }];
      }),
      features: offered.features.filter((one): one is string => typeof one === 'string'),
    },
    window:
      first == null || last == null || typeof days !== 'number' ? null : { first, last, days },
    active: body.active.map(asSupportOverride),
    ended: body.ended.map(asSupportOverride),
  };
}
