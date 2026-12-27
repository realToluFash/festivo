export const LINK_REPLACEMENT_NOTICES = [
  'unsent',
  'pending',
  'sent',
  'notSent',
  'unknown',
] as const;

export type LinkReplacementNotice = (typeof LINK_REPLACEMENT_NOTICES)[number];
