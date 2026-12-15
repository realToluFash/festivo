import type { OrganisationEvent } from '@soirely/api-client';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';

import { __setSessionState } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import { useShowEvent } from './EventNav.tsx';
import { useOnePane } from './messagesOnePane.ts';

const EVENT = {
  id: 'e1',
  name: 'Adaeze & Tunde',
  organisationId: 'org_1',
  permissions: ['events.read', 'messages.read'],
} as unknown as OrganisationEvent;

function Messages() {
  useShowEvent('e1', EVENT);
  const onePane = useOnePane();

  return (
    <>
      <main>
        <AssistantTop bell={null} />
        <p>{onePane ? 'one pane' : 'three columns'}</p>
      </main>
      <AssistantPanel area="messages" />
    </>
  );
}

beforeEach(() => {
  const organisation = membership();
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake Adeyemi',
      email: 'folake@ire.events',
      verified: true,
      complete: true,
      awaiting: null,
      userId: 'u1',
      needsOrganisation: false,
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: 'Africa/Lagos',
      waitingFor: null,
      hasPassword: true,
      providers: [],
    },
  });
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as never,
  );
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () =>
      new Response(JSON.stringify({ on: true, ownerChanges: true }), {
        headers: { 'Content-Type': 'application/json' },
      }),
  );
});

afterEach(() => vi.restoreAllMocks());

describe('Messages beside the assistant’s panel (sc-3994)', () => {
  it('takes its one pane at 1280 while the panel is open, and its three columns once it closes', async () => {
    render(
      <MemoryRouter>
        <AssistantProvider eventId="e1">
          <Messages />
        </AssistantProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('three columns')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    expect(screen.getByText('one pane')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close the assistant' }));
    expect(screen.getByText('three columns')).toBeTruthy();
  });
});
