import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const PRIVACY = 'Privacy, opens in a new tab';
const SHORT = 'Use at least 15 characters.';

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

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const typed = () => ['Full name', 'Email', 'Password'].map((label) => field(label).value);

function type(password: string): void {
  fireEvent.change(field('Full name'), { target: { value: 'Kemi Adebayo' } });
  fireEvent.change(field('Email'), { target: { value: 'kemi@example.com' } });
  fireEvent.change(field('Password'), { target: { value: password } });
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
    type('a long enough password');
    fireEvent.click(privacy());

    expect(typed()).toEqual(['Kemi Adebayo', 'kemi@example.com', 'a long enough password']);
    expect(submit().getAttribute('aria-busy')).toBe('false');
    expect(router.state.location.search).toBe('?page=register');
  });

  it('keeps the entries and the error a check left', async () => {
    await open('');
    type('nine char');
    fireEvent.click(submit());
    screen.getByText(SHORT);
    fireEvent.click(privacy());

    expect(typed()).toEqual(['Kemi Adebayo', 'kemi@example.com', 'nine char']);
    expect(screen.getByText(SHORT)).toBeDefined();
    expect(field('Password').getAttribute('aria-invalid')).toBe('true');
  });
});
