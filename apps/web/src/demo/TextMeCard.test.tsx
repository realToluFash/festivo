import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { SAMPLE } from './rules.ts';
import type { Answer } from './textMe.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const ANSWERED = { timeout: 3000 };

async function open(text: string, heading: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/cue/kemi-adebayo?text=${text}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 2, name: heading }, FIRST_LOAD);
}

const card = () => document.querySelector('.tm-card') as HTMLElement;
const button = (name: string | RegExp) => within(card()).getByRole('button', { name });

function type(label: string | RegExp, value: string): void {
  fireEvent.change(within(card()).getByLabelText(label), { target: { value } });
}

async function focused(target: () => HTMLElement): Promise<void> {
  await waitFor(() => expect(document.activeElement).toBe(target()));
}

function answer(next: Answer): void {
  fireEvent.change(screen.getByLabelText('The server answers the next press:'), {
    target: { value: next },
  });
}

describe('The cue page’s Text me card (sc-14611)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.restoreAllMocks());

  it('goes off, entering, code, on and stopped, focus following each step', async () => {
    await open('off', 'Text me 10 minutes before I’m on');

    fireEvent.click(button('Text me'));
    const number = within(card()).getByLabelText('Mobile number');
    await focused(() => number);

    type('Mobile number', '07700 900142');
    fireEvent.click(button('Send code'));
    const code = await within(card()).findByLabelText('Code from WhatsApp', {}, ANSWERED);
    await focused(() => code);
    expect(
      within(card()).getAllByText('We sent a code by WhatsApp to +44 •••• 0142.'),
    ).not.toHaveLength(0);

    type('Code from WhatsApp', SAMPLE.code);
    fireEvent.click(button('Turn on texts'));
    await within(card()).findByRole('heading', { name: 'Texts on' }, ANSWERED);
    await focused(() => button('Change number'));

    fireEvent.click(button('Stop texts'));
    const again = await within(card()).findByRole('button', { name: 'Text me' }, ANSWERED);
    await focused(() => again);
    expect(within(card()).getAllByText('Texts stopped.')).not.toHaveLength(0);
  });

  it('refuses a blank and a short number with sc-62’s own words, sending nothing', async () => {
    await open('entering', 'Text me 10 minutes before I’m on');

    fireEvent.click(button('Send code'));
    expect(within(card()).getByText('Enter your mobile number.')).toBeDefined();

    type('Mobile number', '07700 9');
    fireEvent.click(button('Send code'));
    expect(
      within(card()).getByText(
        'That number looks too short for United Kingdom. Check it and try again.',
      ),
    ).toBeDefined();
    expect(card().querySelector('.demo-field-wrong')).toBeNull();
    expect(within(card()).getByLabelText('Mobile number').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(within(card()).queryByLabelText('Code from WhatsApp')).toBeNull();
  });

  it('4b: a sixth code in 24 hours is refused on the number step, with no code step', async () => {
    await open('today', 'Text me 10 minutes before I’m on');

    fireEvent.click(button('Send code'));
    await within(card()).findByText('Too many codes for this link today.', {}, ANSWERED);
    expect(card().querySelector('.demo-field-wrong')).toBeNull();
    expect(within(card()).getByLabelText('Mobile number').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(within(card()).queryByLabelText('Code from WhatsApp')).toBeNull();
    await focused(() => within(card()).getByLabelText('Mobile number'));
  });

  it('7c: a change refused for credits keeps the number, and Keep goes back to Texts on', async () => {
    await open('change', 'Change number');

    answer('credits');
    type('Mobile number', '07700 900677');
    fireEvent.click(button('Send code'));
    await within(card()).findByText(
      'Your texts can’t move to this number. They stay on +44 •••• 0142.',
      { selector: '.tm-refusal p' },
      ANSWERED,
    );
    const keep = button('Keep +44\u00a0••••\u00a00142');
    await focused(() => keep);

    fireEvent.click(keep);
    expect(within(card()).getByRole('heading', { name: 'Texts on' })).toBeDefined();
    expect(
      within(card()).getByText('We’ll text +44 •••• 0142 about 10 minutes before each cue.'),
    ).toBeDefined();
  });

  it('4e: a number in a country with no SMS price is refused in its own words, never the credits ones', async () => {
    await open('entering', 'Text me 10 minutes before I’m on');

    answer('country');
    type('Mobile number', '07700 900142');
    fireEvent.click(button('Send code'));
    await within(card()).findByText(
      'Texts cannot be sent to this country. Keep this screen open.',
      {},
      ANSWERED,
    );
    expect(
      within(card()).queryByText('Texts can’t be sent tonight. Keep this screen open.'),
    ).toBeNull();
    expect(within(card()).queryByLabelText('Code from WhatsApp')).toBeNull();
    await focused(() => within(card()).getByLabelText('Mobile number'));
  });

  it('7d: a change to a country with no SMS price says so, never that the texts cannot move', async () => {
    await open('change', 'Change number');

    answer('country');
    type('Mobile number', '07700 900677');
    fireEvent.click(button('Send code'));
    await within(card()).findByText(
      'Texts cannot be sent to this country. Keep this screen open.',
      {},
      ANSWERED,
    );
    expect(within(card()).queryByText(/can’t move to this number/)).toBeNull();
    expect(button('Keep +44 •••• 0142')).toBeDefined();
    await focused(() => within(card()).getByLabelText('Mobile number'));
  });

  it('takes the no-answer line off the code step once anything is typed', async () => {
    await open('noAnswerCode', 'Text me 10 minutes before I’m on');
    const said = 'Soirely didn’t answer. Nothing changed. Try again.';
    expect(within(card()).getByText(said)).toBeDefined();

    type('Code from WhatsApp', '4');
    expect(within(card()).queryByText(said)).toBeNull();
  });

  it('says a wrong code beside the field, and the fifth wrong try ends the code', async () => {
    await open('codeWrong', 'Text me 10 minutes before I’m on');
    expect(
      within(card()).getByText(
        'That code does not match. Check the newest message and try again.',
        {
          selector: '.tm-refusal p',
        },
      ),
    ).toBeDefined();
    expect(card().querySelector('.demo-field-wrong')).toBeNull();

    for (let tries = 2; tries < 5; tries += 1) {
      fireEvent.click(button('Turn on texts'));
      await within(card()).findByRole('button', { name: 'Turn on texts' }, ANSWERED);
    }
    fireEvent.click(button('Turn on texts'));
    await within(card()).findByText(
      'Too many wrong tries. That code no longer works. Send a new one to carry on.',
      {},
      ANSWERED,
    );
  });

  it('keeps the wait between codes after the fifth wrong try, then offers a new code', async () => {
    await open('codeWrong', 'Text me 10 minutes before I’m on');
    for (let tries = 2; tries < 5; tries += 1) {
      fireEvent.click(button('Turn on texts'));
      await within(card()).findByRole('button', { name: 'Turn on texts' }, ANSWERED);
    }
    fireEvent.click(button('Turn on texts'));
    await within(card()).findByText(/^Send a new code in 0:\d\d$/, {}, ANSWERED);
    expect(within(card()).queryByRole('button', { name: 'Send a new code' })).toBeNull();

    const later = Date.now() + 61_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    await within(card()).findByRole('button', { name: 'Send a new code' }, ANSWERED);
    expect(within(card()).queryByText(/^Send a new code in/)).toBeNull();
  });

  it('draws the code field’s label at the card’s 20 px floor', async () => {
    await open('code', 'Text me 10 minutes before I’m on');
    const label = within(card()).getByText('Code from WhatsApp');
    const css = readFileSync(join(import.meta.dirname, 'textMe.css'), 'utf8');
    expect(label.closest('.tm-form')).not.toBeNull();
    expect(css).toMatch(/\.tm-card \.tm-form label[^{]*\{\s*font: 700 20px/);
  });

  it('gives a narrow card’s number the whole row, under the country', () => {
    const css = readFileSync(join(import.meta.dirname, 'textMe.css'), 'utf8');
    expect(css).toMatch(/\.tm-form \{[^}]*container: tm-form \/ inline-size;/);
    expect(css).toMatch(
      /@container tm-form \(width < 18rem\) \{\s*\.tm-number-row \{\s*flex-direction: column;/,
    );
  });
});
