export interface OrganisationBarBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190530's states, each on a phone upright and an iPad either way: the bar names the step, and Sign out is its own outlined button at the right. */
export const ORGANISATION_BAR_BOARDS: readonly OrganisationBarBoard[] = [
  {
    title: 'Loading, held',
    what: 'Invitations and join offers still reading: the bar says Your organisation, Sign out at the right ends the session',
    href: '/demo/organisation?state=loading&hold=1',
  },
  {
    title: 'Loading, then the fields',
    what: 'The read finishes and the fields appear under the same bar; Sign out first, and the welcome screen stays',
    href: '/demo/organisation?state=loading',
  },
  {
    title: 'Organisation entry',
    what: 'Organisation name and Country under the bar; Continue goes on as today',
    href: '/demo/organisation',
  },
  {
    title: 'Organisation entry, after Google',
    what: 'The same bar at step 1 of 2',
    href: '/demo/organisation?via=google',
  },
  {
    title: 'Invitations',
    what: 'You’re invited under the same bar',
    href: '/demo/invited',
  },
  {
    title: 'Waiting to join',
    what: 'Waiting for approval under the same bar',
    href: '/demo/organisation?state=waiting',
  },
];
