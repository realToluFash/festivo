import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { NO_ANSWER_MS } from '@soirely/domain';
import { realtimeTopic } from '@soirely/api-client';

import { meshFor } from '../../../mesh.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const hub = vi.hoisted(() => ({ heard: new Map<string, (data: unknown) => void>() }));

vi.mock('./useHubTopics.ts', () => ({
  useHubTopics: (
    topics: readonly string[],
    _subscribe: unknown,
    onMessage: (data: unknown) => void,
  ) => {
    for (const topic of topics) hub.heard.set(topic, onMessage);
  },
}));

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-15T18:00:00+01:00',
  endsAt: '2030-11-16T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 1,
  currency: 'NGN',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: '2026-10-26T15:00:00+00:00',
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: OWNER_PERMISSIONS,
};

function signedIn(): void {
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
    organisation: IRE,
    organisations: [IRE],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

type Answer = (body: unknown) => Response | Promise<Response>;

const GUESTS = [
  { id: 'g_kwame', name: 'Kwame Mensah', flag: 'no_address', email: null, language: 'fr' },
  { id: 'g_ada', name: 'Ada Obi', flag: null, email: 'ada@example.test', language: 'en' },
];

const BOOK = { audiences: [], groups: [] };

const NOT_YET = [
  { id: 'g_kwame', name: 'Kwame Mensah', email: false, mobile: true },
  { id: 'g_ada', name: 'Ada Obi', email: true, mobile: false },
];

function matched(conditions: { type: string }[]) {
  const guests = conditions.every((one) => one.type === 'notInvited') ? NOT_YET : [];

  return { count: guests.length, conditions, guests };
}

function onMessages(
  answers: Record<string, Answer> = {},
  event: Record<string, unknown> = {},
  arriving: unknown = null,
) {
  const sent: {
    line: string;
    body: unknown;
    ifMatch: string | null;
    idempotencyKey: string | null;
  }[] = [];
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const headers = new Headers(init?.headers);
    sent.push({
      line,
      body,
      ifMatch: headers.get('If-Match'),
      idempotencyKey: headers.get('Idempotency-Key'),
    });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, ...event } });
    if (line === 'GET /api/events/ev_1/notices') return json({ items: [], guests: 0, name: null });
    if (line === 'GET /api/events/ev_1/messages') return json({ messages: [] });
    if (line === 'GET /api/events/ev_1/messages/guests') return json({ guests: GUESTS });
    if (line === 'GET /api/events/ev_1/messages/audiences') return json(BOOK);
    if (line === 'POST /api/events/ev_1/messages/audience')
      return json(matched((body as { conditions: { type: string }[] }).conditions));

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [{ pathname: '/app/events/ev_1/messages', state: arriving }],
      })}
    />,
  );

  return sent;
}

afterEach(() => {
  cleanup();
  hub.heard.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const CHECK = {
  people: 2,
  toldByEmail: 1,
  toldByTexts: 1,
  cantBeTold: [],
  cantBeToldByTexts: [],
  textsWaiting: 0,
  textsHeld: 0,
  toldByWhatsApp: 0,
  insteadOfTexts: 0,
  cantBeToldByWhatsApp: [],
  whatsAppWaiting: 0,
  whatsAppHeld: 0,
  peopleWaiting: 0,
  credits: { used: 4, after: 96 },
  alreadyInvited: [],
  alreadyInvitedChoice: false,
};

const PREVIEW = {
  guest: {
    id: 'g_ada',
    name: 'Ada Obi',
    greetAs: null,
    language: 'en',
    languageFrom: 'organisation',
  },
  notices: [
    {
      channel: 'email',
      subject: 'Adaeze and Tunde: an invitation from Ìrè Events',
      from: 'Ìrè Events via Soirely',
      text: [
        'Adaeze and Tunde',
        'Friday, November 15, 2030',
        'Dear Ada Obi,',
        'You are invited to Adaeze and Tunde on Friday, November 15, 2030.',
        'Will you be there? Please reply when you can.',
        "Yes, I'll be there\nhttps://soirely.test/i/…?answer=coming",
        "Sorry, I can't\nhttps://soirely.test/i/…?answer=notComing",
        "I'm not sure yet\nhttps://soirely.test/i/…?answer=maybe",
        'Each answer opens your own page, where you can add details or change your mind.',
        'These links are yours alone and answer for you, so please do not forward this email.',
        'Ìrè Events sent this through Soirely because you are on the guest list for Adaeze and Tunde.',
        'Stop emails from Ìrè Events\nhttps://soirely.test/your-messages#…',
      ].join('\n\n'),
    },
  ],
};

const INVITING = { invite: 'notInvited' };

function inviting(answers: Record<string, Answer> = {}, arriving: unknown = INVITING) {
  return onMessages(
    {
      'GET /api/events/ev_1/messages/preview/g_ada': () => json(PREVIEW),
      'POST /api/events/ev_1/messages/check': () => json(CHECK),
      ...answers,
    },
    {},
    arriving,
  );
}

function note(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: /^Note for your guests/u }) as HTMLTextAreaElement;
}

/** Preview once To is counted: until then it is off (sc-204243). */
async function countedPreview(): Promise<HTMLElement> {
  const preview = await screen.findByRole('button', { name: i18next.t('eventMessages.preview') });
  await waitFor(() => expect(preview.getAttribute('aria-disabled')).toBe('false'));

  return preview;
}

function checks(sent: { line: string; body: unknown }[]) {
  return sent.filter(({ line }) => line === 'POST /api/events/ev_1/messages/check');
}

/** Send's own checks, without the ones that count who can be reached. */
function sendChecks(sent: { line: string; body: unknown }[]) {
  return checks(sent).filter(({ body }) => 'again' in (body as object));
}

describe('Invitation Preview before the guest list arrives (sc-175658)', () => {
  const guestsPath = 'GET /api/events/ev_1/messages/guests';
  const previewPath = 'GET /api/events/ev_1/messages/preview/';

  function delayedGuests(answers: Record<string, Answer> = {}) {
    let arrive!: (response: Response) => void;
    const guests = new Promise<Response>((resolve) => {
      arrive = resolve;
    });
    const sent = inviting({ [guestsPath]: () => guests, ...answers });

    return {
      arrive,
      requests: () =>
        sent.filter(({ line }) => line.startsWith(previewPath)).map(({ line }) => line),
    };
  }

  it.each(['en', 'fr'])(
    'fills in for the first eligible guest after a quick press in %s',
    async (locale) => {
      await act(() => i18next.changeLanguage(locale));

      try {
        const { arrive, requests } = delayedGuests();
        fireEvent.click(await countedPreview());

        expect(document.querySelector('.mg-preview-bones')).not.toBeNull();
        expect(requests()).toEqual([]);
        await act(() => arrive(json({ guests: GUESTS })));

        expect(await screen.findByText('Dear Ada Obi,')).toBeTruthy();
        const pick = screen.getByRole('button', {
          name: new RegExp(`^${i18next.t('eventMessages.previewAs')} Ada Obi`, 'u'),
        });
        fireEvent.click(pick);
        const options = within(screen.getByRole('listbox')).getAllByRole('option');
        expect(options.map((option) => option.textContent)).toEqual([
          expect.stringContaining('Ada Obi'),
          expect.stringContaining('Kwame Mensah'),
        ]);
        expect(options[0]?.getAttribute('aria-selected')).toBe('true');
        expect(requests()).toEqual([`${previewPath}g_ada`]);
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
  );

  it('shows the nobody-to-preview line if the list arrives empty', async () => {
    const { arrive, requests } = delayedGuests();
    fireEvent.click(await countedPreview());

    await act(() => arrive(json({ guests: [] })));

    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(
      screen.getByText('No guests chosen yet, so there is nobody to preview it as.'),
    ).toBeTruthy();
    expect(document.querySelector('.mg-preview-bones')).toBeNull();
    expect(requests()).toEqual([]);
  });

  it('returns to the same note if the guest list fails', async () => {
    const { arrive, requests } = delayedGuests();
    const preview = await countedPreview();
    fireEvent.change(note(), { target: { value: 'Dress code: sunset.' } });
    fireEvent.click(preview);

    await act(() => arrive(json({}, 503)));

    expect(
      (
        (await screen.findByRole('textbox', {
          name: /^Note for your guests/u,
        })) as HTMLTextAreaElement
      ).value,
    ).toBe('Dress code: sunset.');
    expect(document.querySelector('.mg-preview-bones')).toBeNull();
    expect(requests()).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('The guest list did not load.');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Preview' })),
    );
  });

  it('keeps Preview on the first guest when a realtime refresh of the loaded list fails', async () => {
    let finishRefresh!: (response: Response) => void;
    const refresh = new Promise<Response>((resolve) => {
      finishRefresh = resolve;
    });
    const load = vi
      .fn<Answer>()
      .mockImplementationOnce(() => json({ guests: GUESTS }))
      .mockImplementationOnce(() => refresh);
    inviting({ [guestsPath]: load });

    await screen.findByRole('heading', { name: 'Invitation · As Ada Obi will see it' });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await screen.findByRole('button', { name: /Preview as Ada Obi/u });
    expect(await screen.findByText('Dear Ada Obi,')).toBeTruthy();

    const message = hub.heard.get(realtimeTopic('EventMessages', 'ev_1'))!;
    act(() => message({ type: 'delivery' }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(() => finishRefresh(json({}, 503)));

    expect(screen.getByText('Dear Ada Obi,')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Preview as Ada Obi/u })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('retries a failed guest list once per press and restores Preview when it loads', async () => {
    let finishRetry!: (response: Response) => void;
    const retry = new Promise<Response>((resolve) => {
      finishRetry = resolve;
    });
    const load = vi
      .fn<Answer>()
      .mockImplementationOnce(() => json({}, 503))
      .mockImplementationOnce(() => retry)
      .mockImplementation(() => json({ guests: GUESTS }));
    inviting({ [guestsPath]: load });

    const line = 'The guest list did not load.';
    const preview = await screen.findByRole('button', { name: 'Preview' });
    const alert = (await screen.findByText(line)).closest('[role=alert]');
    expect(alert).not.toBeNull();
    expect(screen.queryByText(/No guests chosen yet/u)).toBeNull();
    fireEvent.click(preview);
    expect(document.querySelector('.mg-preview-bones')).not.toBeNull();
    await screen.findByText(line);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Preview' })),
    );

    const again = screen.getByRole('button', { name: 'Try again' });
    const beforeRetry = again.closest('[role=alert]');
    fireEvent.click(again);
    fireEvent.click(again);
    expect(again.getAttribute('aria-busy')).toBe('true');
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(() => finishRetry(json({}, 503)));

    const retryAgain = within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' });
    expect(retryAgain.closest('[role=alert]')).not.toBe(beforeRetry);
    expect(retryAgain.getAttribute('aria-busy')).toBeNull();
    expect(document.activeElement).toBe(retryAgain);
    expect(screen.getByText(line)).toBeTruthy();

    fireEvent.click(retryAgain);
    await waitFor(() => expect(screen.queryByText(line)).toBeNull());
    expect(load).toHaveBeenCalledTimes(3);
    const recovered = screen.getByRole('button', { name: 'Preview' });
    await waitFor(() => expect(document.activeElement).toBe(recovered));
    fireEvent.click(recovered);

    expect(await screen.findByText('Dear Ada Obi,')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Preview as Ada Obi/u }));
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([expect.stringContaining('Ada Obi'), expect.stringContaining('Kwame Mensah')]);
  });

  it('moves past a removed guest and retries a failed fill for the next guest', async () => {
    const ada = vi
      .fn<Answer>()
      .mockImplementationOnce(() => json(PREVIEW))
      .mockImplementationOnce(() => json({}, 500))
      .mockImplementation(() => json(PREVIEW));
    const { arrive, requests } = delayedGuests({
      [`${previewPath}g_ada`]: ada,
      [`${previewPath}g_kwame`]: () => json({}, 404),
    });
    fireEvent.click(await countedPreview());
    await act(() => arrive(json({ guests: GUESTS })));

    fireEvent.click(await screen.findByRole('button', { name: /Preview as Ada Obi/u }));
    fireEvent.click(screen.getByRole('option', { name: /Kwame Mensah/u }));
    expect(
      await screen.findByText(
        'Kwame Mensah is no longer a guest, so it is filled in for Ada Obi instead.',
      ),
    ).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Dear Ada Obi,')).toBeTruthy();
    expect(requests()).toEqual([
      `${previewPath}g_ada`,
      `${previewPath}g_kwame`,
      `${previewPath}g_ada`,
      `${previewPath}g_ada`,
    ]);
  });
});

describe('The invitation in New message (sc-3971)', () => {
  it('opens from Send invitations on Not yet invited, with Soirely’s words for the first guest and WhatsApp offered unticked (sc-45251)', async () => {
    inviting();

    expect(await screen.findByRole('button', { name: 'Not yet invited · 2' })).toBeTruthy();
    expect(await screen.findByText('Dear Ada Obi,')).toBeTruthy();
    expect(screen.getByText('Each guest gets this in their own language.')).toBeTruthy();
    expect(
      screen.getByText(
        'Shown on each guest’s page, in Messages. Never sent by email, text or WhatsApp.',
      ),
    ).toBeTruthy();
    const by = screen.getByRole('group', { name: 'Let them know by' });
    expect(
      within(by)
        .getAllByRole('checkbox')
        .map((one) => `${one.textContent} ${one.getAttribute('aria-checked')}`),
    ).toEqual(['Email true', 'SMS true', 'WhatsApp false']);
    expect(screen.queryByTestId('whatsapp-reach')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Insert' })).toBeNull();
    expect(
      screen.getByRole('button', {
        name: /^Invitation, To Guests who… Not yet invited · not sent yet, /,
      }),
    ).toBeTruthy();
  });

  it('shows the note on the guest’s page under the event’s own cover and three pieces (sc-171680)', async () => {
    inviting();

    fireEvent.change(await screen.findByRole('textbox', { name: /^Note for your guests/u }), {
      target: { value: 'Dress code: sunset.' },
    });
    const preview = screen.getByRole('button', { name: 'Preview' });
    await waitFor(() => expect(preview.getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(preview);

    const page = await screen.findByRole('region', { name: 'On Ada Obi’s page' });
    const cover = page.querySelector('.mg-page-cover');
    expect(cover?.className).toBe(`mg-page-cover today-cover is-${meshFor('ev_1')}`);
    expect(cover?.querySelectorAll('.desk-piece[aria-hidden="true"]')).toHaveLength(3);
    expect(cover?.querySelector('.mg-page-when')?.textContent).toBe('Fri, Nov 15 · 18:00');
    expect(within(page).getByText('Dress code: sunset.')).toBeTruthy();
  });

  it('keeps the open invitation and its note when the host presses New', async () => {
    inviting();

    const recipients = await screen.findByRole('button', { name: 'Not yet invited · 2' });
    const invitationNote = note();
    fireEvent.change(invitationNote, { target: { value: 'Dress code: sunset.' } });
    fireEvent.click(screen.getByRole('button', { name: 'New' }));

    expect(note()).toBe(invitationNote);
    expect(note().value).toBe('Dress code: sunset.');
    expect(screen.getByRole('button', { name: 'Not yet invited · 2' })).toBe(recipients);
  });

  it('checks with no Later…, then sends the invitation with its note into the ten seconds', async () => {
    const sent = inviting({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: null, queued: {}, notSent: {} }, 202),
      'GET /api/events/ev_1/messages/m_9': () =>
        json({ message: { ...COUNTING_INVITATION, note: 'Dress code: {colours} of the sunset.' } }),
    });

    fireEvent.change(await screen.findByRole('textbox', { name: /^Note for your guests/u }), {
      target: { value: 'Dress code: {colours} of the sunset.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(within(check).queryByRole('button', { name: 'Later…' })).toBeNull();
    expect(
      within(check).getByRole('checkbox', { name: 'WhatsApp' }).getAttribute('aria-checked'),
    ).toBe('false');
    expect(within(check).getByText('Texts use 4 credits. Credits after sending: 96.')).toBeTruthy();
    expect(sendChecks(sent)[0]?.body).toEqual({
      audience: 'conditions',
      conditions: [{ type: 'notInvited' }],
      channels: ['email', 'sms'],
      kind: 'invitation',
      again: false,
    });

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));

    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body).toEqual({
        audience: 'conditions',
        conditions: [{ type: 'notInvited' }],
        message: '',
        note: 'Dress code: {colours} of the sunset.',
        channels: ['email', 'sms'],
        goes: 'countdown',
        pressedAt: expect.any(String),
        kind: 'invitation',
        again: false,
      }),
    );
  });

  it('reuses the invitation key on retry and replaces it after the note changes', async () => {
    const invitationPost = 'POST /api/events/ev_1/messages';
    const sent = inviting({ [invitationPost]: () => json({}, 500) });

    async function attempt() {
      fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Send to 2 people',
        }),
      );
      await screen.findByText('Not sent. Try again in a moment.');
    }

    fireEvent.change(await screen.findByRole('textbox', { name: /^Note for your guests/u }), {
      target: { value: 'Wear sunset colours.' },
    });
    await attempt();
    await attempt();
    fireEvent.change(note(), { target: { value: 'Wear ocean colours.' } });
    await attempt();

    const posts = sent.filter(({ line }) => line === invitationPost);
    const firstKey = posts[0]?.idempotencyKey;
    const changedKey = posts[2]?.idempotencyKey;
    expect(posts).toHaveLength(3);
    expect(firstKey).toEqual(expect.any(String));
    expect(posts[1]?.idempotencyKey).toBe(firstKey);
    expect(changedKey).toEqual(expect.any(String));
    expect(changedKey).not.toBe(firstKey);
    expect(posts[2]?.body).toMatchObject({ note: 'Wear ocean colours.' });
  });

  it('with WhatsApp ticked, says whom it reaches, US numbers left out, and checks and counts it as other sends do (sc-45251)', async () => {
    const WHATSAPP = {
      ...CHECK,
      toldByTexts: 0,
      toldByWhatsApp: 1,
      insteadOfTexts: 1,
      cantBeToldByWhatsApp: [{ guestId: 'g_ada', name: 'Ada Obi', reason: 'us_number' }],
    };
    const sent = inviting({ 'POST /api/events/ev_1/messages/check': () => json(WHATSAPP) });

    fireEvent.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }));

    expect((await screen.findByTestId('whatsapp-reach')).textContent).toBe(
      'WhatsApp reaches 1 of 2 · 1 has a US number',
    );
    expect(screen.getByTestId('instead-of-sms').textContent).toBe('1 by WhatsApp instead of SMS');
    expect(checks(sent).at(-1)?.body).toMatchObject({
      channels: ['email', 'sms', 'whatsapp'],
      kind: 'invitation',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(within(check).getByText('WhatsApp · 1')).toBeTruthy();
    expect(screen.getAllByTestId('whatsapp-reach')).toHaveLength(1);
    expect(screen.getAllByTestId('instead-of-sms')).toHaveLength(1);
    expect(within(check).getByTestId('whatsapp-reach').textContent).toBe(
      'WhatsApp reaches 1 of 2 · 1 has a US number',
    );
    expect(
      within(check).getByText('WhatsApp messages use 4 credits. Credits after sending: 96.'),
    ).toBeTruthy();
  });

  it('offers billing and sends without held WhatsApp invitations when credits run out', async () => {
    const sent = inviting({
      'POST /api/events/ev_1/messages/check': () =>
        json({
          ...CHECK,
          toldByTexts: 0,
          toldByWhatsApp: 1,
          whatsAppHeld: 1,
          credits: { used: 0, after: 0 },
          rates: 'checked',
        }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: null, queued: {}, notSent: {} }, 202),
      'GET /api/events/ev_1/messages/m_9': () =>
        json({ message: { ...COUNTING_INVITATION, channels: ['email'] } }),
    });

    fireEvent.click(await screen.findByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = within(await screen.findByRole('alertdialog'));
    expect(check.getByRole('link', { name: 'Add credits' }).getAttribute('href')).toBe(
      '/app/settings/plan-and-billing',
    );
    fireEvent.click(check.getByRole('button', { name: 'Send without WhatsApp' }));

    await waitFor(() =>
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
      ).toMatchObject({
        kind: 'invitation',
        channels: ['email', 'whatsapp'],
        without: ['whatsapp'],
        rates: 'checked',
      }),
    );
  });

  it('shows the WhatsApp invitation, line by line with its button, and no text, for a guest WhatsApp reaches (sc-45251)', async () => {
    inviting({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({
          ...PREVIEW,
          notices: [
            ...PREVIEW.notices,
            {
              channel: 'sms',
              subject: null,
              text: 'Ìrè Events: Ada Obi, you are invited.',
              parts: 1,
              unicode: true,
              characters: 38,
              firstText: false,
            },
            {
              channel: 'whatsapp',
              subject: null,
              text: [
                'Dear Ada Obi,',
                'This is your invitation from Ìrè Events to Adaeze and Tunde on Friday, 15 November 2030.',
                'Please reply when you can.',
              ].join('\n'),
              button: 'Reply on your page',
            },
          ],
        }),
    });

    fireEvent.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }));
    const preview = screen.getByRole('button', { name: 'Preview' });
    await waitFor(() => expect(preview.getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(preview);

    expect((await screen.findByTestId('whatsapp-head')).textContent).toBe(
      'WhatsApp · the approved template',
    );
    const bubble = screen.getByTestId('whatsapp-head').nextElementSibling;
    expect(bubble?.matches('.mg-notice-bubble.is-wa')).toBe(true);
    expect(bubble?.parentElement?.className).toBe('mg-notice');
    expect(within(bubble as HTMLElement).getByText('Please reply when you can.').tagName).toBe('P');
    expect(within(bubble as HTMLElement).getByText('Reply on your page')).toBeTruthy();
    expect(screen.queryByTestId('sms-head')).toBeNull();
  });

  it('counts down on the invitation’s row while the list’s own read of it waits (lead on #6741)', async () => {
    const sendsAt = new Date(Date.now() + 14_000).toISOString();
    let lists = 0;
    let reads = 0;
    inviting({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: sendsAt, queued: {}, notSent: {} }, 202),
      'GET /api/events/ev_1/messages/m_9': () =>
        reads++ > 0
          ? new Promise<Response>(() => undefined)
          : json({
              message: {
                ...COUNTING_INVITATION,
                sentAt: new Date().toISOString(),
                sendsAt,
              },
            }),
      'GET /api/events/ev_1/messages': () =>
        lists++ === 0 ? json({ messages: [] }) : new Promise<Response>(() => undefined),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );

    await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() =>
      expect(
        [...document.querySelectorAll('.desk-row-line')].map((one) => one.textContent),
      ).toContainEqual(expect.stringMatching(/^Sending in (10|9)…$/u)),
    );
    expect(screen.queryByText('No messages yet')).toBeNull();
  });

  it('shows the invitation’s countdown and reports it from the send’s answer, with no read of it in between (lead’s #171958 on sc-134137)', async () => {
    const sendsAt = new Date(Date.now() + 20_000).toISOString();
    const message = {
      ...INVITED,
      id: 'm_9',
      sentAt: new Date().toISOString(),
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      countdownShownAt: null,
      wentAt: null,
      reached: 0,
      deliveries: [],
    };
    const sent = inviting({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: sendsAt, queued: {}, notSent: {}, message }, 202),
      'GET /api/events/ev_1/messages/m_9': () => new Promise<Response>(() => undefined),
      'POST /api/events/ev_1/messages/m_9/countdown': () => json({ sendsAt }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );

    expect(await screen.findByRole('button', { name: 'Cancel' })).toBeTruthy();
    await waitFor(() =>
      expect(sent.map(({ line }) => line)).toContain(
        'POST /api/events/ev_1/messages/m_9/countdown',
      ),
    );
  });

  it('keeps a restored follow-up open when an earlier invitation send answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const sendsAt = new Date(Date.now() + 20_000).toISOString();
    const original = {
      ...INVITED,
      id: 'm_1',
      kind: 'message',
      firstLine: 'Dinner starts at seven',
      message: 'Dinner starts at seven',
    };
    const followUp = {
      ...original,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      follows: original.id,
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      countdownShownAt: new Date().toISOString(),
      reached: 0,
      deliveries: [],
    };
    const invitation = { ...INVITED, state: 'countdown', goes: 'countdown', sendsAt };
    let answerSend: ((response: Response) => void) | undefined;
    inviting({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            { ...followUp, deliveries: 0 },
            { ...original, deliveries: 2 },
          ],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: original }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: followUp }),
      'GET /api/events/ev_1/messages/m_inv': () => json({ message: invitation }),
      'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt }),
      'POST /api/events/ev_1/messages/m_inv/countdown': () => json({ sendsAt }),
      'DELETE /api/events/ev_1/messages/m_2/countdown': () => new Response(null, { status: 204 }),
      'POST /api/events/ev_1/messages': () =>
        new Promise<Response>((resolve) => {
          answerSend = resolve;
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );
    await waitFor(() => expect(answerSend).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: /Dinner starts at seven/ }));
    await act(() => vi.advanceTimersByTimeAsync(NO_ANSWER_MS));
    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    fireEvent.click(await within(conversation).findByRole('button', { name: 'Cancel' }));
    const cancelled = 'Cancelled. Nothing was sent; your message is back in the box.';
    await screen.findByText(cancelled);

    await act(async () => {
      answerSend?.(
        json(
          {
            id: 'm_inv',
            goesAt: sendsAt,
            queued: {},
            notSent: {},
            message: invitation,
          },
          202,
        ),
      );
    });

    expect(screen.getByText(cancelled)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('Gates open at six');
  });

  it('says under the credit lines what Reminders to answer would then take (sc-5937)', async () => {
    inviting({ 'POST /api/events/ev_1/messages/check': () => json({ ...CHECK, reminders: 8 }) });

    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(within(check).getByTestId('invite-reminders').textContent).toBe(
      'Reminders to answer then go out too. Their texts use up to about 8 credits if nobody answers.',
    );
  });

  it('offers Reminders to answer by SMS unticked in the line’s place, and the send carries the tick (sc-163997)', async () => {
    const sent = inviting({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: null, queued: {}, notSent: {} }, 202),
      'GET /api/events/ev_1/messages/m_9': () => json({ message: COUNTING_INVITATION }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ ...CHECK, reminders: null, remindersTexts: { credits: 8, noEmail: 2 } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    const tick = within(check).getByRole('checkbox', {
      name: 'Also send Reminders to answer by SMS',
    });
    expect((tick as HTMLInputElement).checked).toBe(false);
    expect(within(check).queryByTestId('invite-reminders')).toBeNull();
    expect(within(check).getByText('Up to about 8 credits if nobody answers.')).toBeTruthy();
    expect(
      within(check).getByText(
        'Without SMS, 2 guests with no email address will miss these reminders.',
      ),
    ).toBeTruthy();

    fireEvent.click(tick);
    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));
    await waitFor(() =>
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
      ).toMatchObject({ remindersBySms: true }),
    );
  });

  it('sends without the tick when it is left unticked (sc-163997)', async () => {
    const sent = inviting({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: null, queued: {}, notSent: {} }, 202),
      'GET /api/events/ev_1/messages/m_9': () => json({ message: COUNTING_INVITATION }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ ...CHECK, reminders: null, remindersTexts: { credits: 8, noEmail: 0 } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    expect(within(check).queryByText(/^Without SMS/u)).toBeNull();

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));
    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')).toBeDefined(),
    );
    expect(
      sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
    ).not.toHaveProperty('remindersBySms');
  });

  it('offers Reminders to answer by WhatsApp unticked under SMS’s, and the send carries its own tick (sc-181859)', async () => {
    const sent = inviting({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_9', goesAt: null, queued: {}, notSent: {} }, 202),
      'GET /api/events/ev_1/messages/m_9': () => json({ message: COUNTING_INVITATION }),
      'POST /api/events/ev_1/messages/check': () =>
        json({
          ...CHECK,
          toldByWhatsApp: 1,
          reminders: null,
          remindersTexts: { credits: 8, noEmail: 0 },
          remindersWhatsApp: { credits: 20, noEmail: 1, on: false },
        }),
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    const tick = within(check).getByRole('checkbox', {
      name: 'Also send Reminders to answer by WhatsApp',
    });
    expect((tick as HTMLInputElement).checked).toBe(false);
    expect(within(check).getByText('Up to about 20 credits for WhatsApp reminders.')).toBeTruthy();
    expect(
      within(check).getByText(
        'Without WhatsApp, 1 guest with no usable email address will miss these reminders.',
      ),
    ).toBeTruthy();
    const boxes = within(check).getAllByRole('checkbox', { name: /^Also send Reminders/u });
    expect(boxes.map((box) => box.parentElement?.textContent)).toEqual([
      'Also send Reminders to answer by SMS',
      'Also send Reminders to answer by WhatsApp',
    ]);

    fireEvent.click(tick);
    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));
    await waitFor(() =>
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
      ).toMatchObject({ remindersByWhatsApp: true }),
    );
    expect(
      sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
    ).not.toHaveProperty('remindersBySms');
  });

  it('shows the WhatsApp figure alone once its reminders are on, and nothing when the send has no WhatsApp (sc-181859)', async () => {
    const answer = {
      'POST /api/events/ev_1/messages/check': () =>
        json({
          ...CHECK,
          toldByWhatsApp: 1,
          reminders: null,
          remindersWhatsApp: { credits: 22, noEmail: 0, on: true },
        }),
    };
    inviting(answer);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    expect(within(check).getByTestId('invite-reminders-whatsapp').textContent).toBe(
      'Up to about 22 credits for WhatsApp reminders.',
    );
    expect(within(check).queryByRole('checkbox', { name: /by WhatsApp$/u })).toBeNull();
    cleanup();

    inviting(answer);
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    const without = await screen.findByRole('alertdialog');
    expect(within(without).queryByTestId('invite-reminders-whatsapp')).toBeNull();
  });

  it('offers no SMS box while the credit lines cannot be worked out (sc-163997)', async () => {
    inviting({
      'POST /api/events/ev_1/messages/check': () =>
        json({
          ...CHECK,
          credits: null,
          reminders: null,
          remindersTexts: { credits: 8, noEmail: 2 },
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    expect(
      within(check).queryByRole('checkbox', { name: 'Also send Reminders to answer by SMS' }),
    ).toBeNull();
    expect(within(check).queryByText(/^Without SMS/u)).toBeNull();
  });

  it('says nothing of reminders when they would take none, or while the credit lines are not shown (sc-5937)', async () => {
    inviting({ 'POST /api/events/ev_1/messages/check': () => json({ ...CHECK, reminders: 0 }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    await screen.findByRole('alertdialog');
    expect(screen.queryByTestId('invite-reminders')).toBeNull();
    cleanup();
    vi.restoreAllMocks();

    inviting({
      'POST /api/events/ev_1/messages/check': () => json({ ...CHECK, credits: null, reminders: 8 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    await screen.findByRole('alertdialog');
    expect(screen.queryByTestId('invite-reminders')).toBeNull();
  });

  it('sends a note of 10,000 characters, and refuses one more with no check, focus on the note and the text kept', async () => {
    const sent = inviting();

    const box = await screen.findByRole('textbox', { name: /^Note for your guests/u });
    fireEvent.change(box, { target: { value: 'a'.repeat(10001) } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Shorten the note to 10,000 characters or fewer.')).toBeTruthy();
    expect(document.activeElement).toBe(note());
    expect(note().value).toHaveLength(10001);
    expect(sendChecks(sent)).toHaveLength(0);

    fireEvent.change(note(), { target: { value: 'a'.repeat(10000) } });
    expect(screen.queryByText('Shorten the note to 10,000 characters or fewer.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    expect(sendChecks(sent)).toHaveLength(1);
  });

  it('names who already has their invitation, Leave them out chosen, and counts again on Send again', async () => {
    const sent = inviting(
      {
        'POST /api/events/ev_1/messages/check': (body) =>
          json({
            ...CHECK,
            people: (body as { again: boolean }).again ? 3 : 1,
            alreadyInvited: [
              {
                guestId: 'g_bisi',
                name: 'Bisi Ade',
                how: 'inPerson',
                by: 'Folake Adeyemi',
                at: '2030-11-01T10:00:00+01:00',
              },
              {
                guestId: 'g_tunde',
                name: 'Tunde Bello',
                how: 'soirelyMessage',
                by: null,
                at: '2030-11-02T10:00:00+01:00',
              },
            ],
            alreadyInvitedChoice: true,
          }),
      },
      { invite: 'notInvited' },
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');

    expect(within(check).getByText('2 already have their invitation')).toBeTruthy();
    expect(within(check).getByText(/^Tunde Bello · Invited by Soirely’s message/u)).toBeTruthy();
    expect(
      (within(check).getByRole('radio', { name: 'Leave them out' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(within(check).getByRole('button', { name: 'Send to 1 person' })).toBeTruthy();

    fireEvent.click(within(check).getByRole('radio', { name: 'Send again' }));

    expect(await within(check).findByRole('button', { name: 'Send to 3 people' })).toBeTruthy();
    expect(sendChecks(sent).at(-1)?.body).toMatchObject({ again: true });
  });

  it('offers no choice when everyone in it already has their invitation, and Send sends it again', async () => {
    inviting(
      {
        'POST /api/events/ev_1/messages/check': () =>
          json({
            ...CHECK,
            people: 1,
            alreadyInvited: [
              {
                guestId: 'g_ada',
                name: 'Ada Obi',
                how: 'inPerson',
                by: null,
                at: '2030-11-01T10:00:00+01:00',
              },
            ],
            alreadyInvitedChoice: false,
          }),
      },
      { invite: 'g_ada' },
    );

    expect(await screen.findByRole('button', { name: 'Ada Obi' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');

    expect(within(check).getByText('1 already has their invitation')).toBeTruthy();
    expect(within(check).queryByRole('radio')).toBeNull();
    expect(within(check).getByRole('button', { name: 'Send to 1 person' })).toBeTruthy();
  });

  it('reads Choose guests · {n} with the chosen as chips when the bar opens it, one guest or many, and checks exactly them (sc-166734)', async () => {
    const sent = inviting({}, { invite: 'chosen', ids: ['g_ada'] });

    expect(await screen.findByRole('button', { name: 'Choose guests · 1' })).toBeTruthy();
    expect(
      within(screen.getByRole('list', { name: 'Chosen guests' })).getByText('Ada Obi'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() =>
      expect(sendChecks(sent).at(-1)?.body).toMatchObject({
        audience: 'chosen',
        guestIds: ['g_ada'],
        kind: 'invitation',
      }),
    );
    cleanup();

    inviting({}, { invite: 'chosen', ids: ['g_ada', 'g_kwame'] });
    expect(await screen.findByRole('button', { name: 'Choose guests · 2' })).toBeTruthy();
  });

  it.each([
    ['the bar', { invite: 'chosen', ids: ['g_ada'] }, 'Choose guests · 1'],
    ['a guest’s details', { invite: 'g_ada' }, 'Ada Obi'],
  ])(
    'comes back from Cancel on one guest as %s opened it (sc-166734)',
    async (_, arriving, who) => {
      const sendsAt = new Date(Date.now() + 10_000).toISOString();
      inviting(
        {
          'POST /api/events/ev_1/messages': () =>
            json({ id: 'm_9', goesAt: sendsAt, queued: {}, notSent: {} }, 202),
          'GET /api/events/ev_1/messages/m_9': () =>
            json({
              message: {
                ...INVITED,
                id: 'm_9',
                audience: 'chosen',
                guestIds: ['g_ada'],
                people: 1,
                state: 'countdown',
                goes: 'countdown',
                sendsAt,
                wentAt: null,
                reached: 0,
                deliveries: [],
              },
            }),
          'DELETE /api/events/ev_1/messages/m_9/countdown': () =>
            new Response(null, { status: 204 }),
        },
        arriving,
      );

      expect(await screen.findByRole('button', { name: who })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: /^Send to \d+ (person|people)$/u,
        }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

      expect(await screen.findByRole('textbox', { name: /^Note for your guests/u })).toBeTruthy();
      expect(screen.getByRole('button', { name: who })).toBeTruthy();
      expect(screen.queryByRole('list', { name: 'Chosen guests' }) != null).toBe(who !== 'Ada Obi');
    },
  );

  it('counts only who it goes to in the check, leaving out a guest no channel reaches', async () => {
    inviting({
      'POST /api/events/ev_1/messages/check': () =>
        json({
          ...CHECK,
          people: 3,
          cantBeTold: [
            {
              guestId: 'g_kwame',
              name: 'Kwame Mensah',
              reason: 'no_address',
              reasons: [{ channel: 'email', reason: 'no_address' }],
            },
          ],
        }),
    });

    await screen.findByRole('textbox', { name: /^Note for your guests/u });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');

    expect(within(check).getByText('Sending to 2 people cannot be undone.')).toBeTruthy();
    expect(within(check).getByRole('button', { name: 'Send to 2 people' })).toBeTruthy();
    expect(within(check).queryByRole('button', { name: 'Send to 3 people' })).toBeNull();
  });

  it('says why when nobody can be reached, with Change it alone, and keeps the note', async () => {
    inviting({
      'POST /api/events/ev_1/messages/check': () =>
        new Response(
          JSON.stringify({
            type: 'https://soirely.com/errors/validation_failed',
            title: 'None of the 2 guests can be reached.',
            status: 422,
            violations: [
              {
                propertyPath: 'audience',
                message: 'None of the 2 guests can be reached.',
                code: 'invitation_unreachable',
              },
            ],
            count: 2,
            guests: [
              {
                guestId: 'g_kwame',
                name: 'Kwame Mensah',
                reasons: [{ channel: 'email', reason: 'no_address' }],
              },
              {
                guestId: 'g_ada',
                name: 'Ada Obi',
                reasons: [{ channel: 'email', reason: 'no_address' }],
              },
            ],
          }),
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
    });

    fireEvent.change(await screen.findByRole('textbox', { name: /^Note for your guests/u }), {
      target: { value: 'See you there' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const card = await screen.findByRole('alertdialog');

    expect(within(card).getByText('The invitations cannot be sent yet.')).toBeTruthy();
    expect(
      within(card).getByText(
        'None of the 2 guests can be reached. Add an email address or a mobile number for them in Guests.',
      ),
    ).toBeTruthy();
    expect(
      within(card)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(expect.arrayContaining(['Change it']));
    expect(within(card).queryByRole('button', { name: /^Send to/u })).toBeNull();
    expect(note().value).toBe('See you there');
  });
});

const INVITED = {
  id: 'm_inv',
  subject: null,
  firstLine: '',
  message: '',
  audience: 'all',
  conditions: null,
  guestIds: [],
  channels: ['email', 'sms'],
  sentBy: 'Folake Adeyemi',
  sentAt: '2030-11-10T09:23:00+01:00',
  reached: 1,
  people: 2,
  sending: false,
  follows: null,
  state: 'sent',
  goes: 'now',
  goesAt: null,
  sendsAt: null,
  wentAt: '2030-11-10T09:23:00+01:00',
  paused: false,
  tooLateAfterHours: 24,
  cancelledBy: null,
  reason: null,
  endedAt: null,
  version: 1,
  kind: 'invitation',
  deliveries: [
    {
      guestId: 'g_ada',
      name: 'Ada Obi',
      channel: 'email',
      state: 'delivered',
      reason: null,
      code: null,
      at: null,
    },
    {
      guestId: 'g_kwame',
      name: 'Kwame Mensah',
      channel: 'email',
      state: 'not_sent',
      reason: 'no_address',
      code: null,
      at: null,
    },
  ],
};

const COUNTING_INVITATION = {
  ...INVITED,
  id: 'm_9',
  audience: 'conditions',
  conditions: [{ type: 'notInvited' }],
  state: 'countdown',
  goes: 'countdown',
  wentAt: null,
  reached: 0,
  deliveries: [],
};

function openInvitation(message: Record<string, unknown>) {
  return onMessages(
    {
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            { ...INVITED, ...message, deliveries: message.noRecipientsLeft === true ? 0 : 2 },
          ],
        }),
      'GET /api/events/ev_1/messages/m_inv': () => json({ message: { ...INVITED, ...message } }),
      'GET /api/events/ev_1/messages/preview/g_ada': () => json(PREVIEW),
    },
    { hosts: ['Adaeze', 'Tunde'] },
    { opensMessage: 'm_inv' },
  );
}

describe('An invitation’s preview that loads after its send check opens (sc-207882)', () => {
  const PEOPLE = [
    { ...GUESTS[1]!, id: 'g_ada', name: 'Ada Obi' },
    { ...GUESTS[1]!, id: 'g_bisi', name: 'Bisi Ade' },
    { ...GUESTS[1]!, id: 'g_chidi', name: 'Chidi Eze' },
  ];
  const FIRST: Record<string, string> = {
    notInvited: 'g_ada',
    notReplied: 'g_bisi',
    coming: 'g_chidi',
  };
  const scrolled = vi.fn<(on: Element, how: unknown) => void>();
  const own = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

  beforeEach(() => {
    Element.prototype.scrollIntoView = function (how) {
      scrolled(this, how);
    };
  });

  afterEach(() => {
    if (own == null) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    else Object.defineProperty(Element.prototype, 'scrollIntoView', own);
    scrolled.mockReset();
  });

  const inset = () => document.querySelector('.mgi-inset');
  const channel = (name: string) =>
    within(screen.getByRole('alertdialog')).getByRole('checkbox', { name });

  const checkFocused = () =>
    waitFor(() => expect(document.activeElement?.getAttribute('data-focus')).toBe('check'));

  async function checkOverHeldPreview() {
    const held = new Map<string, () => void>();
    let counting: Promise<void> | null = null;
    let counted!: () => void;
    const answers = Object.fromEntries(
      PEOPLE.map(({ id, name }) => [
        `GET /api/events/ev_1/messages/preview/${id}`,
        () =>
          new Promise<Response>((resolve) => {
            held.set(id, () =>
              resolve(json({ ...PREVIEW, guest: { ...PREVIEW.guest, id, name } })),
            );
          }),
      ]),
    );
    const sent = inviting({
      ...answers,
      'GET /api/events/ev_1/messages/guests': () => json({ guests: PEOPLE }),
      'POST /api/events/ev_1/messages/audience': (body) => {
        const { conditions } = body as { conditions: { type: string }[] };
        const guests = PEOPLE.filter(({ id }) => id === FIRST[conditions[0]?.type ?? '']);

        return json({ count: guests.length, conditions, guests });
      },
      'POST /api/events/ev_1/messages/check': () =>
        counting?.then(() => json(CHECK)) ?? json(CHECK),
    });

    await waitFor(() => expect(held.has('g_ada')).toBe(true));
    fireEvent.change(note(), { target: { value: 'Parking is behind the hall.' } });
    counting = new Promise((resolve) => {
      counted = resolve;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    // The check takes the focus as it counts and again once counted: the second must land here, not in the test.
    await checkFocused();
    note().focus();
    counting = null;
    counted();
    await screen.findByRole('button', { name: 'Send to 2 people' });
    await checkFocused();

    return { sent, letThrough: (id: string) => act(async () => held.get(id)!()), held };
  }

  it.each(['SMS', 'Email'])('keeps %s focused and in view for each preview', async (name) => {
    const { sent, letThrough, held } = await checkOverHeldPreview();

    for (const [id, to] of [
      ['g_ada', null],
      ['g_bisi', /^Hasn’t replied/u],
      ['g_chidi', /^Coming/u],
    ] as const) {
      if (to != null) {
        const before = sendChecks(sent).length;
        if (screen.queryByRole('radio', { name: to }) == null)
          fireEvent.click(document.querySelector('[data-focus="to-chip"]')!);
        fireEvent.click(await screen.findByRole('radio', { name: to }));
        await waitFor(() => expect(held.has(id)).toBe(true));
        await waitFor(() => expect(sendChecks(sent).length).toBeGreaterThan(before));
        await waitFor(() =>
          expect(
            screen.getByRole('button', { name: 'Send to 2 people' }).getAttribute('aria-disabled'),
          ).toBe('false'),
        );
      }
      expect(inset()?.getAttribute('aria-busy')).toBe('true');
      channel(name).focus();
      scrolled.mockClear();
      await letThrough(id);

      expect(inset()?.querySelector('.mgi-subject')).not.toBeNull();
      expect(document.activeElement).toBe(channel(name));
      expect(scrolled.mock.calls).toEqual([[channel(name), { block: 'nearest' }]]);
    }
  });

  it('keeps To, the note and the channels as they were', async () => {
    const { letThrough } = await checkOverHeldPreview();
    fireEvent.click(channel('SMS'));
    await screen.findByRole('button', { name: 'Send to 2 people' });
    const kept = () => [
      document.querySelector('[data-focus="to-chip"]')?.textContent,
      note().value,
      channel('SMS').getAttribute('aria-checked'),
      channel('Email').getAttribute('aria-checked'),
    ];
    const before = kept();
    await letThrough('g_ada');

    expect(inset()?.querySelector('.mgi-subject')).not.toBeNull();
    expect(kept()).toEqual(before);
    expect(before.slice(1)).toEqual(['Parking is behind the hall.', 'false', 'true']);
  });

  it('leaves the page where it is when nothing in the check has the focus', async () => {
    const { letThrough } = await checkOverHeldPreview();
    note().focus();
    scrolled.mockClear();
    await letThrough('g_ada');

    expect(inset()?.querySelector('.mgi-subject')).not.toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe('The Invitation conversation (sc-3971)', () => {
  it('shows Make live’s send as Soirely’s card under the line saying so, with no bubble, then who is now Invited', async () => {
    openInvitation({});
    const log = await screen.findByRole('log', { name: 'Invitation' });

    expect(
      await within(log).findByText('Adaeze and Tunde: an invitation from Ìrè Events'),
    ).toBeTruthy();
    expect(within(log).getByText('Dear Ada Obi,')).toBeTruthy();
    expect(
      within(log).getByText('Sent when Folake Adeyemi made the event live and chose Send them.'),
    ).toBeTruthy();
    expect(
      within(log).getByText('Soirely’s own words, in each guest’s language, with their own link'),
    ).toBeTruthy();
    expect(within(log).getByText('1 guest is now Invited, by Soirely’s message.')).toBeTruthy();
    expect(log.querySelector('.mg-bubble')).toBeNull();
    expect(within(log).queryByText('On their page', { exact: true })).toBeNull();
    expect(within(log).queryByText(/^Worked out at/u)).toBeNull();
    expect(screen.getByText('To all guests · 2 · Email and SMS')).toBeTruthy();
  });

  it('shows only Reached for an invitation guest reached on their page (sc-3978)', async () => {
    openInvitation({
      people: 1,
      reached: 0,
      deliveries: [{ ...INVITED.deliveries[0], state: 'bounced' }],
      pageSeen: { g_ada: '2030-11-10T08:24:00Z' },
    });
    const log = await screen.findByRole('log', { name: 'Invitation' });

    fireEvent.click(await within(log).findByRole('button', { name: 'Who it reached' }));
    await screen.findByRole('heading', { name: 'Reached 1 of 1' });
    expect(screen.queryByText(/now Invited/iu)).toBeNull();
    expect(screen.queryByText(/seen by/iu)).toBeNull();
  });

  it('wraps the line under Soirely’s card between words, at the right edge, in the account’s language (sc-171684)', async () => {
    const sheet = stylesheet(import.meta.dirname, 'messages.css');

    expect(cssRule('.mg-bit', sheet)).toContain('white-space: nowrap;');
    expect(cssRule('.mg-bit.is-prose', sheet)).toMatch(
      /display: block;\s+min-width: 0;\s+overflow-wrap: normal;\s+text-align: end;\s+white-space: normal;/u,
    );

    openInvitation({});
    const log = await screen.findByRole('log', { name: 'Invitation' });
    const line = await within(log).findByText(
      'Soirely’s own words, in each guest’s language, with their own link',
    );

    expect(line.className).toBe('mg-bit is-prose');
    expect(line.getAttribute('lang')).toBe('en');
  });

  it('names Portuguese on the line under Soirely’s card when the account reads in Portuguese (sc-171684)', async () => {
    await act(() => i18next.changeLanguage('pt'));

    try {
      openInvitation({});
      const line = await screen.findByText(
        'Palavras da Soirely, no idioma de cada convidado e com a ligação própria',
      );

      expect(line.className).toBe('mg-bit is-prose');
      expect(line.getAttribute('lang')).toBe('pt');
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('says who is now Invited from the guests reached so far, while a text waits for their morning', async () => {
    openInvitation({
      reached: 2,
      people: 3,
      deliveries: [
        ...INVITED.deliveries.slice(0, 1),
        { ...INVITED.deliveries[0], guestId: 'g_bisi', name: 'Bisi Adeyemi' },
        {
          ...INVITED.deliveries[1],
          channel: 'sms',
          state: 'queued',
          reason: null,
          waitsForMorning: true,
        },
      ],
    });
    const log = await screen.findByRole('log', { name: 'Invitation' });

    expect(await within(log).findByText('Dear Ada Obi,')).toBeTruthy();
    expect(within(log).getByText('2 guests are now Invited, by Soirely’s message.')).toBeTruthy();
  });

  it('says nobody is now Invited while it has reached nobody', async () => {
    openInvitation({
      reached: 0,
      deliveries: [
        { ...INVITED.deliveries[0], channel: 'sms', state: 'queued', waitsForMorning: true },
        INVITED.deliveries[1],
      ],
    });
    const log = await screen.findByRole('log', { name: 'Invitation' });

    expect(
      await within(log).findByText(
        'Sent when Folake Adeyemi made the event live and chose Send them.',
      ),
    ).toBeTruthy();
    expect(within(log).queryByText(/now Invited/u)).toBeNull();
  });

  it('shows the title-only invitation and the empty recipient state in its row, receipt and reached heading', async () => {
    const requests = openInvitation({
      reached: 0,
      noRecipientsLeft: true,
      deliveries: [],
      untold: [],
    });
    const words = 'No recipients remain on the guest list';
    const log = await screen.findByRole('log', { name: 'Invitation' });

    expect(
      await screen.findByRole('button', { name: new RegExp(`Invitation.*${words}`, 'u') }),
    ).toBeTruthy();
    expect(within(log).getByText(words)).toBeTruthy();
    const title = within(log).getByText('Invitation', { selector: '.mg-soirely-title' });
    expect(title.parentElement?.textContent).toBe('Invitation');
    expect(title.closest('[aria-busy="true"]')).toBeNull();
    expect(requests.some(({ line }) => line.includes('/messages/preview/'))).toBe(false);
    expect(within(log).queryByText(/now Invited/u)).toBeNull();
    expect(screen.queryByText(/Reached 0 of 0/u)).toBeNull();

    fireEvent.click(within(log).getByRole('button', { name: 'Who it reached' }));
    const heading = await screen.findByRole('heading', { name: words });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.queryByRole('button', { name: /Filter|Resend to/u })).toBeNull();
    expect(screen.queryByText(/Reached 0 of 0/u)).toBeNull();
  });

  it('greets a guest it reached, not one no channel did who comes first', async () => {
    openInvitation({ deliveries: [...INVITED.deliveries].reverse() });
    const log = await screen.findByRole('log', { name: 'Invitation' });

    expect(await within(log).findByText('Dear Ada Obi,')).toBeTruthy();
  });

  it('shows the composer’s send with the hosts’ note as their bubble, and no Make live line', async () => {
    openInvitation({ goes: 'countdown', message: 'Dress code: {colours}.' });
    const log = await screen.findByRole('log', { name: 'Invitation' });

    expect(
      await within(log).findByText('Adaeze and Tunde: an invitation from Ìrè Events'),
    ).toBeTruthy();
    expect(within(log).getByText('A note from Adaeze and Tunde')).toBeTruthy();
    expect(within(log).getByText('Dress code: {colours}.')).toBeTruthy();
    expect(within(log).queryByText(/made the event live/u)).toBeNull();
    expect(within(log).getByText('1 guest is now Invited, by Soirely’s message.')).toBeTruthy();
  });

  it.each([
    ['en', '2030-11-10T22:55:00Z', null],
    ['es', '2030-11-10T22:55:00Z', null],
    ['fr', '2030-11-10T22:55:00Z', null],
    ['pt', '2030-11-10T22:55:00Z', null],
    ['en', '2030-11-10T23:05:00Z', 'Sun, Nov 10'],
  ])('shows the invitation note clock in %s at %s', async (language, now, day) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    await act(() => i18next.changeLanguage(language));

    try {
      const sender = 'Folake Oluwafunmilayo Adeyemi Bakare';
      openInvitation({
        goes: 'countdown',
        message: 'Dress code: sunset.',
        sentBy: sender,
        sentAt: '2030-11-10T22:49:40Z',
        wentAt: '2030-11-10T22:50:00Z',
      });

      const log = await screen.findByRole('log', {
        name: i18next.t('eventMessages.invite.title'),
      });
      expect(log.firstElementChild?.textContent).toBe(day ?? i18next.t('eventMessages.dayToday'));
      const time = within(log).getByText('23:50', { selector: 'time' });
      expect(time.parentElement?.textContent).toBe(`${sender} · 23:50`);
      expect(time.closest('.mg-meta')?.firstElementChild?.textContent).toBe(
        i18next.t('eventMessages.onTheirPage'),
      );
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('counts only the guests a channel reaches when the ten seconds end', async () => {
    const ends = Date.now() + 1_500;
    const sendsAt = new Date(ends).toISOString();
    onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...INVITED, goes: 'countdown', deliveries: 2 }] }),
        'GET /api/events/ev_1/messages/m_inv': () =>
          json({
            message:
              Date.now() < ends
                ? {
                    ...INVITED,
                    goes: 'countdown',
                    state: 'countdown',
                    sendsAt,
                    countdownShownAt: new Date(ends - 10_000).toISOString(),
                    deliveries: [],
                  }
                : { ...INVITED, goes: 'countdown', sending: true },
          }),
        'GET /api/events/ev_1/messages/preview/g_ada': () => json(PREVIEW),
      },
      {},
      { opensMessage: 'm_inv' },
    );

    expect(
      await screen.findByText('Invitation queued. Sending to 1 guest now.', undefined, {
        timeout: 5000,
      }),
    ).toBeTruthy();
  });

  it('puts no bubble under Soirely’s card when the composer’s send had no note', async () => {
    openInvitation({ goes: 'countdown', message: '   ' });
    const log = await screen.findByRole('log', { name: 'Invitation' });

    await within(log).findByText('Adaeze and Tunde: an invitation from Ìrè Events');
    expect(log.querySelector('.mg-bubble')).toBeNull();
  });
});
