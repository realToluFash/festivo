import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { WEDDING, guestsAt } from './guests.ts';
import { type Inbox, changed, keepInbox, keptInbox, resetInbox, seedOf } from './messages.ts';
import type { Halt } from './sendingStopped.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const TITLE = 'Messages are stopped';
const BODY =
  'Soirely stopped messages from Ire Events to guests, staff and clients on Tuesday, Nov 3 at 09:20.';
const LEAD =
  'Not sent. Soirely stopped messages from Ire Events, so nothing was queued and no credits were used.';

async function messages(state: string | null): Promise<void> {
  const at = state == null ? AT : `${AT}?state=${state}`;
  const router = createMemoryRouter(routes, { initialEntries: [at] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const KNOWN: Halt = { stopped: true, known: true };
const RACE: Halt = { stopped: true, known: false };

/** Opens Messages on an inbox no state seeds: one of Who it reached's own, with the stop on it. */
async function stoppedOn(inbox: Inbox, halt: Halt): Promise<void> {
  keepInbox({ ...inbox, halt });
  await messages(null);
}

const queued = () => screen.queryByText(/^Message queued/u);

const check = () => screen.queryByRole('alertdialog', { name: /./ });
const refusal = () => screen.queryAllByRole('alert').find((one) => one.textContent?.includes(LEAD));
const notice = () => screen.queryAllByRole('note').find((one) => one.textContent?.includes(TITLE));

function row(name: RegExp): HTMLElement {
  return within(screen.getByRole('region', { name: 'Messages' })).getByRole('link', { name });
}

async function focusedOn(words: string): Promise<void> {
  await vi.waitFor(() => expect(document.activeElement?.textContent).toContain(words));
}

describe('Messages while Soirely has stopped the organisation’s messages (sc-156159)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });
  afterEach(() => __setConfig(tested));

  it('shows the notice over the composer, with Send still pressable', SLOW, async () => {
    await messages('messagesStopped');

    expect(notice()?.textContent).toContain(BODY);
    expect(screen.getByRole('button', { name: 'Send' }).getAttribute('aria-disabled')).toBeNull();
    expect(refusal()).toBeUndefined();
  });

  it('refuses Send with no check, keeps the draft and takes focus', SLOW, async () => {
    await messages('messagesStopped');
    const before = screen.getByRole('textbox', { name: 'Message' }).textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(check()).toBeNull();
    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(before);
    await focusedOn(LEAD);
  });

  it('opens the check when the page did not know, then refuses its Send', SLOW, async () => {
    await messages('stoppedAtSend');
    expect(notice()).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const go = await screen.findByRole('button', { name: /^Send to / }, WAIT);

    fireEvent.click(go);

    expect(check()).toBeNull();
    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect(notice()).toBeDefined();
    await focusedOn(LEAD);
  });

  it('refuses Send on an invitation, and the guests stay not yet invited', SLOW, async () => {
    await messages('inviteStopped');
    expect(notice()).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(check()).toBeNull();
    expect(refusal()?.textContent).toBe(`${LEAD} Your guests stay not yet invited.`);
  });

  it(
    'counts the messages it cancelled as not reached, in their own group, each read the same on its channel whatever it waited for',
    SLOW,
    async () => {
      await messages('stoppedCaught');

      expect(await screen.findByText(/Reached 129 of 142/u, {}, WAIT)).toBeDefined();
      expect(screen.getByText('SMS · Not sent: messages stopped')).toBeDefined();
      expect(screen.getByText('WhatsApp · Not sent: messages stopped')).toBeDefined();
      expect(screen.queryByText(/waited until/u)).toBeNull();
    },
  );

  it('says why a scheduled message it caught whole will not go', SLOW, async () => {
    await messages('stoppedWhole');

    expect(
      await screen.findByText(
        'Cancelled by Soirely at 09:20 on Tue, Nov 3, when messages from Ire Events were stopped. It will not go later.',
        { exact: false },
        WAIT,
      ),
    ).toBeDefined();
    expect(
      screen.getByText('The credits set aside for it are back in your balance.'),
    ).toBeDefined();
    expect(screen.getAllByText('Not sent · Messages stopped').length).toBeGreaterThan(0);
  });
  it('refuses an answer to a guest: nothing is told and no credits go', SLOW, async () => {
    await messages('messagesStopped');
    fireEvent.click(row(/^Lucía Ortega/));
    await screen.findByRole('heading', { level: 2, name: 'Lucía Ortega' }, WAIT);
    expect(notice()).toBeDefined();

    const answer = screen.getByRole('textbox', { name: 'Your answer' });

    fireEvent.change(answer, { target: { value: 'Yes, there is parking.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect((answer as HTMLTextAreaElement).value).toBe('Yes, there is parking.');
    expect(screen.queryByText(/Told by WhatsApp/u)).toBeNull();
    await focusedOn(LEAD);

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      screen.getAllByRole('alert').filter((one) => one.textContent?.includes(LEAD)),
    ).toHaveLength(1);
  });

  it('refuses an answer the page sent before it knew, and knows from then on', SLOW, async () => {
    await messages('stoppedAtSend');
    fireEvent.click(row(/^Lucía Ortega/));
    await screen.findByRole('heading', { level: 2, name: 'Lucía Ortega' }, WAIT);
    expect(notice()).toBeUndefined();

    fireEvent.change(screen.getByRole('textbox', { name: 'Your answer' }), {
      target: { value: 'Yes, there is parking.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(refusal()).toBeDefined();
    expect(notice()).toBeDefined();
    expect(screen.queryByText(/Told by WhatsApp/u)).toBeNull();
  });

  it('has already cancelled the scheduled message when the page knows', SLOW, async () => {
    for (const state of ['messagesStopped', 'inviteStopped']) {
      resetInbox();
      await messages(state);

      expect(row(/^On the day: where to find us/).textContent, state).toContain(
        'Not sent · Messages stopped',
      );
      cleanup();
    }
  });

  it(
    'refuses a scheduled message’s Send now when the stop ran after the page loaded',
    SLOW,
    async () => {
      await messages('stoppedAtSend');
      fireEvent.click(row(/^On the day: where to find us/));
      fireEvent.click(await screen.findByRole('button', { name: 'Send now' }, WAIT));
      fireEvent.click(screen.getByRole('button', { name: /^Send to / }));

      expect(screen.queryByText(/^Sending in /u)).toBeNull();
      expect(refusal()).toBeDefined();
      expect(notice()).toBeDefined();
      expect(
        screen.getByText(/^Cancelled by Soirely at 09:20 on Tue, Nov 3/u, { exact: false }),
      ).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
    },
  );

  it('shows the waiting scheduled message caught once a refusal tells the page', SLOW, async () => {
    await messages('stoppedAtSend');
    expect(row(/^On the day: where to find us/).textContent).toContain('Scheduled');

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Send to / }, WAIT));
    expect(refusal()).toBeDefined();

    expect(row(/^On the day: where to find us/).textContent).toContain(
      'Not sent · Messages stopped',
    );
    fireEvent.click(row(/^On the day: where to find us/));
    expect(
      await screen.findByText(
        /^Cancelled by Soirely at 09:20 on Tue, Nov 3/u,
        { exact: false },
        WAIT,
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
  });

  it('refuses the check’s Later… too: nothing is scheduled', SLOW, async () => {
    await messages('stoppedAtSend');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Later…' }, WAIT));
    const when = await screen.findByRole('dialog', { name: 'When it goes' }, WAIT);

    fireEvent.click(within(when).getByRole('button', { name: 'Schedule' }));

    expect(screen.queryByText(/^Goes Thu, Nov 5/u)).toBeNull();
    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect(notice()).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeDefined();
  });

  it('keeps the stop when another conversation opens and New is pressed again', SLOW, async () => {
    await messages('stoppedAtSend');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Send to / }, WAIT));
    expect(notice()).toBeDefined();

    fireEvent.click(row(/^Lucía Ortega/));
    await screen.findByRole('heading', { level: 2, name: 'Lucía Ortega' }, WAIT);
    expect(notice()).toBeDefined();
    expect(refusal()).toBeUndefined();
    fireEvent.change(screen.getByRole('textbox', { name: 'Your answer' }), {
      target: { value: 'Yes, there is parking.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(refusal()).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    await screen.findByRole('textbox', { name: 'Message' }, WAIT);
    expect(notice()).toBeDefined();
    expect(refusal()).toBeUndefined();
  });

  it(
    'knows the stop on Who it reached and on the caught message, so New shows the notice',
    SLOW,
    async () => {
      for (const state of ['stoppedCaught', 'stoppedWhole']) {
        resetInbox();
        await messages(state);
        fireEvent.click(screen.getByRole('button', { name: 'New' }));
        await screen.findByRole('textbox', { name: 'Message' }, WAIT);

        expect(notice(), state).toBeDefined();
        cleanup();
      }
    },
  );

  it('refuses Resend on Who it reached at once: no check opens', SLOW, async () => {
    await messages('stoppedCaught');
    fireEvent.click(await screen.findByRole('button', { name: /^Resend to / }, WAIT));

    expect(check()).toBeNull();
    expect(refusal()?.textContent).toBe(LEAD);
    expect(notice()).toBeDefined();
    expect(queued()).toBeNull();
    await focusedOn(LEAD);
  });

  it('refuses the resend check’s Send in the race, back on Who it reached', SLOW, async () => {
    await stoppedOn(seedOf('resend'), RACE);
    fireEvent.click(await screen.findByRole('button', { name: /^Send to / }, WAIT));

    expect(queued()).toBeNull();
    expect(check()).toBeNull();
    expect(refusal()?.textContent).toBe(LEAD);
    expect(notice()).toBeDefined();
    expect(screen.getByRole('button', { name: /^Resend to / })).toBeDefined();
  });

  it.each([
    ['checkWaitsWa', 'Send without WhatsApp'],
    ['inviteCheckWhatsAppWaits', /^Send without|^Send by email only/u],
  ] as const)(
    'refuses the way past too few credits in the race, from %s',
    SLOW,
    async (state, name) => {
      await stoppedOn(seedOf(state), RACE);
      const card = await screen.findByRole('alertdialog', {}, WAIT);

      fireEvent.click(within(card).getByRole('button', { name }));

      expect(screen.queryByText(/^Sending in /u)).toBeNull();
      expect(check()).toBeNull();
      expect(refusal()?.textContent).toContain(LEAD);
      expect(notice()).toBeDefined();
      await focusedOn(LEAD);
    },
  );

  it('refuses Send again to one person: not sent, the refusal on their row', SLOW, async () => {
    const fixed = changed(seedOf('reached'), {
      kind: 'fixed',
      id: 'tomas',
      thread: 'parking',
      fix: 'fixEmail',
      address: 'tomas.ferreira@example.com',
    });

    await stoppedOn(fixed, KNOWN);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Send to Tomás Ferreira again' }, WAIT),
    );

    expect(screen.queryByText(/^Sent to Tomás Ferreira/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Send to Tomás Ferreira again' })).toBeDefined();
    expect(refusal()?.closest('li')?.textContent).toContain('Tomás Ferreira');
  });

  it('refuses Send by SMS to one person: nothing texted, the card still open', SLOW, async () => {
    await stoppedOn(seedOf('reasons'), KNOWN);
    const [first] = await screen.findAllByRole('button', { name: 'Try SMS instead' }, WAIT);

    fireEvent.click(first as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Send by SMS' }, WAIT));

    expect(screen.queryByText(/^Sent to /u)).toBeNull();
    expect(refusal()?.textContent).toBe(LEAD);
    expect(screen.getByRole('button', { name: 'Send by SMS' })).toBeDefined();
  });

  it('still marks an answer done and back to waiting, since neither sends', SLOW, async () => {
    await messages('messagesStopped');
    fireEvent.click(row(/^Lucía Ortega/));
    await screen.findByRole('heading', { level: 2, name: 'Lucía Ortega' }, WAIT);
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as waiting' }, WAIT));

    expect(await screen.findByRole('button', { name: 'Mark as done' }, WAIT)).toBeDefined();
    expect(refusal()).toBeUndefined();
  });

  it('refuses Tell guests about a change: nothing goes and the dialog stays', SLOW, async () => {
    await stoppedOn(seedOf('untoldMerged'), KNOWN);
    fireEvent.click(await screen.findByRole('button', { name: 'Tell them' }, WAIT));
    const dialog = await screen.findByRole('dialog', {}, WAIT);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));

    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect(screen.getByRole('dialog')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Tell them' })).toBeDefined();
  });

  it('opens Tell guests again after Not now without the last refusal', SLOW, async () => {
    await stoppedOn(seedOf('untoldMerged'), KNOWN);
    fireEvent.click(await screen.findByRole('button', { name: 'Tell them' }, WAIT));
    fireEvent.click(
      within(await screen.findByRole('dialog', {}, WAIT)).getByRole('button', { name: 'Send' }),
    );
    expect(refusal()).toBeDefined();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Not now' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Tell them' }, WAIT));
    await screen.findByRole('dialog', {}, WAIT);

    expect(notice()).toBeDefined();
    expect(refusal()).toBeUndefined();
  });

  it(
    "opens the event page's Tell guests again after Not now without the last refusal",
    SLOW,
    async () => {
      keepInbox({ ...seedOf(null), halt: KNOWN });
      const router = createMemoryRouter(routes, { initialEntries: ['/demo/events/evt-wed-4'] });

      render(<RouterProvider router={router} />);
      const manage = await screen.findByRole('region', { name: 'Manage' }, WAIT);

      fireEvent.click(within(manage).getByRole('button', { name: /^Pause/u }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog', {}, WAIT)).getByRole('button', {
          name: /^Pause/u,
        }),
      );
      const dialog = await screen.findByRole('dialog', { name: /^Tell/u }, WAIT);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
      expect(refusal()).toBeDefined();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Not now' }));
      await waitFor(() => expect(keptInbox().refused).toBeUndefined());

      fireEvent.click(await screen.findByRole('button', { name: 'Tell them' }, WAIT));
      await screen.findByRole('dialog', { name: /^Tell/u }, WAIT);

      expect(notice()).toBeDefined();
      expect(refusal()).toBeUndefined();
    },
  );

  it('refuses Tell guests opened from the event page after Pause', SLOW, async () => {
    keepInbox({ ...seedOf(null), halt: KNOWN });
    const sent = keptInboxOuts();
    const router = createMemoryRouter(routes, { initialEntries: ['/demo/events/evt-wed-4'] });

    render(<RouterProvider router={router} />);
    const manage = await screen.findByRole('region', { name: 'Manage' }, WAIT);

    fireEvent.click(within(manage).getByRole('button', { name: /^Pause/u }));
    const ask = await screen.findByRole('alertdialog', {}, WAIT);

    fireEvent.click(within(ask).getByRole('button', { name: /^Pause/u }));
    const dialog = await screen.findByRole('dialog', { name: /^Tell/u }, WAIT);

    expect(notice()).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));

    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect(screen.getByRole('dialog', { name: /^Tell/u })).toBeDefined();
    expect(screen.queryByText(/^Sending to/u)).toBeNull();
    expect(keptInboxOuts()).toBe(sent);
  });

  it('refuses Tell guests opened over Guests after Replace link', SLOW, async () => {
    keepInbox({ ...seedOf(null), halt: KNOWN });
    const sent = keptInboxOuts();
    const router = createMemoryRouter(routes, {
      initialEntries: [guestsAt(WEDDING, { state: 'replaced', tell: 'link' })],
    });

    render(<RouterProvider router={router} />);
    const dialog = await screen.findByRole('dialog', { name: 'Tell Kwame Mensah?' }, WAIT);

    expect(notice()).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));

    expect(refusal()?.textContent).toBe(`${LEAD} Your message is still here.`);
    expect(screen.getByRole('dialog', { name: 'Tell Kwame Mensah?' })).toBeDefined();
    expect(keptInboxOuts()).toBe(sent);
  });
});

function keptInboxOuts(): number {
  return keptInbox().outs.length;
}
