import { roleHolds } from '@soirely/domain';

export type Destination = 'home' | 'events' | 'calendar' | 'settings';

export const DESTINATION_HREF = {
  home: '/',
  events: '/events',
  calendar: '/calendar',
  settings: '/settings',
} as const satisfies Record<Destination, string>;

/** The frame's Home tap, told apart from a replace to Home, which is a launch and reads the account again (sc-28178). */
export const HOME_TAPPED = { pathname: '/', params: { tapped: '1' } } as const;

/** Events and Calendar for anyone in an organisation: a Member's list holds the events they have a role on (sc-29914). */
export function destinations(
  organisation: { permissions: readonly string[] } | null,
): readonly Destination[] {
  return ['home', ...(organisation != null ? (['events', 'calendar'] as const) : []), 'settings'];
}

export type SettingsSection =
  | 'account'
  | 'security'
  | 'notifications'
  | 'personalisation'
  | 'organisation'
  | 'members'
  | 'signInRules';

export const SECTION_HREF = {
  account: '/settings/account',
  security: '/settings/security',
  notifications: '/settings/notifications',
  personalisation: '/settings/personalisation',
  organisation: '/settings/organisation',
  members: '/settings/members',
  signInRules: '/settings/sign-in-rules',
} as const satisfies Record<SettingsSection, string>;

/** Data and control (sc-560) is not a section of its own kind: its row follows the organisation's, for whoever manages it. */
export const DATA_AND_CONTROL = 'dataAndControl';

export const DATA_HREF = {
  hub: '/settings/data-and-control',
  emailDomains: '/settings/data-and-control/email-domains',
  auditLog: '/settings/data-and-control/audit-log',
  auditEntry: '/settings/data-and-control/audit-entry',
} as const;

/** Plan (sc-3948) follows the organisation's row, for whoever reads billing; the app shows the plan and never sells it. */
export const PLAN = 'plan';

export const PLAN_HREF = '/settings/plan';

export type SettingsOpen = SettingsSection | typeof DATA_AND_CONTROL | typeof PLAN;

export function planListed(organisation: { permissions: readonly string[] } | null): boolean {
  return organisation != null && roleHolds(organisation, 'billing.read');
}

export function dataAndControlListed(
  organisation: { permissions: readonly string[] } | null,
): boolean {
  return organisation != null && roleHolds(organisation, 'organisation.manage');
}

/** What the Settings list is drawn for: the organisation in use, or while the pill names a paused one, that one by no permission, since a paused membership holds no role (sc-86077). */
export function listedFor(
  organisation: { name: string; permissions: readonly string[] } | null,
  paused: { name: string } | null | undefined,
): { name: string; permissions: readonly string[] } | null {
  return paused == null ? organisation : { name: paused.name, permissions: [] };
}

/** The interim screens' old paths, kept so a link to one still lands on its Settings page. */
export const INTERIM_HREF = {
  '/security': SECTION_HREF.security,
  '/account': SECTION_HREF.account,
} as const;

export function destinationOf(pathname: string): Destination {
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return under(DESTINATION_HREF.settings)
    ? 'settings'
    : under(DESTINATION_HREF.events)
      ? 'events'
      : under(DESTINATION_HREF.calendar)
        ? 'calendar'
        : 'home';
}

export interface SettingsGroup {
  heading: 'yourAccount' | 'organisationHeading';
  sections: readonly SettingsSection[];
}

/** Members only for an Owner or an Admin, as on the web; nobody has Roles, each role being fixed (sc-29914). */
export function settingsGroups(
  organisation: { permissions: readonly string[] } | null,
): readonly SettingsGroup[] {
  const yours: SettingsGroup = {
    heading: 'yourAccount',
    sections: ['account', 'security', 'notifications', 'personalisation'],
  };
  if (organisation == null) return [yours];

  return [
    yours,
    {
      heading: 'organisationHeading',
      sections: [
        'organisation',
        ...(roleHolds(organisation, 'members.read') ? (['members'] as const) : []),
        'signInRules',
      ],
    },
  ];
}

/** A row of the Settings list below your card, which stands for Account. */
export type SettingsListed = Exclude<SettingsOpen, 'account'>;

/** The Settings list's rows under each heading: Plan straight after Organisation for whoever reads billing (sc-3948), and Data and control last for whoever manages the organisation (sc-560). */
export function settingsListRows(
  organisation: { permissions: readonly string[] } | null,
): readonly { heading: SettingsGroup['heading']; rows: readonly SettingsListed[] }[] {
  return settingsGroups(organisation).map(({ heading, sections }) => {
    const rows = sections
      .filter((section): section is Exclude<SettingsSection, 'account'> => section !== 'account')
      .flatMap((section): SettingsListed[] =>
        section === 'organisation' && planListed(organisation) ? [section, PLAN] : [section],
      );

    return {
      heading,
      rows:
        heading === 'organisationHeading' && dataAndControlListed(organisation)
          ? [...rows, DATA_AND_CONTROL]
          : rows,
    };
  });
}
