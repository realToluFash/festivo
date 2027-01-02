import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { demoOpens } from './gate.ts';
import { PASSKEY_WORDS as P } from './passkeys.ts';
import { SAMPLE, TRIES } from './rules.ts';
import { readAddressesInline } from '../components/wholeAddressTesting.ts';

const tested = config();

function inEnvironment(environment: string): void {
  __setConfig({ ...tested, environment });
}

function at(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

/** The file's first render of the demo home takes seconds longer than any after it, so no single test pays it (sc-122626). */
beforeAll(async () => {
  inEnvironment('development');
  at('/demo');
  try {
    await screen.findByRole('heading', { level: 1, name: 'Design demo' }, { timeout: 10_000 });
  } finally {
    cleanup();
    __setConfig(tested);
  }
});

/** Naming every link in a section of the demo home takes seconds under load, so the link is named only in its own row (sc-122626). */
function linkInRow(section: HTMLElement, name: string): HTMLElement {
  const row = within(section).getByText(name).closest('li') as HTMLElement;

  return within(row).getByRole('link', { name: new RegExp(name) });
}

/** The demo home with one page's boards drawn, the way a person opens it (sc-124967). */
async function demoHome(page: string): Promise<HTMLElement> {
  at('/demo');
  await screen.findByRole('heading', { level: 1, name: 'Design demo' });
  fireEvent.click(screen.getByRole('button', { name: page }));

  return screen.getByRole('region', { name: page });
}

async function signInBoard(state = 'first-visit') {
  at(`/demo/sign-in?state=${state}`);
  await screen.findByRole('heading', { level: 1, name: 'Sign in' });
}

function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** Sign in pressed, then the demo's pretend wait run out. */
async function press(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await act(() => vi.advanceTimersByTimeAsync(1000));
}

afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

describe('the demo opens only where things are tried (sc-28912)', () => {
  it.each(['development', 'dev', 'qa'])('opens in %s', (environment) => {
    expect(demoOpens(environment)).toBe(true);
  });

  it.each(['production', 'staging', 'test', '', 'QA'])('stays shut in "%s"', (environment) => {
    expect(demoOpens(environment)).toBe(false);
  });

  it('shows the way in at the foot of a signed-out page', () => {
    inEnvironment('qa');
    at('/sign-in');

    expect(screen.getByRole('link', { name: 'Design demo' })).toBeDefined();
  });

  it('shows no way in anywhere else', () => {
    inEnvironment('production');
    at('/sign-in');

    expect(screen.queryByRole('link', { name: 'Design demo' })).toBeNull();
  });

  it('answers /demo anywhere else with the not-found page', () => {
    inEnvironment('production');
    at('/demo/sign-in');

    expect(screen.getByRole('heading', { name: 'This page does not exist' })).toBeDefined();
  });
});

describe('the demo', () => {
  beforeEach(() => inEnvironment('development'));

  it('lists the board under its page, with the sample values, and closes back where it opened', async () => {
    const router = at('/register');
    const restoration = history.scrollRestoration;

    fireEvent.click(screen.getByRole('link', { name: 'Design demo' }));
    await screen.findByRole('heading', { level: 1, name: 'Design demo' });
    fireEvent.click(screen.getByRole('button', { name: '27 · Sign in · desktop polish' }));
    fireEvent.click(screen.getByRole('button', { name: '29 · Today · where signing in lands' }));
    const signIn = screen.getByRole('region', { name: '27 · Sign in · desktop polish' });
    const today = screen.getByRole('region', { name: '29 · Today · where signing in lands' });

    expect(
      within(signIn).getByRole('heading', { level: 2, name: '27 · Sign in · desktop polish' }),
    ).toBeDefined();
    expect(
      within(today).getByRole('heading', { level: 2, name: '29 · Today · where signing in lands' }),
    ).toBeDefined();
    expect(linkInRow(today, 'A quiet week')).toBeDefined();
    expect(linkInRow(signIn, 'Too many tries')).toBeDefined();
    expect(screen.getByText(SAMPLE.email, { selector: 'strong' })).toBeDefined();
    expect(screen.getByText(SAMPLE.password, { selector: 'strong' })).toBeDefined();

    expect(history.scrollRestoration).toBe('manual');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(router.state.location.pathname).toBe('/register');
    await waitFor(() => expect(history.scrollRestoration).toBe(restoration));
  });

  it('checks blank fields before anything is sent, and clears a line once the field is right', async () => {
    await signInBoard();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Enter your email address.')).toBeDefined();
    expect(screen.getByText('Enter your password.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');

    type('Email', SAMPLE.email);
    expect(screen.queryByText('Enter your email address.')).toBeNull();
    expect(screen.getByText('Enter your password.')).toBeDefined();
  });

  it('refuses another pair under the password, with no field red, and locks at the fifth', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await signInBoard();
    type('Email', SAMPLE.email);
    type('Password', 'not it');

    await press();

    expect(screen.getByText('That email and password do not match.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    expect(screen.getByLabelText('Password').getAttribute('aria-invalid')).toBe('false');
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('false');

    for (let tries = 1; tries < TRIES; tries++) await press();

    expect(screen.getByText('Too many tries')).toBeDefined();
    const locked = screen.getByRole('button', { name: /^Try again at \d\d:\d\d$/ });
    expect(locked.getAttribute('aria-disabled')).toBe('true');

    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(screen.queryByText('Too many tries')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDefined();
  });

  it('lands the sample pair on Today, and Settings goes back to the list (sc-29092)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await signInBoard();
    type('Email', SAMPLE.email);
    type('Password', SAMPLE.password);

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good morning, Folake' }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { name: 'Design demo' })).toBeDefined();
  });

  it('lands Google and Apple on Today too', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await signInBoard();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Apple' }));
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good morning, Folake' }),
    ).toBeDefined();
  });

  it('opens the language menu from the keyboard and returns focus to its button', async () => {
    await signInBoard();
    const button = screen.getByRole('button', { name: 'Language: English' });

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    const english = screen.getByRole('menuitemradio', { name: 'English' });
    expect(document.activeElement).toBe(english);
    expect(english.getAttribute('aria-checked')).toBe('true');

    fireEvent.keyDown(english, { key: 'ArrowDown' });
    const spanish = screen.getByRole('menuitemradio', { name: /Español/ });
    expect(document.activeElement).toBe(spanish);

    fireEvent.click(spanish);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Language: Español' }));
    expect(
      screen.getByRole('heading', { name: i18next.getFixedT('es')('signIn.title') }),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Language: Español' }));
    fireEvent.keyDown(screen.getByRole('menuitemradio', { name: /Español/ }), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens the create-account board from the header, and the footer’s pages (sc-28981, sc-29061, sc-28982)', async () => {
    await signInBoard();

    expect(screen.queryByText('New here?')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Terms' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Terms' })).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Privacy' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy notice' })).toBeDefined();
  });

  it('returns focus to the language button when a click outside closes the menu', async () => {
    await signInBoard();
    const button = screen.getByRole('button', { name: 'Language: English' });
    fireEvent.keyDown(button, { key: 'ArrowDown' });

    const pressed = fireEvent.mouseDown(screen.getByRole('heading', { name: 'Sign in' }));
    expect(pressed).toBe(false);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('answers an unknown demo address with the not-found page (sc-28981)', async () => {
    at('/demo/nope');

    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeDefined();
  });

  it('says a two-factor sign-in that ran out timed out, the email kept (sc-29956)', async () => {
    await signInBoard('code-timed-out');

    expect(screen.getByText('That sign-in timed out')).toBeDefined();
    expect(screen.getByText('Sign in again to carry on.')).toBeDefined();
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);
  });

  it('gives the form way to the providers when password sign-in is off', async () => {
    await signInBoard('provider-only');

    expect(screen.getByText('Ire Events signs in with Google or Apple only')).toBeDefined();
    expect(screen.queryByLabelText('Password')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in with another account' }));
    expect(screen.getByLabelText('Password')).toBeDefined();
  });
});

describe('the demo home draws a page’s boards when its heading is pressed (sc-124967)', () => {
  const SIGN_IN = '27 · Sign in · desktop polish';
  const TODAY = '29 · Today · where signing in lands';
  const PAGES = [
    '26 · Foundation',
    '31221 · Enquiries',
    TODAY,
    '30 · Guests · the planner’s side',
    '32 · Menu',
    '32 · Menu · the Menu library',
    '32 · Menu · the kitchen sheet',
    '32 · Menu · the kitchen sheet by station',
    '33 · Run of show',
    '34 · Staffing',
    '35 · Service · the pass',
    '81 · Budget and costs',
    '81 · Budget and costs · quotes and what is due',
    '81 · Budget and costs · Budget in A · Summary first',
    '36 · Messaging · Messages on an event',
    '31 · Venue and seating · Seating on an event',
    '28 · Organisations and access · Settings at a desk',
    '38 · AI assistance',
    '37 · Billing',
    SIGN_IN,
    '190493 · App presentation uplift',
    '41 · Marketing site',
  ];

  beforeEach(() => inEnvironment('development'));

  async function home() {
    const router = at('/demo');
    await screen.findByRole('heading', { level: 1, name: 'Design demo' });

    return router;
  }

  function heading(name: string): HTMLElement {
    return screen.getByRole('button', { name });
  }

  it('opens drawing at most 4,500 elements, every page heading in order and none drawn', async () => {
    await home();

    expect(document.body.querySelectorAll('*').length).toBeLessThanOrEqual(4500);
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((one) => one.textContent?.replace('›', ''))).toEqual(PAGES);
    for (const one of headings) {
      const button = within(one).getByRole('button');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.hasAttribute('aria-controls')).toBe(false);
    }
    expect(document.querySelectorAll('.demo-home-row')).toHaveLength(0);
  });

  it('draws a page under its heading, leaves the others, and removes it on a second press', async () => {
    await home();
    const signIn = heading(SIGN_IN);
    signIn.focus();

    fireEvent.click(signIn);
    expect(signIn.getAttribute('aria-expanded')).toBe('true');
    expect(signIn.getAttribute('aria-controls')).toBe('demo-page-27-boards');
    expect(document.getElementById('demo-page-27-boards')).not.toBeNull();
    expect(document.activeElement).toBe(signIn);

    fireEvent.click(heading(TODAY));
    expect(signIn.getAttribute('aria-expanded')).toBe('true');
    expect(heading(TODAY).getAttribute('aria-expanded')).toBe('true');
    expect(heading('34 · Staffing').getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(signIn);
    expect(signIn.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('demo-page-27-boards')).toBeNull();
    expect(heading(TODAY).getAttribute('aria-expanded')).toBe('true');
  });

  it('shows every board from the header, then hides them all, with focus kept on the button', async () => {
    await home();
    const header = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    const all = within(header).getByRole('button', { name: 'Show every board' });
    expect(all.nextElementSibling?.textContent).toBe('Close');
    const buttons = PAGES.map((name) => heading(name));
    const signIn = heading(SIGN_IN);
    all.focus();

    fireEvent.click(all);
    expect(all.textContent).toBe('Hide every board');
    expect(document.activeElement).toBe(all);
    for (const button of buttons) expect(button.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(signIn);
    expect(all.textContent).toBe('Show every board');
    fireEvent.click(signIn);
    expect(all.textContent).toBe('Hide every board');

    fireEvent.click(all);
    expect(all.textContent).toBe('Show every board');
    expect(document.querySelectorAll('.demo-home-row')).toHaveLength(0);
  });

  it('keeps the drawn pages when a board’s way back returns, with focus on the page it opened from', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });
    const router = await home();
    fireEvent.click(heading(TODAY));
    fireEvent.click(heading(SIGN_IN));
    const terms = document
      .getElementById('demo-page-27-boards')
      ?.querySelector('a[href="/demo/terms"]') as HTMLElement;

    fireEvent.click(terms);
    const way = await screen.findByRole('link', { name: 'All states in the demo' });
    scroll.mockClear();
    fireEvent.click(way);
    await screen.findByRole('heading', { level: 1, name: 'Design demo' });

    expect(router.state.location.pathname).toBe('/demo');
    expect(heading(TODAY).getAttribute('aria-expanded')).toBe('true');
    expect(heading(SIGN_IN).getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(heading(SIGN_IN));
    expect(scroll).toHaveBeenCalledOnce();
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('region', { name: SIGN_IN }));
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
  });

  it('keeps the drawn pages on the browser’s Back, with focus on the page it opened from', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });
    const router = await home();
    fireEvent.click(heading(TODAY));
    fireEvent.click(linkInRow(screen.getByRole('region', { name: TODAY }), 'A quiet week'));
    await screen.findByRole('navigation', { name: 'Soirely' });
    scroll.mockClear();

    await act(async () => {
      await router.navigate(-1);
    });
    await screen.findByRole('heading', { level: 1, name: 'Design demo' });

    expect(history.scrollRestoration).toBe('manual');
    expect(heading(TODAY).getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(heading(TODAY));
    expect(scroll).toHaveBeenCalledOnce();
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('region', { name: TODAY }));
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
  });

  it('draws a page whose rows share an href with no React warning', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await home();
      fireEvent.click(heading('33 · Run of show'));

      const picker = document.querySelectorAll(
        'a[href="/demo/events/evt-wed-4/schedule?state=coursePicker"]',
      );
      expect(picker).toHaveLength(2);
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe('the demo creates an account (sc-29061)', () => {
  beforeEach(() => {
    inEnvironment('development');
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  async function wait(): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  async function page(query: string, title: string) {
    const router = at(`/demo/create-account${query}`);
    await screen.findByRole('heading', { level: 1, name: title });

    return router;
  }

  it('lists the board under its own heading on the demo home, with the code', async () => {
    const section = await demoHome('27 · Sign in · desktop polish');

    expect(
      within(section).getByRole('heading', { name: 'Create an account · desktop' }),
    ).toBeDefined();
    expect(within(section).getByRole('heading', { name: 'The phone code' })).toBeDefined();
    expect(within(section).getByRole('link', { name: /Too many wrong tries/ })).toBeDefined();
    expect(screen.getByText(SAMPLE.code)).toBeDefined();
  });

  it('checks blank fields first, with focus on Full name', async () => {
    await page('', 'Create your account');
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Enter your full name.')).toBeDefined();
    expect(screen.getByText('Enter your email address.')).toBeDefined();
    expect(screen.getByText('Enter a password.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Full name'));
  });

  it('says a short password is short, and ticks the rule at 15 characters', async () => {
    await page('', 'Create your account');
    type('Full name', SAMPLE.name);
    type('Email', SAMPLE.email);
    type('Password', 'nine char');

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Use at least 15 characters.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    expect(document.querySelector('.demo-rule-met')).toBeNull();

    type('Password', '123456789012345');
    expect(screen.queryByText('Use at least 15 characters.')).toBeNull();
    expect(document.querySelector('.demo-rule-met')).not.toBeNull();
  });

  it('refuses a breached password under the field and under the title', async () => {
    await page('', 'Create your account');
    type('Full name', SAMPLE.name);
    type('Email', SAMPLE.email);
    type('Password', SAMPLE.breachedPassword);

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await wait();

    expect(screen.getByText('Creating your account did not work')).toBeDefined();
    expect(screen.queryByText(/we email you a code/)).toBeNull();
    expect(screen.getByText(/appeared in a known data breach. Choose another/)).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
  });

  it('holds the button until too many sign-ups lifts, then lifts itself', async () => {
    await page('?page=register&state=limited', 'Create your account');

    expect(screen.getByText('Too many sign-ups from this network')).toBeDefined();
    const held = screen.getByRole('button', { name: /^Try again at \d\d:\d\d$/ });
    expect(held.getAttribute('aria-disabled')).toBe('true');

    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDefined();
  });

  it('goes from Create account to the email code, and Back keeps the name and email only', async () => {
    await page('', 'Create your account');
    type('Full name', SAMPLE.name);
    type('Email', SAMPLE.email);
    type('Password', SAMPLE.password);
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await wait();

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeDefined();
    expect(screen.getByText('Step 1 of 2')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Sign out' })).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Create your account' });
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe(SAMPLE.name);
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
  });

  it('takes a run-out sign-up back to Create your account, name and email kept, and says why (sc-29923)', async () => {
    const line =
      'Your sign-up timed out, so we did not keep the password. Enter it again to get a new code.';
    await page('?page=email&state=run-out', 'Check your email');
    type('Code from the email', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    await wait();

    await screen.findByRole('heading', { name: 'Create your account' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(line));
    expect(screen.getByText(line).className).toBe('demo-notice-title');
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe(SAMPLE.name);
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));

    type('Password', SAMPLE.password);
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.queryByText(line)).toBeNull();
    await wait();
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeDefined();
    expect(screen.getByText('Step 1 of 2')).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Create your account' });
    expect(screen.queryByText(line)).toBeNull();
  });

  it('ends a run-out sign-up the same way from Send a new code (sc-29923)', async () => {
    await page('?page=email&state=run-out', 'Check your email');
    for (let second = 0; second < 61; second++) {
      await act(() => vi.advanceTimersByTimeAsync(1000));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await wait();

    await screen.findByRole('heading', { name: 'Create your account' });
    expect(await screen.findByText(/Your sign-up timed out/)).toBeDefined();
  });

  it('keeps only the email when the tab no longer has the name (sc-29923)', async () => {
    await page('?page=register&state=timed-out-new-tab', 'Create your account');

    expect(await screen.findByText(/Your sign-up timed out/)).toBeDefined();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
  });

  it('takes six digits only when sent, keeps a wrong code selected, and verifies the right one', async () => {
    await page('?page=email', 'Check your email');
    const code = screen.getByLabelText('Code from the email') as HTMLInputElement;
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(code.getAttribute('inputmode')).toBe('numeric');

    type('Code from the email', '482 19x3 7');
    expect(code.value).toBe('482193');
    expect(screen.queryByRole('button', { name: 'Verifying…' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    await wait();
    expect(screen.getByText(/That code does not match/)).toBeDefined();
    expect(code.value).toBe('482193');
    expect(document.activeElement).toBe(code);
    expect(code.selectionStart).toBe(0);
    expect(code.selectionEnd).toBe(6);

    type('Code from the email', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Email verified' })).toBeDefined();
  });

  it('drops the wrong-code line once the code changes, and keeps it for a refused key', async () => {
    await page('?page=email&state=wrong', 'Check your email');
    const code = screen.getByLabelText('Code from the email') as HTMLInputElement;
    expect(code.getAttribute('aria-invalid')).toBe('true');

    type('Code from the email', '482193x');
    expect(screen.getByText(/That code does not match/)).toBeDefined();

    type('Code from the email', '48219');
    expect(screen.queryByText(/That code does not match/)).toBeNull();
    expect(code.getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByRole('alert')).toBeNull();

    type('Code from the email', '482');
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    expect(screen.getByText('The code is 6 digits.')).toBeDefined();
    type('Code from the email', '4821');
    expect(screen.getByText('The code is 6 digits.')).toBeDefined();
  });

  it('drops the phone’s wrong-code line on a keystroke, and a resubmit brings it back', async () => {
    await page('?page=phone', 'Check your messages');
    type('Code from WhatsApp', '111111');
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await wait();
    expect(screen.getByText(/That code does not match/)).toBeDefined();

    type('Code from WhatsApp', '11111');
    expect(screen.queryByText(/That code does not match/)).toBeNull();

    type('Code from WhatsApp', '111111');
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await wait();
    expect(screen.getByText(/That code does not match/)).toBeDefined();
  });

  it('gives a dead code one Send a new code button in the field’s place', async () => {
    await page('?page=email&state=expired', 'Check your email');

    expect(screen.getByText('That code has expired')).toBeDefined();
    expect(screen.queryByLabelText('Code from the email')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await wait();
    expect(document.activeElement).toBe(screen.getByLabelText('Code from the email'));
    expect(screen.getByText('Send a new code in 1:00')).toBeDefined();
  });

  it('ends wrong codes at the fifth try', async () => {
    await page('?page=email', 'Check your email');

    for (let tries = 0; tries < TRIES; tries++) {
      type('Code from the email', '111111');
      fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
      await wait();
    }

    expect(screen.getByText('Too many wrong tries')).toBeDefined();
    expect(screen.getByText(/^Send a new code in 0:\d\d$/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send a new code' })).toBeNull();

    for (let second = 0; second <= 60; second++) await wait();
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeDefined();
  });

  it('counts the resend down to a link, and a new code clears the wrong one', async () => {
    await page('?page=email&state=wrong', 'Check your email');
    expect(screen.getByText('Send a new code in 1:00')).toBeDefined();

    for (let second = 0; second <= 60; second++) await act(() => vi.advanceTimersByTimeAsync(1000));
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Verifying…' })).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(screen.getByText('Send a new code in 1:00')).toBeDefined();
    expect(screen.queryByText(/That code does not match/)).toBeNull();
    expect((screen.getByLabelText('Code from the email') as HTMLInputElement).value).toBe('');
  });

  it('refuses no organisation and a short number on Save, with focus on the organisation', async () => {
    await page('?page=details', 'A few details');
    expect(screen.getByText('Step 2 of 2')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    type('Mobile number', '7400 12');

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(screen.getByText('Add your organisation’s name to carry on.')).toBeDefined();
    expect(screen.getByText(/too short for United Kingdom/)).toBeDefined();
    expect(screen.queryByText(/Your events belong to it/)).toBeNull();
    expect(screen.queryByText(/How you are reached on the day/)).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Organisation name'));
  });

  it('carries the number to the phone code, texts it instead, and continues to Soirely', async () => {
    await page('?page=details', 'A few details');
    type('Organisation name', SAMPLE.organisation);
    type('Mobile number', SAMPLE.number);
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await wait();

    await screen.findByRole('heading', { name: 'Check your messages' });
    expect(screen.getByText(/your WhatsApp on \+44 7700 900142/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Text it to me instead' }));
    await wait();
    expect(screen.getByText(/We texted the same code/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text it to me instead' })).toBeNull();

    type('Code from WhatsApp', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Soirely' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good morning, Folake' }),
    ).toBeDefined();
  });

  it('changes the number from the code, and Back returns to a code that still works', async () => {
    await page('?page=phone', 'Check your messages');
    fireEvent.click(screen.getByRole('link', { name: 'Change it' }));
    await screen.findByRole('heading', { name: 'Change your mobile number' });
    expect(screen.getByRole('link', { name: 'Sign out' })).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Check your messages' });
    type('Code from WhatsApp', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Number verified' })).toBeDefined();
  });

  it('verifies the number with the code its Copy code stand-in pastes', async () => {
    await page('?page=phone', 'Check your messages');
    fireEvent.click(screen.getByRole('button', { name: 'Copied: Copy code in WhatsApp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Number verified' })).toBeDefined();
  });

  it('shows Loading… only after 400 ms, with an empty header end', async () => {
    at('/demo/create-account?page=register&state=loading');

    expect(screen.queryByText('Loading…')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(450));
    expect(screen.getByText('Loading…')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('makes the page the message when Soirely cannot be reached, until the switch brings it back', async () => {
    await page('?page=email&state=offline', 'Cannot reach Soirely');
    expect(screen.getByText(/^You are still signed in\./)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Cannot reach Soirely' })).toBeDefined();

    fireEvent.click(screen.getByRole('switch', { name: /connection is back/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait();
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeDefined();
  });
});

describe('the demo gets a password back (sc-29064)', () => {
  beforeEach(() => {
    inEnvironment('development');
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  async function wait(): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  async function page(query: string, title: string) {
    const router = at(`/demo/get-back-in${query}`);
    await screen.findByRole('heading', { level: 1, name: title });

    return router;
  }

  it('lists the board on the demo home', async () => {
    const section = await demoHome('27 · Sign in · desktop polish');

    expect(
      within(section).getByRole('heading', { name: 'Getting back in · desktop' }),
    ).toBeDefined();
    expect(
      within(section).getByRole('link', { name: /This link has already been used/ }),
    ).toBeDefined();
  });

  it('names the passkeys and the app in the lost link at the code step after a passkey (sc-86885)', async () => {
    await page('?page=code&state=has-passkey', 'Enter your code');

    expect(
      screen.getByRole('link', {
        name: 'Lost your passkeys, your authenticator and your recovery codes?',
      }),
    ).toBeDefined();
  });

  it('opens from sign-in with the email typed there, and Back returns to that sign-in', async () => {
    await signInBoard('signed-out');
    type('Email', 'ade@ire.events');
    fireEvent.click(screen.getByRole('link', { name: 'Forgot your password?' }));

    await screen.findByRole('heading', { name: 'Reset your password' });
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('ade@ire.events');
    expect(screen.getByText('Remembered it?')).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(screen.getByText('You were signed out')).toBeDefined();
  });

  it('says a link already sent still works when there are too many requests', async () => {
    await page('?page=reset&state=limited', 'Reset your password');

    expect(screen.getByText('Too many requests')).toBeDefined();
    expect(screen.getByText(/Any link already sent still works\.$/)).toBeDefined();
  });

  it('sends the link, sends it again on the same page, and Back keeps the address', async () => {
    await page('', 'Reset your password');
    type('Email', '');
    fireEvent.click(screen.getByRole('button', { name: 'Send the link' }));
    expect(screen.getByText('Enter your email address.')).toBeDefined();

    type('Email', 'ade@ire.events');
    fireEvent.click(screen.getByRole('button', { name: 'Send the link' }));
    await wait();
    await screen.findByRole('heading', { name: 'Check your email' });
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'send it again' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeDefined();
    expect(screen.getByText('Sent again.')).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Reset your password' });
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('ade@ire.events');
  });

  it('refuses a short new password, ticks the rule at 15, and signs in', async () => {
    await page('?page=new', 'Set a new password');
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    type('New password', 'nine char');
    fireEvent.click(screen.getByRole('button', { name: 'Set password and sign in' }));

    expect(screen.getByText('Use at least 15 characters.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('New password'));
    expect(document.querySelector('.demo-rule-met')).toBeNull();

    type('New password', SAMPLE.password);
    expect(document.querySelector('.demo-rule-met')).not.toBeNull();
    fireEvent.submit(screen.getByLabelText('New password'));
    await wait();

    await screen.findByRole('heading', { name: 'Password changed' });
    expect(screen.getByRole('link', { name: 'Sign out' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Soirely' }));
    expect(await screen.findByRole('navigation', { name: 'Soirely' })).toBeDefined();
  });

  it.each([
    ['expired', 'This link has expired'],
    ['used', 'This link has already been used'],
    ['broken', 'This link doesn’t work'],
  ])(
    'gives a %s link its own title, and its new link starts from the form',
    async (state, title) => {
      await page(`?page=link&state=${state}`, title);

      fireEvent.click(screen.getByRole('link', { name: 'Send a new link' }));
      await screen.findByRole('heading', { name: 'Reset your password' });
      expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('');

      fireEvent.click(screen.getByRole('link', { name: 'Back' }));
      expect(await screen.findByRole('heading', { name: title })).toBeDefined();
    },
  );

  it('shows Cannot reach Soirely while the link is read, until the switch brings it back', async () => {
    await page('?page=link&state=offline', 'Cannot reach Soirely');

    fireEvent.click(screen.getByRole('switch', { name: /connection is back/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait();
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeDefined();
  });

  it('says That did not work with only Try again, and stays there while the read fails', async () => {
    await page('?page=link&state=failed', 'That did not work');
    expect(
      screen.getByText('Something went wrong on the way. Try again in a moment.'),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Send a new link' })).toBeNull();
    expect(screen.queryByText(SAMPLE.email)).toBeNull();

    const button = screen.getByRole('button', { name: 'Try again' });
    fireEvent.click(button);
    expect(button.textContent).toBe('Trying again…');
    await act(() => vi.advanceTimersByTimeAsync(500));
    fireEvent.click(button);
    await act(() => vi.advanceTimersByTimeAsync(450));

    const heading = screen.getByRole('heading', { name: 'That did not work' });
    expect(document.activeElement).toBe(heading.parentElement);
    expect(heading.parentElement?.textContent).toContain('Something went wrong on the way.');

    button.focus();
    await wait();
    expect(document.activeElement).toBe(button);
  });

  it.each([
    ['a live link', 'Set a new password'],
    ['a live link, two-factor on', 'Enter your code'],
    ['an expired link', 'This link has expired'],
    ['no answer', 'Cannot reach Soirely'],
  ])('reads the link again on Try again: %s opens %s', async (answer, title) => {
    await page('?page=link&state=failed', 'That did not work');
    fireEvent.change(screen.getByLabelText('Demo: the next read answers'), {
      target: { value: (screen.getByRole('option', { name: answer }) as HTMLOptionElement).value },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait();

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeDefined();
  });

  it('asks for the code first, and changes nothing until it passes', async () => {
    await page('?page=code', 'Enter your code');
    expect(screen.queryByText(/No code\?/)).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Lost your authenticator and your recovery codes?' }),
    ).toBeDefined();

    for (let tries = 0; tries <= TRIES; tries++) {
      type('Code', '111111');
      fireEvent.click(screen.getByRole('button', { name: 'Continue to a new password' }));
      await wait();
    }
    expect(screen.getByText(/That code did not work/)).toBeDefined();

    type('Code', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Continue to a new password' }));
    await wait();
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeDefined();
  });

  it('follows “Use a recovery code instead” to the two-factor board’s page', async () => {
    await page('?page=code', 'Enter your code');
    fireEvent.click(screen.getByRole('link', { name: 'Use a recovery code instead' }));
    expect(await screen.findByRole('heading', { name: 'Enter a recovery code' })).toBeDefined();
  });

  it('sends a lost authenticator to support, starts no recovery, and Back returns to the code', async () => {
    await page('?page=code', 'Enter your code');
    fireEvent.click(
      screen.getByRole('link', { name: 'Lost your authenticator and your recovery codes?' }),
    );

    await screen.findByRole('heading', { name: 'Contact Soirely support' });
    expect(
      screen.getByText(
        'Your organisation can confirm it’s you only once you’ve signed in with your password. If you’ve lost your password too, contact Soirely support.',
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'Email support@soirely.com' }).getAttribute('href'),
    ).toBe('mailto:support@soirely.com');
    expect(screen.queryByRole('button', { name: /Send/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe(
      '/demo/sign-in',
    );

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Enter your code' });
    type('Code', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Continue to a new password' }));
    await wait();
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeDefined();
  });
});

describe('the demo signs in with two-factor (sc-29063)', () => {
  beforeEach(() => {
    inEnvironment('development');
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  async function wait(ms = 1000): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(ms));
  }

  async function page(query: string, title: string) {
    const router = at(`/demo/two-factor${query}`);
    await screen.findByRole('heading', { level: 1, name: title });

    return router;
  }

  it('lists the board on the demo home, with the authenticator and recovery codes', async () => {
    const section = await demoHome('27 · Sign in · desktop polish');

    expect(within(section).getByRole('heading', { name: 'Two-factor · desktop' })).toBeDefined();
    expect(within(section).getByRole('link', { name: /Too many wrong codes/ })).toBeDefined();
    expect(screen.getByText(SAMPLE.authenticator)).toBeDefined();
    expect(screen.getByText(SAMPLE.recovery)).toBeDefined();
  });

  it('walks from sign-in to the code, and Back returns with the email kept', async () => {
    await signInBoard();
    fireEvent.click(screen.getByRole('switch', { name: /uses two-factor/ }));
    type('Email', SAMPLE.email);
    type('Password', SAMPLE.password);
    await press();

    await screen.findByRole('heading', { name: 'Enter your code' });
    expect(document.querySelector('.demo-page-new')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Back to sign in' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Sign in' });
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);
  });

  it('sends the code on Enter, keeps a wrong one selected, and signs in with the right one', async () => {
    await page('?page=code', 'Enter your code');
    type('Code', '1234567');
    expect((screen.getByLabelText('Code') as HTMLInputElement).value).toBe('123456');

    fireEvent.submit(screen.getByLabelText('Code'));
    await wait();
    const field = screen.getByLabelText('Code') as HTMLInputElement;
    expect(screen.getByText(/^That code did not work/)).toBeDefined();
    expect(field.value).toBe('123456');
    expect(document.activeElement).toBe(field);
    expect(field.selectionEnd! - field.selectionStart!).toBe(6);

    type('Code', SAMPLE.authenticator);
    fireEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    await wait();
    expect(await screen.findByRole('heading', { level: 1, name: /Folake/ })).toBeDefined();
  });

  it('pauses after too many wrong codes, with the reset link, and lifts itself', async () => {
    await page('?page=code', 'Enter your code');
    for (let tries = 0; tries < TRIES; tries++) {
      type('Code', '111111');
      fireEvent.submit(screen.getByLabelText('Code'));
      await wait();
    }

    expect(screen.getByText('Too many wrong codes')).toBeDefined();
    expect((screen.getByLabelText('Code') as HTMLInputElement).value).toBe('');
    const paused = screen.getByRole('button', { name: /^Try again at \d\d:\d\d$/ });
    expect(paused.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('link', { name: 'Reset your password' })).toBeDefined();

    await wait(61_000);
    expect(screen.queryByText('Too many wrong codes')).toBeNull();
    expect(screen.getByRole('button', { name: 'Verify and sign in' })).toBeDefined();
  });

  async function timedOut(): Promise<void> {
    await screen.findByRole('heading', { level: 1, name: 'Sign in' });
    expect(screen.getByText('That sign-in timed out')).toBeDefined();
    expect(screen.getByText('Sign in again to carry on.')).toBeDefined();
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);
  }

  it('lands the right code after the pause lifts on sign-in, timed out, the email kept (sc-29956)', async () => {
    await page('?page=code', 'Enter your code');
    for (let tries = 0; tries < TRIES; tries++) {
      type('Code', '111111');
      fireEvent.submit(screen.getByLabelText('Code'));
      await wait();
    }
    await wait(61_000);

    type('Code', SAMPLE.authenticator);
    fireEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    await wait();
    await timedOut();
  });

  it('lands a right recovery code after the pause lifts on sign-in, timed out (sc-29956)', async () => {
    await page('?page=code&state=paused', 'Enter your code');
    await wait(61_000);
    fireEvent.click(screen.getByRole('link', { name: 'Use a recovery code instead' }));
    await screen.findByRole('heading', { name: 'Enter a recovery code' });

    type('Recovery code', SAMPLE.recovery);
    fireEvent.click(screen.getByRole('button', { name: 'Use this code' }));
    await wait();
    await timedOut();
  });

  it('lands lost authenticator, opened after the pause lifts, on sign-in, timed out (sc-29956)', async () => {
    await page('?page=code&state=paused', 'Enter your code');
    await wait(61_000);
    fireEvent.click(
      screen.getByRole('link', { name: 'Lost your authenticator and your recovery codes?' }),
    );

    await timedOut();
    expect(
      screen.queryByRole('heading', { name: 'Get back in without your authenticator' }),
    ).toBeNull();
  });

  it.each([
    ['?page=recovery&state=passkeys-only', 'Lost your passkeys and your recovery codes?'],
    [
      '?page=recovery&state=has-passkey',
      'Lost your passkeys, your authenticator and your recovery codes?',
    ],
    [
      '?page=code&state=has-passkey',
      'Lost your passkeys, your authenticator and your recovery codes?',
    ],
  ])('names the factors the member has in the lost link, at %s (sc-86885)', async (query, lost) => {
    await page(query, query.includes('recovery') ? 'Enter a recovery code' : 'Enter your code');

    expect(screen.getByRole('link', { name: lost })).toBeDefined();
  });

  it.each([
    [
      '?page=recovery&state=passkeys-only',
      'Lost your passkeys and your recovery codes?',
      'Get back in without your passkeys',
      'For when you have lost your passkeys and your recovery codes.',
    ],
    [
      '?page=code&state=has-passkey',
      'Lost your passkeys, your authenticator and your recovery codes?',
      'Get back in without your passkeys or authenticator',
      'For when you have lost your passkeys, your authenticator app and your recovery codes.',
    ],
    [
      '?page=code',
      'Lost your authenticator and your recovery codes?',
      'Get back in without your authenticator',
      'For when you have lost your authenticator app and your recovery codes.',
    ],
  ])(
    'opens the lost page named for the factors the link named, from %s (sc-86885, #87331)',
    async (query, lost, title, line) => {
      await page(query, query.includes('recovery') ? 'Enter a recovery code' : 'Enter your code');
      fireEvent.click(screen.getByRole('link', { name: lost }));

      expect(await screen.findByRole('heading', { name: title })).toBeDefined();
      expect(screen.getByText(line)).toBeDefined();
    },
  );

  it('takes a recovery code in any case with the dash put in, and says a used one is used', async () => {
    await page('?page=code', 'Enter your code');
    fireEvent.click(screen.getByRole('link', { name: 'Use a recovery code instead' }));
    await screen.findByRole('heading', { name: 'Enter a recovery code' });

    type('Recovery code', SAMPLE.usedRecovery.toUpperCase().replace('-', ''));
    expect((screen.getByLabelText('Recovery code') as HTMLInputElement).value).toBe(
      SAMPLE.usedRecovery,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use this code' }));
    await wait();
    expect(screen.getByText(/already been used/)).toBeDefined();

    type('Recovery code', SAMPLE.recovery.toUpperCase());
    fireEvent.click(screen.getByRole('button', { name: 'Use this code' }));
    await wait();
    expect(await screen.findByRole('heading', { level: 1, name: /Folake/ })).toBeDefined();
  });

  it('sends the codes from Start, and Back steps back through it to the code', async () => {
    await page('?page=start', 'Get back in without your authenticator');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));
    await wait();
    await screen.findByRole('heading', { name: 'Enter both codes' });
    expect(screen.getByText(`Sent to ${SAMPLE.email}`)).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Get back in without your authenticator' });
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Enter your code' })).toBeDefined();
  });

  it('says too many requests under the title at the fourth ask in a day', async () => {
    for (let asks = 0; asks < 3; asks++) {
      if (asks === 0) await page('?page=start', 'Get back in without your authenticator');
      else fireEvent.click(screen.getByRole('link', { name: 'Back' }));
      await screen.findByRole('heading', { name: 'Get back in without your authenticator' });
      fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));
      await wait();
      await screen.findByRole('heading', { name: 'Enter both codes' });
    }

    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Get back in without your authenticator' });
    fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));
    await wait();
    expect(screen.getByText('Too many requests')).toBeDefined();
  });

  it('counts every ask toward the fourth, through the code page and back', async () => {
    await page('?page=start', 'Get back in without your authenticator');
    for (let asks = 0; asks < 3; asks++) {
      fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));
      await wait();
      await screen.findByRole('heading', { name: 'Enter both codes' });
      fireEvent.click(screen.getByRole('link', { name: 'Back' }));
      await screen.findByRole('heading', { name: 'Get back in without your authenticator' });
      fireEvent.click(screen.getByRole('link', { name: 'Back' }));
      await screen.findByRole('heading', { name: 'Enter your code' });
      fireEvent.click(
        screen.getByRole('link', { name: 'Lost your authenticator and your recovery codes?' }),
      );
      await screen.findByRole('heading', { name: 'Get back in without your authenticator' });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));
    await wait();
    expect(screen.getByText('Too many requests')).toBeDefined();
  });

  it('asks for only the email’s code without a verified phone, and both make the ask', async () => {
    await page('?page=codes', 'Enter both codes');
    fireEvent.click(screen.getByRole('switch', { name: /no verified phone/ }));
    expect(screen.getByRole('heading', { name: 'Enter the code' })).toBeDefined();
    expect(screen.queryByLabelText('Code from WhatsApp')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: /no verified phone/ }));
    type('Code from the email', SAMPLE.code);
    type('Code from WhatsApp', '000000');
    fireEvent.click(screen.getByRole('button', { name: 'Ask to get back in' }));
    await wait();
    expect(screen.getByText(/newest WhatsApp message/)).toBeDefined();

    type('Code from WhatsApp', SAMPLE.code);
    fireEvent.click(screen.getByRole('button', { name: 'Ask to get back in' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Waiting for your organisation' })).toBeDefined();
  });

  it('waits with no Back, and finds the demo’s answer at the next look, 20 seconds on', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Demo: Turn down' }));
    await wait(5000);
    expect(screen.getByRole('heading', { name: 'Waiting for your organisation' })).toBeDefined();
    await wait(20_000);
    expect(screen.getByRole('heading', { name: 'Your request was turned down' })).toBeDefined();
  });

  it('asks before cancelling, Keep waiting first, and keeps the request waiting (sc-29957)', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel your request?' });
    expect(within(dialog).getByText('You’ll need to start again to get back in.')).toBeDefined();
    expect(document.activeElement).toBe(
      within(dialog).getByRole('button', { name: 'Keep waiting' }),
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep waiting' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Waiting for your organisation' })).toBeDefined();
  });

  it('keeps waiting on Escape, as Keep waiting does (sc-29957)', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    expect(screen.getByRole('alertdialog', { name: 'Cancel your request?' })).toBeDefined();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Waiting for your organisation' })).toBeDefined();
  });

  it('closes the dialog and shows an answer found while it is open (sc-29957)', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    fireEvent.click(screen.getByRole('button', { name: 'Demo: Confirm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    expect(screen.getByRole('alertdialog', { name: 'Cancel your request?' })).toBeDefined();
    await wait(20_000);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Two-factor is off' })).toBeDefined();
  });

  it('cancels the request once confirmed and says nothing changed', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel your request?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel the request' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Request cancelled' })).toBeDefined();
    expect(screen.getByText(/^Nothing changed/)).toBeDefined();
  });

  it.each([
    ['ended', 'Your request ended', 'Ask again'],
    ['replaced', 'A newer request replaced this one', 'Start again'],
  ])('offers to start over when the request %s', async (ending, title, again) => {
    await page(`?page=${ending}`, title);
    fireEvent.click(screen.getByRole('link', { name: again }));
    expect(
      await screen.findByRole('heading', { name: 'Get back in without your authenticator' }),
    ).toBeDefined();
  });

  it('signs in from Two-factor is off with the email filled, then asks to set it up again', async () => {
    await page('?page=off', 'Two-factor is off');
    fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Sign in' });
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(SAMPLE.email);

    type('Password', SAMPLE.password);
    await press();
    await screen.findByRole('heading', { name: 'Set up two-factor again' });
    expect(screen.getByText(/Your account › Security/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Not now' })).toBeDefined();
  });

  it('does nothing on This wasn’t you? until the button, then says it is done', async () => {
    await page('?page=not-me', 'This wasn’t you?');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel and sign out everywhere' }));
    await wait();
    expect(screen.getByRole('heading', { name: 'Cancelled and signed out' })).toBeDefined();
  });

  it('says a refused passkey until Use a passkey, and pauses after the fifth with a code still offered (sc-86885)', async () => {
    await page('?page=passkey&state=refused', P.waitTitle);
    expect(screen.getByText(P.refused).closest('[role="alert"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: P.useCode })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: P.usePasskey }));
    expect(screen.queryByText(P.refused)).toBeNull();

    for (let refusal = 2; refusal <= TRIES; refusal += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Demo: a passkey that does not work' }));
      if (refusal < TRIES) {
        expect(screen.getByText(P.refused)).toBeDefined();
        fireEvent.click(screen.getByRole('button', { name: P.usePasskey }));
      }
    }

    expect(screen.getByText(P.pausedTitle)).toBeDefined();
    expect(screen.queryByText(P.refused)).toBeNull();
    expect(screen.getByRole('button', { name: /^Try again at \d{2}:\d{2}$/ })).toBeDefined();
    expect(screen.getByRole('button', { name: P.useCode })).toBeDefined();
  });
});

describe('the demo’s lost authenticator counts one code, and says when a cancel fails (sc-30737)', () => {
  beforeEach(() => {
    inEnvironment('development');
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  async function wait(ms = 1000): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(ms));
  }

  async function page(query: string, title: string) {
    at(`/demo/two-factor${query}`);
    await screen.findByRole('heading', { level: 1, name: title });
  }

  const NOT_CANCELLED = 'Not cancelled. Your request is still waiting. Try again.';

  it('lists every new state on the demo home', async () => {
    const section = await demoHome('27 · Sign in · desktop polish');

    for (const name of [
      'Start, no verified phone',
      'Sending the code',
      'The email’s code expired',
      'The email’s code, five wrong tries',
      'Both codes expired',
      'Both codes, five wrong tries',
      'Not cancelled',
    ]) {
      expect(within(section).getByRole('link', { name })).toBeDefined();
    }
  });

  it('says one code on the start page with no verified phone, and sends the code', async () => {
    await page('?page=start&state=email-only', 'Get back in without your authenticator');
    expect(screen.getByText(`We send a code to ${SAMPLE.email}.`)).toBeDefined();
    expect(screen.getByText('You enter the code here.')).toBeDefined();
    expect(screen.queryByText('You enter the codes here.')).toBeNull();

    const send = screen.getByRole('button', { name: 'Send the code' });
    fireEvent.click(send);
    expect(send.textContent).toBe('Sending the code…');
    expect(send.getAttribute('aria-busy')).toBe('true');
    await wait();
    expect(await screen.findByRole('heading', { name: 'Enter the code' })).toBeDefined();
  });

  it('keeps two codes on the start page with a verified phone', async () => {
    await page('?page=start&state=email-only', 'Get back in without your authenticator');
    fireEvent.click(screen.getByRole('switch', { name: /no verified phone/ }));

    expect(screen.getByText(/if your number is verified\.$/)).toBeDefined();
    expect(screen.getByText('You enter the codes here.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));
    expect(screen.getByRole('button', { name: 'Sending the codes…' })).toBeDefined();
  });

  it('holds the button sending at its own link', async () => {
    await page('?page=start&state=email-only-sending', 'Get back in without your authenticator');
    const send = screen.getByRole('button', { name: 'Sending the code…' });
    expect(send.getAttribute('aria-busy')).toBe('true');

    fireEvent.click(send);
    await wait();
    expect(
      screen.getByRole('heading', { name: 'Get back in without your authenticator' }),
    ).toBeDefined();
  });

  it('says the one code has expired, and Send a new code brings the field back', async () => {
    await page('?page=codes&state=email-only-expired', 'Enter the code');
    expect(screen.getByText('That code has expired')).toBeDefined();
    expect(
      screen.getByText(
        'Codes only work for a while. Send a new one and use the code in the newest email.',
      ),
    ).toBeDefined();
    expect(screen.queryByLabelText('Code from the email')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await wait();
    expect(screen.queryByText('That code has expired')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Code from the email'));
  });

  it('says the one code no longer works at the fifth wrong try', async () => {
    await page('?page=codes&state=email-only', 'Enter the code');
    for (let tries = 0; tries < TRIES; tries++) {
      expect(screen.queryByText('Too many wrong tries')).toBeNull();
      type('Code from the email', '000000');
      fireEvent.click(screen.getByRole('button', { name: 'Ask to get back in' }));
      await wait();
    }

    expect(screen.getByText('Too many wrong tries')).toBeDefined();
    expect(
      screen.getByText('That code no longer works. Send a new one to carry on.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeDefined();
  });

  it.each([
    [
      'expired',
      'Those codes have expired',
      'Codes only work for a while. Send new ones and use the codes in the newest email and WhatsApp message.',
    ],
    ['exhausted', 'Too many wrong tries', 'Those codes no longer work. Send new ones to carry on.'],
  ])('keeps both codes’ words when %s with a verified phone', async (state, title, body) => {
    await page(`?page=codes&state=${state}`, 'Enter both codes');
    expect(screen.getByText(title)).toBeDefined();
    expect(screen.getByText(body)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Send new codes' })).toBeDefined();
  });

  it('keeps the dialog open with the line when Soirely cannot be reached', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    fireEvent.click(screen.getByRole('switch', { name: /can’t be reached/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel your request?' });
    const focused = document.activeElement;

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel the request' }));
    await wait();
    expect(within(dialog).getByRole('alert').textContent).toContain(NOT_CANCELLED);
    expect(document.activeElement).toBe(focused);
    expect(screen.getByRole('heading', { name: 'Waiting for your organisation' })).toBeDefined();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel the request' }));
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await wait();
    expect(within(dialog).getByRole('alert').textContent).toContain(NOT_CANCELLED);
  });

  it('hides the line on the next press, and cancels once Soirely answers', async () => {
    await page('?page=waiting&state=not-cancelled', 'Waiting for your organisation');
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel your request?' });
    expect(within(dialog).getByRole('alert').textContent).toContain(NOT_CANCELLED);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel the request' }));
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await wait();
    expect(screen.getByRole('heading', { name: 'Request cancelled' })).toBeDefined();
  });

  it('closes on Escape after a cancel that failed, with the request still waiting', async () => {
    await page('?page=waiting&state=not-cancelled', 'Waiting for your organisation');
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText(NOT_CANCELLED)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Waiting for your organisation' })).toBeDefined();
  });

  it('shows the answer at once when the request was answered before the cancel arrived', async () => {
    await page('?page=waiting', 'Waiting for your organisation');
    fireEvent.click(screen.getByRole('button', { name: 'Demo: Turn down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel your request?' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel the request' }));
    await wait();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText(NOT_CANCELLED)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Your request was turned down' })).toBeDefined();
  });
});

describe('the demo’s other ways in (sc-29062)', () => {
  beforeEach(() => {
    inEnvironment('development');
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  async function wait(): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  async function page(query: string, title: string) {
    const router = at(`/demo/ways-in${query}`);
    await screen.findByRole('heading', { level: 1, name: title });

    return router;
  }

  it('lists the board on the demo home, with its organisation and inviter', async () => {
    const section = await demoHome('27 · Sign in · desktop polish');

    expect(within(section).getByRole('heading', { name: 'Other ways in · desktop' })).toBeDefined();
    expect(within(section).getByRole('heading', { name: 'An invitation' })).toBeDefined();
    expect(within(section).getByText(`${SAMPLE.inviter}, ${SAMPLE.role}`)).toBeDefined();
    expect(within(section).getByRole('link', { name: /Cooling off/ })).toBeDefined();
  });

  it('offers both ways in on a request link signed out, with the header’s end empty', async () => {
    await page('', 'Ask to join Ire Events');

    expect(screen.getByText('Request link')).toBeDefined();
    const ways = screen.getAllByRole('link').map((link) => link.textContent);
    expect(ways.indexOf('Sign in')).toBeLessThan(ways.indexOf('Create an account'));
    expect(screen.queryByRole('link', { name: 'Sign out' })).toBeNull();
    expect(screen.queryByText('New to Soirely?')).toBeNull();
  });

  it('counts the message live, refuses one over 500, and says the request went', async () => {
    await page('?page=ask&state=signed-in', 'Ask to join Ire Events');
    expect(screen.getByRole('link', { name: 'Sign out' })).toBeDefined();
    expect(screen.getByText('0 of 500 characters.')).toBeDefined();

    type('Message', 'x'.repeat(501));
    expect(screen.getByText('501 of 500 characters.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(screen.getByText('Keep your message to 500 characters or fewer.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Message'));

    type('Message', 'Hi Ade, it’s Folake from the Lagos team.');
    expect(screen.getByText('40 of 500 characters.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join' }));
    await wait();
    expect(screen.getByText('Your request has gone to Ire Events')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Continue' })).toBeDefined();
  });

  it('says a dead link once, with one way on', async () => {
    await page('?page=ask&state=dead', 'This link does not work');

    expect(screen.getByText('Ask the organisation for a new one.')).toBeDefined();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to Soirely' })).toBeDefined();
  });

  it('joins from an invitation signed out, with the address fixed', async () => {
    await page('?page=invitation', 'Join Ire Events');
    expect(screen.getByText('Already have an account?')).toBeDefined();
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    expect(email.value).toBe(SAMPLE.email);
    expect(email.readOnly).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Create account and join' }));
    expect(screen.getByText('Enter your full name.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Full name'));

    type('Full name', SAMPLE.name);
    type('Password', SAMPLE.password);
    fireEvent.click(screen.getByRole('button', { name: 'Create account and join' }));
    await wait();
    expect(await screen.findByRole('heading', { name: 'You are in' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open Ire Events' })).toBeDefined();
  });

  it('works the pressed answer and holds the other', async () => {
    await page('?page=invitation&state=signed-in', 'Join Ire Events?');

    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(screen.getByRole('button', { name: 'Declining…' })).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Accept and join' }).getAttribute('aria-disabled'),
    ).toBe('true');

    await wait();
    expect(await screen.findByRole('heading', { name: 'Invitation declined' })).toBeDefined();
  });

  it.each([
    ['expired', 'This invitation has expired'],
    ['withdrawn', 'This invitation was withdrawn'],
    ['declined', 'Already declined'],
    ['not-yours', 'This invitation is for someone else'],
    ['deleted', 'This organisation is gone'],
  ])('refuses %s with the title, and a line that does not repeat it', async (state, title) => {
    await page(`?page=invitation&state=${state}`, title);

    const line = document.querySelector('.demo-heading .demo-muted')?.textContent ?? '';
    expect(line).not.toBe('');
    expect(line.includes(title)).toBe(false);
  });

  it('offers Sign out on an invitation that is not yours', async () => {
    await page('?page=invitation&state=not-yours', 'This invitation is for someone else');

    fireEvent.click(screen.getByRole('link', { name: `Sign out and use ${SAMPLE.email}` }));
    expect(await screen.findByRole('heading', { name: 'Join Ire Events' })).toBeDefined();
  });

  it('holds the organisation fields and Save until the company offer is answered', async () => {
    await page('?page=details&state=company', 'A few details');

    expect(screen.getByText('Ire Events uses Soirely')).toBeDefined();
    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save and continue' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Start my own organisation' }));
    expect(screen.getByLabelText('Organisation name')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /^Ask to join an organisation at/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join Ire Events' }));
    await wait();
    expect(
      await screen.findByRole('heading', { name: 'Waiting for Ire Events to approve you' }),
    ).toBeDefined();
    expect(screen.getByText(`Waiting for approval · asked ${SAMPLE.askedOn}`)).toBeDefined();
  });

  it('answers a waiting invitation on the details page, with the fields under it', async () => {
    await page('?page=details&state=invitation', 'A few details');

    expect(screen.getByText('Or start your own organisation')).toBeDefined();
    expect(screen.getByLabelText('Organisation name')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Accept and join' }));
    await wait();
    expect(await screen.findByRole('heading', { name: 'You are in' })).toBeDefined();
  });

  it('draws the waiting invitation as the built row: a dashed tile, and Works until on its own line', async () => {
    await page('?page=details&state=invitation', 'A few details');

    const until = screen.getByText(`Works until ${SAMPLE.invitedUntil}`);
    const row = until.closest('.demo-organisation') as HTMLElement;
    expect(
      within(row).getByText(`Invitation from ${SAMPLE.inviter} · ${SAMPLE.role}`),
    ).toBeDefined();
    expect(row.querySelector('.org-tile')?.classList.contains('org-tile-invited')).toBe(true);
  });

  it('holds the invitation’s answers while Save and continue is saving', async () => {
    await page('?page=details&state=invitation', 'A few details');
    type('Organisation name', SAMPLE.organisation);
    type('Mobile number', SAMPLE.number);

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    const accept = screen.getByRole('button', { name: 'Accept and join' });
    expect(accept.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(accept);

    expect(screen.queryByText('Joining…')).toBeNull();
    await wait();
    expect(screen.queryByRole('heading', { name: 'You are in' })).toBeNull();
  });

  it('says Google signed in under the title, with no Back', async () => {
    await page('?page=details&state=google', 'A few details');

    expect(screen.getByText('Signed in with Google')).toBeDefined();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe(SAMPLE.name);
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
  });

  it('opens Apple’s first sign-in with Full name empty and focused', async () => {
    await page('?page=details&state=apple', 'A few details');

    expect(screen.getByText('Signed in with Apple')).toBeDefined();
    const name = screen.getByLabelText('Full name') as HTMLInputElement;
    expect(name.value).toBe('');
    expect(document.activeElement).toBe(name);
  });
});

describe('the signed-out frame’s foot and ways out (sc-29561)', () => {
  beforeEach(() => {
    inEnvironment('development');
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  const TODAY = { level: 1, name: 'Good morning, Folake' } as const;

  async function open(path: string, title: string): Promise<void> {
    at(path);
    await screen.findByRole('heading', { level: 1, name: title });
  }

  async function wait(): Promise<void> {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  it('keeps the column’s own 24 px under its last part, on every page of the frame', () => {
    const css = readFileSync(join(import.meta.dirname, 'demo.css'), 'utf8');
    const rules = [...css.matchAll(/\n(\.demo-page-main[^{]*)\{([^}]*)\}/gu)];

    expect(rules.find(([, selector]) => selector?.trim() === '.demo-page-main')?.[2]).toMatch(
      /padding: 88px var\(--spaceXl\) var\(--space3xl\);/u,
    );
    for (const [, selector, body] of rules.filter(([, s]) => s?.trim() !== '.demo-page-main')) {
      expect(body, selector).not.toMatch(/padding(-bottom|-block)?:/u);
    }
    expect(readFileSync(join(import.meta.dirname, '../tokens.css'), 'utf8')).toMatch(
      /--space3xl: 24px;/u,
    );
  });

  it.each([
    [
      '/demo/create-account?page=phone&state=verified',
      'Number verified',
      'button',
      'Continue to Soirely',
    ],
    ['/demo/create-account?page=phone', 'Check your messages', 'link', 'Carry on without it'],
    ['/demo/ways-in?page=invitation&state=joined', 'You are in', 'link', 'Open Ire Events'],
    ['/demo/ways-in?page=ask&state=member', 'Ask to join Ire Events', 'link', 'Open Ire Events'],
    [
      '/demo/ways-in?page=invitation&state=answered',
      'Invitation declined',
      'link',
      'Go to Soirely',
    ],
    [
      '/demo/ways-in?page=invitation&state=expired',
      'This invitation has expired',
      'link',
      'Go to Soirely',
    ],
    [
      '/demo/ways-in?page=invitation&state=withdrawn',
      'This invitation was withdrawn',
      'link',
      'Go to Soirely',
    ],
    ['/demo/ways-in?page=invitation&state=declined', 'Already declined', 'link', 'Go to Soirely'],
    [
      '/demo/ways-in?page=invitation&state=deleted',
      'This organisation is gone',
      'link',
      'Go to Soirely',
    ],
  ] as const)('lands %s on Today, signed in', async (path, title, role, name) => {
    await open(path, title);

    fireEvent.click(screen.getByRole(role, { name }));
    expect(await screen.findByRole('heading', TODAY)).toBeDefined();
    expect(screen.queryByText('New to Soirely?')).toBeNull();
  });

  it('refuses an invitation to a phone-only account until it adds the email (sc-4235)', async () => {
    await open('/demo/ways-in?page=invitation&state=no-email', 'Add your email address first');

    expect(
      screen.getByText(
        `This invitation is for ${SAMPLE.email}. Add that address to your account and verify it, then accept the invitation.`,
      ),
    ).toBeDefined();
    expect(screen.getByText('+44 ••• ••• 0142')).toBeDefined();
    expect(screen.queryByText(SAMPLE.email, { selector: 'span' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Add an email address' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your account' })).toBeDefined();
  });

  it('lands A few details saved with no number on Today', async () => {
    await open('/demo/create-account?page=details', 'A few details');
    type('Organisation name', SAMPLE.organisation);

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await wait();
    expect(await screen.findByRole('heading', TODAY)).toBeDefined();
  });

  it.each(['sent', 'asked', 'cooling'])(
    'lands Continue on %s on Waiting, as the asker is not a member yet',
    async (state) => {
      await open(`/demo/ways-in?page=ask&state=${state}`, 'Ask to join Ire Events');

      fireEvent.click(screen.getByRole('link', { name: 'Continue' }));
      expect(
        await screen.findByRole('heading', { name: 'Waiting for Ire Events to approve you' }),
      ).toBeDefined();
      expect(screen.getByRole('link', { name: 'Sign out' })).toBeDefined();
    },
  );

  it('lands Google and Apple on Create your account on their first sign-in pages', async () => {
    await open('/demo/create-account', 'Create your account');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    await wait();
    expect(await screen.findByText('Signed in with Google')).toBeDefined();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe(SAMPLE.name);
  });

  it('lands Apple with no name on its first sign-in page, Full name empty', async () => {
    await open('/demo/create-account', 'Create your account');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Apple' }));
    await wait();
    expect(await screen.findByText('Signed in with Apple')).toBeDefined();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('');
  });

  it('opens Today for the old stand-in’s address, typed by hand', async () => {
    at('/demo/signed-in');

    expect(await screen.findByRole('heading', TODAY)).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Signed in' })).toBeNull();
  });

  it('offers neither way in a stand-in’s header, as any page opens them', async () => {
    await open('/demo/later?screen=security', 'Your account › Security');
    expect(screen.queryByText('New to Soirely?')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toBeDefined();
  });
});

describe('Today at a desk (sc-29092)', () => {
  beforeEach(() => inEnvironment('development'));

  async function today(moment: string) {
    const router = at(`/demo/today?moment=${moment}`);
    await screen.findByRole('navigation', { name: 'Soirely' });

    return router;
  }

  it('opens a planning day with Needs you first, its overdue row in words, and a button only where a row has an action', async () => {
    await today('plan');

    expect(screen.getByRole('heading', { level: 1, name: 'Good morning, Folake' })).toBeDefined();
    expect(screen.getByText('5 things need you.')).toBeDefined();
    const needs = screen.getByRole('region', { name: 'Needs you' });
    expect(within(needs).getByRole('heading', { name: 'Needs you, 5 things' })).toBeDefined();
    const rows = within(needs).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(within(rows[0] as HTMLElement).getByText('3 days overdue')).toBeDefined();
    expect(needs.querySelectorAll('.today-act.is-primary')).toHaveLength(1);
    expect(within(needs).getAllByRole('link')).toHaveLength(4);
    expect(
      within(needs)
        .getByRole('link', { name: 'Open the kitchen sheet, Ire Events end-of-year party' })
        .getAttribute('href'),
    ).toBe('/demo/events/evt-party-2/kitchen');
    const band = rows.find((row) => within(row).queryByText('Pay the band’s balance') != null);
    expect(band && within(band).queryByRole('link')).toBeNull();
    expect(
      within(needs).getByRole('button', {
        name: 'Give final numbers to the kitchen, Ire Events end-of-year party, 3 days overdue',
      }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'New event' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-current')).toBe('page');
  });

  it('opens the planning day with the party’s invitations not sent, from the demo home', async () => {
    const section = await demoHome('29 · Today · where signing in lands');
    const link = within(section).getByRole('link', {
      name: /A planning day, invitations not sent/,
    });
    expect(link.getAttribute('href')).toBe('/demo/today?moment=plan&invites=none');

    fireEvent.click(link);
    await screen.findByRole('navigation', { name: 'Soirely' });

    expect(screen.getByText('Invitations not sent')).toBeDefined();
    expect(screen.queryByText('Send the invitations')).toBeNull();
  });

  it('opens an event starting later today as a planning day, from the demo home', async () => {
    const section = await demoHome('29 · Today · where signing in lands');
    const link = within(section).getByRole('link', {
      name: /A planning day, the event starts later today/,
    });
    expect(link.getAttribute('href')).toBe('/demo/today?moment=plan&starts=later');

    fireEvent.click(link);
    await screen.findByRole('navigation', { name: 'Soirely' });

    expect(screen.getByText('Ire Events end-of-year party starts today at 19:00.')).toBeDefined();
    expect(screen.getByText('The party starts')).toBeDefined();
  });

  it('draws events sharing days in rows, from the demo home (sc-37302)', async () => {
    const section = await demoHome('29 · Today · where signing in lands');
    const link = within(section).getByRole('link', {
      name: /A planning day, events sharing days in rows/,
    });
    expect(link.getAttribute('href')).toBe('/demo/today?moment=plan&week=rows');

    fireEvent.click(link);
    await screen.findByRole('navigation', { name: 'Soirely' });

    const week = screen.getByRole('region', { name: 'This week' });
    const rows = [...week.querySelectorAll('.today-bar-row')].map((row) =>
      [...row.querySelectorAll('.today-bar-name')].map((name) => name.textContent),
    );
    expect(rows).toEqual([
      ['Adaeze & Tunde’s wedding', 'Ire Events end-of-year party'],
      ['Ireti at 40'],
    ]);
    expect(screen.getByText('The wedding starts today at 18:00.')).toBeDefined();
  });

  it('says what a press opens, and ⌘K opens search', async () => {
    await today('plan');

    fireEvent.click(screen.getByRole('button', { name: /^New event/ }));
    expect(screen.getByText('Create an event has its own design.')).toBeDefined();

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(screen.getByRole('dialog', { name: 'Search' })).toBeDefined();
  });

  it('opens a row’s event from the row (sc-61015)', async () => {
    const router = at('/demo/today?moment=plan&needs=one');
    await screen.findByRole('navigation', { name: 'Soirely' });

    expect(screen.getByText('1 thing needs you.')).toBeDefined();
    const needs = screen.getByRole('region', { name: 'Needs you' });
    expect(within(needs).getByRole('heading', { name: 'Needs you, 1 thing' })).toBeDefined();
    fireEvent.click(
      within(needs).getByRole('button', {
        name: 'Give final numbers to the kitchen, Adaeze & Tunde’s wedding, Due today',
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4'));
  });

  it('opens Kitchen sheet from a row’s button (sc-61015)', async () => {
    const router = at('/demo/today?moment=plan&needs=one');
    await screen.findByRole('navigation', { name: 'Soirely' });

    fireEvent.click(
      screen.getByRole('link', { name: 'Open the kitchen sheet, Adaeze & Tunde’s wedding' }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4/kitchen'),
    );
  });

  it('leads with the overdue rows in every form (sc-61015)', async () => {
    await today('plan&needs=overdue');

    const rows = within(screen.getByRole('region', { name: 'Needs you' })).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('.today-due')?.textContent)).toEqual([
      '2 days overdue',
      '1 day overdue',
      'Overdue',
      'Due tomorrow',
      'Due Thu, Nov 5',
    ]);
  });

  it('shows the tick and no cover line when nothing needs you (sc-61015)', async () => {
    await today('plan&needs=none');

    expect(screen.getByText('Nothing needs you')).toBeDefined();
    expect(screen.getByText('You’re up to date on every event.')).toBeDefined();
    expect(screen.queryByText(/needs? you\./)).toBeNull();
  });

  it('shows only what the product can say, built now', async () => {
    await today('planNow');

    expect(screen.queryByRole('region', { name: 'Needs you' })).toBeNull();
    expect(screen.getByText('The wedding starts on Thursday.')).toBeDefined();
    expect(screen.queryByText(/replied/)).toBeNull();
  });

  it('makes the banner Now on the event day, with the run of show and Next alone', async () => {
    await today('day');

    expect(screen.getByRole('heading', { level: 1, name: 'Drinks reception' })).toBeDefined();
    expect(screen.getByText('Live now')).toBeDefined();
    expect(screen.getByText('until 17:30')).toBeDefined();
    expect(document.querySelector('.tn-figure')?.textContent).toBe(
      '10 min behind10 minutes behind',
    );
    expect(
      screen.getByText('Guests take their seats', { selector: '.today-next-what' }),
    ).toBeDefined();
    expect(document.querySelector('.today-now .today-arrived')).toBeNull();
    expect(
      screen.getByRole('img', {
        name: '15:00 Photos, done; 16:00 Drinks reception, now; 17:20 Guests take their seats, next; 18:00 Dinner is served, still to come; 19:30 Speeches, still to come; 21:00 Cake cutting, still to come',
      }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Open run of show' })).toBeDefined();
  });

  it.each([
    ['over', 'Drinks reception', '12 min over', '22 min behind'],
    ['open', 'Speeches', null, 'On time'],
    ['last', 'First dance', 'until 22:05', 'Last item under way'],
    ['between', 'Nothing is on', null, '18 min behind'],
    ['before', 'Nothing is on', null, 'On time'],
    ['done', 'That’s everything.', null, null],
  ])('draws Now %s', async (state, headline, until, figure) => {
    await today(`day&now=${state}`);
    const now = document.querySelector('.today-now');

    expect(screen.getByRole('heading', { level: 1, name: headline })).toBeDefined();
    const line = now?.querySelector('.today-now-until');

    expect((line?.querySelector('[aria-hidden]') ?? line)?.textContent ?? null).toBe(until);
    expect(now?.querySelector('.tn-figure [aria-hidden]')?.textContent ?? null).toBe(figure);
    expect(now?.querySelector('.tn-next') == null).toBe(state === 'last' || state === 'done');
    expect(screen.getByRole('button', { name: 'Open run of show' })).toBeDefined();
  });

  it('says the minutes over in full to a screen reader', async () => {
    await today('day&now=over');

    expect(document.querySelector('.today-now-until .visually-hidden')?.textContent).toBe(
      '12 minutes over',
    );
  });

  it('draws Now long, the 120-character title whole in the heading', async () => {
    await today('day&now=long');

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Drinks reception on the garden terrace with the string quartet, canapés from the Peckham kitchen and the first photographs',
      }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Open run of show' })).toBeDefined();
  });

  it('opens the run of show from Now on the event day', async () => {
    const router = await today('day');

    fireEvent.click(screen.getByRole('button', { name: 'Open run of show' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(/^\/demo\/events\/[^/]+\/night$/),
    );
  });

  it('opens the event from Now, built now', async () => {
    await today('dayNow');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Adaeze & Tunde’s wedding' }),
    ).toBeDefined();
    expect(screen.getByText('Ends tomorrow, Sat, Nov 7 at 15:00')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Open the event' })).toBeDefined();
  });

  it('says so when nothing needs you and nothing is on', async () => {
    await today('quiet');

    expect(screen.getByText('Nothing needs you')).toBeDefined();
    expect(screen.getByText('Nothing on this week')).toBeDefined();
    expect(
      screen.getByRole('button', { name: /^Next up Ire Events end-of-year party/ }),
    ).toBeDefined();
  });

  it('shows a first run how to start, with no events and no New event', async () => {
    await today('first');

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome, Folake' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Set up your first event' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Start your first event' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'New event' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Your events' })).toBeNull();
  });

  it('tells a role without Create events why a first run has nothing to start', async () => {
    await today('firstAsk');

    expect(screen.getByRole('heading', { name: 'Set up your first event' })).toBeDefined();
    expect(screen.getByText('Make it live')).toBeDefined();
    expect(screen.getByText(/Ask an owner if you need to create one/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Ana Souza, Member' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Start your first event' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New event' })).toBeNull();
  });

  it('opens a planning day for a moment it does not know', async () => {
    await today('nope');

    expect(screen.getByRole('region', { name: 'Needs you' })).toBeDefined();
  });
});

describe('Settings at a desk (sc-29708)', () => {
  beforeEach(() => inEnvironment('development'));

  async function settings(path: string) {
    at(path);
    await screen.findByRole('navigation', { name: 'Settings' });
  }

  it('selects Settings in the sidebar and opens Members beside the list', async () => {
    await settings('/demo/settings');

    const list = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(list).getByRole('link', { name: 'Members' }).getAttribute('aria-current')).toBe(
      'page',
    );
    const side = screen.getByRole('navigation', { name: 'Soirely' });
    expect(within(side).getByRole('link', { name: 'Settings' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(within(side).getByRole('link', { name: 'Today' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Members' })).toBeDefined();
  });

  it('draws every section as a link, and has no Roles', async () => {
    await settings('/demo/settings');

    const list = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
    expect(within(list).queryByText('Roles')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Members' })).toBeDefined();
  });

  it('names who is looking at the sidebar’s foot', async () => {
    await settings('/demo/settings?as=julien');
    expect(screen.getByRole('button', { name: 'Julien Moreau, Admin' })).toBeDefined();
  });

  it('lists no Members and no Roles for a member', async () => {
    await settings('/demo/settings?as=ana');

    const list = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(list).queryByRole('link', { name: 'Members' })).toBeNull();
    expect(within(list).queryByRole('link', { name: 'Roles' })).toBeNull();
    expect(within(list).getByRole('link', { name: 'General' })).toBeDefined();
  });

  it('counts the people and answers the first request from the card', async () => {
    await settings('/demo/settings');
    expect(screen.getByText('7 people · 1 waiting')).toBeDefined();

    const answer = screen.getByRole('button', { name: 'Answer Lucía Gómez' });
    answer.focus();
    fireEvent.click(answer);
    expect(screen.getByRole('dialog', { name: 'Lucía’s request' })).toBeDefined();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(answer));
  });

  it('approves a request with the role picked and says who joined', async () => {
    await settings('/demo/settings/members?state=request');

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(screen.getByText('Lucía Gómez joined as Member')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'See Lucía Gómez' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Lucía Gómez' })).toBeDefined();
  });

  it('asks before turning a request down', async () => {
    await settings('/demo/settings/members?state=request');

    fireEvent.click(screen.getByRole('button', { name: 'Turn down the request…' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Turn down Lucía Gómez?' })).getByRole(
        'button',
        { name: 'Turn down' },
      ),
    );
    expect(screen.getByText('You turned down Lucía Gómez')).toBeDefined();
  });

  it('opens a person from their row and changes their role', async () => {
    await settings('/demo/settings');

    fireEvent.click(screen.getByRole('button', { name: /^Priya Shah/u }));
    expect(screen.getByRole('heading', { level: 1, name: 'Priya Shah' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change role' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Admin/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Priya Shah is now Admin.')).toBeDefined();
  });

  it('steps back from the proof to the role, where Cancel asks before it drops Owner', async () => {
    await settings('/demo/settings');

    fireEvent.click(screen.getByRole('button', { name: /^Priya Shah/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Change role' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Owner/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('dialog', { name: 'Make Priya an owner' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('dialog', { name: 'Priya’s role' })).toBeDefined();
    expect((screen.getByRole('radio', { name: /^Owner/u }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('alertdialog', { name: 'Discard your change?' })).toBeDefined();
  });

  it('opens no Members page for a member, even from its link', async () => {
    await settings('/demo/settings/members?as=ana');

    expect(screen.queryByRole('heading', { level: 1, name: 'Members' })).toBeNull();
    expect(screen.queryByText('7 people')).toBeNull();
    expect(
      screen.getByRole('heading', { level: 1, name: 'You do not have access to this' }),
    ).toBeDefined();
  });

  it('offers an admin Admin and Member, and says only an owner makes an owner', async () => {
    await settings('/demo/settings/members?as=julien&state=role');

    const dialog = within(screen.getByRole('dialog', { name: 'Priya’s role' }));
    expect(
      dialog.getAllByRole('radio').map((radio) => radio.closest('label')?.textContent),
    ).toEqual([expect.stringMatching(/^Admin/u), expect.stringMatching(/^Member/u)]);
    expect(dialog.getByText(/^Only an owner makes someone an owner\./u)).toBeDefined();
  });

  it('asks for an address before it sends an invitation', async () => {
    await settings('/demo/settings/members?state=invite');

    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(screen.getByText('Enter their email address.')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'amara.o@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));

    expect(screen.getByText('Invitation sent to amara.o@gmail.com')).toBeDefined();
  });

  it('asks before it drops a half-typed invitation', async () => {
    await settings('/demo/settings/members?state=invite');

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'amara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('answers Roles, retired, with the not-found page', async () => {
    at('/demo/settings/roles');

    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeDefined();
  });

  it('checks a claim to the owner’s place and finds the record the second time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await settings('/demo/settings/members?as=julien&state=claim');

    const claim = within(screen.getByRole('dialog', { name: 'Become the owner' }));
    fireEvent.click(
      within(claim.getByText('TXT').closest('li') as HTMLElement).getByRole('button', {
        name: 'Copy Type',
      }),
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(claim.getAllByRole('button', { name: /^Copy / })).toHaveLength(3);
    expect(screen.queryByText('Type copied.')).toBeNull();

    const check = () => fireEvent.click(claim.getByRole('button', { name: 'Check record' }));
    check();
    expect(screen.getByText('Checking the record')).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(1200));
    expect(screen.getByText(/^We couldn’t find the record yet/u)).toBeDefined();
    check();
    await act(() => vi.advanceTimersByTimeAsync(1200));

    expect(screen.getByText('Record found')).toBeDefined();
  });
});

describe('People on an event at a desk (sc-29915)', () => {
  readAddressesInline();

  beforeEach(() => inEnvironment('development'));

  async function people(state?: string) {
    at(state == null ? '/demo/people' : `/demo/people?state=${state}`);
    await screen.findByRole('heading', { level: 1, name: 'People' });
  }

  function role(name: RegExp): HTMLInputElement {
    return within(screen.getByRole('dialog', { name: 'Role on this event' })).getByRole('radio', {
      name,
    });
  }

  for (const [state, event, id] of [
    [undefined, 'Adaeze & Tunde’s wedding', 'evt-wed-4'],
    ['loading', 'Adaeze & Tunde’s wedding', 'evt-wed-4'],
    ['failed', 'Adaeze & Tunde’s wedding', 'evt-wed-4'],
    ['readOnly', 'Adaeze & Tunde’s wedding', 'evt-wed-4'],
    ['nobody', 'Adaeze & Tunde’s wedding', 'evt-wed-4'],
    ['code', 'Joana & Rui’s wedding', 'evt-joana-rui-2'],
  ] as const) {
    it(`opens ${state ?? 'populated'} under the crumb row, which runs the event page's width with the bell at its end, and People as its only title (sc-69635)`, async () => {
      await people(state);

      const crumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
      expect(within(crumb).getByRole('link', { name: 'Events' }).getAttribute('href')).toBe(
        '/demo/events',
      );
      expect(within(crumb).getByRole('link', { name: event }).getAttribute('href')).toBe(
        `/demo/events/${id}`,
      );
      expect(crumb.querySelector('[aria-current="page"]')?.textContent).toBe('People');
      expect(crumb.parentElement?.querySelector(':scope > .desk-bell')).not.toBeNull();
      expect(crumb.closest('.desk-column')).toBeNull();
      expect(crumb.parentElement?.parentElement?.classList.contains('event-page')).toBe(true);
      expect(
        within(screen.getByRole('main'))
          .getAllByRole('heading', { level: 1 })
          .map((one) => one.textContent),
      ).toEqual(['People']);
    });
  }

  it('saves a role as it is picked, and says so', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await people();

    fireEvent.click(screen.getByRole('button', { name: /^Kemi Okafor/u }));
    fireEvent.click(role(/^Can edit/u));
    const told = within(screen.getByRole('dialog', { name: 'Role on this event' })).getByRole(
      'status',
    );
    expect(told.textContent).toBe('Saving…');
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(screen.getByText('Saved. Kemi Okafor can edit now.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: /Can edit · Bar and drinks/u })).toBeDefined();
  });

  it('waits for the arrow keys to rest, and sends nothing back on the saved role', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await people();

    fireEvent.click(screen.getByRole('button', { name: /^Ana Souza/u }));
    fireEvent.keyDown(role(/^Can edit/u), { key: 'ArrowDown' });
    fireEvent.click(role(/^Can view/u));
    await act(() => vi.advanceTimersByTimeAsync(500));
    fireEvent.keyDown(role(/^Can view/u), { key: 'ArrowDown' });
    fireEvent.click(role(/^Can check guests in/u));
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.queryByText(/^Saved\./u)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(screen.getByText('Saved. Ana Souza can check guests in now.')).toBeDefined();

    fireEvent.keyDown(role(/^Can check guests in/u), { key: 'ArrowUp' });
    fireEvent.click(role(/^Can view/u));
    fireEvent.keyDown(role(/^Can view/u), { key: 'ArrowDown' });
    fireEvent.click(role(/^Can check guests in/u));
    expect(screen.queryByText('Saving…')).toBeNull();
    expect(role(/^Can check guests in/u).disabled).toBe(false);
  });

  it('keeps Lead for members, and tells someone from outside when their access ends', async () => {
    await people();

    fireEvent.click(screen.getByRole('button', { name: /^Sade Bello/u }));
    expect(role(/^Lead/u).disabled).toBe(true);
    expect(screen.getByText('For members of Ire Events only.')).toBeDefined();
    expect(screen.getByText('Their access ends when the event does.')).toBeDefined();
  });

  it('puts the radio back and says why when a role does not save', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await people('roleFails');

    fireEvent.click(screen.getByRole('button', { name: /^Ana Souza/u }));
    fireEvent.click(role(/^Can view/u));
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(screen.getByRole('alert').textContent).toBe(
      'We couldn’t change Ana’s role, so it’s still Can edit. Check your connection and pick again.',
    );
    expect(role(/^Can edit/u).checked).toBe(true);
  });

  it('asks before it removes somebody, then hands focus to Add', async () => {
    await people();

    fireEvent.click(screen.getByRole('button', { name: /^Tom Becker/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));
    const ask = within(
      screen.getByRole('alertdialog', { name: 'Remove Tom Becker from this event?' }),
    );
    fireEvent.click(ask.getByRole('button', { name: 'Remove' }));

    expect(screen.getByText('Tom Becker is off this event.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Tom Becker/u })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Add by name, email or mobile' }),
      ),
    );
  });

  it('adds members by name, with the role picked, and never offers you', async () => {
    await people();

    fireEvent.click(screen.getByRole('button', { name: 'Add by name, email or mobile' }));
    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    expect(add.getByRole('button', { name: 'Add' }).getAttribute('aria-disabled')).toBe('true');
    expect(add.queryByRole('checkbox', { name: /Julien Moreau/u })).toBeNull();
    fireEvent.change(add.getByLabelText('Name, email or mobile number'), {
      target: { value: 'ko' },
    });
    fireEvent.click(add.getByRole('checkbox', { name: /Kofi Mensah/u }));
    fireEvent.click(add.getByRole('radio', { name: /^Can edit/u }));
    fireEvent.click(add.getByRole('button', { name: 'Add' }));

    expect(screen.getByText('Kofi Mensah can edit now.')).toBeDefined();
    expect(screen.getByRole('button', { name: /^Kofi Mensah/u })).toBeDefined();
  });

  it('says nobody matches, and asks before it drops a tick', async () => {
    await people();

    fireEvent.click(screen.getByRole('button', { name: 'Add by name, email or mobile' }));
    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    fireEvent.change(add.getByLabelText('Name, email or mobile number'), {
      target: { value: 'zzz' },
    });
    expect(add.getByText('Nobody in Ire Events matches “zzz”.')).toBeDefined();
    fireEvent.change(add.getByLabelText('Name, email or mobile number'), { target: { value: '' } });
    fireEvent.click(add.getByRole('checkbox', { name: /Folake Adeyemi/u }));
    fireEvent.click(add.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeDefined();
  });

  it('shows a member who can edit the list, read only, with who sees every event', async () => {
    await people('readOnly');

    expect(screen.queryByRole('button', { name: 'Add by name, email or mobile' })).toBeNull();
    expect(within(screen.getByRole('main')).queryByRole('button', { name: /^Priya/u })).toBeNull();
    expect(
      screen.getByText('Only owners, admins and the lead change who’s on this event.'),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Folake Adeyemi and Julien Moreau see every event, as owner and admin of Ire Events.',
      ),
    ).toBeDefined();
  });

  it('shows someone not joined yet without their address to a member who can edit (pm #67966)', async () => {
    await people('readOnly');

    const main = within(screen.getByRole('main'));
    expect(main.getByText('Not joined yet')).toBeDefined();
    expect(main.getByText('Can check guests in · Lighting')).toBeDefined();
    expect(document.body.innerHTML).not.toContain('lagoslights');
  });

  it('lets the lead change everybody but themselves', async () => {
    await people('lead');

    expect(screen.getByRole('button', { name: 'Add by name, email or mobile' })).toBeDefined();
    expect(within(screen.getByRole('main')).queryByRole('button', { name: /^Priya/u })).toBeNull();
    expect(screen.getByRole('button', { name: /^Ana Souza/u })).toBeDefined();
  });

  it('says when nobody is on it yet', async () => {
    await people('nobody');

    expect(screen.getByText('Nobody is on this event yet.')).toBeDefined();
  });

  it('loads the people again from Try again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await people('failed');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status', { name: 'Loading the people on this event…' })).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(1200));

    expect(screen.getByRole('heading', { name: 'On this event' })).toBeDefined();
  });

  it('adds someone from outside by email address, ticked, with a job label (sc-71)', async () => {
    await people('addOutside');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    expect(add.queryByText(/Nobody in Ire Events matches/u)).toBeNull();
    const address = add.getByRole('checkbox', { name: /bisi@lagoslights\.example/u });
    expect((address as HTMLInputElement).checked).toBe(true);
    fireEvent.change(add.getByLabelText('Job label (optional)'), {
      target: { value: 'Lighting' },
    });
    expect(
      add.getByText('What they’re there for, shown beside their name. It grants nothing. 8 of 60.'),
    ).toBeDefined();
    fireEvent.click(add.getByRole('button', { name: 'Add' }));

    expect(screen.getByText('bisi@lagoslights.example can view now.')).toBeDefined();
    expect(
      screen.getByRole('button', { name: /^bisi@lagoslights\.example.*Can view · Lighting/u }),
    ).toBeDefined();
  });

  it('reads a mobile number for the organisation’s country, in E.164 (sc-71)', async () => {
    await people('addMobile');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    fireEvent.click(add.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('+44 7700 900142 can view now.')).toBeDefined();
  });

  it('says half an address is neither, and keeps Add off (sc-71)', async () => {
    await people('addUnusable');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    expect(add.getByText('Nobody in Ire Events matches “bisi@lagos”.')).toBeDefined();
    expect(
      add.getByText('That is not an email address or a mobile number we can use.'),
    ).toBeDefined();
    expect(add.getByRole('button', { name: 'Add' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps Lead for members, and finds by name only under it (sc-71)', async () => {
    await people('addLeadOutside');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    expect(add.getByLabelText('Name')).toBeDefined();
    expect(
      add.getByText('For members of Ire Events only.', { selector: '.desk-empty-title' }),
    ).toBeDefined();
    expect(add.getByText('Pick another role to add someone from outside.')).toBeDefined();
    expect(add.getByRole('button', { name: 'Add' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(add.getByRole('radio', { name: /^Can view/u }));
    expect(add.getByRole('checkbox', { name: /bisi@lagoslights\.example/u })).toBeDefined();
  });

  it('shows the server’s already_a_member for a member’s own address (sc-71)', async () => {
    await people('addMemberAddress');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    fireEvent.click(add.getByRole('button', { name: 'Add' }));
    expect(add.getByText('That person is already a member of this organisation.')).toBeDefined();
    expect(screen.getByRole('dialog', { name: 'Add people' })).toBeDefined();
  });

  it('gives someone from outside a service level from Add people (sc-4002, #93365)', async () => {
    await people('addServiceLevel');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    expect(add.getByText('For the service')).toBeDefined();
    expect(
      (add.getByRole('radio', { name: /^Can work the floor/u }) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(add.getByRole('button', { name: 'Add' }));

    expect(screen.getByText('bisi@lagoslights.example can work the floor now.')).toBeDefined();
    expect(
      screen.getByRole('button', { name: /^bisi@lagoslights\.example.*Can work the floor/u }),
    ).toBeDefined();
  });

  it('offers the service levels only while it sends outside, never to a ticked member (sc-4002)', async () => {
    await people('addOutside');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    expect(add.getByRole('radio', { name: /^Can run the floor/u })).toBeDefined();
    const field = add.getByLabelText('Name, email or mobile number');
    fireEvent.change(field, { target: { value: '' } });
    expect(add.queryByText('For the service')).toBeNull();
    const [member] = add.getAllByRole('checkbox');
    if (member == null) throw new Error('no member offered');
    fireEvent.click(member);
    fireEvent.change(field, { target: { value: 'bisi@lagoslights.example' } });

    const floor = add.getByRole('radio', { name: /^Can work the floor/u }) as HTMLInputElement;
    expect(floor.disabled).toBe(true);
    expect(
      add.getAllByText('For someone from outside only. Untick the members to give it.'),
    ).toHaveLength(3);
  });

  it('keeps members off while a service level is picked (sc-4002)', async () => {
    await people('addServiceLevel');

    const add = within(screen.getByRole('dialog', { name: 'Add people' }));
    fireEvent.change(add.getByLabelText('Name, email or mobile number'), {
      target: { value: '' },
    });
    expect(
      add.getByText('Members take one of the four roles above. Pick one to add them as well.'),
    ).toBeDefined();
    for (const box of add.getAllByRole('checkbox')) {
      expect((box as HTMLInputElement).disabled).toBe(true);
    }
    expect(add.getByRole('button', { name: 'Add' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(add.getByRole('radio', { name: /^Can view/u }));
    expect(add.queryByText('For the service')).toBeNull();
  });
});
