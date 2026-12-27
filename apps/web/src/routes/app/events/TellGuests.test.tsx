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

function sheet(
  stopped: boolean,
  onSend: () => Response = () => json({}, 202),
  onCheck: () => Response | Promise<Response> = () => json(FIGURES),
) {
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

    if (body.confirm !== true) return onCheck();
    sends.push(body);

    return onSend();
  });
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const tree = (close: (said: string | null) => void) => (
    <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
      <TellSheet eventId="ev_1" timeZone="Africa/Lagos" onClose={close} />
    </LayersContext.Provider>
  );
  const view = render(tree(onClose));

  return { sends, onClose, rerender: () => view.rerender(tree((said) => onClose(said))) };
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('shows each channel’s glyph and the balance on its own line', async () => {
  sheet(false);
  const email = await screen.findByText('Email · 2');
  const sms = screen.getByText('SMS · 1');

  expect(email.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  expect(sms.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  const credits = screen.getByText(/Texts use 1 credit/);
  expect(credits.textContent).toContain('Balance after sending: 99 credits.');
  expect(credits.querySelector('br')).toBeTruthy();
  expect(screen.getByText('Message', { exact: true })).toBeTruthy();
  expect(screen.getByText('Each guest gets this in their own language.')).toBeTruthy();
});

it('names the Replace link recipient beside the prepared line in a mixed sheet', async () => {
  sheet(false, undefined, () =>
    json({
      ...FIGURES,
      items: [
        { kind: 'link', guests: 1, line: 'Your old link no longer works.', name: 'Dr. Ada Obi' },
        ...FIGURES.items,
      ],
    }),
  );

  const recipient = await screen.findByText('To Dr. Ada Obi');
  expect(recipient.previousElementSibling?.textContent).toBe('Your old link no longer works.');
});

it.each([true, false, undefined])(
  'shows the merged preview and respects the email address flag %s',
  async (emailAddsAddress) => {
    const start = FIGURES.items[0]!.line;
    const venue = 'The venue is now Eko Hall.';

    sheet(false, undefined, () =>
      json({
        ...FIGURES,
        emailAddsAddress,
        items: [...FIGURES.items, { kind: 'venue', guests: 2, line: venue }],
      }),
    );

    const panel = await screen.findByText(`${start}${venue}`, { selector: '.mg-tell-box' });
    expect([...panel.childNodes].map((node) => node.textContent)).toEqual([start, '', venue]);
    expect(panel.querySelector('br')).toBeTruthy();
    const hint = screen.queryByText('The email adds the new address, with Open in maps.');
    if (emailAddsAddress === true) {
      expect(hint?.previousElementSibling?.textContent).toBe(
        'Each guest gets this in their own language.',
      );
    } else {
      expect(hint).toBeNull();
    }
  },
);

it.each([1, 2])(
  'reads each change with its own audience when the date goes to %s',
  async (count) => {
    sheet(false, undefined, () =>
      json({
        ...FIGURES,
        guests: 3,
        items: [
          { kind: 'date', guests: count, line: 'The date is now Saturday.' },
          { kind: 'venue', guests: 3, line: 'The venue is now Rosewood London.' },
        ],
      }),
    );

    const date = await screen.findByText('The date is now Saturday.');
    const venue = screen.getByText('The venue is now Rosewood London.');
    expect(date.nextElementSibling?.textContent).toBe(
      count === 1 ? '1 guest affected' : '2 guests affected',
    );
    expect(venue.nextElementSibling?.textContent).toBe('3 guests affected');
  },
);

it('shows the audience count beside the prepared line for several replacement links', async () => {
  sheet(false, undefined, () =>
    json({
      ...FIGURES,
      items: [
        { kind: 'link', guests: 2, line: 'Your old link no longer works.' },
        ...FIGURES.items,
      ],
    }),
  );

  const line = await screen.findByText('Your old link no longer works.');
  expect(line.nextElementSibling?.textContent).toBe('2 guests affected');
});

describe('Tell guests before the figures are ready (sc-4330)', () => {
  it('loads a failed check again only when Send is pressed, and leaves the note and focus in place', async () => {
    const check = vi.fn(() => json(FIGURES)).mockReturnValueOnce(json({}, 500));
    const { sends, rerender } = sheet(false, undefined, check);
    await screen.findByText(
      'The numbers did not load. Press Send to load them again. Nothing is sent until they show.',
    );
    const send = screen.getByRole('button', { name: 'Send' });
    const note = screen.getByRole('textbox', { name: /Note for your guests/u });
    fireEvent.change(note, { target: { value: 'See you at six' } });
    send.focus();

    rerender();
    expect(check).toHaveBeenCalledTimes(1);
    fireEvent.click(send);

    await screen.findByRole('heading', { name: 'Tell 2 guests?' });
    expect(check).toHaveBeenCalledTimes(2);
    expect(sends).toEqual([]);
    expect(note).toHaveProperty('value', 'See you at six');
    expect(document.activeElement).toBe(send);
  });

  it('requires a second press after the figures appear', async () => {
    let numbers = () => {};
    const check = new Promise<Response>((resolve) => {
      numbers = () => resolve(json(FIGURES));
    });
    const { sends } = sheet(false, undefined, () => check);
    const send = screen.getByRole('button', { name: 'Send' });
    fireEvent.click(send);
    expect(sends).toEqual([]);

    numbers();
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('Not sent yet. Check the numbers, then press Send.');
    expect(sends).toEqual([]);

    fireEvent.click(send);
    await waitFor(() => expect(sends).toHaveLength(1));
  });
});

describe('Tell guests when the connection fails (sc-4330)', () => {
  it('keeps the send local when already offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { sends, onClose } = sheet(false);
    await screen.findByRole('heading', { name: 'Tell 2 guests?' });

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByRole('alert').textContent).toBe(
      'Not sent. Check your connection and try again.',
    );
    expect(sends).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says the send is unconfirmed when an online request loses its connection', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const { sends, onClose } = sheet(false, () => {
      online.mockReturnValue(false);
      throw new TypeError('Network connection lost');
    });
    await screen.findByRole('heading', { name: 'Tell 2 guests?' });
    const send = screen.getByRole('button', { name: 'Send' });
    send.focus();
    fireEvent.click(send);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Soirely could not confirm this was sent. Press Send again. Nobody is told twice.',
    );
    expect(sends).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(send);
  });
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

describe('Tell guests by SMS when credits run out', () => {
  it('shows the held-text notice before quiet hours, with a decorative clock on both', async () => {
    sheet(false, undefined, () =>
      json({ ...FIGURES, toldByTexts: 3, textsHeld: 2, textsWaiting: 1, peopleWaiting: 1 }),
    );

    const held = await screen.findByText(
      '2 texts will wait until you top up. Every email still goes.',
    );
    const quiet = screen.getByText('The text to 1 person waits until 09:00, their time.');

    expect(held.nextElementSibling).toBe(quiet);
    expect(held.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(quiet.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it.each([
    [1, 1, '1 text will wait until you top up. Every email still goes.'],
    [1, 10, '10 texts will wait until you top up. Every email still goes.'],
    [0, 1, '1 text will wait until you top up.'],
    [0, 10, '10 texts will wait until you top up.'],
  ])(
    'shows one hold line for %i email recipients and %i held texts',
    async (email, held, words) => {
      sheet(false, undefined, () =>
        json({ ...FIGURES, toldByEmail: email, toldByTexts: held + 1, textsHeld: held }),
      );

      expect(await screen.findByText(words)).toBeDefined();
      expect(screen.getAllByText(/will wait/u)).toHaveLength(1);
      expect(screen.queryAllByText(/Every email still goes/u)).toHaveLength(email);
    },
  );
});

describe('Tell guests by WhatsApp', () => {
  it('shows one top-up line and names both paid channels in the morning wait', async () => {
    sheet(false, undefined, () =>
      json({
        ...FIGURES,
        toldByWhatsApp: 1,
        whatsAppHeld: 1,
        whatsAppWaiting: 1,
        peopleWaiting: 1,
      }),
    );

    expect(await screen.findByText('WhatsApp · 1')).toBeDefined();
    expect(screen.getByText('SMS · 1')).toBeDefined();
    expect(screen.getByText('Texts and WhatsApp messages use 1 credit.')).toBeDefined();
    expect(
      screen.getByText('Messages to 1 person by text or WhatsApp wait until 09:00, their time.'),
    ).toBeDefined();
    expect(
      screen.getByText(
        '1 text or WhatsApp message will wait until you top up. Every email still goes.',
      ),
    ).toBeDefined();
  });

  it.each([
    [0, 0, '2 WhatsApp messages will wait until you top up.'],
    [2, 0, '2 WhatsApp messages will wait until you top up. Every email still goes.'],
    [0, 1, '2 texts and WhatsApp messages will wait until you top up.'],
  ])('shows the hold for %i email and %i SMS recipients', async (email, sms, words) => {
    sheet(false, undefined, () =>
      json({
        ...FIGURES,
        toldByEmail: email,
        toldByTexts: sms,
        toldByWhatsApp: 2,
        whatsAppHeld: 2,
      }),
    );

    expect(await screen.findByText(words)).toBeDefined();
    expect(screen.getAllByText(/will wait until you top up/u)).toHaveLength(1);
  });

  it('names WhatsApp alone when there are no texts', async () => {
    sheet(false, undefined, () =>
      json({
        ...FIGURES,
        toldByTexts: 0,
        toldByWhatsApp: 1,
        whatsAppWaiting: 1,
        peopleWaiting: 1,
        credits: { used: 5, after: 95 },
      }),
    );

    expect(await screen.findByText('WhatsApp · 1')).toBeDefined();
    expect(screen.queryByText(/SMS ·/u)).toBeNull();
    expect(screen.getByText(/^WhatsApp messages use 5 credits\./u)).toBeDefined();
    expect(
      screen.getByText('The WhatsApp message to 1 person waits until 09:00, their time.'),
    ).toBeDefined();
  });
});
