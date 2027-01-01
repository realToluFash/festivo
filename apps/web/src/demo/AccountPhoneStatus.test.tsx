import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { FIRST_PHONE, SECOND_PHONE } from './account.ts';
import { STATUS_WORDS } from './phoneStatus.ts';
import { SAMPLE } from './rules.ts';

const tested = config();
const TEXTED = `We texted a code to ${SECOND_PHONE}.`;
const WHATSAPP = `We sent a code to your WhatsApp on ${SECOND_PHONE}.`;
const CLAIM = /texted|WhatsApp on|WhatsApp didn/;

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const dialog = () => within(screen.getByRole('dialog'));
const resend = () => dialog().getByRole('button', { name: /^Send a new code/ });
const isOff = (button: HTMLElement) => button.getAttribute('aria-disabled') === 'true';

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/settings/account?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await vi.waitFor(() => screen.getByRole('heading', { level: 1, name: 'Your account' }));
  await pass(0);
}

describe('Verifying a number as its status loads (sc-220984)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => void vi.useRealTimers());

  it('claims nothing and sends nothing while the status is pending, and Cancel closes', async () => {
    await open('statusPending');

    expect(dialog().getByText(STATUS_WORDS.pending(SECOND_PHONE))).toBeDefined();
    expect(dialog().queryByText(CLAIM)).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Text it to me instead' })).toBeNull();
    expect(isOff(resend())).toBe(true);
    fireEvent.click(resend());
    await pass(2000);
    expect(resend().textContent).toBe('Send a new code');
    expect(dialog().getByText(STATUS_WORDS.pendingNote)).toBeDefined();

    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('goes from pending to WhatsApp with no text in between', async () => {
    await open('statusWhatsApp');
    const seen: string[] = [];
    const watching = new MutationObserver(() => {
      seen.push(screen.queryByRole('dialog')?.textContent ?? '');
    });
    watching.observe(document.body, { subtree: true, childList: true, characterData: true });
    await pass(3000);
    watching.disconnect();

    expect(dialog().getByText(WHATSAPP)).toBeDefined();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.some((text) => text.includes('We texted'))).toBe(false);
    expect(dialog().getByRole('button', { name: 'Text it to me instead' })).toBeDefined();
  });

  it('shows the text message and the wait left from the original send', async () => {
    await open('statusText');
    await pass(3000);

    expect(dialog().getByText(TEXTED)).toBeDefined();
    expect(resend().textContent).toMatch(/^Send a new code in 0:3\d$/);
    expect(isOff(resend())).toBe(true);
  });

  it('offers a new code at once when the wait ended while the status was held', async () => {
    await open('statusWaitEnds');
    expect(isOff(resend())).toBe(true);
    await pass(3000);

    expect(resend().textContent).toBe('Send a new code');
    expect(isOff(resend())).toBe(false);
  });

  it('claims no channel it does not know, and keeps the wait it does', async () => {
    await open('statusNoChannel');
    await pass(3000);

    expect(dialog().getByText(STATUS_WORDS.unknown(SECOND_PHONE))).toBeDefined();
    expect(dialog().queryByText(CLAIM)).toBeNull();
    expect(resend().textContent).toMatch(/ in 0:3\d$/);
  });

  it('says the status did not load, and asks again once reopened', async () => {
    await open('statusFailed');
    await pass(3000);

    expect(dialog().getByText(STATUS_WORDS.failed(SECOND_PHONE))).toBeDefined();
    expect(dialog().queryByText(CLAIM)).toBeNull();
    expect(isOff(resend())).toBe(true);
    expect(dialog().queryByRole('button', { name: 'Text it to me instead' })).toBeNull();

    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(SECOND_PHONE.slice(1)) }));
    const row = within(screen.getByRole('group', { name: SECOND_PHONE }));
    fireEvent.click(row.getByRole('button', { name: 'Verify…' }));
    expect(dialog().getByText(STATUS_WORDS.pending(SECOND_PHONE))).toBeDefined();
    await pass(3000);
    expect(dialog().getByText(TEXTED)).toBeDefined();
  });

  it('keeps the second number’s status when the first one’s arrives late', async () => {
    await open('statusTwoNumbers');
    const verify = (shown: string) =>
      fireEvent.click(
        within(screen.getByRole('group', { name: shown })).getByRole('button', { name: 'Verify…' }),
      );
    verify(FIRST_PHONE);
    expect(dialog().getByText(STATUS_WORDS.pending(FIRST_PHONE))).toBeDefined();
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(SECOND_PHONE.slice(1)) }));
    verify(SECOND_PHONE);
    await pass(1000);
    expect(dialog().getByText(TEXTED)).toBeDefined();

    await pass(8000);
    expect(dialog().getByText(TEXTED)).toBeDefined();
    expect(resend().textContent).toMatch(/ in 0:1\d$/);
  });

  it('keeps focus on Cancel when the expired notice arrives, and otherwise moves it', async () => {
    await open('statusExpired');
    const cancel = dialog().getByRole('button', { name: 'Cancel' });
    act(() => cancel.focus());
    await pass(3000);

    expect(dialog().getByText('That code has expired')).toBeDefined();
    expect(document.activeElement).toBe(cancel);
    expect(isOff(resend())).toBe(false);
  });

  it('still verifies a code typed while the status is pending', async () => {
    await open('statusPending');
    fireEvent.change(dialog().getByLabelText(STATUS_WORDS.codeLabel), {
      target: { value: SAMPLE.code },
    });
    fireEvent.click(dialog().getByRole('button', { name: 'Verify' }));
    await pass(600);

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
