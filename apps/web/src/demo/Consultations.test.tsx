import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/consultations?state=${state}`],
  });
  render(<RouterProvider router={router} />);
}

const card = () => screen.getByRole('region', { name: 'Consultations' });

describe('booking is for an Open enquiry (sc-31228, 9 Dec)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('keeps Change and Cancel on a Won enquiry’s booked ones, with no Book or Close as lost', async () => {
    open('wonBooked');

    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('Won')).toBeDefined();
    expect(within(card()).getAllByRole('button', { name: 'Change' }).length).toBeGreaterThan(0);
    expect(within(card()).queryByRole('button', { name: 'Book a consultation' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close as lost…' })).toBeNull();
  });

  it.each(['wonNone', 'lostNone'])(
    'shows No consultations booked. on its own on %s',
    async (state) => {
      open(state);

      await screen.findByRole('heading', { level: 1 });
      expect(within(card()).getByText('No consultations booked.')).toBeDefined();
      expect(
        within(card()).queryByText('Book one once you and the client agree a time.'),
      ).toBeNull();
      expect(within(card()).queryByRole('button', { name: 'Book a consultation' })).toBeNull();
    },
  );

  it('books nothing from an out-of-date page: the form closes and the page shows Won', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open('notOpen');

    const go = await screen.findByRole('button', { name: 'Book consultation' });
    fireEvent.click(go);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(screen.getByText('Not booked: this enquiry is no longer open.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Book consultation' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText('Won')).toBeDefined();
    expect(within(card()).queryByRole('button', { name: 'Book a consultation' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
});
