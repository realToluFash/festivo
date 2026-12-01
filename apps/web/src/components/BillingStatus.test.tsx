import type { Membership, OrganisationSubscription } from '@soirely/api-client';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { __setSessionState, type Session } from '../session.ts';
import { OWNER_PERMISSIONS, membership } from '../test-memberships.ts';
import { BillingBanner, RunningNormally } from './BillingStatus.tsx';

const PAST_DUE: OrganisationSubscription = {
  status: 'past_due',
  periodEnd: null,
  retryAt: '2026-11-30T09:00:00+00:00',
  readOnlyAt: '2026-12-10T09:00:00+00:00',
};

const READ_ONLY: OrganisationSubscription = {
  ...PAST_DUE,
  status: 'read_only',
  retryAt: null,
  readOnlyAt: null,
};

function signedIn(organisation: Membership): void {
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
    organisation,
    organisations: [organisation],
    pausedIn: null,
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };
  __setSessionState({ status: 'signedIn', session });
}

const reading = OWNER_PERMISSIONS.filter((permission) => permission !== 'billing.manage');
const nothing = OWNER_PERMISSIONS.filter((permission) => !permission.startsWith('billing.'));

describe('BillingBanner (sc-3937)', () => {
  it('says the next try and the read-only day, with Update payment method for billing.manage', () => {
    signedIn(membership({ subscription: PAST_DUE }));
    render(<BillingBanner />);

    expect(screen.getByRole('status').textContent).toBe(
      'Your last payment failed. We will try again on Monday, Nov 30. After Thursday, Dec 10, Ìrè Events becomes read-only.',
    );
    expect(screen.getByRole('button', { name: 'Update payment method' })).toBeTruthy();
  });

  it('gives billing.read alone the words and no button, and nobody else anything', () => {
    signedIn(membership({ subscription: READ_ONLY, permissions: reading }));
    const { unmount } = render(<BillingBanner />);

    expect(screen.getByRole('status').textContent).toBe(
      'Read-only until the payment is made. Live events are running normally.',
    );
    expect(screen.queryByRole('button')).toBeNull();
    unmount();

    signedIn(membership({ subscription: READ_ONLY, permissions: nothing }));
    render(<BillingBanner />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows nothing new to an organisation that pays on time', () => {
    signedIn(membership());
    const { container } = render(<BillingBanner />);

    expect(container.innerHTML).toBe('');
  });
});

describe('RunningNormally (sc-3937)', () => {
  it('sits beside a live event while read-only, for anyone who sees the event', () => {
    signedIn(membership({ subscription: READ_ONLY, permissions: nothing }));
    const { unmount } = render(<RunningNormally eventStatus="live" />);

    expect(screen.getByText('Running normally')).toBeTruthy();
    unmount();

    render(<RunningNormally eventStatus="draft" />);
    expect(screen.queryByText('Running normally')).toBeNull();
  });
});
