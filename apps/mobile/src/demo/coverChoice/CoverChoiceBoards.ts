import { COVER_STATES, coverHref } from './coverChoiceRules.ts';

/** sc-190511's states, each on a phone upright and an iPad either way. */
export const COVER_CHOICE_BOARDS: readonly { title: string; what: string; href: string }[] =
  COVER_STATES.map(({ key, title, what }) => ({ title, what, href: coverHref(key) }));
