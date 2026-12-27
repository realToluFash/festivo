export const PLAN_FEATURE_ORDER = [
  'service_floor',
  'guest_list',
  'seating',
  'invitations',
  'budget',
  'vendors',
  'sms_channel',
  'whatsapp_channel',
  'assistant',
  'guest_data_deletion',
  'margin',
  'enquiries',
  'branding',
  'email_domains',
  'audit_log',
  'api',
] as const;

export type PlanFeature = (typeof PLAN_FEATURE_ORDER)[number];

/** In the catalogue and not built yet, so no buyer is shown them; each comes off this list with the story that ships it (sc-215001). */
const NOT_BUILT: readonly string[] = ['branding', 'api'] satisfies PlanFeature[];

export function isShownToBuyers(feature: string): boolean {
  return !NOT_BUILT.includes(feature);
}

export const BUYER_FEATURES: readonly PlanFeature[] = PLAN_FEATURE_ORDER.filter(isShownToBuyers);

const positions = new Map<string, number>(
  PLAN_FEATURE_ORDER.map((feature, index) => [feature, index]),
);

export function buyerFeatures(features: readonly string[]): string[] {
  const position = (feature: string) => positions.get(feature) ?? PLAN_FEATURE_ORDER.length;

  return features.filter(isShownToBuyers).sort((a, b) => position(a) - position(b));
}
