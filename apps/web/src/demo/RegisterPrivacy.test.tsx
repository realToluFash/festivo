import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const PRIVACY = 'Privacy, opens in a new tab';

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
const privacy = () => within(form()).getByRole('link', { name: PRIVACY });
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

  it('says it opens a new tab, in its name and by its mark', async () => {
    await open('');

    expect(privacy().textContent).toBe('Privacy');
    expect(privacy().querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('opens the notice in a new tab with no opener and no referrer, and the footer keeps its own link', async () => {
    await open('');
    const footer = within(screen.getByRole('contentinfo'));

    expect(privacy().getAttribute('href')).toBe('/demo/privacy');
    expect(privacy().getAttribute('target')).toBe('_blank');
    expect(privacy().getAttribute('rel')).toBe('noopener noreferrer');
    expect(footer.getByRole('link', { name: 'Privacy' }).getAttribute('target')).toBeNull();
  });

  it('keeps what was typed, and checks and sends nothing', async () => {
    const router = await open('');
    const name = screen.getByLabelText('Full name') as HTMLInputElement;

    fireEvent.change(name, { target: { value: 'Kemi Adebayo' } });
    fireEvent.click(privacy());

    expect(name.value).toBe('Kemi Adebayo');
    expect(name.getAttribute('aria-invalid')).toBe('false');
    expect(submit().getAttribute('aria-busy')).toBe('false');
    expect(router.state.location.search).toBe('?page=register');
  });

  it('keeps the entries and the errors a check left', async () => {
    await open('');
    const name = screen.getByLabelText('Full name') as HTMLInputElement;

    fireEvent.change(name, { target: { value: 'Kemi Adebayo' } });
    fireEvent.click(submit());
    fireEvent.click(privacy());

    expect(name.value).toBe('Kemi Adebayo');
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
  });
});
