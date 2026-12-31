import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { GAW, GAW_AT } from './guestAppWeb.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state = ''): Promise<void> {
  const router = createMemoryRouter(routes, { initialEntries: [`${GAW_AT}${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: GAW.title }, { timeout: 8000 });
}

describe('a guest’s page on a computer after answering (sc-221904)', () => {
  it('offers Soirely Guest once, and No thanks leaves the invitation as it was', async () => {
    await open();
    expect(screen.getByRole('heading', { name: GAW.keep })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: GAW.noThanks }));

    expect(screen.queryByRole('heading', { name: GAW.keep })).toBeNull();
    expect(screen.getByRole('button', { name: GAW.change })).toBeTruthy();
    expect(screen.getByText(GAW.answered)).toBeTruthy();
  });

  it('opens without the offer once it has been declined', async () => {
    await open('?state=declined');
    expect(screen.queryByRole('heading', { name: GAW.keep })).toBeNull();
  });

  it('says what a button would do where the demo does nothing', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: GAW.google }));
    expect(screen.getByRole('status').textContent).toBe(GAW.demoCalendar);
  });
});
