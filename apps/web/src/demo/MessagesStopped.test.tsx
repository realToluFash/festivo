import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const TITLE = 'Messages are stopped';
const BODY =
  'Soirely stopped messages from Ire Events to guests, staff and clients on Tuesday, Nov 3 at 09:20.';
const LEAD =
  'Not sent. Soirely stopped messages from Ire Events, so nothing was queued and no credits were used.';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const check = () => screen.queryByRole('alertdialog', { name: /./ });
const refusal = () => screen.queryAllByRole('alert').find((one) => one.textContent?.includes(LEAD));
const notice = () => screen.queryAllByRole('note').find((one) => one.textContent?.includes(TITLE));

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

  it('counts the texts it cancelled as not reached, in their own group', SLOW, async () => {
    await messages('stoppedCaught');

    expect(await screen.findByText(/Reached 129 of 142/u, {}, WAIT)).toBeDefined();
    expect(screen.getAllByText(/Not sent: messages stopped/u).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(
        /Text waited until 09:00, their time, and was cancelled when messages were stopped\.$/u,
      ),
    ).toHaveLength(2);
  });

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
});
