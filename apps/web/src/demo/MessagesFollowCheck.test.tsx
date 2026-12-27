import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { FOLLOW_UP, resetInbox } from './messages.ts';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';
import type { FollowCheckState } from './messagesSendCheck.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const ONE_OF_FOUR = 'SMS reaches 1 of 4 · 3 in countries we can’t text';
const NONE_OF_FOUR = 'SMS reaches 0 of 4 · 4 in countries we can’t text';
const FAILED = 'We could not check who this message can reach.';
const SEND = 'Send to 4 people';

async function open(state: FollowCheckState, locale?: string): Promise<HTMLElement> {
  const search = `?state=${state}${locale == null ? '' : `&locale=${locale}`}`;

  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/messages${search}`],
      })}
    />,
  );

  const check = await screen.findByRole('alertdialog', {}, WAIT);

  await waitFor(() => expect(document.activeElement).toBe(heading()), WAIT);

  return check;
}

const heading = () => document.querySelector('[data-focus="check"]');
const checkbox = (name: string) => screen.getByRole('checkbox', { name });
const send = () => screen.getByRole('button', { name: SEND });
const later = () => screen.getByRole('button', { name: 'Later…' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function tick(name: string): void {
  checkbox(name).focus();
  fireEvent.click(checkbox(name));
}

/** The check's words without the demo's own note of the hour it is read at. */
function wordsOf(check: HTMLElement): string {
  const own = check.cloneNode(true) as HTMLElement;

  own.querySelector('.mg-sms-clock')?.remove();

  return own.textContent;
}

const pillsOf = (check: HTMLElement) =>
  [...check.querySelectorAll('.mg-pills > li')].map((pill) => pill.textContent);

function expectNothingKnown(check: HTMLElement): void {
  const words = wordsOf(check);

  expect(words).not.toMatch(/reaches|credits|waits|can’t be told|Email · |SMS · /u);
  expect(words).not.toMatch(/Ryan|Tola|Sade|Soirely tells/iu);
  expect(within(check).queryByRole('button', { name: /^See all|without/u })).toBeNull();
  expect(send().getAttribute('aria-disabled')).toBe('true');
  expect(later().getAttribute('aria-disabled')).toBe('true');
}

/** Send and Later… do nothing, and each is described by why. */
function expectBothRefuse(check: HTMLElement, why: string): void {
  for (const button of [send(), later()]) {
    const reason = document.getElementById(button.getAttribute('aria-describedby') ?? '');

    expect(reason?.textContent).toContain(why);
    fireEvent.click(button);
    expect(screen.getByRole('alertdialog')).toBe(check);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'When it goes' })).toBeNull();
  }
}

function expectOneOfFour(check: HTMLElement): void {
  expect(check.textContent).toContain(ONE_OF_FOUR);
  expect(pillsOf(check)).toContain('SMS · 1');
  expect(check.textContent).toContain('Ryan Cole · SMS unavailable (United States)');
  expect(within(check).getByText(/^Texts use \d+ credits?\./u)).toBeDefined();
  expect(within(check).getByText(/^The text to 1 person waits until 09:00/u)).toBeDefined();
  expect(within(check).queryByText('Checking…')).toBeNull();
  expect(send().getAttribute('aria-disabled')).toBe('false');
  expect(later().getAttribute('aria-disabled')).toBe('false');
}

describe('A follow-up’s send check while its channels change (sc-204301)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('hides what the last check said, and refuses Send, until this one answers', SLOW, async () => {
    const check = await open('followCheckHeld');

    expect(check.textContent).toContain('Sade Okafor');
    expect(send().getAttribute('aria-disabled')).toBe('false');

    tick('SMS');
    expect(checkbox('SMS').getAttribute('aria-checked')).toBe('true');
    expect(within(check).getByText('Checking…').closest('[role="status"]')).not.toBeNull();
    expect(document.activeElement).toBe(checkbox('SMS'));
    expectNothingKnown(check);

    expectBothRefuse(check, 'Checking…');
    await pass(3000);
    expect(screen.getByRole('alertdialog')).toBe(check);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expectNothingKnown(check);

    press('Let check 1 through');
    expectOneOfFour(check);
    expect(document.activeElement).toBe(checkbox('SMS'));
  });

  it('puts one new status in the page for each check', SLOW, async () => {
    const check = await open('followCheckHeld');

    tick('SMS');
    const first = within(check).getByText('Checking…');

    tick('WhatsApp');
    const second = within(check).getByText('Checking…');

    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
  });

  it.each(['followCheckHeld', 'followCheckHeldFails'] as const)(
    'ignores an earlier answer once the latest is in, in %s',
    SLOW,
    async (state) => {
      const check = await open(state);

      tick('SMS');
      tick('SMS');
      press('Let check 2 through');
      expect(send().getAttribute('aria-disabled')).toBe('false');
      const said = check.textContent;

      press('Let check 1 through');
      expect(check.textContent).toBe(said);
      expect(check.textContent).not.toContain('SMS reaches');
      expect(within(check).queryByRole('alert')).toBeNull();
    },
  );

  it.each(['followCheckHeld', 'followCheckHeldFails'] as const)(
    'ignores an earlier answer while the latest is still out, in %s',
    SLOW,
    async (state) => {
      const check = await open(state);

      tick('SMS');
      tick('Email');
      press('Let check 1 through');
      expectNothingKnown(check);
      expect(within(check).getByText('Checking…')).toBeDefined();
      expect(within(check).queryByRole('alert')).toBeNull();

      press('Let check 2 through');
      expect(check.textContent).toContain(ONE_OF_FOUR);
    },
  );

  it('says a confirmed zero with each reason, and still sends', SLOW, async () => {
    const check = await open('followCheckZero');

    tick('SMS');
    await pass(COUNTING_MS);
    tick('SMS');
    expectNothingKnown(check);
    await pass(COUNTING_MS);

    expect(check.textContent).toContain(NONE_OF_FOUR);
    expect(check.querySelector('.mg-pills')).toBeNull();
    expect(check.textContent).toContain('Ryan Cole · SMS unavailable (United States)');
    press('See all 4');
    expect(check.textContent).toContain('Grace Mensah');
    expect(check.textContent).toContain('SMS unavailable (United Kingdom)');
    press(SEND);
    expect(await screen.findByRole('button', { name: 'Cancel' }, WAIT)).toBeDefined();
  });

  it.each([
    ['followCheckFailed', 1, COUNTING_MS],
    ['followCheckFailedAgain', 2, COUNTING_MS],
    ['followCheckTimedOut', 1, COUNT_TIMES_OUT_MS],
    ['followCheckTimedOutAgain', 2, COUNT_TIMES_OUT_MS],
  ] as const)(
    'says the check was lost, and Try again keeps the draft and focus, in %s',
    SLOW,
    async (state, times, ms) => {
      const check = await open(state);

      tick('SMS');
      await pass(ms - 100);
      expect(within(check).queryByRole('alert')).toBeNull();
      await pass(200);
      expect(document.activeElement).toBe(checkbox('SMS'));

      for (let lost = 1; lost <= times; lost += 1) {
        expect(within(check).getByRole('alert').textContent).toContain(FAILED);
        expect(within(check).queryByText('Checking…')).toBeNull();
        expectNothingKnown(check);
        expectBothRefuse(check, FAILED);

        const again = within(check).getByRole('button', { name: 'Try again' });

        again.focus();
        fireEvent.click(again);
        expect(within(check).queryByRole('alert')).toBeNull();
        expect(within(check).getByText('Checking…')).toBeDefined();
        await waitFor(() => expect(document.activeElement).toBe(heading()), WAIT);
        if (lost === times) break;
        await pass(ms + 100);
        expect(document.activeElement).toBe(heading());
      }

      await pass(COUNTING_MS + 100);
      expectOneOfFour(check);
      expect(document.activeElement).toBe(heading());
      expect(checkbox('SMS').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(FOLLOW_UP);
    },
  );

  it('ignores the timed-out check’s own answer', SLOW, async () => {
    const check = await open('followCheckTimedOut');

    tick('SMS');
    await pass(COUNT_TIMES_OUT_MS + 100);
    press('Let check 1 through');
    expect(within(check).getByRole('alert').textContent).toContain(FAILED);
    expectNothingKnown(check);
  });

  it('takes Send without SMS away with the figures it came from', SLOW, async () => {
    const check = await open('followCheckNoCredits');

    tick('SMS');
    expectNothingKnown(check);
    await pass(COUNTING_MS + 100);
    expect(within(check).getByRole('button', { name: /without/u })).toBeDefined();
    tick('WhatsApp');
    expectNothingKnown(check);
  });

  it('sends once after a mixed check, and Cancel gives the draft back', SLOW, async () => {
    const check = await open('followCheck');

    tick('SMS');
    await pass(COUNTING_MS + 100);
    expectOneOfFour(check);
    press(SEND);

    const cancel = await screen.findByRole('button', { name: 'Cancel' }, WAIT);

    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(cancel);
    await waitFor(
      () => expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(FOLLOW_UP),
      WAIT,
    );
  });

  it('schedules once from Later… after a mixed check', SLOW, async () => {
    const check = await open('followCheck');

    tick('SMS');
    await pass(COUNTING_MS + 100);
    expectOneOfFour(check);
    fireEvent.click(later());

    const when = await screen.findByRole('dialog', { name: 'When it goes' }, WAIT);

    fireEvent.click(within(when).getByRole('button', { name: 'Schedule' }));
    expect(await screen.findAllByText(/^Goes /u, {}, WAIT)).toHaveLength(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    ['en', 'Checking…', FAILED, 'Try again'],
    [
      'es',
      'Comprobando…',
      'No se ha podido comprobar a quién puede llegar este mensaje.',
      'Reintentar',
    ],
    ['fr', 'Vérification…', 'Impossible de vérifier qui peut recevoir ce message.', 'Réessayer'],
    [
      'pt',
      'A verificar…',
      'Não foi possível verificar a quem pode chegar esta mensagem.',
      'Tentar novamente',
    ],
  ])('says both in %s', SLOW, async (locale, checking, failed, again) => {
    const check = await open('followCheckFailed', locale);

    tick('SMS');
    expect(within(check).getByText(checking).closest('[lang]')?.getAttribute('lang')).toBe(locale);
    await pass(COUNTING_MS + 100);
    expect(within(check).getByRole('alert').textContent).toContain(failed);
    expect(within(check).getByRole('button', { name: again })).toBeDefined();
  });
});
