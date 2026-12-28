import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { NIGERIA_PHONE, NO_TEXT, US_NUMBER } from './numberNoText.ts';
import { SAMPLE, TRIES } from './rules.ts';

const tested = config();
const SIGN_UP = NO_TEXT.signUp('the United States');
const SETTINGS = NO_TEXT.settings('the United States', true);

async function open(path: string, heading: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: heading });
  await pass(600);

  return router;
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp, within_ = document.body) =>
  fireEvent.click(within(within_).getByRole('button', { name }));
const offered = (name: string | RegExp) => screen.queryByRole('button', { name });
const dialog = () => screen.getByRole('dialog');
const numbers = () =>
  screen
    .getByRole('heading', { level: 2, name: 'Phone numbers' })
    .closest('section') as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  __setConfig({ ...tested, environment: 'development' });
});
afterEach(() => vi.useRealTimers());

describe('A few details with a number we can’t text (sc-201615)', () => {
  it('refuses under the number, keeps every entry and opens no code screen', async () => {
    await open('/demo/create-account?page=details', 'A few details');
    type('Organisation name', 'Lumen Studio');
    type('Code', 'US');
    type('Mobile number', US_NUMBER);
    press('Save and continue');
    await pass(1000);

    expect(screen.getByText(SIGN_UP)).toBeDefined();
    expect(screen.queryByText(/we text it a code to check it/)).toBeNull();
    expect(screen.getByLabelText('Organisation name')).toHaveProperty('value', 'Lumen Studio');
    expect(screen.getByLabelText('Mobile number')).toHaveProperty('value', US_NUMBER);
    expect(document.activeElement).toBe(screen.getByLabelText('Mobile number'));
  });

  it('carries on without the number, or to a code once it is one we can text', async () => {
    const router = await open(
      '/demo/create-account?page=details&state=detailsNoText',
      'A few details',
    );
    type('Mobile number', '416 555 0134');
    expect(screen.queryByText(SIGN_UP)).toBeNull();
    expect(screen.getByText(/we text it a code to check it/)).toBeDefined();
    type('Code', 'CA');
    press('Save and continue');
    await pass(1000);
    expect(screen.getByText('We texted a code to +1 416 555 0134.')).toBeDefined();
    expect(offered('Text it to me instead')).toBeNull();

    await act(() => router.navigate('/demo/create-account?page=details&state=detailsNoText'));
    press('Carry on without it');
    await pass(1000);
    expect(router.state.location.pathname).toBe('/demo/today');
  });

  it('holds Carry on without it for a detail left blank', async () => {
    await open('/demo/create-account?page=details&state=detailsNoText', 'A few details');
    type('Organisation name', '');
    press('Carry on without it');

    expect(document.activeElement).toBe(screen.getByLabelText('Organisation name'));
    expect(screen.getByLabelText('Mobile number')).toHaveProperty('value', US_NUMBER);
  });
});

describe('Check your messages while texts are closed (sc-201615)', () => {
  const code = (state: string) =>
    open(`/demo/create-account?page=phone&state=${state}`, 'Check your messages');

  it('offers no text where the route is closed from the start', async () => {
    await code('codeWhatsAppOnly');

    expect(screen.getByText(`We sent a code to your WhatsApp on ${NIGERIA_PHONE}.`)).toBeDefined();
    expect(offered('Text it to me instead')).toBeNull();
  });

  it.each(['codeWhatsAppOnly', 'codeCanada'])('leaves the field unfocused on %s', async (state) => {
    await code(state);

    expect(document.activeElement).not.toBe(screen.getByLabelText(/^Code from/));
  });

  it.each(['codeWhatsAppFailed', 'codeTextRefused', 'codeResendRefused'])(
    'holds focus in the field on %s, met midway',
    async (state) => {
      await code(state);

      expect(document.activeElement).toBe(screen.getByLabelText(/^Code from/));
    },
  );

  it('says in place that WhatsApp failed, with focus, the code and the countdown kept', async () => {
    await code('codeWhatsAppFails');
    const field = screen.getByLabelText('Code from WhatsApp');
    field.focus();
    type('Code from WhatsApp', '482');
    await pass(3000);

    expect(screen.getByText(NO_TEXT.failed(NIGERIA_PHONE)).closest('[role=status]')).not.toBeNull();
    expect(document.activeElement).toBe(field);
    expect(field).toHaveProperty('value', '482');
    expect(screen.getByText(/Send a new code in 0:/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Carry on without it' })).toBeDefined();
  });

  it('sends the new code by WhatsApp after the wait, which can fail again', async () => {
    await code('codeWhatsAppFails');
    for (let second = 0; second < 62; second += 1) await pass(1000);
    press('Send a new code');
    await pass(950);
    expect(screen.getByText(`We sent a code to your WhatsApp on ${NIGERIA_PHONE}.`)).toBeDefined();
    expect(offered('Text it to me instead')).toBeNull();

    await pass(3000);
    expect(screen.getByText(NO_TEXT.failed(NIGERIA_PHONE))).toBeDefined();
  });

  it('opens the failed number to be edited, and refuses one we can’t text there too', async () => {
    await code('codeWhatsAppFailed');
    fireEvent.click(screen.getByRole('link', { name: 'Use a different number' }));
    await screen.findByRole('heading', { name: 'Change your mobile number' });
    expect(screen.getByLabelText('Mobile number')).toHaveProperty('value', '0803 555 0142');
    expect(screen.getByLabelText('Code')).toHaveProperty('value', 'NG');

    type('Code', 'US');
    type('Mobile number', US_NUMBER);
    press('Text a code to this number');
    await pass(1000);
    expect(screen.getByText(SIGN_UP)).toBeDefined();
  });

  it('takes Text it to me instead away once refused, and the code still verifies', async () => {
    await code('codeTextCloses');
    press('Text it to me instead');
    await pass(1000);

    expect(screen.getByText(NO_TEXT.text)).toBeDefined();
    expect(offered('Text it to me instead')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Code from WhatsApp'));
    expect(screen.getByText(/Send a new code in 0:/)).toBeDefined();

    type('Code from WhatsApp', SAMPLE.code);
    press('Verify number');
    await pass(1000);
    expect(screen.getByRole('heading', { name: 'Number verified' })).toBeDefined();
  });

  it('starts no countdown for a new code it could not text, and keeps the last one', async () => {
    await code('codeResendRefused');
    type('Code from the text', '482');
    press('Send a new code');
    await pass(1000);

    expect(screen.getByText(NO_TEXT.resend)).toBeDefined();
    expect(offered('Send a new code')).not.toBeNull();
    expect(screen.getByLabelText('Code from the text')).toHaveProperty('value', '482');
  });

  it('starts none once the tries run out either, and says only that we can’t text', async () => {
    await code('codeResendRefused');
    for (let wrong = 0; wrong < TRIES; wrong += 1) {
      type('Code from the text', '111111');
      press('Verify number');
      await pass(1000);
    }

    expect(screen.getByText('Too many wrong tries')).toBeDefined();
    expect(screen.queryByText(/Send a new code in/)).toBeNull();
    expect(screen.getByText(NO_TEXT.spent)).toBeDefined();
    expect(screen.queryByText(NO_TEXT.resend)).toBeNull();

    press('Send a new code');
    await pass(1000);
    expect(offered('Send a new code')).not.toBeNull();
    expect(screen.queryByText(/Send a new code in/)).toBeNull();
  });
});

describe('Phone numbers in Settings with texts closed (sc-201615)', () => {
  const settings = (state: string) => open(`/demo/settings/account?state=${state}`, 'Your account');

  it('refuses a first number without a word about saved ones', async () => {
    await settings('addPhoneNoText');

    expect(within(dialog()).getByText(NO_TEXT.settings('the United States', false))).toBeDefined();
    expect(within(dialog()).queryByText(/We text a code to prove/)).toBeNull();
    expect(within(numbers()).queryByText(/\+1/)).toBeNull();
  });

  it('leaves the saved number as it was once the draft is let go', async () => {
    await settings('replacePhoneNoText');
    expect(within(dialog()).getByText(SETTINGS)).toBeDefined();
    press('Cancel', dialog());
    press('Discard');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(numbers()).getAllByText(/^\+/)).toHaveLength(1);
    expect(within(numbers()).getByText('Primary · on your profile')).toBeDefined();
  });

  it('keeps the added number Unverified after Cancel, with Remove', async () => {
    await settings('codeWhatsAppFailed');
    press('Cancel', dialog());

    const row = within(numbers()).getByRole('button', { name: /803 555 0142/ });
    expect(within(row).getByText('Unverified')).toBeDefined();
    fireEvent.click(row);
    expect(within(numbers()).getByRole('button', { name: 'Remove' })).toBeDefined();
  });

  it('replaces the failed number in its own place, and only once the new one is taken', async () => {
    await settings('codeWhatsAppFailed');
    press('Use a different number', dialog());
    await pass(100);
    const field = within(dialog()).getByLabelText('Mobile number to add');
    expect(field).toHaveProperty('value', '0803 555 0142');

    fireEvent.change(within(dialog()).getByRole('combobox'), { target: { value: 'US' } });
    fireEvent.change(field, { target: { value: US_NUMBER } });
    press('Add', dialog());
    await pass(700);
    expect(within(dialog()).getByText(SETTINGS)).toBeDefined();
    expect(within(numbers()).getByText(NIGERIA_PHONE)).toBeDefined();

    fireEvent.change(within(dialog()).getByRole('combobox'), { target: { value: 'CA' } });
    fireEvent.change(field, { target: { value: '416 555 0134' } });
    press('Add', dialog());
    await pass(700);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(numbers()).queryByText(NIGERIA_PHONE)).toBeNull();
    expect(
      within(numbers())
        .getAllByText(/^\+/)
        .map((shown) => shown.textContent),
    ).toEqual(['+44 7700 900142', '+1 416 555 0134']);
    expect(within(numbers()).getByText('Primary · on your profile')).toBeDefined();
  });

  it('says why no text went, and keeps the field in reach', async () => {
    await settings('codeTextCloses');
    press('Text it to me instead', dialog());
    await pass(700);

    expect(within(dialog()).getByText(NO_TEXT.text)).toBeDefined();
    expect(offered('Text it to me instead')).toBeNull();
    expect(document.activeElement).toBe(within(dialog()).getByLabelText('Code from WhatsApp'));
  });

  it('keeps Send a new code on after a refused one, with no countdown', async () => {
    await settings('codeResendRefused');
    press('Send a new code', dialog());
    await pass(700);

    expect(within(dialog()).getByText(NO_TEXT.resend)).toBeDefined();
    expect(offered('Send a new code')?.getAttribute('data-off')).toBeNull();
    expect(within(dialog()).getByText('We texted a code to +1 202 555 0148.')).toBeDefined();
  });

  it('promises no last code when the one it refuses to replace has expired', async () => {
    await settings('codeSpentRefused');
    expect(within(dialog()).queryByText(NO_TEXT.spent)).toBeNull();
    press('Send a new code', dialog());
    await pass(700);

    expect(within(dialog()).getByText(NO_TEXT.spent)).toBeDefined();
    expect(within(dialog()).queryByText(NO_TEXT.resend)).toBeNull();
    expect(offered('Send a new code')?.getAttribute('data-off')).toBeNull();
  });
});
