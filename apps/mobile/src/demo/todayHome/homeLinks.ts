import { type StateName, isStateName } from './todayHomeStates.ts';

/** What opens the look Today had before sc-203809, which keeps its own states there. */
export const OLDER = [
  'moment',
  'toast',
  'switcher',
  'create',
  'orgs',
  'now',
  'arrived',
  'numbers',
  'invites',
  'figures',
  'needs',
  'starts',
  'reads',
  'load',
  'retry',
  'linked',
  'terms',
  'reach',
  'sidebar',
] as const;

export type TodayLink = Partial<Record<(typeof OLDER)[number] | 'state' | 'words' | 'n', string>>;

/** The state a link opens in the approved look, or null for the older one: nobody in no organisation has a Today of their own. */
export function homeStateOf(link: TodayLink, organised: boolean): StateName | null {
  if (isStateName(link.state)) return link.state;
  const older = link.state != null || OLDER.some((name) => link[name] != null);

  return older || !organised ? null : 'planning';
}
