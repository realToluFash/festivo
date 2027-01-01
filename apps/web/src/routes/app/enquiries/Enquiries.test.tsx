import type { Enquiry, EnquiryList } from '@soirely/api-client';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { atPhoneWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';

const ENTERPRISE = membership({ id: 'org_1', features: ['enquiries'], plan: 'enterprise' });
const FREE = membership({ id: 'org_1', features: [], enquiriesAvailableOn: 'solo' });
const MEMBER = membership({
  ...ENTERPRISE,
  role: { id: 'role_3', seededAs: 'member', name: null },
  permissions: OWNER_PERMISSIONS.filter((one) => one !== 'organisation.manage'),
});

function signedIn(organisation = ENTERPRISE): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId: 'u1',
    needsOrganisation: false,
    hasPassword: true,
    organisation,
    organisations: [organisation],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

function list(over: Partial<EnquiryList> = {}): EnquiryList {
  return {
    status: 'open',
    mine: false,
    counts: { open: 1, won: 0, lost: 2 },
    enquiries: [
      {
        id: 'e1',
        status: 'open',
        clientName: 'Ada Okafor',
        eventType: 'wedding',
        date: null,
        month: null,
        assignedTo: { membershipId: 'm1', name: 'Kemi Ojo', you: false },
        changedAt: '2026-11-18T08:15:00+00:00',
        nextConsultation: null,
        erasedAt: null,
        erasesOn: null,
      },
    ],
    may: { assign: true },
    ...over,
  };
}

const ADA: Enquiry = {
  ...list().enquiries[0]!,
  phone: { number: '+447400123456', countryCode: 'GB' },
  email: 'ada@example.com',
  bestWay: 'whatsapp',
  guests: 120,
  where: 'Hampton Manor',
  budget: { amount: '30000', currency: 'GBP' },
  foundVia: 'instagram',
  lost: null,
  createdAt: '2026-11-18T08:15:00+00:00',
  closedAt: null,
  notes: [
    {
      id: 'n1',
      text: 'Garden ceremony, about 120 guests.',
      author: { name: 'Folake Adeyemi', you: true },
      writtenAt: '2026-11-18T08:15:00+00:00',
      editedAt: '2026-11-18T09:00:00+00:00',
    },
  ],
  may: {
    edit: true,
    assign: true,
    delete: true,
    book: true,
    chooseLeader: true,
    createEvent: false,
  },
  event: null,
  eventDeleted: false,
  proposedLead: null,
  consultations: [],
  readsAsLeader: false,
};

type Answer = { status: number; body: unknown };

function answering(answer: (path: string, url: URL, init?: RequestInit) => Answer | null) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const found = answer(url.pathname, url, init) ?? { status: 200, body: {} };

    return new Response(JSON.stringify(found.body), {
      status: found.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

function at(path: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

describe('Enquiries (sc-31226)', () => {
  it('lists Open with every tab’s count, a row with who has it, and Assigned to me', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries' ? { status: 200, body: list() } : null,
    );
    at('/app/enquiries');

    expect(await screen.findByText('Ada Okafor')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Open\s*1/u }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.getByRole('tab', { name: /Lost\s*2/u })).toBeTruthy();
    expect(screen.getByText('Wedding · No date yet')).toBeTruthy();
    expect(screen.getAllByText(/Kemi Ojo/u).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Assigned to me' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Enquiries' })).toBeTruthy();
  });

  it('asks for the narrowed list when Assigned to me is pressed', async () => {
    signedIn();
    const fetched = answering((path) =>
      path === '/api/orgs/org_1/enquiries' ? { status: 200, body: list() } : null,
    );
    at('/app/enquiries');
    fireEvent.click(await screen.findByRole('button', { name: 'Assigned to me' }));

    await waitFor(() =>
      expect(fetched.mock.calls.some(([input]) => String(input).includes('mine=1'))).toBe(true),
    );
  });

  it('gives a Member no Assigned to me', async () => {
    signedIn(MEMBER);
    answering((path) =>
      path === '/api/orgs/org_1/enquiries'
        ? { status: 200, body: list({ mine: true, may: { assign: false } }) }
        : null,
    );
    at('/app/enquiries');

    await screen.findByText('Ada Okafor');
    expect(screen.queryByRole('button', { name: 'Assigned to me' })).toBeNull();
  });

  it('says an empty Open tab in a line of its own, with New enquiry', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries'
        ? { status: 200, body: list({ enquiries: [], counts: { open: 0, won: 0, lost: 0 } }) }
        : null,
    );
    at('/app/enquiries');

    expect(await screen.findByText('No open enquiries')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'New enquiry' }).length).toBe(2);
  });

  it('says the list did not load, with Try again', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries' ? { status: 500, body: { status: 500 } } : null,
    );
    at('/app/enquiries');

    expect(
      await screen.findByText('The enquiries did not load. Try again in a moment.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it.each(['/app/events', '/app/enquiries'])(
    'shows the Free lock from %s without loading enquiries',
    async (path) => {
      signedIn({
        ...FREE,
        permissions: FREE.permissions.filter((one) => one !== 'billing.manage'),
      });
      const sent = answering((url) =>
        url === '/api/orgs/org_1/enquiries/plan-asks' ? { status: 200, body: { owners: 2 } } : null,
      );
      at(path);

      const [locked] = await screen.findAllByRole('link', { name: 'Enquiries, available on Solo' });
      expect(locked?.getAttribute('href')).toBe('/app/enquiries');
      if (path === '/app/events' && locked != null) fireEvent.click(locked);

      expect(await screen.findByRole('heading', { name: 'Enquiries', level: 1 })).toBeTruthy();
      expect(screen.getByText('Available on Solo')).toBeTruthy();
      expect(screen.queryByRole('tablist')).toBeNull();
      expect(screen.queryByRole('link', { name: 'New enquiry' })).toBeNull();
      expect(sent.mock.calls.some(([url]) => String(url).includes('/org_1/enquiries'))).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
      expect(
        await screen.findByText('The owners have been sent the link to Compare plans.'),
      ).toBeTruthy();
    },
  );
});

describe('An enquiry’s page (sc-31226)', () => {
  it('shows Reach them, About the event and its notes as the API answers them', async () => {
    signedIn();
    answering((path) => {
      if (path === '/api/orgs/org_1/enquiries/e1') return { status: 200, body: ADA };
      if (path === '/api/orgs/org_1/enquiries/assignees')
        return { status: 200, body: { assignees: [ADA.assignedTo] } };

      return null;
    });
    at('/app/enquiries/e1');

    expect(await screen.findByRole('heading', { level: 1, name: 'Ada Okafor' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe(
      'https://wa.me/447400123456',
    );
    expect(screen.getByText('Best way: WhatsApp')).toBeTruthy();
    expect(screen.getByText('Hampton Manor')).toBeTruthy();
    expect(screen.getByText('Notes · 1')).toBeTruthy();
    expect(screen.getByText(/Edited/u)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close as lost…' })).toBeTruthy();
  });

  it('says a Member’s 404 is not here, with the way back', async () => {
    signedIn(MEMBER);
    answering((path) =>
      path === '/api/orgs/org_1/enquiries/e2'
        ? { status: 404, body: { type: 'https://soirely.com/errors/not_found', status: 404 } }
        : null,
    );
    at('/app/enquiries/e2');

    expect(await screen.findByText('This enquiry isn’t here')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Enquiries' })).toBeTruthy();
  });

  it('shows a Lost enquiry’s reason and its line, with Reopen', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries/e1'
        ? {
            status: 200,
            body: {
              ...ADA,
              status: 'lost',
              lost: { reason: 'budget', line: 'Might come back.' },
            },
          }
        : null,
    );
    at('/app/enquiries/e1');

    expect(await screen.findByText('Might come back.')).toBeTruthy();
    expect(screen.getAllByText('Lost · Budget').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close as lost…' })).toBeNull();
  });

  it('says a Lost enquiry has no consultations on its own, with no line inviting one (sc-31228)', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries/e1'
        ? {
            status: 200,
            body: {
              ...ADA,
              status: 'lost',
              lost: { reason: 'budget', line: null },
              may: { ...ADA.may, book: false },
            },
          }
        : null,
    );
    at('/app/enquiries/e1');

    expect(await screen.findByText('No consultations booked.')).toBeTruthy();
    expect(screen.queryByText('Book one once you and the client agree a time.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Book a consultation' })).toBeNull();
  });

  it('names whoever leads a consultation, the reader too, and the form names each zone by its city and id (sc-31228)', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries/e1'
        ? {
            status: 200,
            body: {
              ...ADA,
              consultations: [
                {
                  id: 'c1',
                  startsAt: '2099-11-14T15:00:00Z',
                  endsAt: '2099-11-14T16:00:00Z',
                  timeZone: 'Europe/London',
                  minutes: 60,
                  how: 'in_person',
                  where: null,
                  link: null,
                  ledBy: { membershipId: 'm9', name: 'Folake Adeyemi', you: true },
                  status: 'next',
                  told: null,
                  cities: { en: 'London', es: 'Londres', fr: 'Londres', pt: 'Londres' },
                  may: { change: true },
                },
              ],
            },
          }
        : null,
    );
    at('/app/enquiries/e1');

    expect(await screen.findByText('Led by Folake Adeyemi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Book a consultation' }));
    const zone = screen.getByLabelText('Time zone') as HTMLSelectElement;
    fireEvent.change(zone, { target: { value: 'Europe/London' } });
    expect(zone.selectedOptions[0]?.textContent).toBe('London · Europe/London');
  });

  it('opens Book a consultation at 320 as the panel, with the client line, Close and a filled Book consultation (sc-31228)', async () => {
    atPhoneWidth();
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries/e1' ? { status: 200, body: ADA } : null,
    );
    at('/app/enquiries/e1');

    fireEvent.click(await screen.findByRole('button', { name: 'Book a consultation' }));
    const panel = screen.getByRole('complementary', { name: 'Book a consultation' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(panel).getByText('Ada Okafor · Wedding')).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Book consultation' }).classList).toContain(
      'button-primary',
    );
    expect(document.activeElement?.textContent).toBe('Book a consultation');
  });

  it('books nothing on an enquiry closed since the page loaded, and shows it as it now is (sc-31228)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
    signedIn();
    let won = false;
    answering((path, _url, init) => {
      if (path === '/api/orgs/org_1/enquiries/e1/consultations' && init?.method === 'POST') {
        won = true;

        return {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/conflict',
            title: 'Conflict',
            status: 409,
            detail: 'This enquiry is not open.',
          },
        };
      }
      if (path === '/api/orgs/org_1/enquiries/e1')
        return {
          status: 200,
          body: won ? { ...ADA, status: 'won', may: { ...ADA.may, book: false } } : ADA,
        };

      return null;
    });
    at('/app/enquiries/e1');

    fireEvent.click(await screen.findByRole('button', { name: 'Book a consultation' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2099-06-01' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '14:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Book consultation' }));

    expect(await screen.findByText('Not booked: this enquiry is no longer open.')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Book a consultation' })).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: 'Book consultation' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
  });
});

describe('New enquiry (sc-31226)', () => {
  it('sends nothing without a way to reach the client, and says so', async () => {
    signedIn();
    const fetched = answering((path) =>
      path === '/api/orgs/org_1/enquiries/assignees'
        ? { status: 200, body: { assignees: [] } }
        : null,
    );
    at('/app/enquiries/new');

    fireEvent.change(await screen.findByLabelText('Client’s name'), {
      target: { value: 'Ama Mensah' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save enquiry' }));

    expect(
      await screen.findByText('Add a phone or an email, so you can reach the client.'),
    ).toBeTruthy();
    expect(
      fetched.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/api/orgs/org_1/enquiries') && init?.method === 'POST',
      ),
    ).toBe(false);
  });

  it('keeps What they have in mind as typed when Save is refused for a missing contact', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries/assignees'
        ? { status: 200, body: { assignees: [] } }
        : null,
    );
    at('/app/enquiries/new');

    fireEvent.change(await screen.findByLabelText('Client’s name'), {
      target: { value: 'Ama Mensah' },
    });
    fireEvent.change(screen.getByLabelText(/What they have in mind/u), {
      target: { value: 'Garden wedding\nabout 120 guests' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save enquiry' }));

    await screen.findByText('Add a phone or an email, so you can reach the client.');
    expect((screen.getByLabelText(/What they have in mind/u) as HTMLTextAreaElement).value).toBe(
      'Garden wedding\nabout 120 guests',
    );
  });

  it('keeps What they have in mind as typed when the API refuses a past date', async () => {
    signedIn();
    answering((path, _url, init) => {
      if (path === '/api/orgs/org_1/enquiries/assignees')
        return { status: 200, body: { assignees: [] } };
      if (path === '/api/orgs/org_1/enquiries' && init?.method === 'POST')
        return {
          status: 422,
          body: {
            type: 'https://soirely.com/errors/validation_failed',
            title: 'Validation failed',
            status: 422,
            violations: [{ propertyPath: 'date', message: 'The date has passed.' }],
          },
        };

      return null;
    });
    at('/app/enquiries/new');

    fireEvent.change(await screen.findByLabelText('Client’s name'), {
      target: { value: 'Ama Mensah' },
    });
    fireEvent.change(screen.getByLabelText(/^Email/u), {
      target: { value: 'ama@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/What they have in mind/u), {
      target: { value: 'Naming ceremony in the garden' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save enquiry' }));

    expect(await screen.findByText('The date has passed.')).toBeTruthy();
    expect((screen.getByLabelText(/What they have in mind/u) as HTMLTextAreaElement).value).toBe(
      'Naming ceremony in the garden',
    );
    expect((screen.getByLabelText(/^Email/u) as HTMLInputElement).value).toBe('ama@example.com');
  });

  it('opens Assigned to on the person creating it, and sends them', async () => {
    signedIn();
    const fetched = answering((path, _url, init) => {
      if (path === '/api/orgs/org_1/enquiries/assignees')
        return {
          status: 200,
          body: {
            assignees: [
              { membershipId: 'm9', name: 'Folake Adeyemi', you: true },
              { membershipId: 'm1', name: 'Kemi Ojo', you: false },
            ],
          },
        };
      if (path === '/api/orgs/org_1/enquiries' && init?.method === 'POST')
        return { status: 201, body: ADA };

      return null;
    });
    at('/app/enquiries/new');

    const assigned = (await screen.findByLabelText('Assigned to')) as HTMLSelectElement;
    await waitFor(() => expect(assigned.value).toBe('m9'));
    expect(assigned.selectedOptions[0]?.textContent).toBe('Folake Adeyemi (you)');

    fireEvent.change(screen.getByLabelText('Client’s name'), { target: { value: 'Ama Mensah' } });
    fireEvent.change(screen.getByLabelText(/^Email/u), { target: { value: 'ama@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save enquiry' }));

    await waitFor(() => {
      const sent = fetched.mock.calls.find(
        ([input, init]) =>
          String(input).endsWith('/api/orgs/org_1/enquiries') && init?.method === 'POST',
      );
      expect(JSON.parse(String(sent?.[1]?.body)).assignedTo).toBe('m9');
    });
  });

  it('keeps a Member’s form free of Assigned to', async () => {
    signedIn(MEMBER);
    answering(() => null);
    at('/app/enquiries/new');

    await screen.findByLabelText('Client’s name');
    expect(screen.queryByLabelText('Assigned to')).toBeNull();
  });
});

describe('Search enquiries (sc-42749)', () => {
  const LOST_ADA = { ...list().enquiries[0]!, id: 'e2', status: 'lost' as const };

  function searchAnswer(path: string, init?: RequestInit): Answer | null {
    if (path === '/api/orgs/org_1/enquiries') return { status: 200, body: list() };
    if (path === '/api/orgs/org_1/enquiries/e1') return { status: 200, body: ADA };
    if (path !== '/api/orgs/org_1/enquiries/search') return null;
    const asked = JSON.parse(String(init?.body)) as { search: string };
    const found = asked.search === 'oka';

    return {
      status: 200,
      body: {
        mine: false,
        total: found ? 2 : 0,
        counts: { open: found ? 1 : 0, won: 0, lost: found ? 1 : 0 },
        results: {
          open: found ? [list().enquiries[0]] : [],
          won: [],
          lost: found ? [LOST_ADA] : [],
        },
        may: { assign: true },
      },
    };
  }

  function type(typed: string) {
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search enquiries' }), {
      target: { value: typed },
    });
  }

  it('sends what was typed in the body, never the address, and groups every match by tab', async () => {
    signedIn();
    const fetched = answering((path, _url, init) => searchAnswer(path, init));
    at('/app/enquiries');
    await screen.findByText('Ada Okafor');
    type('oka');

    expect(await screen.findByRole('heading', { name: 'Lost' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Open' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Won' })).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('2 enquiries');

    const sent = fetched.mock.calls.find(([input]) => String(input).includes('/search'));
    expect(sent?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ search: 'oka', mine: false });
    expect(fetched.mock.calls.every(([input]) => !String(input).includes('oka'))).toBe(true);
  });

  it('ignores under two characters, says what found nothing, and Clear search brings the tab back', async () => {
    signedIn();
    const fetched = answering((path, _url, init) => searchAnswer(path, init));
    at('/app/enquiries');
    fireEvent.click(await screen.findByRole('tab', { name: /Lost/u }));
    type(' a ');
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(fetched.mock.calls.some(([input]) => String(input).includes('/search'))).toBe(false);

    type('zz');
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(await screen.findByText('No enquiries match')).toBeTruthy();
    expect(screen.getByText('You searched for “zz”.')).toBeTruthy();
    const noMatch = within(screen.getByText('No enquiries match').parentElement as HTMLElement);
    expect(noMatch.queryByRole('link', { name: 'New enquiry' })).toBeNull();
    expect(noMatch.queryByRole('button', { name: 'New enquiry' })).toBeNull();
    expect(screen.queryByText('No open enquiries')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear search' }).at(-1)!);
    expect((await screen.findByRole('tab', { name: /Lost/u })).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('keeps the search across opening a result and going Back', async () => {
    signedIn();
    answering((path, _url, init) => searchAnswer(path, init));
    const router = createMemoryRouter(routes, { initialEntries: ['/app/enquiries'] });
    render(<RouterProvider router={router} />);
    await screen.findByText('Ada Okafor');
    type('oka');
    await screen.findByRole('heading', { name: 'Lost' });

    fireEvent.click(screen.getAllByRole('link', { name: /Ada Okafor/u })[0]!);
    expect(await screen.findByText('Hampton Manor')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/app/enquiries/e1');
    await router.navigate(-1);

    expect(await screen.findByRole('heading', { name: 'Lost' })).toBeTruthy();
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('oka');
  });

  it('empties the field on Escape', async () => {
    signedIn();
    answering((path, _url, init) => searchAnswer(path, init));
    at('/app/enquiries');
    await screen.findByText('Ada Okafor');
    type('oka');
    await screen.findByRole('heading', { name: 'Lost' });
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });

    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(await screen.findByRole('tablist')).toBeTruthy();
  });
});

describe('the Enquiries tabs mark the chosen one without a tick (sc-142013)', () => {
  it('draws no tick on any tab, keeps the selected state and moves with the arrow keys', async () => {
    signedIn();
    answering((path) =>
      path === '/api/orgs/org_1/enquiries' ? { status: 200, body: list() } : null,
    );
    at('/app/enquiries');

    const strip = await screen.findByRole('tablist', { name: 'Enquiries' });
    const tabs = within(strip).getAllByRole('tab');

    expect(tabs).toHaveLength(3);
    for (const tab of tabs) expect(tab.querySelector('svg')).toBeNull();
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(tabs[0]!.textContent).toMatch(/^Open \d+$/u);

    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });

    const won = await within(strip).findByRole('tab', { selected: true, name: /Won/u });
    expect(won.id).toBe('enq-tab-won');
    expect(won.querySelector('svg')).toBeNull();
  });
});
