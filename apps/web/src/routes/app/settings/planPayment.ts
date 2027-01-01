import type { BillingPlan, Plan } from '@soirely/api-client';

export const SLOW_AFTER_MS = 120_000;

/** A payment made from this tab that the provider's webhook has not confirmed yet (sc-3935). */
export interface PlanPayment {
  plan: Plan;
  interval: 'month' | 'year';
  paidAt: number;
}

const keyOf = (organisationId: string) => `soirely.planPayment.${organisationId}`;

/** Session storage is the tab's own: the line outlives a reload and nothing else. */
export function readPlanPayment(organisationId: string): PlanPayment | null {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(keyOf(organisationId)) ?? 'null');
    const held = raw as Partial<PlanPayment> | null;

    return held != null && typeof held.paidAt === 'number' && held.plan != null
      ? (held as PlanPayment)
      : null;
  } catch {
    return null;
  }
}

export function keepPlanPayment(organisationId: string, payment: PlanPayment | null): void {
  try {
    if (payment == null) window.sessionStorage.removeItem(keyOf(organisationId));
    else window.sessionStorage.setItem(keyOf(organisationId), JSON.stringify(payment));
  } catch {
    // Storage refused: the line lasts until a reload.
  }
}

export function isConfirmed(plan: BillingPlan, payment: PlanPayment): boolean {
  return plan.plan === payment.plan && plan.interval === payment.interval;
}
