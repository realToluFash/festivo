import { ApiError, type RecoveryOpening, type RecoveryState } from '@soirely/api-client';
import { codeProblem, recoveryFirstStep } from '@soirely/domain';

export type RecoveryField = 'emailCode' | 'phoneCode';

/** The field's label, which is also the name a screen reader reads (sc-11238). */
export function recoveryCodeLabel(field: RecoveryField, fromWhatsApp: boolean): string {
  if (field === 'emailCode') return 'lostTwoFactor.emailLabel';

  return fromWhatsApp ? 'lostTwoFactor.phoneLabelWhatsApp' : 'lostTwoFactor.phoneLabel';
}

/** Both codes checked before asking (sc-509): the message key for each one that is blank or not 6 digits. */
export function recoveryCodeProblems(
  fields: readonly RecoveryField[],
  typed: Record<RecoveryField, string>,
  fromWhatsApp: boolean,
): Partial<Record<RecoveryField, string>> {
  const found: Partial<Record<RecoveryField, string>> = {};

  for (const field of fields) {
    const problem = codeProblem(typed[field]);

    if (problem === 'short') found[field] = 'lostTwoFactor.codeShort';
    else if (problem === 'blank') {
      found[field] =
        field === 'emailCode'
          ? 'lostTwoFactor.emailBlank'
          : fromWhatsApp
            ? 'lostTwoFactor.phoneBlankWhatsApp'
            : 'lostTwoFactor.phoneBlank';
    }
  }

  return found;
}

/** The codes the server says are wrong, by its violations; null for any other refusal. */
export function wrongRecoveryCodes(
  refusal: unknown,
  fields: readonly RecoveryField[],
): RecoveryField[] | null {
  if (!(refusal instanceof ApiError) || !refusal.is('verification_code_invalid')) return null;

  return (refusal.problem.violations ?? [])
    .map((violation) => violation.propertyPath)
    .filter((path): path is RecoveryField => (fields as readonly string[]).includes(path));
}

export type StartRefusal = 'limited' | 'nobody' | 'timedOut' | 'failed';

/** Why "Send the codes" was refused: the daily limit, nobody to answer, or a sign-in that has lapsed. */
export function startRefusal(refusal: unknown): StartRefusal {
  if (!(refusal instanceof ApiError)) return 'failed';
  if (refusal.is('too_many_attempts')) return 'limited';
  if (refusal.is('recovery_nobody_to_approve')) return 'nobody';

  return refusal.is('two_factor_challenge_invalid') ? 'timedOut' : 'failed';
}

/** A newer request took over on another device: every step says so, and this one starts again (pm #1267). */
export function replacedElsewhere(refusal: unknown): boolean {
  return refusal instanceof ApiError && refusal.is('recovery_request_replaced');
}

export type CancelOutcome =
  | { kind: 'cancelled'; state: RecoveryState }
  | { kind: 'answered'; state: RecoveryState }
  | { kind: 'replaced' }
  | { kind: 'notCancelled' };

export interface RecoveryCancelling {
  cancel: () => Promise<RecoveryState>;
  state: () => Promise<RecoveryState>;
}

/** A request answered before the cancel arrived shows that answer; a cancel that closes nothing says so (sc-30737). */
export async function cancelRecovery(on: RecoveryCancelling): Promise<CancelOutcome> {
  try {
    return { kind: 'cancelled', state: await on.cancel() };
  } catch (refusal) {
    if (replacedElsewhere(refusal)) return { kind: 'replaced' };
    if (!(refusal instanceof ApiError && refusal.is('recovery_request_closed')))
      return { kind: 'notCancelled' };
  }

  try {
    return { kind: 'answered', state: await on.state() };
  } catch {
    return { kind: 'notCancelled' };
  }
}

export type RecoveryShown =
  | { kind: 'loading' }
  | { kind: 'start'; opening: RecoveryOpening; limitedUntil: string | null; sending: boolean }
  /** `reference` only when Soirely refused a press, never on arriving here (sc-138902). */
  | { kind: 'nobody'; supportAddress: string; reference: string | null }
  | { kind: 'request'; recovery: string; state: RecoveryState }
  | { kind: 'replaced' }
  | { kind: 'signIn' }
  | { kind: 'timedOut' }
  | { kind: 'failed' };

export interface RecoveryLoading {
  challenge: string | null;
  held: () => Promise<string | null>;
  hold: (recovery: string) => Promise<void>;
  drop: () => Promise<void>;
  state: (recovery: string) => Promise<RecoveryState>;
  opening: (challenge: string) => Promise<RecoveryOpening>;
}

/** What the screen opens on. A held handle is read only when recoveryFirstStep says so (QA #1262). */
export async function loadRecovery(on: RecoveryLoading): Promise<RecoveryShown> {
  const held = await on.held();

  if (recoveryFirstStep(on.challenge, held) === 'held' && held != null) {
    try {
      return { kind: 'request', recovery: held, state: await on.state(held) };
    } catch (refusal) {
      if (replacedElsewhere(refusal)) return { kind: 'replaced' };
      if (!(refusal instanceof ApiError && refusal.is('recovery_request_invalid')))
        return { kind: 'failed' };

      await on.drop();
    }
  }

  if (on.challenge == null) return { kind: 'signIn' };
  if (held != null) await on.drop();

  try {
    const opening = await on.opening(on.challenge);

    if (opening.open != null) {
      await on.hold(opening.open.recovery);
      return { kind: 'request', ...opening.open };
    }

    return opening.nobody
      ? { kind: 'nobody', supportAddress: opening.supportAddress, reference: null }
      : { kind: 'start', opening, limitedUntil: null, sending: false };
  } catch (refusal) {
    return startRefusal(refusal) === 'timedOut' ? { kind: 'timedOut' } : { kind: 'failed' };
  }
}
