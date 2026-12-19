import type { Enquiry, EnquiryPerson, EventEnquiry } from '@soirely/api-client';
import { CURRENCY_CODES, eventFromEnquiry } from '@soirely/domain';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const OWNER = membership({ id: 'org_1', features: ['enquiries'], plan: 'enterprise' });
const MEMBER = membership({
  ...OWNER,
  role: { id: 'role_3', seededAs: 'member', name: null },
  permissions: OWNER_PERMISSIONS.filter((one) => one !== 'organisation.manage'),
});

const TUNDE: EnquiryPerson = { membershipId: 'm-tunde', name: 'Tunde Afolabi', you: false };
const CHIDI: EnquiryPerson = { membershipId: 'm-chidi', name: 'Chidi Nnamdi', you: false };

const BISI: Enquiry = {
  id: 'e9',
  status: 'open',
  clientName: 'Bisi Adebayo',
  eventType: 'anniversary',
  date: '2027-02-14',
  month: null,
  assignedTo: TUNDE,
  changedAt: '2026-12-01T08:15:00+00:00',
  nextConsultation: null,
  erasedAt: null,
  erasesOn: null,
  phone: null,
  email: 'bisi@example.com',
  bestWay: 'email',
  guests: 80,
  where: 'Mayfair, London',
  budget: { amount: '8000', currency: 'GBP' },
  foundVia: null,
  lost: null,
  createdAt: '2026-12-01T08:15:00+00:00',
  closedAt: null,
  notes: [],
  consultations: [],
  readsAsLeader: false,
  event: null,
  eventDeleted: false,
  proposedLead: TUNDE,
  may: {
    edit: true,
    assign: true,
    delete: true,
    book: true,
    chooseLeader: true,
    createEvent: true,
  },
};

const MADE = { id: 'ev_9', name: 'Bisi Adebayo · Anniversary' };

const WON: Enquiry = {
  ...BISI,
  status: 'won',
  event: MADE,
  proposedLead: null,
  may: { ...BISI.may, delete: false, createEvent: false },
};

const LOST: Enquiry = {
  ...BISI,
  lost: { reason: 'budget', line: null },
  proposedLead: null,
  may: { ...BISI.may, createEvent: false },
};

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ev_9',
    organisationId: 'org_1',
    name: MADE.name,
    type: 'anniversary',
    status: 'draft',
    startsAt: '2027-02-14T14:00:00+00:00',
    endsAt: '2027-02-14T22:00:00+00:00',
    timeZone: 'Africa/Lagos',
    dayCount: 1,
    currency: 'GBP',
    cover: null,
    venue: null,
    arrivalNote: null,
    hosts: ['Bisi Adebayo'],
    thankYou: null,
    madeLiveAt: null,
    pausedAt: null,
    phase: 'draft',
    concludedAt: null,
    createdAt: '2026-12-12T09:00:00+00:00',
    permissions: OWNER_PERMISSIONS,
    ...overrides,
  };
}

function signedIn(organisation = OWNER): void {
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ETag: '"1"' },
  });
}

function problem(status: number, code: string): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: 'No.', status }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type Sent = { line: string; body: unknown };

function answering(answers: Record<string, (body: unknown) => Response>): Sent[] {
  const sent: Sent[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const line = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    return answers[line]?.(body) ?? json({});
  });

  return sent;
}

function at(path: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function field(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

function fill(id: string, value: string): void {
  fireEvent.change(field(id), { target: { value } });
}

const ENQUIRY = 'GET /api/orgs/org_1/enquiries/e9';
const FROM = 'POST /api/orgs/org_1/enquiries/e9/event';

async function filledForm(enquiry: Enquiry = BISI, more: Record<string, () => Response> = {}) {
  signedIn();
  const sent = answering({
    [ENQUIRY]: () => json(enquiry),
    'GET /api/orgs/org_1/enquiries/leads': () => json({ leads: [TUNDE, CHIDI] }),
    'GET /api/events/ev_9': () => json({ event: event(), fromEnquiry: null }),
    ...more,
  });
  at('/app/events/new?enquiry=e9');
  await screen.findByText(
    'Filled in from Bisi Adebayo’s enquiry. Check each field before you create the event.',
  );

  return sent;
}

function withTimes(): void {
  fill('event-start-time', '14:00');
  fill('event-end-time', '22:00');
}

function create(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Create event on an enquiry’s page (sc-31232)', () => {
  it('offers an Owner Create event, which opens New event for this enquiry', async () => {
    signedIn();
    answering({ [ENQUIRY]: () => json(BISI) });
    at('/app/enquiries/e9');

    const button = await screen.findByRole('link', { name: 'Create event' });

    expect(button.getAttribute('href')).toBe('/app/events/new?enquiry=e9');
    expect(screen.queryByText('An owner or admin creates the event from this enquiry.')).toBeNull();
  });

  it('tells a Member who creates the event, in place of Create event', async () => {
    signedIn(MEMBER);
    answering({
      [ENQUIRY]: () =>
        json({ ...BISI, proposedLead: null, may: { ...BISI.may, createEvent: false } }),
    });
    at('/app/enquiries/e9');

    expect(
      await screen.findByText('An owner or admin creates the event from this enquiry.'),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Create event' })).toBeNull();
  });

  it('shows a Won enquiry as Won, with the event it became and neither Reopen nor Close as lost', async () => {
    signedIn();
    answering({ [ENQUIRY]: () => json(WON) });
    at('/app/enquiries/e9');

    const card = await screen.findByRole('region', { name: 'Won' });
    const became = within(card).getByRole('link', { name: 'Became Bisi Adebayo · Anniversary' });

    expect(became.getAttribute('href')).toBe('/app/events/ev_9');
    expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close as lost…' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Create event' })).toBeNull();
    const note = screen.getByText('To delete this enquiry, delete its event first.', {
      exact: false,
    });
    expect(within(note).getByRole('link', { name: MADE.name }).getAttribute('href')).toBe(
      '/app/events/ev_9',
    );
  });

  it('gives a Member no note with the event’s link on a Won enquiry', async () => {
    signedIn(MEMBER);
    answering({ [ENQUIRY]: () => json(WON) });
    at('/app/enquiries/e9');

    await screen.findByRole('region', { name: 'Won' });

    expect(screen.queryByText('To delete this enquiry, delete its event first.')).toBeNull();
  });

  it('says Reopen on a stale page met an event, shows it Won and focuses the title', async () => {
    signedIn();
    let now: Enquiry = LOST;
    answering({
      [ENQUIRY]: () => json(now),
      'POST /api/orgs/org_1/enquiries/e9/reopen': () => {
        now = WON;
        return problem(409, 'enquiry_has_event');
      },
    });
    at('/app/enquiries/e9');
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen' }));

    expect(
      await screen.findByText(
        'Not reopened. This enquiry became an event meanwhile, so it stays Won.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Won' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Bisi Adebayo' }),
      ),
    );
  });

  it('says Close as lost on a stale page met an event, shows it Won and focuses the title', async () => {
    signedIn();
    let now: Enquiry = BISI;
    answering({
      [ENQUIRY]: () => json(now),
      'POST /api/orgs/org_1/enquiries/e9/close': () => {
        now = WON;
        return problem(409, 'enquiry_has_event');
      },
    });
    at('/app/enquiries/e9');
    fireEvent.click(await screen.findByRole('button', { name: 'Close as lost…' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Budget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close as lost' }));

    expect(
      await screen.findByText(
        'Not closed. This enquiry became an event meanwhile, so it stays Won.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Won' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Bisi Adebayo' }),
      ),
    );
  });

  it('says the event made from an Open enquiry was deleted', async () => {
    signedIn();
    answering({ [ENQUIRY]: () => json({ ...BISI, eventDeleted: true }) });
    at('/app/enquiries/e9');

    expect(await screen.findByText('The event made from this enquiry was deleted.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create event' })).toBeTruthy();
  });

  it('names the event in Delete’s confirm once the enquiry became it meanwhile, with Close only', async () => {
    signedIn();
    let now: Enquiry = BISI;
    answering({
      [ENQUIRY]: () => json(now),
      'DELETE /api/orgs/org_1/enquiries/e9': () => {
        now = WON;
        return problem(409, 'enquiry_has_event');
      },
    });
    at('/app/enquiries/e9');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete enquiry…' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );

    const race = await screen.findByRole('link', { name: MADE.name });
    const dialog = race.closest('[role="alertdialog"]') as HTMLElement;

    expect(race.getAttribute('href')).toBe('/app/events/ev_9');
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Close']);
  });
});

describe('New event filled from an enquiry (sc-31232)', () => {
  it('fills each field the enquiry has, as the shared rule fills it, with the times empty', async () => {
    await filledForm();
    const expected = eventFromEnquiry(
      { ...BISI, clientName: 'Bisi Adebayo', eventType: 'anniversary' },
      () => 'Anniversary',
      CURRENCY_CODES,
      'NGN',
    );

    expect(field('event-name').value).toBe(expected.name);
    expect(field('event-type').value).toBe(expected.type);
    expect(field('event-start-date').value).toBe(expected.date);
    expect(field('event-end-date').value).toBe(expected.date);
    expect(field('event-start-time').value).toBe('');
    expect(field('event-end-time').value).toBe('');
    expect(field('event-venue-name').value).toBe(expected.venueName);
    expect(field('event-host-0').value).toBe(expected.host);
    expect(document.getElementById('event-host-1')).toBeNull();
    expect(field('event-currency').value).toBe('GBP');
    expect(screen.getByText('From the budget in the enquiry.')).toBeTruthy();
    expect((document.getElementById('event-time-zone') as HTMLButtonElement).value).toBe(
      'Africa/Lagos',
    );
    expect(screen.getByRole('group', { name: 'Lead: Tunde Afolabi' })).toBeTruthy();
    expect(
      screen.getByText('They get the event role Lead when you create the event.'),
    ).toBeTruthy();
  });

  it('keeps New event’s own currency line when the currency is the organisation’s', async () => {
    await filledForm({ ...BISI, budget: null });

    expect(field('event-currency').value).toBe('NGN');
    expect(screen.queryByText('From the budget in the enquiry.')).toBeNull();
  });

  it('sends lead null once the Lead is removed', async () => {
    const sent = await filledForm(BISI, {
      [FROM]: () => json({ event: event(), enquiry: WON }, 201),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(screen.getByRole('group', { name: 'Lead: No lead' })).toBeTruthy();
    expect(screen.getByText('Tunde Afolabi won’t be given a role on this event.')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a lead' })),
    );

    withTimes();
    create();

    await waitFor(() => expect(sent.find(({ line }) => line === FROM)).toBeDefined());
    expect(sent.find(({ line }) => line === FROM)?.body).toMatchObject({
      name: 'Bisi Adebayo · Anniversary',
      type: 'anniversary',
      startsAt: '2027-02-14T14:00',
      endsAt: '2027-02-14T22:00',
      currency: 'GBP',
      venue: { name: 'Mayfair, London' },
      hosts: ['Bisi Adebayo'],
      lead: null,
    });
    expect(sent.some(({ line }) => line === 'POST /api/orgs/org_1/events')).toBe(false);
    expect(
      await screen.findByRole('heading', { level: 1, name: MADE.name }, { timeout: 5000 }),
    ).toBeTruthy();
  });

  it('sends the Member chosen with Change', async () => {
    const sent = await filledForm(BISI, {
      [FROM]: () => json({ event: event(), enquiry: WON }, 201),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));

    const members = await screen.findByRole('combobox', { name: 'Members' });
    await waitFor(() => expect(document.activeElement).toBe(members));
    await screen.findByRole('option', { name: 'Chidi Nnamdi' });
    fireEvent.change(members, { target: { value: 'm-chidi' } });

    expect(screen.getByRole('group', { name: 'Lead: Chidi Nnamdi' })).toBeTruthy();
    withTimes();
    create();

    await waitFor(() =>
      expect(sent.find(({ line }) => line === FROM)?.body).toMatchObject({ lead: 'm-chidi' }),
    );
  });

  it('has no Lead part when the enquiry proposes none', async () => {
    await filledForm({ ...BISI, proposedLead: null });

    expect(screen.queryByRole('heading', { name: 'Lead' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('leaves for the enquiry as it now is when it was closed meanwhile, saying so first', async () => {
    let now: Enquiry = BISI;
    await filledForm(BISI, {
      [ENQUIRY]: () => json(now),
      [FROM]: () => {
        now = { ...LOST, proposedLead: null };
        return problem(409, 'enquiry_not_open');
      },
    });
    withTimes();
    create();

    expect(
      await screen.findByText(
        'Not created. This enquiry was closed while you were filling this in, so no event was made from it.',
      ),
    ).toBeTruthy();
    const title = screen.getByRole('heading', { level: 1, name: 'Bisi Adebayo' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByText('Lost · Budget', { selector: 'p.enq-page-status' })).toBeTruthy();
  });

  const genericFailure = 'Not created. Nothing was saved. Try again.';

  it.each([
    [403, 'forbidden'],
    [404, 'not_found'],
  ])('keeps the form on a %i %s and repeats the refusal on retry', async (status, code) => {
    await filledForm(BISI, { [FROM]: () => problem(status, code) });
    const line = 'Not created. Only an owner or admin can create an event from an enquiry.';
    withTimes();
    create();

    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.queryByText(genericFailure)).toBeNull();
    expect(field('event-name').value).toBe('Bisi Adebayo · Anniversary');

    fill('event-name', 'Bisi’s anniversary');
    expect(screen.queryByText(line)).toBeNull();

    create();
    expect(await screen.findByText(line)).toBeTruthy();
    expect(field('event-name').value).toBe('Bisi’s anniversary');
    expect(screen.queryByText(genericFailure)).toBeNull();
  });

  it('shows the generic failure if Create from an enquiry returns a 503', async () => {
    await filledForm(BISI, { [FROM]: () => problem(503, 'service_unavailable') });
    withTimes();
    create();

    expect(await screen.findByText(genericFailure)).toBeTruthy();
    expect(screen.queryByText(/Only an owner or admin/u)).toBeNull();
  });

  it('opened from Events stays New event as it was, and creates through createEvent', async () => {
    signedIn();
    const sent = answering({
      'POST /api/orgs/org_1/events': () => json({ event: event() }, 201),
      'GET /api/events/ev_9': () => json({ event: event(), fromEnquiry: null }),
    });
    at('/app/events/new');
    await screen.findByRole('heading', { level: 1, name: 'New event' });

    expect(field('event-name').value).toBe('');
    expect(screen.queryByText(/’s enquiry\. Check each field/u)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Lead' })).toBeNull();

    fill('event-name', 'Adaeze and Tunde');
    fill('event-type', 'party');
    fill('event-start-date', '2026-11-14');
    fill('event-start-time', '16:00');
    fill('event-end-date', '2026-11-15');
    fill('event-end-time', '02:00');
    create();

    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'POST /api/orgs/org_1/events')?.body).toEqual({
        name: 'Adaeze and Tunde',
        type: 'party',
        startsAt: '2026-11-14T16:00',
        endsAt: '2026-11-15T02:00',
        timeZone: 'Africa/Lagos',
        currency: 'NGN',
        hosts: [],
      }),
    );
    expect(sent.some(({ line }) => line.includes('/enquiries/'))).toBe(false);
  });
});

describe('From an enquiry on the Overview (sc-31232)', () => {
  function overview(fromEnquiry: EventEnquiry | null): void {
    signedIn();
    answering({ 'GET /api/events/ev_9': () => json({ event: event(), fromEnquiry }) });
    at('/app/events/ev_9');
  }

  it('ends Details with a link to the enquiry the event was made from', async () => {
    overview({ id: 'e9', clientName: 'Bisi Adebayo' });

    const row = await screen.findByRole('link', { name: 'From an enquiry · Bisi Adebayo' });

    expect(row.getAttribute('href')).toBe('/app/enquiries/e9');
    const details = row.closest('ul') as HTMLElement;
    expect(details.lastElementChild?.contains(row)).toBe(true);
  });

  it('shows nothing when the API names no enquiry', async () => {
    overview(null);

    await screen.findAllByText('Bisi Adebayo · Anniversary');

    expect(screen.queryByText(/From an enquiry/u)).toBeNull();
  });
});
