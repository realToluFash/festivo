import type { Enquiry } from '@soirely/api-client';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { OFF_CHECK_MS } from './assistantParts.ts';

const OWNER = membership({ id: 'org_1', features: ['enquiries'], plan: 'enterprise' });

const ADA: Enquiry = {
  id: 'e7',
  status: 'open',
  clientName: 'Ada Okafor',
  eventType: 'wedding',
  date: '2027-06-12',
  month: null,
  assignedTo: null,
  changedAt: '2026-12-01T08:15:00+00:00',
  nextConsultation: null,
  erasedAt: null,
  erasesOn: null,
  phone: null,
  email: 'ada@example.com',
  bestWay: 'email',
  guests: 250,
  where: 'Lagos',
  budget: null,
  foundVia: null,
  lost: null,
  createdAt: '2026-12-01T08:15:00+00:00',
  closedAt: null,
  notes: [],
  consultations: [],
  readsAsLeader: false,
  event: null,
  eventDeleted: false,
  proposedLead: null,
  may: {
    edit: true,
    assign: true,
    delete: true,
    book: true,
    chooseLeader: true,
    createEvent: true,
  },
};

const YESTERDAY = new Date(Date.now() - 26 * 3_600_000).toISOString();

const PARTS = [
  {
    field: 'startsAt',
    value: '2027-06-19T14:00',
    noteId: 'n7',
    writtenAt: YESTERDAY,
    quote: 'they’ve moved it to the 19th',
  },
  {
    field: 'endsAt',
    value: '2027-06-19',
    noteId: 'n7',
    writtenAt: YESTERDAY,
    quote: 'they’ve moved it to the 19th',
  },
  {
    field: 'venueName',
    value: 'Civic Centre',
    noteId: 'n5',
    writtenAt: YESTERDAY,
    quote: 'the Civic Centre',
  },
  { field: 'type', value: 'wedding', noteId: '', writtenAt: '', quote: '' },
];

const INCLUDED = {
  on: true,
  includedLeft: 12,
  includedTotal: 100,
  creditsPerDraft: 13,
  creditsLeft: 240,
};

function signedIn(): void {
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
    organisation: OWNER,
    organisations: [OWNER],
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

type Sent = { line: string; body: unknown; callId: string | null };

interface Serving {
  assistantOn?: boolean;
  notOfferedIn?: () => string | null;
  switchFails?: () => boolean;
  drafting?: typeof INCLUDED;
  chat?: () => Response;
  parts?: typeof PARTS;
  about?: { notesRead: number; notesNotRead: number; stillToSettle: string[] };
}

const CHAT = 'POST /api/assistant/organisations/org_1/chat';
const CALL = 'POST /api/assistant/organisations/org_1/tools/call';
const CREATE = 'POST /api/orgs/org_1/enquiries/e7/event';

function serving({
  assistantOn = true,
  notOfferedIn = () => null,
  switchFails = () => false,
  drafting = INCLUDED,
  chat,
  parts = PARTS,
  about = { notesRead: 5, notesNotRead: 2, stillToSettle: ['when the dinner ends'] },
}: Serving = {}): Sent[] {
  const sent: Sent[] = [];
  const answers: Record<string, () => Response> = {
    'GET /api/orgs/org_1/enquiries/e7': () => json(ADA),
    'GET /api/orgs/org_1/assistant': () =>
      switchFails()
        ? problem(503, 'internal_error')
        : json({ on: assistantOn, ownerChanges: true, notOfferedIn: notOfferedIn() }),
    'GET /api/assistant/organisations/org_1/tools': () => json({ data: { tools: [], drafting } }),
    [CHAT]:
      chat ??
      (() =>
        json({
          data: {
            text: '',
            lookedAt: ['the enquiry and its notes'],
            references: {},
            interactionId: 'turn-1',
            toolCall: { name: 'propose_event', args: { enquiryId: 'e7' }, callId: 'call-1' },
          },
        })),
    [CALL]: () =>
      json({
        data: { callId: 'call-1', name: 'propose_event', result: { parts, leftOut: [], about } },
      }),
    [CREATE]: () => json({ event: { id: 'ev_9' }, enquiry: ADA }, 201),
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const line = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    const headers = new Headers(init?.headers);
    sent.push({ line, body, callId: headers.get('Assistant-Call-Id') });

    return answers[line]?.() ?? json({});
  });

  return sent;
}

async function opened(serve: Serving = {}): Promise<Sent[]> {
  signedIn();
  const sent = serving(serve);
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/new?enquiry=e7'] })}
    />,
  );
  await screen.findByText(
    'Filled in from Ada Okafor’s enquiry. Check each field before you create the event.',
  );

  return sent;
}

function field(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

async function drafted(serve: Serving = {}): Promise<Sent[]> {
  const sent = await opened(serve);
  fireEvent.click(await screen.findByRole('button', { name: 'Draft with the assistant' }));
  await screen.findByText(/fields? proposed\.|found nothing to change|couldn’t draft this/);

  return sent;
}

function create(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Draft with the assistant on New event from an enquiry (sc-31233)', () => {
  it('offers the draft with what it will take, before it is pressed', async () => {
    await opened();

    const button = await screen.findByRole('button', { name: 'Draft with the assistant' });
    expect(button.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('12 of 100 included drafts left this month')).toBeTruthy();
  });

  it('says the credits once the included drafts are used up, and nothing on a plan with no cap', async () => {
    await opened({ drafting: { ...INCLUDED, includedLeft: 0 } });
    expect(await screen.findByText('A draft costs 13 credits · 240 credits left')).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();

    await opened({
      drafting: { ...INCLUDED, includedLeft: 'unlimited', includedTotal: 'unlimited' } as never,
    });
    await screen.findByRole('button', { name: 'Draft with the assistant' });
    expect(screen.queryByText(/included drafts? left|A draft costs/)).toBeNull();
  });

  it('is not shown with the assistant off, or with no draft left to pay for', async () => {
    await opened({ assistantOn: false });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Create event' })).toBeTruthy(),
    );
    expect(screen.queryByRole('button', { name: 'Draft with the assistant' })).toBeNull();
    cleanup();
    vi.restoreAllMocks();

    await opened({ drafting: { ...INCLUDED, on: false, includedLeft: 0, creditsLeft: 12 } });
    await waitFor(() => expect(screen.queryByText(/included drafts? left/)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Draft with the assistant' })).toBeNull();
  });

  it('asks for the enquiry by its address and fills each proposed field, marked, with where it came from', async () => {
    const sent = await drafted();

    const chat = sent.find((one) => one.line === CHAT)?.body as Record<string, unknown>;
    expect(chat.context).toBe('enquiry_event');
    expect(chat.resources).toEqual(['soirely://enquiries/e7']);
    expect(field('event-start-date').value).toBe('2027-06-19');
    expect(field('event-start-time').value).toBe('14:00');
    expect(field('event-venue-name').value).toBe('Civic Centre');
    expect(field('event-end-date').value).toBe('2027-06-19');
    expect(screen.getByText('3 fields proposed.')).toBeTruthy();
    expect(screen.getAllByText('Proposed')).toHaveLength(3);
    const fromNote = i18next.getFixedT('en')('enquiryDraft.fromNote', {
      date: 'yesterday',
      quote: 'they’ve moved it to the 19th',
    });
    expect(screen.getAllByText(fromNote)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Draft again' })).toBeTruthy();
    expect(
      screen.getByText('The assistant read the 5 newest notes. 2 older notes weren’t read.'),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Still to settle' })).getByText(
        'when the dinner ends',
      ),
    ).toBeTruthy();
    expect(field('event-venue-name').getAttribute('aria-describedby')).toMatch(/-mark .*-from/);
  });

  it('describes the Time zone button by its proposal, keeping its own help', async () => {
    await drafted({
      parts: [
        {
          field: 'timeZone',
          value: 'Europe/London',
          noteId: 'n7',
          writtenAt: YESTERDAY,
          quote: 'the guests fly in from London',
        },
      ],
    });

    expect(screen.getByText('1 field proposed.')).toBeTruthy();
    expect(field('event-time-zone').getAttribute('aria-describedby')).toMatch(
      /^event-time-zone-help .*-mark .*-from/,
    );
  });

  it('puts back what the enquiry filled on Dismiss, and keeps the proposal on Accept', async () => {
    await drafted();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Starts' }));
    expect(field('event-start-date').value).toBe('2027-06-12');
    expect(field('event-start-time').value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Accept Venue name' }));
    expect(field('event-venue-name').value).toBe('Civic Centre');
    expect(screen.getAllByText('Proposed')).toHaveLength(1);
  });

  it('asks before creating with proposals left, and Check them puts focus on the first', async () => {
    const sent = await drafted();

    fireEvent.change(field('event-end-time'), { target: { value: '22:00' } });
    create();
    expect(await screen.findByText('2 fields are still proposals.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check them' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('event-start-date'));
    expect(sent.some((one) => one.line === CREATE)).toBe(false);
  });

  it('creates with the draft named once the person goes ahead with its proposals', async () => {
    const sent = await drafted();

    fireEvent.change(field('event-end-time'), { target: { value: '22:00' } });
    create();
    const ask = await screen.findByRole('alertdialog');
    fireEvent.click(within(ask).getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(sent.find((one) => one.line === CREATE)?.callId).toBe('call-1'));
  });

  it('names no draft when every proposal was dismissed', async () => {
    const sent = await drafted();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Starts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Venue name' }));
    fireEvent.change(field('event-start-time'), { target: { value: '14:00' } });
    fireEvent.change(field('event-end-date'), { target: { value: '2027-06-12' } });
    fireEvent.change(field('event-end-time'), { target: { value: '22:00' } });
    create();

    await waitFor(() => expect(sent.some((one) => one.line === CREATE)).toBe(true));
    expect(sent.find((one) => one.line === CREATE)?.callId).toBeNull();
  });

  it('says so when the draft proposes nothing', async () => {
    await drafted({
      parts: [],
      about: { notesRead: 2, notesNotRead: 0, stillToSettle: ['the venue'] },
    });

    expect(screen.getByText('The assistant found nothing to change.')).toBeTruthy();
    expect(screen.queryByText(/older notes? weren?’t read/)).toBeNull();
    expect(screen.getByText('the venue')).toBeTruthy();
  });

  it('keeps the form as the enquiry filled it when the draft fails', async () => {
    await drafted({ chat: () => problem(500, 'internal_error') });

    expect(
      screen.getByText('The assistant couldn’t draft this. The form has what the enquiry says.'),
    ).toBeTruthy();
    expect(field('event-start-date').value).toBe('2027-06-12');
    expect(screen.getByRole('button', { name: 'Draft with the assistant' })).toBeTruthy();
  });

  it('takes the button away when drafting went off after the form opened', async () => {
    await drafted({ chat: () => problem(403, 'drafting_off') });

    expect(
      screen.getByText('The assistant couldn’t draft this. The form has what the enquiry says.'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Draft with the assistant|Draft again/ }),
    ).toBeNull();
  });

  it('is not shown in an organisation whose country is not served (sc-159250)', async () => {
    await opened({ notOfferedIn: () => 'CN' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Create event' })).toBeTruthy(),
    );
    expect(screen.queryByRole('button', { name: 'Draft with the assistant' })).toBeNull();
    expect(screen.queryByText(/included drafts? left/)).toBeNull();
  });

  it('follows a country change made while the form is open, without a reload (sc-159250)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let country: string | null = null;
      await opened({ notOfferedIn: () => country });
      await screen.findByRole('button', { name: 'Draft with the assistant' });

      country = 'CN';
      await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Draft with the assistant' })).toBeNull(),
      );

      country = null;
      await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
      await screen.findByRole('button', { name: 'Draft with the assistant' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes the button away when the country was refused after the form opened (sc-159250)', async () => {
    await drafted({ chat: () => problem(403, 'assistant_not_offered') });

    expect(
      screen.queryByRole('button', { name: /Draft with the assistant|Draft again/ }),
    ).toBeNull();
  });

  it('brings the button back when the country is served again after a refusal (sc-159250)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await drafted({ chat: () => problem(403, 'assistant_not_offered') });
      expect(
        screen.queryByRole('button', { name: /Draft with the assistant|Draft again/ }),
      ).toBeNull();

      await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
      await screen.findByRole('button', { name: /Draft with the assistant|Draft again/ });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the button through a read that fails (sc-159250)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let down = false;
      await opened({ switchFails: () => down });
      await screen.findByRole('button', { name: 'Draft with the assistant' });

      down = true;
      await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
      expect(screen.getByRole('button', { name: 'Draft with the assistant' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
