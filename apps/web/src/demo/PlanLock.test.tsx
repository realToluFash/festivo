import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function locked(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/plan-lock?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

describe('a locked feature names the lowest plan that has it (sc-181860)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it.each([
    ['marginFree', 'Available on Solo', 'Buy Solo'],
    ['brandingFree', 'Available on Agency', 'Buy Agency'],
    ['brandingSolo', 'Available on Agency', 'Move to Agency…'],
    ['marginNotSold', 'Available on Solo', 'Talk to us'],
    ['auditLogAgency', 'Available on Enterprise', 'Contact Soirely about Enterprise'],
    ['marginFreeOther', 'Available on Solo', 'Ask an owner'],
  ])('%s says %s with %s', async (state, says, button) => {
    await locked(state);

    expect(screen.getByText(says)).toBeDefined();
    expect(screen.getByRole('button', { name: button })).toBeDefined();
  });

  it('keeps the Audit log card Settings shows today on Agency (sc-72241)', async () => {
    await locked('auditLogAgency');

    expect(screen.queryByRole('heading', { level: 2, name: 'Audit log' })).toBeNull();
    expect(
      screen.getByText(/^See who did what in .+, for 365 days, and export it\.$/u),
    ).toBeDefined();
  });

  it('shows no lock where the plan has the feature', async () => {
    await locked('brandingAgency');

    expect(screen.queryByText(/^Available on/u)).toBeNull();
  });
});
