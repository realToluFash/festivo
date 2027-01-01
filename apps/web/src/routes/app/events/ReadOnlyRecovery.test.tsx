import type { Enquiry, Membership } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, forgetSession, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { forgetNewEvent, keepNewEvent, newEventOf, readNewEvent } from './newEventKept.ts';

const GUIDANCE =
  'Access is restored once payment for the new plan is confirmed. The Enterprise contract invoice is still due.';
const LIST = '/app/settings/plan-and-billing#invoices-and-payments';
const COMPARE = '/app/settings/plan-and-billing?plans=compare';
const UPLOADS = 'POST /api/orgs/org_1/event-cover-uploads';

const ENDED = membership({
  subscription: {
    status: 'read_only',
    invoiced: false,
    periodEnd: null,
    retryAt: null,
    readOnlyAt: null,
  },
  overdueInvoice: { owed: 249000, currency: 'USD', dueOn: '2026-10-30', lastDay: '2026-11-29' },
  plansSold: true,
});

const WITH_ENQUIRIES = { ...ENDED, features: ['enquiries'] } satisfies Membership;
const FROM_ENQUIRY = '/app/events/new?enquiry=e7';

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
  proposedLead: { membershipId: 'm2', name: 'Tunde Afolabi' } as Enquiry['proposedLead'],
  may: {
    edit: true,
    assign: true,
    delete: true,
    book: true,
    chooseLeader: true,
    createEvent: true,
  },
};

const proposed = (field: string, value: string) => ({
  field,
  value,
  noteId: 'n7',
  writtenAt: '2026-12-01T08:15:00+00:00',
  quote: 'as they said',
});

/** The enquiry, and an assistant that proposes a name and a venue for it. */
const ENQUIRY_ANSWERS: Record<string, unknown> = {
  'GET /api/orgs/org_1/enquiries/e7': ADA,
  'GET /api/orgs/org_1/assistant': { on: true, ownerChanges: true, notOfferedIn: null },
  'GET /api/assistant/organisations/org_1/tools': {
    data: {
      tools: [],
      drafting: {
        on: true,
        includedLeft: 12,
        includedTotal: 100,
        creditsPerDraft: 13,
        creditsLeft: 240,
      },
    },
  },
  'POST /api/assistant/organisations/org_1/chat': {
    data: {
      text: '',
      lookedAt: [],
      references: {},
      interactionId: 'turn-1',
      toolCall: { name: 'propose_event', args: { enquiryId: 'e7' }, callId: 'call-1' },
    },
  },
  'POST /api/assistant/organisations/org_1/tools/call': {
    data: {
      callId: 'call-1',
      name: 'propose_event',
      result: {
        parts: [proposed('name', 'Ada and Femi'), proposed('venueName', 'Civic Centre')],
        leftOut: [],
        about: { notesRead: 1, notesNotRead: 0, stillToSettle: [] },
      },
    },
  },
};

const RENEWAL_FAILED = { ...ENDED, overdueInvoice: null };

const without = (...gone: string[]) =>
  OWNER_PERMISSIONS.filter((permission) => !gone.includes(permission));

function signedIn(organisation: Membership = ENDED): void {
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
  return new Response(JSON.stringify(body), { status, headers: { ETag: '"1"' } });
}

/** Everything else 503s, which the pages around the form say on their own cards. */
function answering(more: Record<string, unknown> = {}) {
  const sent: string[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);
    if (more[line] != null) return json(more[line]);

    if (line === 'POST /api/orgs/org_1/events')
      return json(
        { type: 'https://soirely.com/errors/billing_read_only', title: 'No.', status: 403 },
        403,
      );
    if (line === UPLOADS)
      return json(
        {
          upload: {
            url: 'http://store.test/upload/1',
            key: 'one.heic',
            content_type: 'image/heic',
          },
        },
        201,
      );
    if (line === 'PUT /upload/1') return new Response(null, { status: 200 });
    if (line === `${UPLOADS}/preview`)
      return json({ preview: 'data:image/webp;base64,UklGRg==', width: 2400, height: 1600 });
    if (line === 'DELETE /api/orgs/org_1/event-cover-uploads')
      return new Response(null, { status: 204 });

    return json({}, 503);
  });

  return sent;
}

async function opened(path = '/app/events/new') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'New event' });

  return router;
}

const nameField = () => document.querySelector<HTMLInputElement>('#event-name')!;
const banner = () => document.querySelector<HTMLElement>('.ro-banner')!;
const where = ({ state }: Awaited<ReturnType<typeof opened>>) =>
  `${state.location.pathname}${state.location.search}${state.location.hash}`;

function fill(): void {
  for (const [id, value] of [
    ['event-name', 'Ngozi’s 40th'],
    ['event-type', 'birthday'],
    ['event-start-date', '2026-11-14'],
    ['event-start-time', '16:00'],
    ['event-end-time', '23:00'],
  ] as const)
    fireEvent.change(document.getElementById(id)!, { target: { value } });
}

async function refused(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole('button', { name: 'Create event' }));

  return screen.findByRole('dialog', {
    name: 'Ìrè Events is read-only until the payment is made.',
  });
}

function choose(name: string, type: string): void {
  fireEvent.change(document.getElementById('cover-file')!, {
    target: { files: [new File(['x'], name, { type })] },
  });
}

describe('read-only after an Enterprise contract ends (sc-222725)', () => {
  let browserShows = true;

  beforeEach(() => {
    browserShows = true;
    forgetNewEvent();
    Element.prototype.scrollIntoView = () => undefined;
    URL.createObjectURL = (file: Blob | MediaSource) => `blob:${(file as File).name}`;
    URL.revokeObjectURL = () => undefined;
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 2400;
        naturalHeight = 1600;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_: string) {
          queueMicrotask(() => (browserShows ? this.onload?.() : this.onerror?.()));
        }
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('offers the invoice and the plans in both prompts, never Update payment method', async () => {
    signedIn();
    answering();
    await opened();
    fill();

    for (const prompt of [await refused(), banner()]) {
      const links = within(prompt).getAllByRole('link', { hidden: true });
      expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
        ['Invoices and payments', LIST],
        ['Compare plans', COMPARE],
      ]);
      expect(
        document.getElementById(links[1]!.getAttribute('aria-describedby')!)?.textContent,
      ).toBe(GUIDANCE);
      expect(prompt.textContent).not.toContain('Update payment method');
    }
  });

  it.each([false, null])('offers the invoice alone when plansSold is %s', async (plansSold) => {
    signedIn({ ...ENDED, plansSold });
    answering();
    await opened();
    fill();

    for (const prompt of [await refused(), banner()]) {
      expect(within(prompt).getAllByRole('link', { hidden: true })).toHaveLength(1);
      expect(prompt.textContent).not.toContain(GUIDANCE);
    }
  });

  it.each([
    ['billing.read alone', without('billing.manage'), ENDED.overdueInvoice, 1],
    ['no billing permission', without('billing.manage', 'billing.read'), null, 0],
  ] as const)('tells %s who to ask, with no link', async (_, permissions, overdue, banners) => {
    signedIn({ ...ENDED, permissions: [...permissions], overdueInvoice: overdue ?? null });
    answering();
    await opened();
    fill();
    const dialog = await refused();

    expect(
      within(dialog).getByText('Ask someone who manages billing to make the payment.'),
    ).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Back to the form' })).toBeDefined();
    expect(within(dialog).queryByRole('link')).toBeNull();
    expect(document.querySelectorAll('.ro-banner')).toHaveLength(banners);
    expect(document.querySelectorAll('.ro-banner a, .ro-banner button')).toHaveLength(0);
  });

  it('keeps Update payment method for a failed renewal', async () => {
    signedIn(RENEWAL_FAILED);
    answering();
    await opened();
    fill();

    for (const prompt of [await refused(), banner()]) {
      expect(
        within(prompt).getByRole('button', { name: 'Update payment method', hidden: true }),
      ).toBeDefined();
      expect(within(prompt).queryByRole('link', { hidden: true })).toBeNull();
    }
  });

  it.each(['Back to the form', 'Escape'])(
    'closes on %s with the values kept and Create event focused',
    async (way) => {
      signedIn();
      answering();
      await opened();
      fill();
      nameField().focus();
      const dialog = await refused();
      if (way === 'Escape') fireEvent.keyDown(dialog, { key: 'Escape' });
      else fireEvent.click(within(dialog).getByRole('button', { name: way }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(nameField().value).toBe('Ngozi’s 40th');
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Create event' })),
      );
    },
  );

  it.each([
    ['banner', 'Invoices and payments', LIST],
    ['refusal', 'Invoices and payments', LIST],
    ['banner', 'Compare plans', COMPARE],
    ['refusal', 'Compare plans', COMPARE],
  ] as const)(
    'leaves by the %s’s %s without asking, and Back gives the form and its photo back',
    async (from, label, to) => {
      signedIn();
      answering();
      const router = await opened();
      fill();
      choose('arch.jpg', 'image/jpeg');
      fireEvent.change(await screen.findByRole('slider', { name: 'Photo position' }), {
        target: { value: '10' },
      });
      const prompt = from === 'refusal' ? await refused() : banner();
      fireEvent.click(within(prompt).getByRole('link', { name: label }));

      await waitFor(() => expect(where(router)).toBe(to));
      expect(screen.queryByText('Leave without saving?')).toBeNull();

      await act(() => router.navigate(-1));
      await waitFor(() => expect(nameField()?.value).toBe('Ngozi’s 40th'));
      expect(document.querySelector<HTMLInputElement>('#event-end-time')?.value).toBe('23:00');
      const slider = await screen.findByRole<HTMLInputElement>('slider', {
        name: 'Photo position',
      });
      expect(slider.value).toBe('10');
      expect(document.querySelector('.ev-new-cover img')?.getAttribute('src')).toBe(
        'blob:arch.jpg',
      );
      expect(screen.queryByRole('dialog')).toBeNull();

      await act(() => router.navigate('/app/events'));
      expect(await screen.findByText('Leave without saving?')).toBeDefined();
    },
  );

  it('gives back a lead removed as the only change', async () => {
    signedIn(WITH_ENQUIRIES);
    answering(ENQUIRY_ANSWERS);
    const router = await opened(FROM_ENQUIRY);
    await screen.findByRole('group', { name: 'Lead: Tunde Afolabi' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await screen.findByRole('group', { name: 'Lead: No lead' });

    fireEvent.click(within(banner()).getByRole('link', { name: 'Invoices and payments' }));
    await waitFor(() => expect(where(router)).toBe(LIST));
    await act(() => router.navigate(-1));

    expect(await screen.findByRole('group', { name: 'Lead: No lead' })).toBeDefined();
  });

  it('drafts around what was typed before the link, and keeps the lead', async () => {
    signedIn(WITH_ENQUIRIES);
    answering(ENQUIRY_ANSWERS);
    const router = await opened(FROM_ENQUIRY);
    await waitFor(() => expect(nameField()).not.toBeNull());
    fireEvent.change(nameField(), { target: { value: 'Ada’s big day' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    fireEvent.click(within(banner()).getByRole('link', { name: 'Invoices and payments' }));
    await waitFor(() => expect(where(router)).toBe(LIST));
    await act(() => router.navigate(-1));
    fireEvent.click(await screen.findByRole('button', { name: 'Draft with the assistant' }));

    await waitFor(() =>
      expect(document.querySelector<HTMLInputElement>('#event-venue-name')?.value).toBe(
        'Civic Centre',
      ),
    );
    expect(nameField().value).toBe('Ada’s big day');
    expect(screen.getByRole('group', { name: 'Lead: No lead' })).toBeDefined();
  });

  it('leaves the form alone when the link opens in another tab', async () => {
    signedIn();
    answering();
    const router = await opened();
    fill();
    const link = within(banner()).getByRole('link', { name: 'Invoices and payments' });
    link.addEventListener('click', (click) => click.preventDefault());
    fireEvent.click(link, { ctrlKey: true });

    await act(() => router.navigate('/app/events'));
    expect(await screen.findByText('Leave without saving?')).toBeDefined();
  });

  it('sends a photo the browser cannot show again, with what was set on it', async () => {
    browserShows = false;
    signedIn();
    const sent = answering();
    const router = await opened();
    fill();
    choose('IMG_0412.HEIC', '');
    fireEvent.change(await screen.findByRole('slider', { name: 'Photo position' }), {
      target: { value: '10' },
    });
    fireEvent.click(within(banner()).getByRole('link', { name: 'Invoices and payments' }));
    await waitFor(() => expect(where(router)).toBe(LIST));
    await act(() => router.navigate(-1));

    const slider = await screen.findByRole<HTMLInputElement>('slider', { name: 'Photo position' });
    expect(slider.value).toBe('10');
    expect(sent.filter((line) => line === UPLOADS)).toHaveLength(2);
  });

  it('gives the values back after a reload, without the photo', async () => {
    signedIn();
    answering();
    const router = await opened();
    fill();
    choose('arch.jpg', 'image/jpeg');
    await screen.findByRole('slider', { name: 'Photo position' });
    fireEvent.click(within(banner()).getByRole('link', { name: 'Invoices and payments' }));
    await waitFor(() => expect(where(router)).toBe(LIST));

    vi.resetModules();
    const reloaded = await import('./newEventKept.ts');
    const kept = reloaded.readNewEvent(newEventOf('u1', 'org_1', null));

    expect(kept?.typed.draft.name).toBe('Ngozi’s 40th');
    expect(kept?.photo).toBeNull();
  });

  it('gives the form back to the same person in the same organisation only, and not once signed out', () => {
    const of = newEventOf('u1', 'org_1', null);
    const typed = {
      draft: { name: 'A', type: '', startDate: '', startTime: '', endDate: '', endTime: '' },
      endChosen: false,
      venue: { name: '', address: '', addressId: null, note: '' },
      timeZone: 'Africa/Lagos',
      currency: 'NGN',
      hosts: [{ key: 0, name: '' }],
      lead: null,
    } as const;
    keepNewEvent(of, { typed: { ...typed, hosts: [...typed.hosts] }, photo: null });

    expect(readNewEvent(newEventOf('u2', 'org_1', null))).toBeNull();
    expect(readNewEvent(newEventOf('u1', 'org_2', null))).toBeNull();
    expect(readNewEvent(newEventOf('u1', 'org_1', 'e7'))).toBeNull();

    signedIn();
    forgetSession(true);
    expect(readNewEvent(of)?.typed.draft.name).toBe('A');
    forgetSession();
    expect(readNewEvent(of)).toBeNull();
    expect(window.sessionStorage.getItem('soirely.newEvent')).toBeNull();
  });
});
