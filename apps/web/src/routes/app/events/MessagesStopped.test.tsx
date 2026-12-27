import { forgetCountdowns } from '@soirely/domain';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const STOPPED_AT = '2030-11-05T08:20:00+00:00';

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

const SENT = {
  id: 'm_1',
  subject: null,
  firstLine: 'Dinner starts at seven',
  message: 'Dinner starts at seven',
  audience: 'all',
  guestIds: [],
  channels: ['email', 'sms'],
  sentBy: 'Folake Adeyemi',
  sentAt: '2030-11-04T19:42:00+01:00',
  reached: 1,
  people: 2,
  sending: false,
  state: 'sent',
  goes: 'countdown',
  goesAt: null,
  sendsAt: null,
  wentAt: null,
  paused: false,
  tooLateAfterHours: 48,
  cancelledBy: null,
  reason: null,
  endedAt: null,
  version: 1,
  follows: null,
  deliveries: [
    {
      guestId: 'g_ada',
      name: 'Ada Obi',
      channel: 'email',
      state: 'delivered',
      reason: null,
      code: null,
      at: null,
      address: 'ada@example.test',
    },
    {
      guestId: 'g_liam',
      name: 'Liam Walsh',
      channel: 'sms',
      state: 'not_sent',
      reason: 'messages_stopped',
      held: null,
      waitsForMorning: false,
      code: null,
      at: STOPPED_AT,
    },
  ],
};

const SCHEDULED = {
  ...SENT,
  reached: 0,
  people: null,
  state: 'scheduled',
  goes: 'later',
  goesAt: '2030-11-15T19:00:00+00:00',
  deliveries: [],
};

const LEAD =
  'Not sent. Soirely stopped messages from Ìrè Events, so nothing was queued and no credits were used.';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function stoppedProblem(): Response {
  return new Response(
    JSON.stringify({
      type: 'https://soirely.com/errors/messages_stopped',
      title: 'Not sent.',
      status: 409,
      stoppedAt: STOPPED_AT,
    }),
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type Answer = (body: unknown) => Response | Promise<Response>;

function onMessages(answers: Record<string, Answer>, stopped: boolean): { line: string }[] {
  const organisation = membership({ messagesStoppedAt: stopped ? STOPPED_AT : null });
  __setSessionState({
    status: 'signedIn',
    session: {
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
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
  const sent: { line: string }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push({ line });
    const answer = answers[line];
    if (answer != null) return answer(undefined);
    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/notices') return json({ items: [], guests: 0, name: null });
    if (line === 'GET /api/events/ev_1/messages') return json({ messages: [] });
    if (line === 'GET /api/events/ev_1/messages/guests')
      return json({ guests: [{ id: 'g_ada', name: 'Ada Obi', flag: null, email: 'a@x.test' }] });
    if (line === 'GET /api/events/ev_1/messages/audiences')
      return json({ audiences: [], groups: [] });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/messages'] })}
    />,
  );

  return sent;
}

function listed(message: { deliveries: readonly unknown[] }) {
  return { ...message, message: undefined, deliveries: message.deliveries.length };
}

async function write(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: 'New' }));
  const field = screen.getByRole('textbox', { name: 'Message' });
  field.textContent = 'Dinner starts at seven';
  fireEvent.input(field);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  forgetCountdowns();
});

describe('Messages while Soirely has stopped the organisation’s messages (sc-156159)', () => {
  it('shows the notice over the composer, and refuses Send at once with no check, the draft kept', async () => {
    const sent = onMessages({}, true);

    await write();
    const notice = await screen.findByRole('note');
    expect(notice.textContent).toContain('Messages are stopped');
    expect(notice.textContent).toMatch(
      /Soirely stopped messages from Ìrè Events to guests, staff and clients on Tuesday, Nov 5 at 09:20\./u,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const refusal = await screen.findByRole('alert');
    expect(refusal.textContent).toBe(`${LEAD} Your message is still here.`);
    await waitFor(() => expect(document.activeElement).toBe(refusal));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent.some(({ line }) => line.startsWith('POST /api/events/ev_1/messages'))).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Dinner starts at seven',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(document.activeElement).not.toBe(refusal));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('closes the check when Soirely refuses its Send, and shows the refusal and the notice from then on', async () => {
    onMessages(
      {
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': stoppedProblem,
      },
      false,
    );

    await write();
    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    fireEvent.click(within(check).getByRole('button', { name: 'Send to 1 person' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      `${LEAD} Your message is still here.`,
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
  });

  it('reads a scheduled message the stop cancelled as Not sent, and says its credits came back', async () => {
    const caught = {
      ...SCHEDULED,
      state: 'cancelled',
      reason: 'messages_stopped',
      cancelledBy: null,
      endedAt: STOPPED_AT,
    };
    onMessages(
      {
        'GET /api/events/ev_1/messages': () => json({ messages: [listed(caught)] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: caught }),
      },
      true,
    );

    const row = await screen.findByRole('button', { name: /Dinner starts at seven/ });
    expect(row.textContent).toContain('Not sent · Messages stopped');
    fireEvent.click(row);

    expect(
      await screen.findByText(
        'Cancelled by Soirely at 09:20 on Tue, Nov 5, when messages from Ìrè Events were stopped. It will not go later.',
        { exact: false },
      ),
    ).toBeTruthy();
    expect(screen.getByText('The credits set aside for it are back in your balance.')).toBeTruthy();
    expect(screen.getByText(/ · Not sent · Messages stopped$/u)).toBeTruthy();
    expect(screen.queryByText(/ · Cancelled$/u)).toBeNull();
  });

  it('turns a refused Send now into the refusal under the message, and the notice from then on', async () => {
    let cancelled = false;
    const sent = onMessages(
      {
        'GET /api/events/ev_1/messages': () => json({ messages: [listed(SCHEDULED)] }),
        'GET /api/events/ev_1/messages/m_1': () =>
          json({
            message: cancelled
              ? {
                  ...SCHEDULED,
                  state: 'cancelled',
                  reason: 'messages_stopped',
                  endedAt: STOPPED_AT,
                }
              : SCHEDULED,
          }),
        'POST /api/events/ev_1/messages/m_1/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages/m_1/send-now': () => {
          cancelled = true;
          return stoppedProblem();
        },
      },
      false,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );

    expect((await screen.findByRole('alert')).textContent).toBe(
      `${LEAD} Your message is still here.`,
    );
    expect(sent.filter(({ line }) => line.endsWith('/send-now'))).toHaveLength(1);
    expect(await screen.findByText(/^Cancelled by Soirely at /u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
  });

  it('groups a caught text and shows the stopped reason with no detail', async () => {
    onMessages(
      {
        'GET /api/events/ev_1/messages': () => json({ messages: [listed(SENT)] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: SENT }),
      },
      true,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));

    const group = await screen.findByRole('region', { name: 'Not sent: messages stopped · 1' });
    expect(screen.getByRole('heading', { name: 'Reached 1 of 2' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Not reached · 1' })).toBeTruthy();
    expect(screen.getByText('Not sent: messages stopped · 1', { selector: 'p' })).toBeTruthy();
    expect(within(group).getByText('Liam Walsh')).toBeTruthy();
    const row = within(group).getByText('SMS · Not sent: messages stopped', { selector: 'strong' });
    expect(row.parentElement?.textContent).toBe('SMS · Not sent: messages stopped');
    expect(screen.queryByText(/1 failed/u)).toBeNull();
  });
});
