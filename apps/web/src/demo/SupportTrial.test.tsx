import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function open(state: string, path = '/demo/support/billing') {
  const router = createMemoryRouter(routes, { initialEntries: [`${path}?state=${state}`] });
  render(<RouterProvider router={router} />);
}

async function billing(state: string) {
  await open(state);
  await screen.findByRole('heading', { level: 1, name: 'Billing' }, FIRST_LOAD);
}

function subscription() {
  return within(screen.getByRole('region', { name: 'Subscription' }));
}

describe('An Enterprise trial on Billing in the support console (sc-147457)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('starts a trial on a Free organisation with a reason and no card', async () => {
    await billing('trialStart');

    const dialog = within(screen.getByRole('dialog', { name: 'Start Enterprise trial' }));
    expect(dialog.getByText('Manual, no card')).toBeDefined();
    expect(dialog.getByText('10 Jan 2027, 10:42 UTC · 30 days from now')).toBeDefined();
    fireEvent.click(dialog.getByRole('button', { name: 'Start trial' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(
      'Casa Lumen is on an Enterprise trial until 10 Jan 2027.',
    );
    expect(subscription().getByText('Enterprise trial, ends 10 Jan 2027, 10:42 UTC')).toBeDefined();
    expect(subscription().getByRole('button', { name: 'Extend trial…' })).toBeDefined();
    expect(screen.getByText(/Started an Enterprise trial · Soirely support/u)).toBeDefined();
  });

  it('refuses to start with no reason, and sends nothing', async () => {
    await billing('trialStart');

    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Reason'), { target: { value: '' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Start trial' }));

    expect(dialog.getByText('Enter a reason.')).toBeDefined();
    expect(dialog.getByLabelText('Reason').getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('has no Start once the organisation has had its trial, or pays', async () => {
    await billing('trialHad');
    expect(subscription().getByText('This organisation has had its trial.')).toBeDefined();
    expect(subscription().queryByRole('button', { name: /trial/u })).toBeNull();
  });

  it('says only Free can start a trial on a paid plan', async () => {
    await billing('trialPaid');
    expect(
      subscription().getByText('Only an organisation on Free can start a trial.'),
    ).toBeDefined();
    expect(subscription().queryByRole('button', { name: /trial/u })).toBeNull();
  });

  it('extends once by the days given, showing the new end before it sends', async () => {
    await billing('trialExtend');

    const dialog = within(screen.getByRole('dialog', { name: 'Extend trial' }));
    expect(dialog.getByText('New end: 14 Jan 2027, 09:30 UTC')).toBeDefined();
    fireEvent.change(dialog.getByLabelText('Days to add'), { target: { value: '30' } });
    expect(dialog.getByText('New end: 30 Jan 2027, 09:30 UTC')).toBeDefined();
    fireEvent.click(dialog.getByRole('button', { name: 'Extend' }));

    expect(screen.getByRole('status').textContent).toContain('The trial now ends on 30 Jan 2027.');
    expect(subscription().getByText(/This trial has been extended once already\./u)).toBeDefined();
    expect(subscription().queryByRole('button', { name: 'Extend trial…' })).toBeNull();
  });

  it('shows the extended-once trial with no Extend', async () => {
    await billing('trialExtendedOnce');

    expect(
      subscription().getByText('Extended by 14 days. This trial has been extended once already.'),
    ).toBeDefined();
    expect(subscription().queryByRole('button', { name: /trial/u })).toBeNull();
  });

  it('moves the period and adds the History row the extension made', async () => {
    await billing('trialExtendedOnce');

    const period = subscription().getByText('Current period').nextElementSibling;
    expect(period?.textContent).toContain('14 Jan 2027');
    expect(period?.textContent).not.toContain('31 Dec 2026');
    expect(
      subscription().getByText(
        'By Ana Lima · Reason: Their board meets on 12 Jan to sign, ticket 4302',
      ),
    ).toBeDefined();
  });

  it('refuses days outside 1 to 30 and a missing reason under each field', async () => {
    await billing('trialInvalid');

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Enter a whole number of days from 1 to 30.')).toBeDefined();
    expect(dialog.getByText('Enter a reason.')).toBeDefined();
    fireEvent.change(dialog.getByLabelText('Days to add'), { target: { value: '7' } });
    expect(dialog.queryByText('Enter a whole number of days from 1 to 30.')).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Extend' }));
    expect(screen.getByRole('dialog')).toBeDefined();
  });

  it('shows the web’s not-found page to staff without the billing permission', async () => {
    await open('trialNoBilling');

    expect(await screen.findByRole('heading', { level: 1 }, FIRST_LOAD)).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Subscription' })).toBeNull();
  });
});

describe('The trial on the customer’s Plan and billing (sc-147457)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('says the plan is an Enterprise trial and the day it ends', { timeout: 30000 }, async () => {
    await open('trial', '/demo/settings/plan-and-billing');

    expect(
      await screen.findByText(
        /^Your Enterprise trial ends on (10 Jan|Jan 10,) 2027$/u,
        {},
        FIRST_LOAD,
      ),
    ).toBeDefined();
    expect(screen.getByText('Trial')).toBeDefined();
    expect(screen.getByText('The trial does not need a payment method.')).toBeDefined();
  });

  it('writes the date in the locale’s style', { timeout: 30000 }, async () => {
    await open('trial&lang=fr', '/demo/settings/plan-and-billing');

    expect(
      await screen.findByText(
        /^Votre essai Enterprise se termine le 10 janv\. 2027$/u,
        {},
        FIRST_LOAD,
      ),
    ).toBeDefined();
  });

  it(
    'gives an Owner Talk to us and no plan change, and answers it',
    { timeout: 30000 },
    async () => {
      await open('trial', '/demo/settings/plan-and-billing');

      expect(
        await screen.findByText('To keep Enterprise after the trial, talk to us.', {}, FIRST_LOAD),
      ).toBeDefined();
      expect(screen.queryByRole('button', { name: /Change plan/u })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Switch to yearly' })).toBeNull();
      const talk = screen.getByRole('button', { name: 'Talk to us' });

      fireEvent.click(talk);
      expect(screen.getByText('Thanks. We’ll reply within one working day.')).toBeDefined();
      fireEvent.click(talk);
      expect(
        screen.getByText(/^Already sent today at .+, so nothing more was sent\./u),
      ).toBeDefined();
    },
  );

  it('gives an Administrator neither the line nor Talk to us', { timeout: 30000 }, async () => {
    await open('trial&as=julien', '/demo/settings/plan-and-billing');

    expect(
      await screen.findByText(/^Your Enterprise trial ends on/u, {}, FIRST_LOAD),
    ).toBeDefined();
    expect(screen.queryByText('To keep Enterprise after the trial, talk to us.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Talk to us' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Change plan/u })).toBeNull();
  });
});
