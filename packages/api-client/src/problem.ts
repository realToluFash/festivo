import type { GuestMessageChannel, NotSentReason } from './guestMessages.ts';
import type { Plan } from './planChange.ts';

/**
 * An error from the API, as both clients see it.
 *
 * The API answers failures as RFC 7807 problem documents. A client that reads
 * the HTTP status alone cannot tell two different 409s apart; the `type` is the
 * stable identifier it should branch on.
 */

/** A limit a plan refuses past, as `plan_limit_reached` names it. */
export type HardLimitKey = 'live_events' | 'guests_per_event' | 'team_seats';

export const ERROR_TYPE_PREFIX = 'https://soirely.com/errors/';

/** A chair as `seating_seat_taken` names it. */
export interface SeatNowAt {
  kind: 'table' | 'row' | 'seat';
  id: string;
  seat: number;
  name: string;
}

export interface Violation {
  propertyPath: string;
  message: string;
  code: string;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  correlationId?: string;
  violations?: Violation[];
  matchedFields?: unknown;
  /** On `guest_already_listed`: who already has the name. */
  guest?: unknown;
  /** On a menu Cost refused 422 (sc-100): the event's currency now, which a form opened before it changed shows as the field's prefix. */
  currency?: string;
  /** On a 429 that names its instant for the reader, such as "Sunday, Oct 18 at 17:09 WAT". */
  retryAt?: string;
  /** On a refused two-factor code after the first factor passed: send it back with the next code instead. */
  pendingProof?: string;
  /** On `two_factor_required` from a proof: which second factors the account has, for somebody not signed in (sc-206806). */
  factors?: { app: boolean; passkeys: boolean };
  /** On `account_being_deleted`: the day the account is gone by, YYYY-MM-DD (sc-206806). */
  by?: string;
  /** On `plan_limit_reached`: which limit was met (sc-3930). */
  limit?: HardLimitKey;
  /** On `plan_limit_reached`: the organisation whose limit it is, which Ask an owner sends to, and whether it is on a contract (sc-100169). */
  organisationId?: string;
  onContract?: boolean;
  /** On a refused approval of a credit back (sc-147455): the credits earlier credit backs have left on its line. */
  left?: number;
  /** On a refund Paddle refused (sc-147456): Paddle's own words. */
  paddle?: string;
  /** On a refund of a payment with another already in flight (sc-147456). */
  refund?: 'in_flight';
  /** On `plan_limit_reached`: the plan's key, such as `free` (sc-3930). */
  plan?: string;
  /** On `plan_limit_reached`: how many the limit counts now, and how many the plan allows. */
  used?: number;
  allowed?: number;
  lift?: { plan: Plan; allowed: number | null } | null;
  higherAllowances?: NonNullable<Problem['lift']>[];
  /** On `plan_required`, the lowest plan in the organisation's catalogue that unlocks the feature. */
  availableOn?: Plan;
  /** On `plan_limit_reached` while Soirely support's raise is the value in force (sc-169213): the plan's own value, which applies again at `endsAt`, and the raise's last minute written for the reader, as its start email writes it. */
  raised?: { planAllowed: number; endsAt: string; until: string } | null;
  /** On `plan_limit_reached` for people, or `event_capacity_reached`: how many people the refused change would add. */
  adding?: number;
  /** On `event_capacity_reached`: the people per event no plan lifts, and how many are on the event. */
  ceiling?: number;
  onEvent?: number;
  /** On `drafting_off`: the day included drafts come back, an ISO 8601 date in the organisation's time zone (sc-3989). */
  backOn?: string;
  /** On `floor_plan_credits` (sc-3996): what a floor plan costs, and the credits left. */
  creditsNeeded?: number;
  creditsLeft?: number;
  /** On `plan_limit_reached` for live events: among the events the limit counts, the one whose end comes first. */
  event?: { id: string; name: string; endsAt: string; timeZone: string } | null;
  /** On `two_factor_required` straight after a Google or Apple sign-in: the address that sign-in vouched for. */
  providerEmail?: string;
  /** On `oauth_only`, `session_timed_out`, `provider_kept_by_rule` or `two_factor_kept_by_rule`: the organisation whose rule it is (sc-69, sc-609). */
  organisation?: string;
  /** On support's Billing page for an organisation that does not exist, with `organisation: 'unknown'` (sc-205962): the agent's name, for the header. */
  staff?: string;
  /** On a support plans version move (sc-147458): `withdrawn` for a version gone since the list loaded, `already_on` for the one the subscription is on. */
  plansVersion?: 'withdrawn' | 'already_on';
  /** On `domain_managed` (sc-563), with `organisation` naming the home organisation: the managed address's domain. */
  domain?: string;
  /** On `oauth_only`: the providers this account may sign in with instead. */
  providers?: string[];
  /** On `session_timed_out`: the limit that ended it. With `oauth_only` too, the address to sign back in with. */
  days?: number;
  email?: string;
  /** On a contract the invoice provider refused (sc-613): its reason, in its own words. On a `service_unavailable` for a tax ID (sc-3940): `tax_id_unchecked` when the provider could not check the number, rather than our side failing. On a follow-up 409 (sc-184409): `no_follow_up_recipients` when no original recipients remain. */
  reason?: string;
  country?: string | null;
  /** On an `internal_error` saving a contract (sc-121133): the provider had issued the invoice, and it has been cancelled. */
  invoice?: 'cancelled';
  /** On a `validation_failed` shift (sc-3908): how many people are on it as the API now has them. */
  onShift?: number;
  /** On a 409 for a Scheduled message (sc-3963): what it became instead. */
  state?: 'sent' | 'cancelled' | 'too_late';
  /** On `join_request_cooling_off`: when they may ask that organisation again (sc-562). */
  until?: string;
  /** On `provider_kept_by_rule`: the provider that must stay linked. On `sso_sign_in_required`, with `organisation` and `email`: the identity provider's name (sc-610). */
  provider?: string;
  /** On `organisation_two_factor_required`: the permission kept back. */
  permission?: string;
  /** On a service's `permission_required` for the half a level does not work: the half it does (sc-4015). */
  worksAt?: 'floor' | 'pass';
  /** On a seating plan's or a Scheduled message's `precondition_failed`: who changed it since (sc-3998, sc-3963). */
  changedBy?: string;
  /** On a 412 saving a section's queue: the queue as it stands now (sc-36033). */
  queue?: unknown;
  /** On a Floor plan step's `precondition_failed`: every item a colleague changed since, so the whole step was refused (sc-5028). */
  stale?: string[];
  /** On `seating_items_outside`: the tables the refused room size would leave outside it (sc-4000). */
  outside?: string[];
  /** On `menu_default_move`: the people given the default who would move to the new one, and those who would go back to not chosen (sc-1362). */
  move?: number;
  back?: number;
  /** On `meal_picks_closed`: the closed courses a send would have changed, none of them saved (sc-3907). */
  courses?: string[];
  /** On `meal_pick_ruled_out`: each person the plate's allergens rule out, nothing saved until sent again with `anyway` (sc-3909). */
  people?: { id: string; allergens: string[] }[];
  /** On `seating_table_short`: the place's free chairs and the party's size (sc-4013). */
  free?: number;
  party?: number;
  /** On `seating_seat_taken` for a chosen chair: who sits in it now. */
  takenBy?: string;
  /** On `seating_seat_taken`: where a colleague has seated the guest it names, `name` a row's label (sc-145506). */
  nowAt?: SeatNowAt;
  /** On `seating_guests_seated`: the field the refusal belongs beside, `seats`, `unusableSeats` or `unusable`. */
  field?: string;
  /** On `guest_replied`: the reply that keeps them invited and when, in the event's zone (sc-3788). */
  reply?: string;
  repliedAt?: string;
  /** On `staff_number_shared`: the first roster entry already on that number (sc-3906). */
  sharedWith?: string;
  /** On `staff_batch_changed` (sc-209812): the roster, jobs and shifts as they now stand, read with `asStaffPlan`. */
  roster?: unknown;
  /** On `dish_name_shared`: whether the only dish holding the name is archived (sc-3901). */
  archived?: boolean;
  /** On a schedule item's `precondition_failed`: the item as it is stored now, which `asScheduleItem` reads (sc-3893). */
  current?: unknown;
  /** On 409 `schedule_source_changed` (sc-206154): the preview as it is now, read with `asEarlierSchedule`. */
  preview?: unknown;
  /** On `covered_records_changed`: Their data as a guest's request covers it now, which `asTheirDataPage` reads (sc-30193). */
  page?: unknown;
  /** On `terms_not_accepted` (sc-158263): the effective date of the Terms in force, YYYY-MM-DD, which a press accepts by sending it back. */
  termsInForce?: string;
  /** On `budget_changed_since_draft` (sc-108): each cost added after the draft was made, `at` an ISO 8601 instant. */
  added?: { lineId: string; label: string; at: string }[];
  /** On `payer_covers_costs` (sc-91): the costs the payer covers, in the budget's order, and how many. */
  lineIds?: string[];
  /** And on `menu_change_asks` (sc-3913): how many people the change asks again, for `course`, `whom` they are, and on `allergen` the added allergens they have recorded. */
  count?: number;
  course?: { id: string; name: string };
  whom?: 'picked' | 'everyone' | 'allergen';
  allergens?: string[];
  /** On Move's `precondition_failed` (sc-3894): the schedule as it stands now, which `asSchedule` reads. */
  schedule?: unknown;
  /** On Move's `move_outside`: each item the move would start outside the event's times, at that wall-clock start. */
  movedOutside?: { id: string; title: string; startsAt: string }[];
  /** On `move_undo_stale`: the item that changed after the move. */
  changedItem?: string;
  /** On a night-screen press that changed nothing: the earlier press it lost to, its presser's name and when, in the event's zone (sc-3895). */
  superseded_by?: { name: string; at: string };
  /** On `paid_separately` (sc-3944): the renewal from which the organisation has paid on its own. */
  since?: string;
  /** On Keep it on this account's `billing_manage_required` (sc-3944): whether the leaving organisation chose Pay separately itself or another on the account did. */
  chosenBy?: 'itself' | 'another';
  /** On a 422 whose violation is `invitation_unreachable` (sc-3971): every guest the invitation would go to, none of whom a ticked channel reaches, with `count`. */
  guests?: {
    guestId: string;
    name: string;
    reasons: {
      channel: GuestMessageChannel;
      reason: NotSentReason | null;
      country?: string | null;
    }[];
  }[];
}

/**
 * The error every call rejects with.
 *
 * Carries the whole problem document, so a caller can branch on the code, show
 * the title, mark the offending fields, and quote the correlation id into a
 * support ticket — without reaching back into the response.
 */
export class ApiError extends Error {
  constructor(
    readonly problem: Problem,
    readonly response?: Response,
  ) {
    super(problem.title || `Request failed with ${problem.status}`);
    this.name = 'ApiError';
  }

  /** The bare code — `not_found` rather than the whole URI. */
  get code(): string {
    return this.problem.type.startsWith(ERROR_TYPE_PREFIX)
      ? this.problem.type.slice(ERROR_TYPE_PREFIX.length)
      : this.problem.type;
  }

  get status(): number {
    return this.problem.status;
  }

  get correlationId(): string | undefined {
    return this.problem.correlationId;
  }

  /** What a person quotes to Soirely support for this refusal, or null when it carries no id. */
  get reference(): string | null {
    return referenceOf(this.problem.correlationId);
  }

  is(code: string): boolean {
    return this.code === code;
  }

  /** A 422 that names this reason among its violations, such as an invitation nobody can be reached by. */
  violated(code: string): boolean {
    return (this.problem.violations ?? []).some((violation) => violation.code === code);
  }

  /** Violations keyed by field, for marking inputs in a form. */
  fieldErrors(): Record<string, string> {
    const errors: Record<string, string> = {};

    for (const violation of this.problem.violations ?? []) {
      // First violation per field wins. An input carrying four stacked
      // messages is not more helpful than one carrying its first.
      errors[violation.propertyPath] ??= violation.message;
    }

    return errors;
  }
}

const REFERENCE_TAIL = /^[0-9a-f]{8}$/i;

/** A correlation id as support searches by it: its last eight characters, in capitals, four and four (sc-138902). */
export function referenceOf(correlationId: string | null | undefined): string | null {
  const tail = correlationId?.trim().slice(-8) ?? '';
  if (!REFERENCE_TAIL.test(tail)) return null;

  const upper = tail.toUpperCase();

  return `${upper.slice(0, 4)}-${upper.slice(4)}`;
}

/** No answer at all, or a gateway with nothing behind it. Not a refusal, so never a sign-out. */
export class ApiUnreachableError extends Error {
  constructor(cause?: unknown) {
    super('The API could not be reached.', { cause });
    this.name = 'ApiUnreachableError';
  }
}

/**
 * Read a problem document out of a failed response.
 *
 * Falls back to a synthesised one rather than throwing, because the cases where
 * a body is not a problem document — a proxy returning HTML, a connection cut
 * mid-response — are exactly when a caller most needs a usable error rather
 * than a parse failure.
 */
export async function toProblem(response: Response): Promise<Problem> {
  try {
    const body = (await response.json()) as Partial<Problem>;

    if (typeof body?.type === 'string' && typeof body?.status === 'number') {
      return body as Problem;
    }
  } catch {
    // Not JSON, or truncated. Fall through.
  }

  return {
    type: `${ERROR_TYPE_PREFIX}${response.status >= 500 ? 'internal_error' : 'bad_request'}`,
    title: response.statusText || 'The request failed.',
    status: response.status,
  };
}
