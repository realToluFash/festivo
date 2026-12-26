import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/create-account?page=register${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: 'Create your account' }, FIRST_LOAD);

  return router;
}

const form = () => screen.getByLabelText('Full name').closest('form')!;
const privacy = () => within(form()).getByRole('link', { name: 'Privacy' });
const submit = () => within(form()).getByRole('button', { name: 'Create account' });

describe('Privacy on Create your account (sc-23907)', () => {
  it.each([
    ['untouched', ''],
    ['left blank', '&state=blank'],
    ['too short', '&state=short'],
    ['a breached password', '&state=breached'],
  ])('is in the form, straight before Create account, when %s', async (_, state) => {
    await open(state);

    expect(privacy().nextElementSibling).toBe(submit());
  });

  it('stays when Create account is pressed on an empty form', async () => {
    await open('');
    fireEvent.click(submit());

    expect(screen.getByLabelText('Full name').getAttribute('aria-invalid')).toBe('true');
    expect(privacy().nextElementSibling).toBe(submit());
  });

  it('opens the notice in the same tab, and the footer keeps its own link', async () => {
    const router = await open('');
    const footer = within(screen.getByRole('contentinfo'));

    expect(footer.getByRole('link', { name: 'Privacy' })).toBeDefined();
    expect(privacy().getAttribute('target')).toBeNull();

    fireEvent.click(privacy());
    await screen.findByRole('heading', { level: 1, name: 'Privacy notice' });
    expect(router.state.location.pathname).toBe('/demo/privacy');
  });
});
