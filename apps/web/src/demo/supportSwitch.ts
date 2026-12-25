import type { DemoLink } from './settings.ts';
import { type Section, supportBillingAt } from './supportBilling.ts';

/** sc-207960: Billing holds one organisation's name, cards and actions at a time while staff follow another's link. */
export const SUPPORT_SWITCH_STATES = [
  'switch',
  'switchLoading',
  'switchCard',
  'switchFailed',
] as const;

export type SupportSwitchState = (typeof SUPPORT_SWITCH_STATES)[number];

export function switchStateOf(raw: string | null): SupportSwitchState | null {
  return SUPPORT_SWITCH_STATES.find((state) => state === raw) ?? null;
}

export const SLOW_CARD: Section = 'account';

export interface Visit {
  at: string;
  identity: 'loading' | 'confirmed' | 'gone' | 'failed';
  slow: Section | null;
  /** The answer for an organisation left while it was still loading. */
  left: 'waiting' | 'arrived' | null;
}

export function firstVisit(state: SupportSwitchState | null, org: string | null): Visit {
  const at = visitKey(state, org);
  if (state === 'switchLoading' || (state === 'switch' && org != null))
    return { at, identity: 'loading', slow: null, left: null };
  if (state === 'switchFailed') return { at, identity: 'failed', slow: null, left: null };

  return {
    at,
    identity: 'confirmed',
    slow: state === 'switchCard' ? SLOW_CARD : null,
    left: null,
  };
}

export function nextVisit(
  last: Visit,
  state: SupportSwitchState | null,
  org: string | null,
): Visit {
  if (state == null) return firstVisit(state, org);

  return {
    at: visitKey(state, org),
    identity: 'loading',
    slow: null,
    left: last.identity === 'loading' ? 'waiting' : null,
  };
}

export function visitKey(state: SupportSwitchState | null, org: string | null): string {
  return `${state ?? ''}:${org ?? ''}`;
}

export const SWITCH_WORDS = {
  loading: { en: 'Loading billing…', fr: 'Chargement de la facturation…' },
  standIn: 'Stand-ins for the answers this page waits for, in the demo only.',
  named: 'The name arrives, with every card ready',
  namedFirst: 'The name arrives before the Billing account card',
  gone: 'The organisation no longer exists',
  failed: 'The name fails to load',
  card: 'The Billing account card arrives',
  left: 'The answer for the organisation you left arrives',
  leftArrived: 'The answer for the organisation you left arrived, and the page did not change.',
};

const DESTINATION = 'org-ire-weddings';

const NAMES: Record<SupportSwitchState, string> = {
  switch:
    'Follow another organisation’s name in Billing account, then answer for it; Back and Forward',
  switchLoading: 'The name is still loading: no organisation name, cards or actions',
  switchCard: 'The name is confirmed, and its Billing account card is still loading',
  switchFailed: 'The name did not load, with Try again',
};

export const SUPPORT_SWITCH_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Switching organisation on Billing in the support console (sc-207960)',
    states: SUPPORT_SWITCH_STATES.flatMap((state) => {
      const at = state === 'switch' ? {} : { org: DESTINATION };

      return [
        { to: supportBillingAt(state, at), name: NAMES[state] },
        { to: supportBillingAt(state, { ...at, lang: 'fr' }), name: `${NAMES[state]}, in French` },
      ];
    }),
  },
];
