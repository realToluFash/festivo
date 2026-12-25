import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { R } from './redeem.ts';
import { ADULT } from './adultStaff.ts';
import { SAMPLE } from './rules.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

async function redeem(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/redeem?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const adultBox = () => screen.getByRole('checkbox', { name: ADULT.confirm }) as HTMLInputElement;
const confirmAdult = () => fireEvent.click(adultBox());

describe('the 18+ box over Send code (sc-206778)', () => {
  it('meets whoever types a door code, unticked, with the name and the number', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('enter');

    press('Continue');
    await wait(1000);

    expect(screen.getByLabelText('Mobile number')).toBeDefined();
    expect(adultBox().checked).toBe(false);
    expect(adultBox().required).toBe(true);
    expect(screen.queryByText(ADULT.blank)).toBeNull();
  });

  it('sends nothing unticked, keeps both fields, and says why on the box', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('event');

    press('Send code');
    await wait(1000);

    expect(screen.queryByRole('heading', { name: 'Check WhatsApp' })).toBeNull();
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('João Pereira');
    expect((screen.getByLabelText('Mobile number') as HTMLInputElement).value).toBe('912 345 412');
    expect(document.activeElement).toBe(adultBox());
    expect(adultBox().getAttribute('aria-invalid')).toBe('true');
    const line = document.getElementById(adultBox().getAttribute('aria-describedby') ?? '');
    expect(line?.textContent).toBe(ADULT.blank);

    confirmAdult();
    expect(screen.queryByText(ADULT.blank)).toBeNull();
    press('Send code');
    await wait(1000);
    expect(screen.getByRole('heading', { name: 'Check WhatsApp' })).toBeDefined();
  });

  it('keeps focus on the box when the press beats the page’s first focus', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/demo/redeem?state=event'] });
    const pressed = new Promise<void>((done) => {
      const watch = new MutationObserver(() => {
        const send = screen.queryByRole('button', { name: 'Send code' });
        if (send == null) return;
        watch.disconnect();
        fireEvent.click(send);
        done();
      });
      watch.observe(document.body, { childList: true, subtree: true });
    });
    render(<RouterProvider router={router} />);
    await pressed;

    await screen.findByText(ADULT.blank);
    expect(document.activeElement).toBe(adultBox());
  });

  it('says nothing on a box ticked and unticked again until the next press', async () => {
    await redeem('event');
    type('Your name', '');
    confirmAdult();
    press('Send code');
    expect(screen.getByText('Enter your full name.')).toBeDefined();

    confirmAdult();
    expect(adultBox().checked).toBe(false);
    expect(screen.queryByText(ADULT.blank)).toBeNull();

    press('Send code');
    expect(screen.getByText(ADULT.blank)).toBeDefined();
  });

  it('asks again once a phone code comes back to the number', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('code-second-number');

    type('Code from WhatsApp', SAMPLE.code);
    press('Verify');
    await wait(1000);

    expect(adultBox().checked).toBe(false);
    expect(screen.queryByText(ADULT.blank)).toBeNull();
  });

  it('is not asked of someone already signed in', async () => {
    await redeem('join-as');
    expect(screen.queryByRole('checkbox')).toBeNull();

    press('Sign out');
    expect(adultBox().checked).toBe(false);
  });
});

describe('typing a door code in the browser (sc-72)', () => {
  it('checks the code before anything is sent, then shows the event first', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('enter-blank');

    expect(screen.getByText('Enter the door code.')).toBeDefined();
    type('Door code', 'q7km 4x');
    press('Continue');
    expect(screen.getByText('A door code is 8 letters and numbers.')).toBeDefined();
    type('Door code', 'q7km-4xp2');
    press('Continue');
    expect(screen.getByRole('button', { name: 'Continue' }).getAttribute('aria-busy')).toBe('true');
    await wait(1000);

    const title = screen.getByRole('heading', { level: 1, name: 'Joana & Rui’s wedding' });
    expect(
      screen.getByText('Sat, Nov 14 · Lumen Feiras · Can check guests in · Bar and drinks'),
    ).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('gives one refusal for every bad code, as an alert, with focus kept in the field', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('enter');

    type('Door code', 'Q7KM 4XP3');
    press('Continue');
    await wait(1000);

    expect(screen.getByRole('alert').textContent).toBe(
      'That code does not work. Check it with whoever gave it to you.',
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Door code'));
  });

  it('stops at ten tries a minute, and says nothing about the event', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('refused');

    for (let tries = 1; tries < 10; tries += 1) {
      type('Door code', `W3NC 6KP${String(tries)}`);
      press('Continue');
      await wait(1000);
    }

    expect(screen.getByRole('heading', { level: 1, name: 'Too many tries' })).toBeDefined();
    expect(screen.getByText('Try again at 13:32')).toBeDefined();
    expect(screen.queryByText(/Joana/u)).toBeNull();
  });
});

describe('signed out, a name and nothing else (sc-72, until sc-4235)', () => {
  it('asks only a name, then joins with it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('browser-name');

    expect(screen.getByRole('heading', { level: 1, name: 'Joana & Rui’s wedding' })).toBeDefined();
    expect(screen.queryByLabelText('Mobile number')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send code' })).toBeNull();

    press('Join');
    expect(screen.getByText('Enter your full name.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Your name'));
    type('Your name', ' João Pereira ');
    press('Join');
    expect(screen.getByRole('button', { name: 'Joining…' }).getAttribute('aria-busy')).toBe('true');
    await wait(1000);

    const title = screen.getByRole('heading', {
      level: 1,
      name: 'You’re in for Joana & Rui’s wedding · Bar and drinks',
    });
    expect(screen.getByText('Signed in as João Pereira')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('opens a blank name with its line and focus in the field', async () => {
    await redeem('name-blank');

    expect(screen.getByText('Enter your full name.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Your name')));
  });

  it('refuses a code used up while the name was typed, and keeps the name', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('name-used-up');

    expect(screen.getByRole('alert').textContent).toBe(
      'That code does not work. Check it with whoever gave it to you.',
    );
    press('Join');
    await wait(1000);
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('Hugo Faria');
    expect(screen.queryByText('Signed in as Hugo Faria')).toBeNull();
  });
});

describe('a name, a number and the phone code (sc-4235)', () => {
  it('asks for both in the app’s words, then sends the code by WhatsApp', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('event-blank');

    press('Send code');
    expect(screen.getByText('Enter your full name.')).toBeDefined();
    expect(screen.getByText('Enter your mobile number.')).toBeDefined();
    type('Your name', 'João Pereira');
    type('Mobile number', '912 345');
    press('Send code');
    expect(
      screen.getByText('That number looks too short for Portugal. Check it and try again.'),
    ).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Mobile number'));
    type('Mobile number', '912 345 412');
    confirmAdult();
    press('Send code');
    await wait(1000);

    expect(screen.getByRole('heading', { level: 1, name: 'Check WhatsApp' })).toBeDefined();
    expect(screen.getByText('We sent a code to your WhatsApp on +351 912 345 412.')).toBeDefined();
  });

  it('checks the number against the country picked: a +44 mobile sends, a number short for it does not', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('event-blank');

    type('Your name', 'Amelia Hart');
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'US' } });
    type('Mobile number', '912 345 412');
    press('Send code');
    expect(
      screen.getByText('That number looks too short for United States. Check it and try again.'),
    ).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Joana & Rui’s wedding' })).toBeDefined();

    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'GB' } });
    type('Mobile number', '7700 900123');
    confirmAdult();
    press('Send code');
    await wait(1000);

    expect(screen.getByRole('heading', { level: 1, name: 'Check WhatsApp' })).toBeDefined();
    expect(screen.getByText('We sent a code to your WhatsApp on +44 7700 900123.')).toBeDefined();
  });

  it('checks the code only on Verify, never as it is typed (WCAG 3.2.2)', async () => {
    await redeem('code');
    const field = screen.getByLabelText('Code from WhatsApp') as HTMLInputElement;

    expect(field.getAttribute('autocomplete')).toBe('one-time-code');
    expect(field.getAttribute('inputmode')).toBe('numeric');
    type('Code from WhatsApp', '');
    press('Verify');
    expect(screen.getByText('Enter the 6-digit code from WhatsApp.')).toBeDefined();
    type('Code from WhatsApp', '7139');
    press('Verify');
    expect(screen.getByText('The code is 6 digits.')).toBeDefined();
    type('Code from WhatsApp', '713908');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Check WhatsApp' })).toBeDefined();
  });

  it('lets in the code its Copy code stand-in pastes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('code');

    press('Copied: Copy code in WhatsApp');
    press('Verify');
    await wait(1000);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('heading', { level: 1, name: 'Check WhatsApp' })).toBeNull();
  });

  it('keeps a wrong code, selected, says why under the field, then lets the right one in', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('code');

    type('Code from WhatsApp', '713908');
    press('Verify');
    expect(screen.getByRole('button', { name: 'Verifying…' })).toBeDefined();
    await wait(1000);
    const field = screen.getByLabelText('Code from WhatsApp') as HTMLInputElement;
    expect(screen.getByRole('alert').textContent).toBe(
      'That code does not match. Check the newest WhatsApp message from Soirely and try again.',
    );
    expect(field.value).toBe('713908');
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);

    press('Text it to me instead');
    expect(screen.getByRole('heading', { level: 1, name: 'Check your messages' })).toBeDefined();
    expect(screen.getByText('Send a new code in 1:00')).toBeDefined();
    type('Code from the text', SAMPLE.code);
    press('Verify');
    await wait(1000);

    const title = screen.getByRole('heading', {
      level: 1,
      name: 'You’re in for Joana & Rui’s wedding · Bar and drinks',
    });
    expect(screen.getByText('Signed in as João Pereira')).toBeDefined();
    expect(screen.getByText('You’ll be signed out at 23:30.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('lets a wrong-code line go once the code changes, and not on a refused key (sc-110350)', async () => {
    await redeem('code-wrong');
    const field = screen.getByLabelText('Code from WhatsApp') as HTMLInputElement;
    const line =
      'That code does not match. Check the newest WhatsApp message from Soirely and try again.';

    expect(screen.getByRole('alert').textContent).toBe(line);
    type('Code from WhatsApp', '713908x');
    expect(screen.getByRole('alert').textContent).toBe(line);
    expect(field.getAttribute('aria-invalid')).toBe('true');

    type('Code from WhatsApp', '71390');
    expect(screen.queryByText(line)).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBe('false');
  });

  it('opens a wrong code kept and selected from its link', async () => {
    await redeem('code-wrong');
    const field = screen.getByLabelText('Code from WhatsApp') as HTMLInputElement;

    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(field.value).toBe('713908');
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
  });

  it('words an expired code on the WhatsApp path for WhatsApp', async () => {
    await redeem('code-expired-whatsapp');

    expect(screen.getByRole('heading', { level: 1, name: 'Check WhatsApp' })).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe(
      `That code has expired${R.expiredBodyWhatsApp}`,
    );
    expect(R.expiredBodyWhatsApp).toBe(
      'Codes only work for a while. Send a new one and use the code in the newest WhatsApp message.',
    );
  });

  it('offers a new code once one has expired', async () => {
    await redeem('code-expired');

    expect(screen.getByRole('alert').textContent).toBe(
      'That code has expiredCodes only work for a while. Send a new one and use the code in the newest text.',
    );
    expect(screen.queryByLabelText('Code from the text')).toBeNull();
    press('Send a new code');
    expect(screen.queryByText('That code has expired')).toBeNull();
    expect(screen.getByLabelText('Code from the text')).toBeDefined();
  });

  it('refuses a used-up code after the phone code, on the event step', async () => {
    await redeem('used-up');

    expect(screen.getByRole('alert').textContent).toBe(
      'That code does not work. Check it with whoever gave it to you.',
    );
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('Hugo Faria');
  });

  it('returns a second number on an account to the name and number, both kept, with a line under the number', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('code-second-number');

    type('Code from WhatsApp', SAMPLE.code);
    press('Verify');
    await wait(1000);

    const number = screen.getByLabelText('Mobile number') as HTMLInputElement;
    expect(screen.getByRole('heading', { level: 1, name: 'Joana & Rui’s wedding' })).toBeDefined();
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('Rita Sousa');
    expect(number.value).toBe('916 480 233');
    expect(number.getAttribute('aria-describedby')).toBe('rd-number-line');
    expect(screen.getByText(R.secondNumber)).toBeDefined();
    expect(R.secondNumber).toBe(
      'This is an alternative number on a Soirely account, so it cannot sign you in. Enter that account’s primary number, or make this one primary.',
    );
    expect(screen.queryByText(/Signed in as/u)).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(number));

    type('Mobile number', '912 345 412');
    expect(screen.queryByText(R.secondNumber)).toBeNull();
  });
});

describe('a member of an organisation that signs in with Google or Apple only (sc-94849)', () => {
  const line = (providers: string) =>
    `A code sent to your phone cannot sign you in to this account. Ìrè Events asks everyone in it to use ${providers}.`;

  it('refuses the right phone code in place of the code step, the typed name forgotten', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('code-provider-only');

    expect(screen.queryByText(/Ìrè/u)).toBeNull();
    type('Code from WhatsApp', SAMPLE.code);
    press('Verify');
    await wait(1000);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Ìrè Events signs in with Google or Apple only',
      }),
    ).toBeDefined();
    expect(screen.getByText(line('Google'))).toBeDefined();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send code' })).toBeNull();
    expect(screen.queryByLabelText('Code from WhatsApp')).toBeNull();
    expect(screen.queryByText(/password|@|Signed in as/iu)).toBeNull();
  });

  it('refuses her number typed on the event the same way, after the right code', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('event');

    type('Your name', 'Bisi');
    type('Mobile number', '915 604 117');
    confirmAdult();
    press('Send code');
    await wait(1000);
    type('Code from WhatsApp', SAMPLE.code);
    press('Verify');
    await wait(1000);

    expect(screen.getByText(line('Google'))).toBeDefined();
  });

  it('draws each linked provider and no other', async () => {
    await redeem('provider-only-both');

    expect(screen.getByText(line('Google or Apple'))).toBeDefined();
    const names = screen.getAllByRole('button').map((one) => one.textContent);
    expect(names).toEqual(['Continue with Google', 'Continue with Apple']);
  });

  it('returns to the door code signed in, where Join as admits her by her account’s name', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('provider-only-apple');

    press('Continue with Apple');
    await wait(1000);
    expect(screen.getByRole('heading', { level: 1, name: 'Joana & Rui’s wedding' })).toBeDefined();
    press('Join as Bisi Adeyemi');
    await wait(1000);

    expect(screen.getByText('Signed in as Bisi Adeyemi')).toBeDefined();
    expect(screen.queryByText(/You’ll be signed out at/u)).toBeNull();
  });
});

describe('the Soirely wordmark', () => {
  it.each(['enter', 'browser-name', 'browser-event', 'code', 'browser-in', 'signed-out'])(
    'sits above the column on %s',
    async (state) => {
      await redeem(state);

      expect(document.querySelector('.rd-column > .rd-brand:first-child')).not.toBeNull();
      expect(screen.getByText('Soirely')).toBeDefined();
    },
  );
});

describe('who is not asked again', () => {
  it('joins someone signed in already with one press', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await redeem('join-as');

    press('Join as Kemi Okafor');
    await wait(1000);

    expect(screen.getByText('Signed in as Kemi Okafor')).toBeDefined();
    expect(screen.queryByText('You’ll be signed out at 23:30.')).toBeNull();
  });

  it('opens an account join from its link with no sign-out time, unlike a browser join', async () => {
    await redeem('browser-in-account');

    expect(screen.getByText('Signed in as Kemi Okafor')).toBeDefined();
    expect(screen.queryByText('You’ll be signed out at 23:30.')).toBeNull();
  });

  it('opens a browser join from its link with its sign-out time', async () => {
    await redeem('browser-in');

    expect(screen.getByText('You’ll be signed out at 23:30.')).toBeDefined();
  });

  it('tells a member of the organisation to ask its lead or an admin, and grants nothing', async () => {
    await redeem('member');

    expect(
      screen.getByRole('heading', { level: 1, name: 'You are already a member of Lumen Feiras' }),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Members open an event from its People page. Ask its lead or an admin to add you.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Open Events' })).toBeDefined();
  });

  it('signs out to an empty redeem page that says so, as a status', async () => {
    await redeem('browser-in');

    press('Sign out');

    expect(screen.getByRole('status').textContent).toBe('Signed out.');
    expect(screen.getByRole('heading', { level: 1, name: 'Enter a door code' })).toBeDefined();
    expect((screen.getByLabelText('Door code') as HTMLInputElement).value).toBe('');
  });

  it('signs out of Join as onto the same code, empty, under "Signed out." (sc-108230)', async () => {
    await redeem('join-as');

    press('Sign out');

    expect(screen.getByRole('status').textContent).toBe('Signed out.');
    const title = screen.getByRole('heading', { level: 1, name: 'Joana & Rui’s wedding' });
    expect(
      screen.getByRole('status').compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Mobile number') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDefined();
    expect(screen.queryByText(/Kemi Okafor/u)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Enter a door code' })).toBeNull();
  });
});
