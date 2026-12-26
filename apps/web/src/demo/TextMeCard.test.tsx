import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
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

  const PANEL = { selector: '.rv-act' };
  const WAITING = 'The text for Speeches is waiting for credits, so it may not arrive.';
  const ENTRANCE_WAITING =
    'The text for Grand entrance is waiting for credits, so it may not arrive.';
  const waitingLines = () =>
    [...card().querySelectorAll('.tm-aside')].map((line) => line.textContent);

  it('6d: a cue’s text waits for credits and clears when they return, texts staying on', async () => {
    await open('on', 'Texts on');
    const status = within(card()).getByRole('status');
    expect(waitingLines()).toEqual([]);

    fireEvent.click(
      screen.getByText('A refund or reversal takes the credits for the Speeches text', PANEL),
    );
    expect(waitingLines()).toEqual([WAITING]);
    expect(status.textContent).toBe(WAITING);
    expect(within(card()).getByRole('heading', { name: 'Texts on' })).toBeDefined();
    expect(button('Change number')).toBeDefined();
    expect(button('Stop texts')).toBeDefined();

    fireEvent.click(screen.getByText('Credits return for the Speeches text', PANEL));
    expect(waitingLines()).toEqual([]);
    expect(status.textContent).toBe('The text for Speeches is no longer waiting for credits.');
    expect(within(card()).getByRole('heading', { name: 'Texts on' })).toBeDefined();
  });

  it('6e: a text already due keeps waiting until its cue starts, then the card is gone', async () => {
    await open('onWaitingDue', 'Texts on');
    expect(waitingLines()).toEqual([WAITING]);

    fireEvent.click(screen.getByText('Start Speeches', PANEL));
    expect(document.querySelector('.tm-card')).toBeNull();
  });

  it('6f: each waiting cue has its own line, and one that starts takes only its own away', async () => {
    await open('onWaitingBoth', 'Texts on');
    expect(waitingLines()).toEqual([ENTRANCE_WAITING, WAITING]);

    fireEvent.click(screen.getByText('Start Grand entrance', PANEL));
    expect(waitingLines()).toEqual([WAITING]);
  });

  it('6f: one refund that takes the credits for each cue says each line, in running order', async () => {
    await open('onWaitingBoth', 'Texts on');
    const status = within(card()).getByRole('status');
    expect(status.textContent).toBe('');

    fireEvent.click(screen.getByText('Credits return for every text ahead', PANEL));
    expect(waitingLines()).toEqual([]);
    expect(status.textContent).toBe(
      'The text for Grand entrance is no longer waiting for credits. The text for Speeches is no longer waiting for credits.',
    );

    fireEvent.click(
      screen.getByText('A refund or reversal takes the credits for every text ahead', PANEL),
    );
    expect(waitingLines()).toEqual([ENTRANCE_WAITING, WAITING]);
    expect(status.textContent).toBe(`${ENTRANCE_WAITING} ${WAITING}`);
  });

  it.each(['Start Grand entrance', 'Skip Grand entrance'])(
    '6f: %s empties the announcement with its line',
    async (press) => {
      await open('onWaitingBoth', 'Texts on');
      const status = within(card()).getByRole('status');
      fireEvent.click(screen.getByText('Credits return for the Grand entrance text', PANEL));
      fireEvent.click(
        screen.getByText(
          'A refund or reversal takes the credits for the Grand entrance text',
          PANEL,
        ),
      );
      expect(status.textContent).toBe(ENTRANCE_WAITING);

      fireEvent.click(screen.getByText(press, PANEL));
      expect(waitingLines()).toEqual([WAITING]);
      expect(status.textContent).toBe('');
    },
  );

  it('6d: an offline page learns of the credits only when it reconnects', async () => {
    await open('on', 'Texts on');
    const status = within(card()).getByRole('status');

    fireEvent.click(screen.getByText('Lose the connection', PANEL));
    fireEvent.click(
      screen.getByText('A refund or reversal takes the credits for the Speeches text', PANEL),
    );
    expect(waitingLines()).toEqual([]);
    expect(status.textContent).toBe('');

    fireEvent.click(screen.getByText('Reconnect', PANEL));
    expect(waitingLines()).toEqual([WAITING]);
    expect(status.textContent).toBe(WAITING);
  });

  it('6e: an offline page keeps its lines when the cue starts, until it reconnects', async () => {
    await open('onWaitingDue', 'Texts on');

    fireEvent.click(screen.getByText('Lose the connection', PANEL));
    fireEvent.click(screen.getByText('Start Speeches', PANEL));
    expect(waitingLines()).toEqual([WAITING]);

    fireEvent.click(screen.getByText('Reconnect', PANEL));
    expect(document.querySelector('.tm-card')).toBeNull();
  });

  it('7: a new number’s texts are funded in full, so nothing waits after Change number', async () => {
    await open('onWaiting', 'Texts on');
    expect(waitingLines()).toEqual([WAITING]);

    fireEvent.click(button('Change number'));
    type('Mobile number', '07700 900677');
    fireEvent.click(button('Send code'));
    await within(card()).findByLabelText('Code from WhatsApp', {}, ANSWERED);
    type('Code from WhatsApp', SAMPLE.code);
    fireEvent.click(button('Use this number'));
    await within(card()).findByRole('heading', { name: 'Texts on' }, ANSWERED);
    expect(waitingLines()).toEqual([]);
  });

  it.each([
    ['es', 'Avisos activados', /a la espera de créditos/, 'Detener avisos'],
    ['fr', 'Messages activés', /en attente de crédits/, 'Arrêter les messages'],
    ['pt', 'Avisos ativados', /à espera de créditos/, 'Parar avisos'],
  ])('6f: reads in %s with the controls', async (lang, heading, waits, stop) => {
    await open(`onWaitingBoth&lang=${lang}`, heading);
    expect(waitingLines()).toHaveLength(2);
    for (const line of waitingLines()) expect(line).toMatch(waits);
    expect(card().textContent).not.toMatch(/\{\{/);
    expect(button(stop)).toBeDefined();
  });

  const OFFER = 'Text me 10 minutes before I’m on';
  const NOT_NOW = 'Not now';
  const stoppedLine = () => within(card()).queryByText('Texts stopped.', { selector: '.tm-aside' });
  const stopFromNumber = () => fireEvent.click(screen.getByText('STOP from the number', PANEL));

  function expectStoppedAboveHeading(): void {
    const heading = within(card()).getByRole('heading', { name: OFFER });
    expect(stoppedLine()?.nextElementSibling?.contains(heading)).toBe(true);
  }

  it('7e: a STOP while the new number is typed shows why, keeping the digits and the focus', async () => {
    await open('change', 'Change number');
    const status = within(card()).getByRole('status');
    const field = within(card()).getByLabelText('Mobile number') as HTMLInputElement;
    type('Mobile number', '07700 9006');
    field.focus();
    expect(stoppedLine()).toBeNull();

    stopFromNumber();
    expectStoppedAboveHeading();
    expect(status.textContent).toBe('Texts stopped.');
    expect(within(card()).getByLabelText('Mobile number')).toBe(field);
    expect(field.value).toBe('07700 9006');
    expect(document.activeElement).toBe(field);
    expect(within(card()).queryByRole('button', { name: /^Keep/ })).toBeNull();

    fireEvent.click(button(NOT_NOW));
    expectStoppedAboveHeading();
    await focused(() => button('Text me'));

    fireEvent.click(button('Text me'));
    expect(within(card()).getByLabelText('Mobile number')).toBeDefined();
    expect(stoppedLine()).toBeNull();
  });

  it('7f: a STOP after the new number’s code was sent stays shown until that code turns texts on', async () => {
    await open('changeCode', 'Change number');
    expect(stoppedLine()).toBeNull();

    stopFromNumber();
    expectStoppedAboveHeading();
    type('Code from WhatsApp', SAMPLE.code);
    fireEvent.click(button('Turn on texts'));
    await within(card()).findByRole('heading', { name: 'Texts on' }, ANSWERED);
    expect(stoppedLine()).toBeNull();
    expect(
      within(card()).getByText('We’ll text +44 •••• 0677 about 10 minutes before each cue.'),
    ).toBeDefined();
  });

  it('7e: the line stays from the number through the code step, and through Change it', async () => {
    await open('changeStopped', OFFER);
    expectStoppedAboveHeading();

    type('Mobile number', '07700 900677');
    fireEvent.click(button('Send code'));
    await within(card()).findByLabelText('Code from WhatsApp', {}, ANSWERED);
    expectStoppedAboveHeading();

    fireEvent.click(button('Change it'));
    expect(within(card()).getByLabelText('Mobile number')).toBeDefined();
    expectStoppedAboveHeading();
  });

  it('7e: an offline page learns of the STOP when it reconnects, the digits kept', async () => {
    await open('change', 'Change number');
    fireEvent.click(screen.getByText('Lose the connection', PANEL));
    stopFromNumber();
    type('Mobile number', '07700 9006');
    expect(stoppedLine()).toBeNull();

    fireEvent.click(screen.getByText('Reconnect', PANEL));
    expectStoppedAboveHeading();
    expect((within(card()).getByLabelText('Mobile number') as HTMLInputElement).value).toBe(
      '07700 9006',
    );
  });

  const CANT_SEND = 'Texts can’t be sent tonight. Keep this screen open.';

  function expectCantSendAfterStop(): void {
    expectStoppedAboveHeading();
    expect(within(card()).getByRole('status').textContent).toBe(CANT_SEND);
    expect(within(card()).queryByText(/can’t move to this number/)).toBeNull();
    expect(within(card()).queryByRole('button', { name: /^Keep/ })).toBeNull();
  }

  it.each([
    ['change', 'Mobile number', '07700 900677', 'Send code'],
    ['changeCode', 'Code from WhatsApp', SAMPLE.code, 'Use this number'],
  ])(
    '7g: from %s, a STOP during the wait leaves a credits refusal no number to keep',
    async (from, label, typed, press) => {
      await open(from, 'Change number');
      answer('credits');
      type(label, typed);
      fireEvent.click(button(press));
      stopFromNumber();
      expect(within(card()).getByLabelText(label)).toBeDefined();

      await within(card()).findByText(CANT_SEND, { selector: '.tm-aside' }, ANSWERED);
      expectCantSendAfterStop();
    },
  );

  it('7g: the line stays beside the credits refusal, and a top-up goes to Stopped', async () => {
    await open('changeStopped', OFFER);
    answer('credits');
    type('Mobile number', '07700 900677');
    fireEvent.click(button('Send code'));
    await within(card()).findByText(CANT_SEND, { selector: '.tm-aside' }, ANSWERED);
    expectCantSendAfterStop();

    fireEvent.click(screen.getByText('Credits topped up', PANEL));
    expectStoppedAboveHeading();
    expect(within(card()).queryByText(CANT_SEND)).toBeNull();

    fireEvent.click(button('Text me'));
    expect(within(card()).getByLabelText('Mobile number')).toBeDefined();
    expect(stoppedLine()).toBeNull();
  });

  it('9: a top-up with no STOP goes to Off, with no stopped line', async () => {
    await open('cantSend', OFFER);

    fireEvent.click(screen.getByText('Credits topped up', PANEL));
    expect(button('Text me')).toBeDefined();
    expect(stoppedLine()).toBeNull();
  });

  it('8: a STOP outside Change number still goes to Stopped', async () => {
    await open('on', 'Texts on');

    stopFromNumber();
    expectStoppedAboveHeading();
    expect(button('Text me')).toBeDefined();
    expect(within(card()).queryByLabelText('Mobile number')).toBeNull();
  });

  it.each([
    ['es', es],
    ['fr', fr],
    ['pt', pt],
  ])('7e: the line reads in %s', async (lang, { cueTexts }) => {
    await open(`changeStopped&lang=${lang}`, cueTexts.offer);
    expect(
      within(card()).getByText(cueTexts.stopped, { selector: '.tm-aside' }).nextElementSibling
        ?.textContent,
    ).toBe(cueTexts.offer);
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

  it('keeps the resend line 44 px high at the card’s 20 px, counting down or a link', () => {
    const css = readFileSync(join(import.meta.dirname, 'textMe.css'), 'utf8');
    expect(css).toMatch(
      /\.tm-card \.demo-resend-line > :last-child \{[^}]*min-height: var\(--sizeHit\);/,
    );
    expect(css).toMatch(/\.tm-card \.demo-resend \.demo-link \{\s*font: 700 20px/);
  });

  it('gives a narrow card’s number the whole row, under the country', () => {
    const css = readFileSync(join(import.meta.dirname, 'textMe.css'), 'utf8');
    expect(css).toMatch(/\.tm-form \{[^}]*container: tm-form \/ inline-size;/);
    expect(css).toMatch(
      /@container tm-form \(width < 18rem\) \{\s*\.tm-number-row \{\s*flex-direction: column;/,
    );
  });
});
