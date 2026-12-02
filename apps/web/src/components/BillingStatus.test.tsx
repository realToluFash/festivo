import type { Membership, OrganisationSubscription } from '@soirely/api-client';
import type { EventPhase } from '@soirely/domain';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { shownEvent } from '../eventsList.ts';
import { __setSessionState, type Session } from '../session.ts';
import { OWNER_PERMISSIONS, membership } from '../test-memberships.ts';
import { BillingBanner, RunningNormally } from './BillingStatus.tsx';
import { EventCard } from './EventCard.tsx';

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

describe('the cover card, atop Events and an event’s page (sc-3937)', () => {
  const card = (phase: EventPhase) =>
    shownEvent(
      {
        id: 'ev_1',
        name: 'Adébáyọ̀’s 60th birthday',
        timeZone: 'Africa/Lagos',
        startsAt: '2026-12-02T17:00:00+00:00',
        endsAt: '2026-12-02T22:00:00+00:00',
        status: phase === 'draft' ? 'draft' : 'live',
        concludedAt: null,
        place: null,
        city: null,
        photo: null,
        milestones: [],
      },
      phase,
    );

  it.each<EventPhase>(['happening_now', 'live'])(
    'says Running normally beside a %s event while read-only',
    (phase) => {
      signedIn(membership({ subscription: READ_ONLY, permissions: nothing }));
      render(
        <MemoryRouter>
          <EventCard
            event={card(phase)}
            now={new Date('2026-12-02T18:00:00Z')}
            locale="en-US"
            level={1}
            takes={() => false}
            onStep={() => {}}
          />
        </MemoryRouter>,
      );

      const tags = screen.getAllByRole('list')[0]!;
      expect(within(tags).getByText('Running normally')).toBeTruthy();
    },
  );

  it('says nothing new on a draft, or once paid', () => {
    signedIn(membership({ subscription: READ_ONLY }));
    const { unmount } = render(
      <MemoryRouter>
        <EventCard
          event={card('draft')}
          now={new Date('2026-12-02T18:00:00Z')}
          locale="en-US"
          level={1}
          takes={() => false}
          onStep={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Running normally')).toBeNull();
    unmount();

    signedIn(membership());
    render(
      <MemoryRouter>
        <EventCard
          event={card('happening_now')}
          now={new Date('2026-12-02T18:00:00Z')}
          locale="en-US"
          level={1}
          takes={() => false}
          onStep={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Running normally')).toBeNull();
  });
});
