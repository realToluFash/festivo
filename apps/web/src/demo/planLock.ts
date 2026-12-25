/** sc-181860: a locked feature's card names the lowest plan that has it. */

import type { Role } from './limitReached.ts';
import type { LockedFeature, OrgPlan } from './planLift.ts';

export interface LockState {
  feature: LockedFeature;
  on: OrgPlan;
  role: Role;
  sold: boolean;
}

export const FEATURE_NAME: Record<LockedFeature, string> = {
  margin: 'Margin',
  enquiries: 'Enquiries',
  branding: 'Branding',
  email_domains: 'Email domains',
  audit_log: 'Audit log',
};

export const CONTACT_ENTERPRISE = 'Contact Soirely about Enterprise';

const STATES = {
  marginFree: { feature: 'margin', on: 'free', role: 'manage', sold: true },
  enquiriesFree: { feature: 'enquiries', on: 'free', role: 'manage', sold: true },
  marginFreeOther: { feature: 'margin', on: 'free', role: 'other', sold: true },
  brandingFree: { feature: 'branding', on: 'free', role: 'manage', sold: true },
  brandingSolo: { feature: 'branding', on: 'solo', role: 'manage', sold: true },
  brandingSoloOther: { feature: 'branding', on: 'solo', role: 'other', sold: true },
  marginNotSold: { feature: 'margin', on: 'free', role: 'manage', sold: false },
  brandingSoloNotSold: { feature: 'branding', on: 'solo', role: 'manage', sold: false },
  auditLogAgency: { feature: 'audit_log', on: 'agency', role: 'manage', sold: true },
  brandingAgency: { feature: 'branding', on: 'agency', role: 'manage', sold: true },
} as const satisfies Record<string, LockState>;

export type LockStateName = keyof typeof STATES;

export function lockStateOf(name: string | null): LockStateName {
  return name != null && name in STATES ? (name as LockStateName) : 'marginFree';
}

export function lockState(name: LockStateName): LockState {
  return STATES[name];
}

/** A Free organisation's lock met in its place, on Budget or Enquiries: `&billing=other` is someone without billing.manage, `&sold=no` a country where paid plans are not sold. */
export function freeLockOf(feature: 'margin' | 'enquiries', params: URLSearchParams): LockState {
  return {
    feature,
    on: 'free',
    role: params.get('billing') === 'other' ? 'other' : 'manage',
    sold: params.get('sold') !== 'no',
  };
}

const at = (state: LockStateName, name: string) => ({ to: `plan-lock?state=${state}`, name });

export const PLAN_LOCK_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'A locked feature names the lowest plan that has it, the card alone (sc-181860; in place: Budget’s See margin and Enquiries on Free)',
    states: [
      at('marginFree', 'Margin on Free, billing.manage: Available on Solo, Buy Solo'),
      at('enquiriesFree', 'Enquiries on Free, billing.manage: Available on Solo, Buy Solo'),
      at('marginFreeOther', 'Margin on Free, anyone else: Available on Solo, Ask an owner'),
      at(
        'brandingFree',
        'Reference for sc-184920: Branding on Free, Available on Agency, Buy Agency',
      ),
      at('brandingSolo', 'Reference for sc-184920: Branding on Solo, Move to Agency…'),
      at('brandingSoloOther', 'Reference for sc-184920: Branding on Solo, Ask an owner'),
      at('marginNotSold', 'Margin on Free, paid plans not sold here: Talk to us'),
      at('brandingSoloNotSold', 'Reference for sc-184920: Branding on Solo, not sold, Talk to us'),
      at('auditLogAgency', 'Audit log on Agency: Available on Enterprise, as today'),
      at('brandingAgency', 'Reference for sc-184920: Branding on Agency, no lock'),
    ],
  },
];
