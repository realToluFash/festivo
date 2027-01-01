import type { GuestScreen } from './nav.ts';

const NAMES: Partial<Record<GuestScreen, string>> = {
  list: 'Invitations',
  codes: 'Your codes',
  profile: 'Profile',
};

interface Opened {
  key: string;
  params?: object | undefined;
}

/** The name of the screen Back opens, or plain Back where that screen has no short name. */
export function wayBack(routes: readonly Opened[], key: string, otherwise: GuestScreen): string {
  const under = routes[routes.findIndex((route) => route.key === key) - 1];
  const { screen } = (under?.params ?? { screen: otherwise }) as { screen?: GuestScreen };

  return (screen != null && NAMES[screen]) || 'Back';
}
