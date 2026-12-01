import type { PausedOrganisation } from '@soirely/api-client';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../session.ts';
import { membership } from '../test-memberships.ts';
import { SettingsList } from './SettingsList.tsx';

const CASA_LUMEN: PausedOrganisation = {
  ...membership({ id: 'org_casa', name: 'Casa Lumen Eventos' }),
  suspension: {
    reason: 'address_gone',
    domain: 'casalumen.es',
    since: { at: '2026-11-02T09:00:00+00:00', written: 'Monday, Nov 2' },
    removesAt: null,
    onlyOwner: false,
  },
  ownerClaim: null,
};

function listFor(
  seededAs: 'owner' | 'administrator' | 'member',
  at = '/app/settings',
  paused: { alone: boolean } | null = null,
): HTMLElement {
  const organisation = membership({
    role: { id: `role_${seededAs}`, seededAs, name: null },
    ...(seededAs === 'member' ? { permissions: [] } : {}),
  });
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId: 'u_folake',
    needsOrganisation: false,
    hasPassword: true,
    organisation: paused?.alone === true ? null : organisation,
    organisations: paused?.alone === true ? [] : [organisation],
    pausedIn: paused == null ? null : CASA_LUMEN,
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };
  __setSessionState({ status: 'signedIn', session });

  render(
    <MemoryRouter initialEntries={[at]}>
      <SettingsList />
    </MemoryRouter>,
  );

  return screen.getByRole('navigation', { name: 'Settings' });
}

function groupOf(list: HTMLElement, name: string): string[] {
  const heading = within(list).getByRole('heading', { name });
  const group = heading.parentElement;
  if (group == null) throw new Error(`no group under ${name}`);

  return within(group)
    .getAllByRole('link')
    .map((link) => link.textContent ?? '');
}

describe('the Settings list (sc-30190)', () => {
  it('lists your account first: Account, Security, Notifications and Personalisation (sc-30441)', () => {
    expect(groupOf(listFor('member'), 'Your account')).toEqual([
      'FAAccount',
      'Security',
      'Notifications',
      'Personalisation',
    ]);
  });

  it.each(['owner', 'administrator'] as const)(
    'gives an %s General, Members, Sign-in rules, Vendors, Data and control and Plan and billing, and no Roles',
    (seededAs) => {
      expect(groupOf(listFor(seededAs), 'Organisation settings')).toEqual([
        expect.stringMatching(/General$/),
        'Members',
        'Sign-in rules',
        'Vendors',
        'Data and control',
        'Plan and billing',
      ]);
    },
  );

  it('gives a member General and Sign-in rules, and no Members, Vendors, Data and control or Plan and billing', () => {
    expect(groupOf(listFor('member'), 'Organisation settings')).toEqual([
      expect.stringMatching(/General$/),
      'Sign-in rules',
    ]);
  });

  it.each([
    ['/app/account', 'Account', 'Account – Your account – Soirely'],
    ['/app/account/security', 'Security', 'Security – Your account – Soirely'],
    ['/app/account/notifications', 'Notifications', 'Notifications – Your account – Soirely'],
    ['/app/account/personalisation', 'Personalisation', 'Personalisation – Your account – Soirely'],
    ['/app/settings', 'General', 'General – Settings – Soirely'],
    ['/app/settings/members', 'Members', 'Members – Settings – Soirely'],
    ['/app/settings/sign-in-rules', 'Sign-in rules', 'Sign-in rules – Settings – Soirely'],
    ['/app/settings/vendors', 'Vendors', 'Vendors – Settings – Soirely'],
    [
      '/app/settings/data-and-control/export',
      'Data and control',
      'Data and control – Settings – Soirely',
    ],
    ['/app/settings/plan-and-billing', 'Plan and billing', 'Plan and billing – Settings – Soirely'],
  ])('at %s selects %s alone, and titles the page', (at, name, title) => {
    const list = listFor('owner', at);
    const current = within(list)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');

    expect(current.map((link) => link.textContent)).toEqual([expect.stringMatching(`${name}$`)]);
    expect(current[0]?.className).toContain('is-on');
    expect(document.title).toBe(title);
  });

  it.each([
    ['an owner in another organisation', false],
    ['in no other organisation', true],
  ])(
    'lists the paused organisation’s General, with its initials, then Sign-in rules, for a member %s (sc-86077)',
    (_, alone) => {
      expect(
        groupOf(listFor('owner', '/app/settings', { alone }), 'Organisation settings'),
      ).toEqual(['CLGeneral', 'Sign-in rules']);
    },
  );
});
