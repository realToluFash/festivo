import { type ShellSection } from '../../components/settingsShell.ts';

/** A Settings page at rest, or with a reload out that stays out until the dock ends it, so the two can be compared (sc-200744). */
export type HeldRefresh = 'idle' | 'out';

export function heldRefreshOf(given: string | undefined): HeldRefresh | null {
  return given === 'idle' || given === 'out' ? given : null;
}

export type HeldLanguage = 'en' | 'es' | 'fr' | 'pt';

const LANGUAGES: readonly string[] = ['en', 'es', 'fr', 'pt'] satisfies readonly HeldLanguage[];

/** Null leaves the app's own language. */
export function heldLanguageOf(given: string | undefined): HeldLanguage | null {
  return given != null && LANGUAGES.includes(given) ? (given as HeldLanguage) : null;
}

export interface HeldRefreshBoard {
  title: string;
  what: string;
  href: string;
}

type HeldPage = Extract<ShellSection, 'account' | 'security' | 'notifications' | 'signInRules'>;

export const HELD_PAGES: readonly {
  page: HeldPage | 'dataAndControl';
  name: string;
  path: string;
}[] = [
  { page: 'account', name: 'Account', path: '/demo/settings/account' },
  { page: 'security', name: 'Security', path: '/demo/settings/security' },
  { page: 'notifications', name: 'Notifications', path: '/demo/settings/notifications' },
  { page: 'signInRules', name: 'Sign-in rules', path: '/demo/settings/sign-in-rules' },
  { page: 'dataAndControl', name: 'Data and control', path: '/demo/settings/data-and-control' },
];

/** sc-200744: open each on a phone and a tablet, each way up, and on a 360 dp Android phone at 200%. */
export const HELD_REFRESH_BOARDS: readonly HeldRefreshBoard[] = HELD_PAGES.flatMap(
  ({ name, path }) => [
    {
      title: `Settings › ${name} · at rest`,
      what: 'The page loaded and nothing out. The dock’s At rest turns to Reload out and back: Refreshing… shows at the end of the title’s row, or, where the two do not fit, on the line kept for it under the title, and nothing else moves',
      href: `${path}?refresh=idle`,
    },
    {
      title: `Settings › ${name} · a reload out`,
      what: 'The same page with Refreshing… showing, held until the dock’s Reload out turns to At rest',
      href: `${path}?refresh=out`,
    },
    {
      title: `Settings › ${name} · a reload out, in French`,
      what:
        name === 'Data and control'
          ? 'The title and Refreshing… in French, over the board’s English; lang=es and lang=pt open the others'
          : 'The same in French; lang=es and lang=pt open the others',
      href: `${path}?refresh=out&lang=fr`,
    },
  ],
);
