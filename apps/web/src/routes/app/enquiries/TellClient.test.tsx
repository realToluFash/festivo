import type { Consultation, Enquiry } from '@soirely/api-client';
import { TELL_LANGUAGES, tellMessage } from '@soirely/domain';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const ORG = membership({
  id: 'org_1',
  name: 'Casa Lume',
  features: ['enquiries'],
  plan: 'enterprise',
});

const VIDEO: Consultation = {
  id: 'c1',
  startsAt: '2030-11-14T15:00:00Z',
  endsAt: '2030-11-14T16:00:00Z',
  timeZone: 'Europe/Lisbon',
  minutes: 60,
  how: 'video_call',
  where: null,
  link: 'https://meet.example.com/abc',
  ledBy: { membershipId: 'm1', name: 'Folake Adeyemi', you: true },
  status: 'next',
  told: 'booked',
  cities: { en: 'Lisbon', es: 'Lisboa', fr: 'Lisbonne', pt: 'Lisboa' },
  may: { change: true },
};

const HELD: Consultation = {
  ...VIDEO,
  id: 'c0',
  startsAt: '2026-11-01T10:00:00Z',
  status: 'held',
  told: null,
  may: { change: false },
};

const ANA: Enquiry = {
  id: 'e1',
  status: 'open',
  clientName: 'Ana Ferreira',
  eventType: 'wedding',
  date: null,
  month: null,
  assignedTo: null,
  changedAt: '2026-11-18T08:15:00+00:00',
  nextConsultation: null,
  erasedAt: null,
  erasesOn: null,
  phone: { number: '+351912345678', countryCode: 'PT' },
  email: 'ana@example.pt',
  bestWay: 'email',
  guests: null,
  where: null,
  budget: null,
  foundVia: null,
  lost: null,
  createdAt: '2026-11-18T08:15:00+00:00',
  closedAt: null,
  notes: [],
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
  consultations: [HELD, VIDEO],
  readsAsLeader: false,
};

function signedIn(): void {
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake Adeyemi',
      email: 'folake@example.pt',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation: ORG,
      organisations: [ORG],
      organisationCountry: null,
      timezone: 'Europe/Lisbon',
      waitingFor: null,
    },
  });
}

type Sent = { path: string; method: string; body: unknown };

function answering(enquiry: Enquiry, tellings = 204, after: Enquiry = enquiry): Sent[] {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? 'GET';
    sent.push({ path, method, body: init?.body == null ? null : JSON.parse(String(init.body)) });
    if (path.endsWith('/tellings')) return new Response(null, { status: tellings });
    const body = path.endsWith('/cancel') ? after : enquiry;

    return new Response(
      JSON.stringify(path === '/api/orgs/org_1/enquiries/e1' || method !== 'GET' ? body : {}),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  });

  return sent;
}

function at(path: string, state?: unknown) {
  const [pathname = '', query] = path.split('?');
  const entry = { pathname, search: query == null ? '' : `?${query}`, state };

  return render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [entry] })} />,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tell {client} (sc-37133)', () => {
  it('is offered on an upcoming consultation and not on a held one', async () => {
    signedIn();
    answering(ANA);
    at('/app/enquiries/e1');

    await screen.findByRole('button', { name: 'Tell Ana Ferreira' });
    const consultationRows = [...document.querySelectorAll('.con-row')] as HTMLElement[];
    expect(
      within(consultationRows[0]!).queryByRole('button', { name: 'Tell Ana Ferreira' }),
    ).toBeNull();
    expect(
      within(consultationRows[1]!).getByRole('button', { name: 'Tell Ana Ferreira' }),
    ).toBeTruthy();
  });

  it('offers the ways best first, as links to the planner’s own apps, and counts each press', async () => {
    signedIn();
    const sent = answering(ANA);
    at('/app/enquiries/e1');
    fireEvent.click(await screen.findByRole('button', { name: 'Tell Ana Ferreira' }));

    const panel = await screen.findByRole('complementary', { name: 'Tell Ana Ferreira' });
    const ways = within(panel)
      .getAllByRole('listitem')
      .map((one) => one.querySelector('a, button')!);
    expect(ways.map((one) => one.getAttribute('aria-label'))).toEqual([
      'Send by email to Ana Ferreira',
      'Send on WhatsApp to Ana Ferreira',
      'Copy message for Ana Ferreira',
    ]);
    expect(ways[0]!.getAttribute('href')).toMatch(
      /^mailto:ana@example\.pt\?subject=Consultation%20with%20Casa%20Lume/u,
    );
    expect(ways[1]!.getAttribute('href')).toMatch(
      /^whatsapp:\/\/send\?phone=351912345678&text=Hello%20Ana%20Ferreira/u,
    );
    expect(
      within(panel).getByText(
        /^Hello Ana Ferreira, this is Casa Lume, confirming our consultation: Thursday, 14 November 2030 at 15:00 Lisbon time, for 60 minutes, by video call\. The link: https:\/\/meet\.example\.com\/abc$/u,
      ),
    ).toBeTruthy();

    ways[1]!.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(ways[1]!);
    await waitFor(() =>
      expect(sent.find((one) => one.path.endsWith('/tellings'))?.body).toEqual({
        way: 'whatsapp',
        told: 'booked',
      }),
    );
  });

  it('says Copied once the clipboard took it, even when the press is not recorded', async () => {
    signedIn();
    answering(ANA, 500);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    at('/app/enquiries/e1');
    fireEvent.click(await screen.findByRole('button', { name: 'Tell Ana Ferreira' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy message for Ana Ferreira' }));

    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^Hello Ana Ferreira/u));
  });

  it('writes the day in the language chosen, and keeps nothing', async () => {
    signedIn();
    answering(ANA);
    at('/app/enquiries/e1');
    fireEvent.click(await screen.findByRole('button', { name: 'Tell Ana Ferreira' }));
    fireEvent.change(await screen.findByLabelText('Language'), { target: { value: 'pt' } });

    const message = document.querySelector('.tc-preview');
    expect(message?.getAttribute('lang')).toBe('pt');
    expect(message?.textContent).toContain('quinta-feira, 14 de novembro de 2030');
  });

  it('offers Tell after a cancel, in place of the toast, with the focus on it', async () => {
    signedIn();
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      if (this.closest('[inert]') == null) focus.call(this);
    });
    answering(ANA, 204, {
      ...ANA,
      consultations: [
        HELD,
        { ...VIDEO, status: 'cancelled', told: 'cancelled', may: { change: false } },
      ],
    });
    at('/app/enquiries/e1');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel consultation…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel consultation' }));

    const saved = await screen.findByRole('heading', { name: 'Consultation cancelled.' });
    await waitFor(() => expect(document.activeElement).toBe(saved));
    const offer = saved.closest('aside')!;
    expect(within(offer).getByText('Let Ana Ferreira know it is cancelled.')).toBeTruthy();
    fireEvent.click(within(offer).getByRole('button', { name: 'Tell Ana Ferreira' }));
    expect(
      await screen.findByText(
        /Our consultation on Thursday, 14 November 2030 at 15:00 Lisbon time is cancelled\.$/u,
      ),
    ).toBeTruthy();
  });

  it('opens from a move notification at that consultation, outlined, with Tell focused', async () => {
    signedIn();
    answering(ANA);
    at('/app/enquiries/e1?tell=c1', { notice: 'Kemi Ojo moved a consultation' });

    const tell = await screen.findByRole('button', { name: 'Tell Ana Ferreira' });
    await waitFor(() => expect(document.activeElement).toBe(tell));
    expect(tell.closest('li')?.classList.contains('is-lit')).toBe(true);
    expect(
      screen.getByText('Opened from the notification: “Kemi Ojo moved a consultation”'),
    ).toBeTruthy();
  });

  it('arrives again when the notification is pressed while its enquiry is already open', async () => {
    signedIn();
    answering(ANA);
    const router = createMemoryRouter(routes, { initialEntries: ['/app/enquiries/e1'] });
    render(<RouterProvider router={router} />);
    const tell = await screen.findByRole('button', { name: 'Tell Ana Ferreira' });
    expect(tell.closest('li')?.classList.contains('is-lit')).toBe(false);

    await router.navigate('/app/enquiries/e1?tell=c1', {
      state: { notice: 'Kemi Ojo moved a consultation' },
    });

    await waitFor(() => expect(document.activeElement).toBe(tell));
    expect(tell.closest('li')?.classList.contains('is-lit')).toBe(true);
    expect(
      screen.getByText('Opened from the notification: “Kemi Ojo moved a consultation”'),
    ).toBeTruthy();
  });

  it('writes the moved time when the bell arrives over a page loaded before the move', async () => {
    signedIn();
    const moved: Enquiry = {
      ...ANA,
      consultations: [
        HELD,
        {
          ...VIDEO,
          startsAt: '2030-11-14T17:00:00Z',
          endsAt: '2030-11-14T18:00:00Z',
          told: 'changed',
        },
      ],
    };
    let reads = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      const read = path === '/api/orgs/org_1/enquiries/e1' && (init?.method ?? 'GET') === 'GET';
      if (read) reads += 1;

      return new Response(JSON.stringify(read ? (reads === 1 ? ANA : moved) : {}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/app/enquiries/e1'] });
    render(<RouterProvider router={router} />);
    await screen.findByRole('button', { name: 'Tell Ana Ferreira' });

    await router.navigate('/app/enquiries/e1?tell=c1', {
      state: { notice: 'Kemi Ojo moved a consultation' },
    });

    await waitFor(() =>
      expect(document.activeElement?.closest('li')?.classList.contains('is-lit')).toBe(true),
    );
    expect(reads).toBe(2);
    fireEvent.click(document.activeElement as HTMLElement);
    const panel = await screen.findByRole('complementary', { name: 'Tell Ana Ferreira' });
    const message = panel.querySelector('.tc-preview')?.textContent ?? '';
    expect(message).toContain('17:00');
    expect(message).not.toContain('15:00');
  });

  it('has each of the eleven messages and both subjects as whole sentences in all four languages', () => {
    const forms = [
      { ...VIDEO },
      { ...VIDEO, link: null },
      { ...VIDEO, how: 'in_person' as const, link: null, where: 'Rua da Rosa 45' },
      { ...VIDEO, how: 'in_person' as const, link: null },
      { ...VIDEO, how: 'phone_call' as const, link: null },
    ];
    const keys = new Set<string>();

    for (const language of TELL_LANGUAGES) {
      const t = i18next.getFixedT(language);
      for (const told of ['booked', 'changed', 'cancelled'] as const) {
        for (const form of forms) {
          const words = tellMessage(
            form,
            told,
            'Ana Ferreira',
            'Casa Lume',
            language,
            new Date(language === 'fr' ? '2029-06-01T00:00:00Z' : '2030-01-01T00:00:00Z'),
          );
          if (language === 'fr') expect(words.values.day).toContain('2030');
          for (const key of [words.body, words.subject]) {
            keys.add(key);
            const text = t(key, words.values);
            expect(text, `${language} ${key}`).not.toBe(key);
            expect(text).not.toMatch(/\{\{|—/u);
            expect(text, `${language} ${key}`).toContain(words.values.day);
            if (key === words.body) expect(text).toContain(words.values.city);
          }
        }
      }
    }
    expect(keys.size).toBe(13);
  });
});
