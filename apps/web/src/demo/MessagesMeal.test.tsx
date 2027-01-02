import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { checkOf, resetInbox } from './messages.ts';
import { MEAL_WORDS } from './messagesMeal.ts';
import { GROUPS, SENT_TO_MESSAGES } from './messagesTo.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const SAVED = 'Family, meal still to choose';
const { option: OPTION, refusal: REFUSAL } = MEAL_WORDS.en;

async function messages(search: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?${search}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const popover = () => screen.getByRole('dialog', { name: 'To' });
const count = () => popover().querySelector('.mg-pop-count')?.textContent ?? '';
const removeMeal = (word = OPTION) =>
  within(popover()).getByRole('button', { name: `Remove condition: ${word}` });

describe('the meal condition on To, at a desk (sc-216614)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  it('adds one chip from an option that is its label alone, and counts', SLOW, async () => {
    await messages('state=mealOption');
    const option = within(popover()).getByRole('button', { name: OPTION });

    expect(option.textContent).toBe(OPTION);
    expect(option.hasAttribute('aria-describedby')).toBe(false);
    fireEvent.click(option);

    expect(removeMeal()).toBeTruthy();
    await waitFor(() => expect(count()).toContain('7 guests'), WAIT);
    expect(within(popover()).getByRole('button', { name: 'See who' })).toBeTruthy();
  });

  it('counts only those guests on each channel, before the check and in it', SLOW, async () => {
    await messages('state=mealSeeWho');
    const on = { email: true, sms: true, whatsApp: true };
    const check = checkOf(SENT_TO_MESSAGES.mealReminder.to, on, GROUPS);

    expect(check).toMatchObject({
      count: 7,
      sms: 'SMS reaches 2 of 7 · 5 have no mobile number',
      pills: [
        { channel: 'email', count: 7 },
        { channel: 'sms', count: 2 },
        { channel: 'whatsApp', count: 0 },
      ],
    });
    expect(document.querySelector('.mg-to-head')?.textContent).toContain(check.sms);
  });

  it('refuses Send before the check when nobody matches', SLOW, async () => {
    await messages('state=mealNobody');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByRole('alert').textContent).toContain('Nobody matches');
    expect(screen.queryByRole('button', { name: /^Send to/u })).toBeNull();
  });

  it('combines with a group from a saved audience', SLOW, async () => {
    await messages('state=mealGroup');

    expect(within(popover()).getByRole('radio', { name: SAVED, checked: true })).toBeTruthy();
    expect(count()).toContain('2 guests');
  });

  it('says Nobody matches, with no See who and Save kept', SLOW, async () => {
    await messages('state=mealNobody');

    expect(count()).toContain('Nobody matches');
    expect(within(popover()).queryByRole('button', { name: 'See who' })).toBeNull();
    expect(within(popover()).getByRole('button', { name: 'Save this audience' })).toBeTruthy();
  });

  it('offers neither the option nor its saved audience with Messaging alone', SLOW, async () => {
    await messages('state=mealNoAccess');

    expect(within(popover()).getByRole('button', { name: 'Not sure yet' })).toBeTruthy();
    expect(within(popover()).queryByRole('button', { name: OPTION })).toBeNull();
    expect(within(popover()).queryByText(SAVED)).toBeNull();
  });

  it('refuses in place of the count once access is lost, until the chip goes', SLOW, async () => {
    await messages('state=mealLost');

    expect(count()).toContain(REFUSAL);
    expect(count()).not.toMatch(/\d/u);
    fireEvent.click(within(popover()).getByRole('button', { name: 'Save this audience' }));
    expect(within(popover()).queryByRole('textbox', { name: 'Name this audience' })).toBeNull();
    expect(count()).toContain(REFUSAL);

    fireEvent.click(removeMeal());
    await waitFor(() => expect(count()).toMatch(/\d+ guests/u), WAIT);
    expect(count()).not.toContain(REFUSAL);
  });

  it('refuses Send beside Send, with no count, no reach and no Preview', SLOW, async () => {
    await messages('state=mealLostSend');

    expect(screen.getByText(REFUSAL)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Guests who…/u }).textContent).not.toMatch(/\d/u);
    expect(screen.queryByText(/reaches/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(screen.queryByText(/nobody to preview it as/u)).toBeNull();
  });

  it('refuses a press of Send once access is lost, before the check', SLOW, async () => {
    await messages('state=mealLost');
    expect(document.querySelector('[data-focus="refused"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const refusal = document.querySelector('[data-focus="refused"]');

    expect(refusal?.textContent).toBe(REFUSAL);
    expect(document.querySelector('.mg-check')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Send to/u })).toBeNull();
  });

  it('is offered in New message alone, not on an invitation', SLOW, async () => {
    await messages('state=inviteTo');
    fireEvent.click(within(popover()).getByRole('radio', { name: 'Guests who…' }));
    fireEvent.click(within(popover()).getByRole('button', { name: 'Add a condition' }));

    expect(within(popover()).getByRole('button', { name: 'Not sure yet' })).toBeTruthy();
    expect(within(popover()).queryByRole('button', { name: OPTION })).toBeNull();
  });

  it('sent nothing when nobody matched at its time', SLOW, async () => {
    await messages('state=mealNobodyDue');

    expect(screen.getAllByText(/Nobody matched when it was due/u).length).toBeGreaterThan(0);
    expect(screen.queryByText('Who it reached')).toBeNull();
  });

  it.each(['es', 'fr', 'pt'] as const)('says all three in %s', SLOW, async (locale) => {
    const words = MEAL_WORDS[locale];

    await messages(`state=mealLost&locale=${locale}`);
    expect(removeMeal(words.option)).toBeTruthy();
    expect(screen.getByText(words.refusal).getAttribute('lang')).toBe(locale);

    fireEvent.click(document.querySelector('[data-focus="send"]') as HTMLElement);
    const beside = document.querySelector(`[data-focus="refused"] [lang="${locale}"]`);

    expect(beside?.textContent).toBe(words.refusal);
  });
});
