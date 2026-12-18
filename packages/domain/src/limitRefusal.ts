import { ApiError, type HardLimitKey, type Problem } from '@soirely/api-client';

import { clockText, formatTimeOfDay, lockLiftsAt } from './datetime.ts';
import { type Translate } from './eventWords.ts';

/** Where the work met the limit, which picks the safe line and the way back. */
export type LimitMetAt =
  | 'makeLive'
  | 'guestAdded'
  | 'guestImport'
  | 'guestImportPaste'
  | 'seatInvite'
  | 'seatApprove'
  | 'seatRestore'
  | 'seatAccept'
  | 'copy';

/** The free ways past, before the plan's own and the way back. */
export type LimitWay = 'removeGuest' | 'withdraw' | 'removeMember';

/** sc-3930's refusal in its order: what happened, what is safe, the ways past, and the one way back. */
export interface LimitRefusal {
  title: string;
  line: string | null;
  /** Under Soirely support's raise (sc-169213): until when, and what the plan allows after; it follows the line. */
  raised: string | null;
  figure: string | null;
  safe: string;
  /** The live-events line, naming the counted event whose end comes first. */
  goLive: string | null;
  ways: readonly LimitWay[];
  /** The copy's one way past, a line with no button. */
  untick: string | null;
  /** A plan limit a member met, so the app tells one with billing.manage that the plan cannot be changed there; an invitee holds no permission yet. */
  planLimit: boolean;
  /** The last of the ways past (sc-100169): Change plan or Ask an owner. Null on the ceiling and on a contract, which get neither. */
  planWay: PlanWay | null;
  back: string;
}

export interface PlanWay {
  organisationId: string;
  limit: HardLimitKey;
  /** The key of what Enterprise allows, beside Change plan; only on Free, where Enterprise is the plan that lifts the limit. */
  enterpriseKey: string | null;
  lift?: NonNullable<Problem['lift']>;
  needed?: number;
}

const ENTERPRISE: Record<HardLimitKey, string> = {
  live_events: 'limitReached.enterprise.live',
  guests_per_event: 'limitReached.enterprise.people',
  team_seats: 'limitReached.enterprise.seats',
};

function planWayFrom(problem: Problem, at: LimitMetAt): PlanWay | null {
  const { limit, organisationId, onContract, plan, lift, raised } = problem;

  if (limit == null || organisationId == null || onContract === true) return null;

  const enterpriseKey =
    lift === undefined && raised == null && at !== 'seatAccept' && plan === 'free'
      ? ENTERPRISE[limit]
      : null;

  return {
    organisationId,
    limit,
    enterpriseKey,
    ...(lift == null || raised != null || at === 'seatAccept'
      ? {}
      : { lift, needed: (problem.used ?? 0) + (problem.adding ?? 1) }),
  };
}

export function limitLiftLine(
  way: Pick<PlanWay, 'limit' | 'lift'> | null,
  t: Translate,
): string | null {
  if (way?.lift == null) return null;

  const { plan, allowed } = way.lift;
  const name = planNameOf(plan, t);

  return allowed == null
    ? t(`limitReached.lift.${way.limit}.unlimited`, { plan: name })
    : t(`limitReached.lift.${way.limit}.allowed`, { plan: name, count: allowed });
}

/** Change plan for a person with billing.manage; Ask an owner for anyone else, and for an invitee whatever their role would be. */
export function planStepOf(
  refusal: Pick<LimitRefusal, 'planLimit' | 'planWay'>,
  billing: boolean,
): 'change' | 'ask' | null {
  if (refusal.planWay == null) return null;

  return billing && refusal.planLimit ? 'change' : 'ask';
}

/** Ask an owner as it stands on one refusal. */
export type OwnerAsk =
  | { now: 'ready' | 'sending'; owners?: never; liftsAt?: never }
  | { now: 'notSent'; owners?: never; liftsAt?: number }
  | { now: 'sent'; owners: number; liftsAt?: never };

export type SendOwnerAsk = (
  organisationId: string,
  limit: HardLimitKey,
  eventId?: string,
  needed?: number,
) => Promise<number>;

/** One press of Ask an owner, handing `show` each state. It sends nothing while a send is under way or once an owner has been sent the link; a failure, or no owner to send to, can be pressed again (sc-100169, sc-114844). */
export function askPress(show: (ask: OwnerAsk) => void): (send: () => Promise<number>) => void {
  let closed = false;

  const settle = (owners: number) => {
    closed = owners > 0;
    show(owners > 0 ? { now: 'sent', owners } : { now: 'notSent' });
  };

  return (send) => {
    if (closed) return;
    closed = true;
    show({ now: 'sending' });
    send().then(settle, (error: unknown) => {
      closed = false;
      const liftsAt = askLiftsAt(error);
      show(liftsAt == null ? { now: 'notSent' } : { now: 'notSent', liftsAt });
    });
  };
}

/** Past the hourly budget (sc-171229): the minute a 429's Retry-After names, rounded up as the API's message rounds it; null when the header is missing, not whole seconds, or 0 or less. */
export function askLiftsAt(error: unknown, now: Date = new Date()): number | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null;
  const header = error.response?.headers.get('Retry-After')?.trim() ?? '';

  return /^\d+$/u.test(header) ? (lockLiftsAt(Number(header), now)?.getTime() ?? null) : null;
}

/** The not-sent line under Ask an owner: past the hourly budget it names the minute on the reader's clock, else it says in a moment (sc-171229). */
export function askNotSentLine(
  ask: OwnerAsk,
  t: Translate,
  namespace: 'limitReached' | 'eventMessages',
  locale: string,
): string {
  return ask.liftsAt == null
    ? t(`${namespace}.askNotSent`)
    : t(`${namespace}.askLimited`, { time: formatTimeOfDay(new Date(ask.liftsAt), locale) });
}

/** One refusal's press of Ask an owner. Only the people limit names the event. */
export function ownerAskPress(
  show: (ask: OwnerAsk) => void,
): (
  planWay: Pick<PlanWay, 'organisationId' | 'limit' | 'needed'>,
  eventId: string | undefined,
  send: SendOwnerAsk,
) => void {
  const press = askPress(show);

  return (planWay, eventId, send) => {
    const event = planWay.limit === 'guests_per_event' ? eventId : undefined;

    press(() =>
      planWay.needed == null
        ? send(planWay.organisationId, planWay.limit, event)
        : send(planWay.organisationId, planWay.limit, event, planWay.needed),
    );
  };
}

const BACK: Record<LimitMetAt, string> = {
  makeLive: 'limitReached.back.draft',
  guestAdded: 'limitReached.back.form',
  guestImport: 'limitReached.back.import',
  guestImportPaste: 'limitReached.back.import',
  seatInvite: 'limitReached.back.invitation',
  seatApprove: 'limitReached.back.notNow',
  seatRestore: 'limitReached.back.notNow',
  seatAccept: 'limitReached.back.notNow',
  copy: 'limitReached.back.form',
};

const SAFE: Record<LimitMetAt, string> = {
  makeLive: 'limitReached.safe.draft',
  guestAdded: 'limitReached.safe.form',
  guestImport: 'limitReached.safe.import',
  guestImportPaste: 'guestImport.paste.limitSafe',
  seatInvite: 'limitReached.safe.invitation',
  seatApprove: 'limitReached.safe.request',
  seatRestore: 'limitReached.safe.restore',
  seatAccept: 'limitReached.safe.accept',
  copy: 'limitReached.safe.form',
};

/** The end of the event the limit frees first, as the AC writes it: the event's own zone, in the client's `dateLocale`. */
export function endWords(
  endsAt: string,
  timeZone: string,
  dateLocale: string,
): { date: string; time: string } {
  const at = new Date(endsAt);
  const date = new Intl.DateTimeFormat(dateLocale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(at);
  const time = clockText(
    new Intl.DateTimeFormat(dateLocale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }),
    at,
  );

  return { date, time };
}

function planNameOf(plan: string | undefined, t: Translate): string {
  return plan === 'free' || plan === 'solo' || plan === 'agency' || plan === 'enterprise'
    ? t(`plan.name.${plan}`)
    : (plan ?? '');
}

function raisedLimitLine(raise: Problem['raised'], plan: string, t: Translate): string | null {
  return raise == null
    ? null
    : t('limitReached.raised', { until: raise.until, plan, planAllowed: raise.planAllowed });
}

export function peopleLimitWords(
  limit: Pick<Problem, 'plan' | 'raised'> & { allowed: number; count: number },
  t: Translate,
): { title: string; raised: string | null; figure: string } {
  const { allowed, count, raised } = limit;
  const plan = planNameOf(limit.plan, t);

  return {
    title: t(raised == null ? 'limitReached.title.people' : 'limitReached.title.peopleRaised', {
      count: allowed,
    }),
    raised: raisedLimitLine(raised, plan, t),
    figure: t(raised == null ? 'limitReached.figure.people' : 'limitReached.figure.peopleRaised', {
      count,
      allowed,
      plan,
    }),
  };
}

export function peopleCeilingWords(ceiling: number, count: number, t: Translate) {
  return {
    title: t('limitReached.title.ceiling', { ceiling }),
    figure: t('limitReached.figure.ceiling', { count, ceiling }),
    raised: null,
  };
}

/** A plan limit tells somebody holding billing.manage that the plan cannot be changed in the app; the ceiling is no plan's limit and says nothing of it. */
export function sayPlanFixedElsewhere(
  refusal: Pick<LimitRefusal, 'planLimit'>,
  billing: boolean,
): boolean {
  return refusal.planLimit && billing;
}

/** The refusal for a `plan_limit_reached` or `event_capacity_reached` problem met at `at`; null for any other error. `name` is, in full, whose request a `seatApprove` keeps waiting or who a `seatRestore` keeps suspended. */
export function limitRefusalOf(
  error: unknown,
  at: LimitMetAt,
  t: Translate,
  dateLocale: string,
  name = '',
): LimitRefusal | null {
  if (!(error instanceof ApiError)) return null;

  const problem = error.problem;
  const base = {
    safe: at === 'seatApprove' || at === 'seatRestore' ? t(SAFE[at], { name }) : t(SAFE[at]),
    back: t(BACK[at]),
    goLive: null,
    untick: null,
    planWay: null,
    raised: null,
  };

  if (error.is('event_capacity_reached')) {
    const ceiling = problem.ceiling ?? 0;
    const adding = problem.adding ?? 0;
    const onEvent = problem.onEvent ?? 0;

    if (at === 'guestImport' || at === 'guestImportPaste') {
      return {
        ...base,
        title: t('limitReached.title.ceiling', { ceiling }),
        line: t(at === 'guestImport' ? 'limitReached.importOver' : 'guestImport.paste.limitOver', {
          count: adding,
          room: Math.max(0, ceiling - onEvent),
        }),
        figure: t(
          at === 'guestImport'
            ? 'limitReached.figure.ceilingImport'
            : 'guestImport.paste.ceilingFigure',
          { count: onEvent, ceiling },
        ),
        ways: ['removeGuest'],
        planLimit: false,
      };
    }

    if (at === 'copy') {
      return {
        ...base,
        title: t('limitReached.title.ceiling', { ceiling }),
        line: t('limitReached.copy.overCeiling', { count: adding, ceiling }),
        figure: t('limitReached.copy.figureCeiling', { count: adding }),
        ways: [],
        untick: t('limitReached.copy.untick'),
        planLimit: false,
      };
    }

    return {
      ...base,
      ...peopleCeilingWords(ceiling, onEvent, t),
      line: t('limitReached.guestFull', { count: onEvent }),
      ways: ['removeGuest'],
      planLimit: false,
    };
  }

  if (!error.is('plan_limit_reached')) return null;

  const plan = planNameOf(problem.plan, t);
  const used = problem.used ?? 0;
  const allowed = problem.allowed ?? 0;
  const raise = problem.raised ?? null;
  const planWay = planWayFrom(problem, at);
  if (at === 'guestAdded') {
    return {
      ...base,
      ...peopleLimitWords({ allowed, count: used, plan: problem.plan ?? '', raised: raise }, t),
      line: t('limitReached.guestFull', { count: used }),
      ways: ['removeGuest'],
      planLimit: true,
      planWay,
    };
  }

  const met = {
    ...base,
    planWay,
    raised: raisedLimitLine(raise, plan, t),
  };
  /** The title and figure keys, raised by Soirely support or the plan's own. */
  const by = (key: string) => (raise == null ? key : `${key}Raised`);

  if (at === 'seatAccept') {
    return {
      ...met,
      raised: null,
      title: t('limitReached.title.accept', { organisation: problem.organisation ?? '' }),
      line: null,
      figure: null,
      ways: [],
      planLimit: false,
    };
  }

  if (at === 'seatInvite' || at === 'seatApprove' || at === 'seatRestore') {
    return {
      ...met,
      title: t(by('limitReached.title.seats'), { count: allowed }),
      line: null,
      figure: t(by('limitReached.figure.seats'), { count: used, allowed, plan }),
      ways: ['withdraw', 'removeMember'],
      planLimit: true,
    };
  }

  if (at === 'makeLive') {
    const first = problem.event;
    const end = first == null ? null : endWords(first.endsAt, first.timeZone, dateLocale);

    return {
      ...met,
      title: t(by('limitReached.title.live'), { count: allowed }),
      line: null,
      figure: t(by('limitReached.figure.live'), { count: used, allowed, plan }),
      goLive:
        first == null || end == null
          ? null
          : t('limitReached.goLive', { event: first.name, date: end.date, time: end.time }),
      ways: [],
      planLimit: true,
    };
  }

  if (at === 'guestImport' || at === 'guestImportPaste') {
    const adding = problem.adding ?? 0;

    return {
      ...met,
      title: t(by('limitReached.title.people'), { count: allowed }),
      line: t(at === 'guestImport' ? 'limitReached.importOver' : 'guestImport.paste.limitOver', {
        count: adding,
        room: Math.max(0, allowed - used),
      }),
      figure: t(
        at === 'guestImport' ? by('limitReached.figure.import') : 'guestImport.paste.limitFigure',
        { count: used, allowed, plan },
      ),
      ways: ['removeGuest'],
      planLimit: true,
    };
  }

  const adding = problem.adding ?? 0;

  return {
    ...met,
    title: t(by('limitReached.title.people'), { count: allowed }),
    line: t(raise == null ? 'limitReached.copy.overPlan' : 'limitReached.copy.overRaised', {
      count: adding,
      limit: allowed,
    }),
    figure: t(raise == null ? 'limitReached.copy.figurePlan' : 'limitReached.copy.figureRaised', {
      count: adding,
      plan,
    }),
    ways: [],
    untick: t('limitReached.copy.untick'),
    planLimit: true,
  };
}
