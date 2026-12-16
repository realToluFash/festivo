import { cleanup, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LINE = 'No recipients remain on the guest list';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/messages?state=${state}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

describe('an invitation whose every guest has since gone (sc-174692)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => cleanup());

  it(
    'says so under the message and on its row, with no count and no now Invited line',
    SLOW,
    async () => {
      await messages('invitedGone');

      expect(screen.getAllByText(new RegExp(LINE, 'u')).length).toBeGreaterThanOrEqual(2);
      expect(screen.queryByText(/Reached 140 of 142/u)).toBeNull();
      expect(screen.queryByText(/Reached 0 of 0/u)).toBeNull();
      expect(screen.queryByText(/now Invited, by Soirely/u)).toBeNull();
      expect(screen.getByRole('button', { name: 'Who it reached' })).toBeDefined();
      const card = screen.getByText('Invitation', { selector: '.mg-soirely-title' });
      expect(card.parentElement?.textContent).toBe('Invitation');
      expect(screen.queryByText(/an invitation from/u)).toBeNull();
    },
  );

  it(
    'gives Who it reached the same line, with no filter, no rows and no Resend',
    SLOW,
    async () => {
      await messages('invitedGoneReached');

      expect(screen.getByRole('heading', { level: 2, name: LINE })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Resend to the/u })).toBeNull();
      expect(screen.queryByRole('region', { name: /^Reached ·/u })).toBeNull();
    },
  );

  it('counts as before while anyone is left', SLOW, async () => {
    await messages('invitedReached');

    expect(screen.getByRole('heading', { level: 2, name: 'Reached 140 of 142' })).toBeDefined();
    expect(screen.queryByText(LINE)).toBeNull();
  });
});
