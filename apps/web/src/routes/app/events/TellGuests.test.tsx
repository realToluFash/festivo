import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../i18n/index.ts';
import { LayersContext } from '../../../layers.ts';
import { __setSessionState } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { TellSheet } from './TellGuests.tsx';

const STOPPED_AT = '2030-11-05T08:20:00+00:00';

const REFUSAL =
  'Not sent. Soirely stopped messages from Ìrè Events, so nothing was queued and no credits were used. Your message is still here.';

const FIGURES = {
  allTold: false,
  people: 2,
  toldByEmail: 2,
  cantBeTold: [],
  toldByTexts: 1,
  cantBeToldByTexts: [],
  textsWaiting: 0,
  textsHeld: 0,
  toldByWhatsApp: 0,
  insteadOfTexts: 0,
  cantBeToldByWhatsApp: [],
  whatsAppWaiting: 0,
  whatsAppHeld: 0,
  peopleWaiting: 0,
  credits: { used: 1, after: 99 },
  rates: null,
  items: [{ kind: 'startTime', guests: 2, line: 'The start time is now 18:00 (was 17:30).' }],
  guests: 2,
  name: null,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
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

function sheet(stopped: boolean, onSend: () => Response = () => json({}, 202)) {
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
  const sends: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { confirm?: boolean };

    if (body.confirm !== true) return json(FIGURES);
    sends.push(body);

    return onSend();
  });
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  render(
    <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
      <TellSheet eventId="ev_1" timeZone="Africa/Lagos" onClose={onClose} />
    </LayersContext.Provider>,
  );

  return { sends, onClose };
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('Tell guests while Soirely has stopped the organisation’s messages (sc-156159)', () => {
  it('shows the notice, and refuses Send with nothing posted, the sheet open and the note kept', async () => {
    const { sends, onClose } = sheet(true);

    await screen.findByText('The start time is now 18:00 (was 17:30).');
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');

    const note = screen.getByRole('textbox', { name: /Note for your guests/u });
    fireEvent.change(note, { target: { value: 'See you at six' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const refusal = await screen.findByRole('alert');
    expect(refusal.textContent).toBe(REFUSAL);
    await waitFor(() => expect(document.activeElement).toBe(refusal));
    expect(sends).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('textbox', { name: /Note for your guests/u }) as HTMLTextAreaElement).value,
    ).toBe('See you at six');
  });

  it('learns of a stop from the refused Send, and shows its refusal, never the try-again line', async () => {
    const { sends, onClose } = sheet(false, stoppedProblem);

    await screen.findByText('The start time is now 18:00 (was 17:30).');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const refusal = await screen.findByRole('alert');
    expect(refusal.textContent).toBe(REFUSAL);
    expect(sends).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
  });
});
