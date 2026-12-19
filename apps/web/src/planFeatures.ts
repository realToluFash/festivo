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

const positions = new Map<string, number>(
  PLAN_FEATURE_ORDER.map((feature, index) => [feature, index]),
);

export function orderPlanFeatures(features: readonly string[]): string[] {
  const position = (feature: string) => positions.get(feature) ?? PLAN_FEATURE_ORDER.length;

  return [...features].sort((a, b) => position(a) - position(b));
}
