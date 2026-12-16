import { ApiError, type Membership, type Problem } from '@soirely/api-client';
import { type TwoFactorStanding } from '@soirely/domain';
import { type TFunction } from 'i18next';

/** Why an organisation's sign-in rule (sc-69) sent somebody to sign-in, named so the screen can say whose rule it was. */
export type RuleRefusal =
  | { kind: 'timedOut'; organisation: string; days: number; email: string }
  | { kind: 'providerOnly'; organisation: string; providers: string[]; email: string }
  /** Required single sign-on (sc-610). */
  | { kind: 'ssoRequired'; organisation: string; provider: string; email: string };

/** From the API's refusal: a session the inactivity limit ended, or a password the provider-only rule turned away. */
export function ruleRefusal(why: Problem | undefined): RuleRefusal | null {
  if (why == null || why.organisation == null) return null;

  const error = new ApiError(why);

  if (error.is('session_timed_out') && why.days != null) {
    return {
      kind: 'timedOut',
      organisation: why.organisation,
      days: why.days,
      email: why.email ?? '',
    };
  }

  if (error.is('sso_sign_in_required') && why.provider != null) {
    return {
      kind: 'ssoRequired',
      organisation: why.organisation,
      provider: why.provider,
      email: why.email ?? '',
    };
  }

  if (error.is('oauth_only')) {
    return {
      kind: 'providerOnly',
      organisation: why.organisation,
      providers: why.providers ?? [],
      email: why.email ?? '',
    };
  }

  return null;
}

/** Welcome when the session ended, sign-in when a rule turned a password away, carrying the refusal in its query; `ended` adds "You were signed out" when no rule says more. */
export function signInRoute(
  refusal: RuleRefusal | null,
  ended: boolean,
): `/sign-in?${string}` | `/welcome?${string}` {
  const query = new URLSearchParams(ended ? { signedOut: '1' } : {});

  if (refusal?.kind === 'timedOut') {
    query.set('rule', 'timedOut');
    query.set('organisation', refusal.organisation);
    query.set('days', String(refusal.days));
    query.set('email', refusal.email);
  }

  if (refusal?.kind === 'providerOnly') {
    query.set('rule', 'providerOnly');
    query.set('organisation', refusal.organisation);
    query.set('providers', refusal.providers.join(','));
    query.set('email', refusal.email);
  }

  if (refusal?.kind === 'ssoRequired') {
    query.set('rule', 'ssoRequired');
    query.set('organisation', refusal.organisation);
    query.set('provider', refusal.provider);
    query.set('email', refusal.email);
  }

  return refusal?.kind === 'providerOnly' || refusal?.kind === 'ssoRequired'
    ? `/sign-in?${query.toString()}`
    : `/welcome?${query.toString()}`;
}

/** The refusal back out of sign-in's query, or null when it carries none or a malformed one. */
export function refusalFromParams(params: Partial<Record<string, string>>): RuleRefusal | null {
  const organisation = params.organisation;
  if (organisation == null || organisation === '') return null;

  if (params.rule === 'timedOut') {
    const days = Number(params.days);

    return Number.isInteger(days) && days > 0
      ? { kind: 'timedOut', organisation, days, email: params.email ?? '' }
      : null;
  }

  if (params.rule === 'ssoRequired') {
    const provider = params.provider ?? '';

    return provider === ''
      ? null
      : { kind: 'ssoRequired', organisation, provider, email: params.email ?? '' };
  }

  if (params.rule === 'providerOnly') {
    const providers = (params.providers ?? '').split(',').filter((provider) => provider !== '');

    return { kind: 'providerOnly', organisation, providers, email: params.email ?? '' };
  }

  return null;
}

/** Sign-in once the held challenge has run out: it says the sign-in timed out, with the address kept (sc-29961). */
export function timedOutSignIn(email: string) {
  return { pathname: '/sign-in', params: { email, codeTimedOut: '1' } } as const;
}

/** Whether sign-in's query says a two-factor sign-in ran out, as `timedOutSignIn` writes it. */
export function codeTimedOutFromParams(params: Partial<Record<string, string>>): boolean {
  return params.codeTimedOut != null;
}

/** What takes the welcome's tagline: a provider failing, then a rule's sign-out, then a plain one. */
export function saidOnWelcome(
  params: Partial<Record<string, string>>,
  providerFailed: string | null,
  t: TFunction,
): [string, string] | null {
  if (providerFailed != null)
    return [
      t('signIn.providerFailedTitle', { provider: providerFailed }),
      t('signIn.providerFailedBody', { provider: providerFailed }),
    ];

  const refusal = refusalFromParams(params);
  if (refusal?.kind === 'timedOut')
    return [
      t('signIn.timedOutTitle', { organisation: refusal.organisation }),
      t('signIn.timedOutBody', { organisation: refusal.organisation, count: refusal.days }),
    ];

  return params.signedOut == null ? null : [t('signIn.endedTitle'), t('signIn.endedBody')];
}

/** The providers named in the refusal, Google first whatever order the API lists them in, as the heading names them (sc-96668); Google and Apple when it named none. */
export function providerNames(providers: readonly string[]): string[] {
  const names: Record<string, string> = { google: 'Google', apple: 'Apple' };

  return [...(providers.length > 0 ? providers : ['google', 'apple'])]
    .sort((a, b) => Number(b === 'google') - Number(a === 'google'))
    .map((provider) => names[provider] ?? provider);
}

export type RulesNotice = 'due' | 'readOnly' | 'twoFactor' | 'changed';

/** What the member's organisation's rules ask of them, in the order the design stacks them. */
export function rulesNotices(
  organisation: Membership,
  seenAt: string | null | undefined,
  twoFactorPutOff: boolean,
  standing: TwoFactorStanding = 'clear',
): RulesNotice[] {
  const notices: RulesNotice[] = [];
  const changedAt = organisation.signInRules.changedAt;

  // Past the deadline the whole screen says it instead (TwoFactorOverdue).
  if (standing === 'overdue') return notices;
  if (standing === 'due') notices.push('due');
  if (organisation.readOnlyUntilLinked) notices.push('readOnly');
  if (organisation.withheldUntilTwoFactor.length > 0 && !twoFactorPutOff) notices.push('twoFactor');
  if (changedAt != null && seenAt !== undefined && changedAt !== seenAt) notices.push('changed');

  return notices;
}

/** The other organisation whose shorter limit applies to this member, or null when it is this one's own or none. */
export function limitFromElsewhere(
  limit: { organisationId: string; organisation: string; days: number } | null,
  organisationId: string,
): { organisation: string; days: number } | null {
  if (limit == null || limit.organisationId === organisationId) return null;

  return { organisation: limit.organisation, days: limit.days };
}
