import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const SLOW = { timeout: 15000 };
const LONG = { timeout: 30000 };
const tested = config();

function open(to: string): void {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [to] })} />);
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const question = () =>
  screen.queryByRole('heading', { name: 'The dates have changed. Can you still come?' });

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  __setConfig(tested);
});

describe('new dates, on the pages (sc-219127)', () => {
  it('takes Still coming after replies closed, and thanks the guest', LONG, async () => {
    open('/demo/guest?state=datesAfterReplyBy');
    await screen.findByRole('button', { name: 'Still coming' }, SLOW);
    press('Still coming');

    expect(
      await screen.findByText('Thank you for confirming you can still come.', {}, SLOW),
    ).toBeDefined();
    expect(question()).toBeNull();
  });

  it(
    'keeps the question when the answer is not confirmed, and Try again sends it',
    LONG,
    async () => {
      open('/demo/guest?state=datesAsked&answer=net');
      await screen.findByRole('button', { name: 'Still coming' }, SLOW);
      press('Still coming');
      await screen.findByRole('button', { name: 'Try again' }, SLOW);
      expect(
        screen.getByText(/^You answered “Still coming”\. We could not confirm/u),
      ).toBeDefined();

      expect(question()).not.toBeNull();
      press('Try again');
      expect(
        await screen.findByText('Thank you for confirming you can still come.', {}, SLOW),
      ).toBeDefined();
    },
  );

  it(
    'names Can’t come when that is the answer not confirmed, and Try again sends it',
    LONG,
    async () => {
      open('/demo/guest?state=datesUnconfirmedCant');
      await screen.findByRole('button', { name: 'Try again' }, SLOW);
      expect(screen.getByText(/^You answered “Can’t come”\. We could not confirm/u)).toBeDefined();

      press('Try again');
      expect(await screen.findByText(/^You answered Not coming on /u, {}, SLOW)).toBeDefined();
      expect(question()).toBeNull();
    },
  );

  it('shows the host the figure and who is yet to confirm', LONG, async () => {
    open('/demo/guests?state=newDates');

    expect(
      await screen.findByText('2 guest parties confirmed for the new dates', {}, SLOW),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: /, Awaiting reply$/u })).toBeDefined();
    expect(screen.getByRole('link', { name: /, Not yet asked$/u })).toBeDefined();
  });
});
