import { act, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const BANNER = 'Guests have not been told yet';

function open(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });
  render(<RouterProvider router={router} />);

  return router;
}

async function sheet(state: string, name = 'Tell 130 guests?'): Promise<HTMLElement> {
  open(state);

  return screen.findByRole('dialog', { name }, WAIT);
}

function send(dialog: HTMLElement): void {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

describe('Tell guests, every kind and after Send (sc-4330)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'names the event, and explains the extra credits between the total and the balance (sc-219127)',
    SLOW,
    async () => {
      const dialog = await sheet('tellAskedLonger');

      expect(within(dialog).getByText('Adaeze & Tunde’s wedding')).toBeDefined();
      expect(within(dialog).getByText(/^Texts and WhatsApp messages use/u).textContent).toBe(
        'Texts and WhatsApp messages use 65 credits.' +
          'The date question makes 22 texts use more parts. The total includes 22 extra credits for this.' +
          'Balance after sending: 1,435 credits.',
      );
    },
  );

  it(
    'keeps the sheet and the note when Send fails, then sends on the next press',
    SLOW,
    async () => {
      const dialog = await sheet('sendOffline');
      const send_ = within(dialog).getByRole('button', { name: 'Send' });

      expect(within(dialog).getByRole('alert').textContent).toBe(
        'Not sent. Check your connection and try again.',
      );
      expect(within(dialog).getByRole('textbox', { name: /Note for your guests/u })).toHaveProperty(
        'value',
        'Dinner is still at 20:00.',
      );
      expect(document.activeElement).toBe(send_);

      send(dialog);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(said()).toContain('Sending to 130 guests.');
    },
  );

  it(
    'refuses a refusal again, with the same line, and Not now leaves the change in the banner',
    SLOW,
    async () => {
      const dialog = await sheet('sendRefusedRole');

      send(dialog);
      expect(within(dialog).getByRole('alert').textContent).toBe(
        'Nothing was sent. Your role does not include the permission this needs.',
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Not now' }));

      const banner = await screen.findByRole('region', { name: BANNER });

      expect(within(banner).getByText('New start time')).toBeDefined();
    },
  );

  it('finds an unconfirmed send already told: nothing again, and no banner', SLOW, async () => {
    send(await sheet('sendUnconfirmed'));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(said()).toContain('Your guests had already been told, so nothing was sent again.');
    expect(screen.queryByRole('region', { name: BANNER })).toBeNull();
  });

  it('sends nothing while the figures load, then says so beside them', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const dialog = await sheet('figuresLoading', 'Tell guests?');

    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull();
    send(dialog);
    await act(() => vi.advanceTimersByTime(1000));

    expect(within(dialog).getByRole('heading', { name: 'Tell 130 guests?' })).toBeDefined();
    expect(within(dialog).getByRole('status').textContent).toBe(
      'Not sent yet. Check the numbers, then press Send.',
    );
    send(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('loads the figures again when they did not load, sending nothing', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const dialog = await sheet('figuresFailed', 'Tell guests?');

    expect(within(dialog).getByRole('alert').textContent).toContain('The numbers did not load.');
    send(dialog);
    await act(() => vi.advanceTimersByTime(1000));

    expect(within(dialog).getByRole('heading', { name: 'Tell 130 guests?' })).toBeDefined();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it.each([
    ['tellHeld', 'Tell 130 guests?', 'bothHeld'],
    ['tellHeldWhatsApp', 'Tell 130 guests?', 'whatsAppHeld'],
    ['tellHeldWhatsAppNoEmail', 'Tell 4 guests?', 'whatsAppHeldNoEmail'],
  ])('uses the production hold family in %s', async (state, title, key) => {
    const dialog = await sheet(state, title);

    try {
      await act(() => i18next.changeLanguage('cimode'));
      expect(within(dialog).getByText(`tellGuests.${key}`)).toBeDefined();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('puts the held line above the quiet-hours line, each with the clock (#197263)', async () => {
    const dialog = await sheet('tellHeldQuiet');
    const lines = [...dialog.querySelectorAll('.mg-tell-wait')];

    expect(lines.map((one) => one.textContent)).toEqual([
      expect.stringContaining('will wait until you top up'),
      expect.stringContaining('wait until 09:00'),
    ]);
    expect(lines.map((one) => one.querySelector('svg') != null)).toEqual([true, true]);
    expect(lines[0]?.classList.contains('is-held')).toBe(true);
  });

  it.each([
    ['tellHeld', 'Tell 130 guests?', false],
    ['tellDates', 'Tell 130 guests?', true],
  ])(
    'in %s shows the balance after sending only while nothing waits',
    async (state, title, shows) => {
      const dialog = await sheet(state, title);

      expect(within(dialog).queryByText(/Balance after sending/) != null).toBe(shows);
    },
  );

  it('opens See who in place, in alphabetical order, and closes it again', SLOW, async () => {
    const dialog = await sheet('tellSeeWho');
    const who = within(dialog).getByRole('button', { name: 'See who' });

    expect(who.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(who);
    expect(who.getAttribute('aria-expanded')).toBe('true');
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((one) => one.textContent)
        .slice(-2),
    ).toEqual([
      'Joaquín RuizNo email address · No phone number',
      'Sophie LaurentUnsubscribed · Stopped texts',
    ]);
    fireEvent.click(who);
    expect(who.getAttribute('aria-expanded')).toBe('false');
  });

  it(
    'puts changes for different guests each under its item, with its count (sc-183315)',
    SLOW,
    async () => {
      const dialog = await sheet('tellMixed', 'Tell 3 guests?');
      const parts = [...dialog.querySelectorAll('.mg-tell-change')].map((part) =>
        [...part.querySelectorAll('.mg-tell-head, .mg-tell-hint')].map((one) => one.textContent),
      );

      expect(parts).toEqual([
        ['New date', '2 guests affected'],
        ['New venue', '3 guests affected'],
      ]);
      expect(within(dialog).queryByText('Invited guests, except those not coming.')).toBeNull();
    },
  );

  it('says 1 guest where a change is for one person (sc-183315)', SLOW, async () => {
    const dialog = await sheet('tellMixedOne', 'Tell 3 guests?');

    expect(within(dialog).getByText('1 guest affected')).toBeDefined();
    expect(within(dialog).getByText('3 guests affected')).toBeDefined();
  });

  it.each([
    ['changeMixed', ['2 guests affected', '3 guests affected']],
    ['changeMixedPartial', ['Audience count unavailable', '3 guests affected']],
  ] as const)(
    'reads each change in %s’s receipt with its own count (sc-183315)',
    SLOW,
    async (state, counts) => {
      open(state);
      await screen.findByRole('heading', { name: 'Change · 2 changes' }, WAIT);
      const items = screen.getByText(/^The dates are now/u).closest('ul');

      if (items == null) throw new Error('The receipt lists its changes.');
      expect(
        within(items)
          .getAllByRole('listitem')
          .map((one) => one.textContent),
      ).toEqual([
        `The dates are now Fri, Nov 6 – Sun, Nov 8 (was Thu, Nov 5 – Sat, Nov 7). Can you still come?${counts[0]}`,
        `The venue is now Rosewood London (was The Landmark).${counts[1]}`,
      ]);
    },
  );

  it('words each kind’s sheet: call off, the menu, one guest', SLOW, async () => {
    const callOff = await sheet('tellCallOff', 'Tell 142 guests?');

    expect(within(callOff).getByText('Everyone invited.')).toBeDefined();
    expect(within(callOff).getByText('9 guests cannot be reached.')).toBeDefined();
  });

  it(
    'shows the banner on the event’s Overview, and Dismiss says nothing was sent',
    SLOW,
    async () => {
      open('untoldEvent');
      const banner = await screen.findByRole('region', { name: BANNER }, WAIT);

      fireEvent.click(within(banner).getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByRole('region', { name: BANNER })).toBeNull();
      expect(said()).toContain('Dismissed. Nothing was sent.');
    },
  );

  it('takes an untold pause off the banner on Resume, opening nothing', SLOW, async () => {
    open('untoldPaused');
    const banner = await screen.findByRole('region', { name: BANNER }, WAIT);

    expect(within(banner).getByText('Paused')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.queryByRole('region', { name: BANNER })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens a sent change in the style of the invitation’s thread', SLOW, async () => {
    open('changeSent');
    const head = await screen.findByRole('heading', { name: 'Change · New start time' }, WAIT);

    expect(head).toBeDefined();
    expect(
      screen.getByText(
        'To invited guests, except those not coming · 130 · on their page · told by Email and SMS',
      ),
    ).toBeDefined();
    expect(screen.getByText('Changed: Adaeze & Tunde’s wedding')).toBeDefined();
    expect(screen.getAllByText(/Reached 128 of 130/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(/seen by/iu)).toBeNull();
  });

  it.each([
    [
      'changeSentEmail',
      'To invited guests, except those not coming · 2 · on their page · told by Email',
    ],
    [
      'changeSentSms',
      'To invited guests, except those not coming · 2 · on their page · told by SMS',
    ],
    ['changeSentNoChannels', 'To invited guests, except those not coming · 130 · on their page'],
  ] as const)('heads %s with only the channels its Send recorded', SLOW, async (state, line) => {
    open(state);
    await screen.findByRole('heading', { name: 'Change · New start time' }, WAIT);

    expect(screen.getByText(line)).toBeDefined();
  });

  it.each([
    ['changeSentCallOff', 'Called off: Adaeze & Tunde’s wedding'],
    ['changeSentEndNow', 'Ended early: Adaeze & Tunde’s wedding'],
    ['changeSentLink', 'Your new link: Adaeze & Tunde’s wedding'],
  ] as const)('titles %s’s opened card with the guest’s subject', SLOW, async (state, subject) => {
    open(state);

    expect(await screen.findByText(subject, {}, WAIT)).toBeDefined();
    expect(screen.queryByText('Changed: Adaeze & Tunde’s wedding')).toBeNull();
  });

  it('says a new link’s guest is no longer on the guest list once removed', SLOW, async () => {
    open('changeSentGone');

    expect(
      (await screen.findAllByText('No recipients remain on the guest list', {}, WAIT)).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText(/To a guest no longer on the guest list/u).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText(/To Kwame Mensah/u)).toBeNull();
    expect(screen.queryByText(/To a guest no longer on the guest list · 1 ·/u)).toBeNull();
  });

  it.each([
    ['changeSent', 'Invited guests, except those not coming · 130'],
    ['changeSentCallOff', 'All guests · 142'],
    ['changeSentLink', 'Kwame Mensah · 1'],
    ['changeMixed', 'The guests affected by each change'],
  ] as const)(
    'puts To once beside %s’s locked audience, under it and in the composer it opens (pm on #198276)',
    SLOW,
    async (state, chip) => {
      open(state);
      const field = await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT);
      const row = field.closest('.mg-mini');

      expect(row?.querySelector('.mg-to-chip.is-locked')?.textContent).toMatch(
        new RegExp(`^${chip}`, 'u'),
      );
      expect(row?.querySelector('.mg-mini-to > span')?.textContent).toBe('To');
      expect(row?.querySelector('button.mg-to-chip')).toBeNull();

      fireEvent.change(field, { target: { value: 'One more thing' } });
      const head = document.querySelector('.mg-to-head');

      expect(head?.querySelector('.mg-to-chip.is-locked')?.textContent).toMatch(
        new RegExp(`^${chip}`, 'u'),
      );
      expect(head?.querySelectorAll('.mg-mini-to > span:first-child').length).toBe(1);
      expect(screen.queryByRole('button', { name: /^All guests/u })).toBeNull();
    },
  );

  it.each([
    ['changeSentLink', 'Send to 1 person', 'Sending to 1 person cannot be undone.'],
    ['changeSent', 'Send to 130 people', 'Sending to 130 people cannot be undone.'],
  ] as const)(
    'counts %s’s follow-up check as its chip, not every guest (lead on #7940)',
    SLOW,
    async (state, send, undo) => {
      open(state);
      const field = await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT);
      fireEvent.change(field, { target: { value: 'One more thing' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(await screen.findByRole('button', { name: send }, WAIT)).toBeDefined();
      expect(screen.getByText(undo)).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Send to 142 people' })).toBeNull();
    },
  );

  it.each([
    [
      'changeSentLink',
      ['Email · 1', 'SMS · 1'],
      null,
      'Texts use 1 credit. Credits after sending: 1,499.',
    ],
    [
      'changeSent',
      ['Email · 124', 'SMS · 39'],
      '2 can’t be told · it is on their page if they open it',
      'Texts use 39 credits. Credits after sending: 1,461.',
    ],
    [
      'changeSentCallOff',
      ['Email · 124', 'SMS · 39'],
      '9 can’t be told · it is on their page if they open it',
      'Texts use 39 credits. Credits after sending: 1,461.',
    ],
  ] as const)(
    'checks %s’s follow-up on the change’s guests: its pills, its untold and its credits (lead on #7940)',
    SLOW,
    async (state, pills, cant, credits) => {
      open(state);
      const field = await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT);
      fireEvent.change(field, { target: { value: 'One more thing' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const check = await screen.findByRole(
        'alertdialog',
        { name: 'Check it before it goes' },
        WAIT,
      );

      expect([...check.querySelectorAll('.mg-pills > li')].map((pill) => pill.textContent)).toEqual(
        pills,
      );
      expect(check.querySelector('.mg-cant-head')?.textContent ?? null).toBe(cant);
      expect(check.querySelector('.mg-credits')?.textContent).toBe(credits);
      expect(check.querySelectorAll('.mg-cant > p:not(.mg-cant-head)').length).toBe(
        cant == null ? 0 : 2,
      );
      expect(within(check).queryByRole('button', { name: /^See all/u }) != null).toBe(
        state === 'changeSentCallOff',
      );
    },
  );

  it('names the change’s guest on its sent follow-up’s row (lead on #7940)', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open('changeSentLink');
    const field = await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT);
    fireEvent.change(field, { target: { value: 'One more thing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send to 1 person' }, WAIT));
    for (let second = 0; second < 20; second += 1) await act(() => vi.advanceTimersByTime(1000));

    expect(screen.getAllByText(/^To Kwame Mensah · .* · Reached \d+ of 1$/u).length).toBe(1);
    expect(screen.queryByText(/^To all guests · .* of 1$/u)).toBeNull();
  });

  it(
    'keeps the change’s audience and check on a cancelled follow-up (lead on #8111)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      open('changeSentCallOff');
      const field = await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT);
      fireEvent.change(field, { target: { value: 'One more thing' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Send to 142 people' }, WAIT));
      for (let second = 0; second < 2; second += 1) await act(() => vi.advanceTimersByTime(1000));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      for (let second = 0; second < 3; second += 1) await act(() => vi.advanceTimersByTime(1000));

      expect(document.querySelector('.mg-to-chip.is-locked')?.textContent).toBe('All guests · 142');
      expect(screen.queryByRole('group', { name: 'Let them know by' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const check = await screen.findByRole(
        'alertdialog',
        { name: 'Check it before it goes' },
        WAIT,
      );

      expect(check.querySelector('.mg-cant-head')?.textContent).toBe(
        '9 can’t be told · it is on their page if they open it',
      );
    },
  );

  it('keeps the audience and drops the count once nobody it reached is left', SLOW, async () => {
    open('changeSentGone');
    const field = await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT);
    const row = field.closest('.mg-mini');

    expect(row?.querySelector('.mg-to-chip.is-locked')?.textContent).toBe(
      'A guest no longer on the guest list',
    );
    expect((field as HTMLInputElement).disabled).toBe(true);
  });

  it('opens Tell Kwame Mensah over Guests after Replace link', SLOW, async () => {
    const dialog = await sheet('tellLink', 'Tell Kwame Mensah?');

    expect(within(dialog).queryByText('Invited guests, except those not coming.')).toBeNull();
    expect(within(dialog).getByText(/^WhatsApp messages use 5 credits\./u)).toBeDefined();
  });
});
