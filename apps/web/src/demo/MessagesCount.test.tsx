import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { t } from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { ANSWER_MS } from './Messages.tsx';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const FAILED = 'We could not count the guests for this audience.';
const NAMES_LOST = 'The guest list did not load.';
const REFUSED = 'Nobody matches these conditions, so there is no one to send it to.';
const REACHES = 'SMS reaches 9 of 25 · 16 have no mobile number';
const NOBODY = 'No guests chosen yet, so there is nobody to preview it as.';

async function messages(query: string): Promise<void> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/messages?${query}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const chip = (): HTMLElement => document.querySelector('[data-focus="to-chip"]') as HTMLElement;
const preview = (): HTMLElement => screen.getByRole('button', { name: 'Preview' });
const off = (): string | null => preview().getAttribute('aria-disabled');

async function ms(count: number): Promise<void> {
  await act(() => vi.advanceTimersByTime(count));
}

async function letThrough(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Let it through' }));
  await ms(COUNTING_MS);
}

function pick(name: string): void {
  fireEvent.click(chip());
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'To' })).getByRole('radio', {
      name: new RegExp(`^${name}\\s*\\d*$`, 'u'),
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Close To' }));
}

function pickSaved(name: string): void {
  fireEvent.click(chip());
  fireEvent.click(screen.getByRole('radio', { name }));
  fireEvent.click(screen.getByRole('button', { name: 'Close To' }));
}

const retry = (): HTMLElement | null => screen.queryByRole('button', { name: 'Try again' });
const subject = (): HTMLInputElement =>
  screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement;
const message = (): HTMLElement => screen.getByRole('textbox', { name: 'Message' });

function noFailure(): void {
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.queryByText(NAMES_LOST)).toBeNull();
  expect(retry()).toBeNull();
}

function lost(name = 'Hasn’t replied'): void {
  expect(chip().textContent).toBe(name);
  expect(screen.getByRole('alert').textContent).toContain(FAILED);
  expect(retry()).not.toBeNull();
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');
  expect(screen.queryByText(/^SMS reaches/u)).toBeNull();
}

function counted25(): void {
  expect(chip().textContent).toBe('Hasn’t replied · 25');
  expect(off()).toBe('false');
  expect(screen.queryByText(NOBODY)).toBeNull();
  noFailure();
}

async function tryAgain(): Promise<void> {
  const button = retry() as HTMLElement;

  button.focus();
  fireEvent.click(button);
  waiting();
  await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
}

function unnamed(name = 'Hasn’t replied · 25'): void {
  noFailure();
  expect(chip().textContent).toBe(name);
  expect(off()).toBe('true');
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(screen.getByText(REACHES)).toBeDefined();
}

function namesLost(name = 'Hasn’t replied · 25'): void {
  expect(chip().textContent).toBe(name);
  expect(screen.getByRole('alert').textContent).toContain(NAMES_LOST);
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(retry()).not.toBeNull();
  expect(off()).toBe('true');
  expect(screen.getByText(REACHES)).toBeDefined();
}

async function namesAgain(): Promise<void> {
  const button = retry() as HTMLElement;

  button.focus();
  fireEvent.click(button);
  unnamed();
  await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
}

async function sendAndChange(): Promise<void> {
  send();
  await ms(COUNTING_MS);
  fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
}

function send(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

function waiting(name = 'Hasn’t replied'): void {
  noFailure();
  expect(chip().textContent).toBe(name);
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');
  expect(preview().getAttribute('aria-describedby')).toBeNull();
  expect(screen.queryByText(/^SMS reaches/u)).toBeNull();
}

function nobody(): void {
  noFailure();
  expect(chip().textContent).toBe('Hasn’t replied · 0');
  expect(screen.getByText(NOBODY)).toBeDefined();
  expect(off()).toBe('true');
  expect(screen.queryByText(/^SMS reaches/u)).toBeNull();
}

function refusedForNobody(): void {
  nobody();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(REFUSED)).toBeDefined();
  expect((document.activeElement as HTMLElement).dataset.focus).toBe('refused');
}

const seeWho = (): HTMLElement | null => screen.queryByRole('button', { name: 'See who' });

describe('New message while its guests are counted (sc-203614)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('names To and says nothing of nobody until 25 guests come back', SLOW, async () => {
    await messages('state=countPending');
    await ms(COUNT_TIMES_OUT_MS);
    waiting();

    await letThrough();
    expect(chip().textContent).toBe('Hasn’t replied · 25');
    expect(off()).toBe('false');
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { level: 3, name: /will see it$/u })).toBeDefined();
  });

  it('waits the same way after Use this draft, with focus in Subject', SLOW, async () => {
    await messages('assistant=beside&state=countPending');
    expect(chip().textContent).toBe('Coming · 96');
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    await ms(COUNTING_MS);
    waiting();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Subject' })),
    );

    await letThrough();
    expect(off()).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await ms(COUNTING_MS);
    expect(chip().textContent).toBe('Coming · 96');
    expect(off()).toBe('false');
  });

  it('says nobody only once the count comes back with nobody', SLOW, async () => {
    await messages('assistant=beside&state=countPendingNobody');
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    await ms(COUNTING_MS);
    waiting();

    await letThrough();
    nobody();
  });

  it('opens already counted, with nobody (countNobody)', SLOW, async () => {
    await messages('state=countNobody');
    nobody();
  });

  it('keeps Coming when the earlier count of nobody comes back after it', SLOW, async () => {
    await messages('state=countPendingNobody');
    waiting();
    pick('Coming');
    expect(chip().textContent).toBe('Coming');
    expect(screen.queryByText(NOBODY)).toBeNull();
    await ms(COUNTING_MS);
    expect(chip().textContent).toBe('Coming · 96');
    expect(off()).toBe('false');

    await letThrough();
    expect(chip().textContent).toBe('Coming · 96');
    expect(screen.queryByText(NOBODY)).toBeNull();
    expect(off()).toBe('false');
  });

  it.each([
    ['countFailed', COUNTING_MS],
    ['countTimedOut', COUNT_TIMES_OUT_MS],
  ])('says the count was lost, and Try again finds 25 (%s)', SLOW, async (state, after) => {
    await messages(`state=${state}`);
    await vi.waitFor(() => expect(document.activeElement).toBe(message()));
    fireEvent.change(subject(), { target: { value: 'Parking on Saturday' } });
    const written = message().textContent;

    waiting();
    await ms(after);
    lost();
    expect(document.activeElement).toBe(message());

    await tryAgain();
    await ms(COUNTING_MS);
    counted25();
    expect(document.activeElement).toBe(preview());
    expect(subject().value).toBe('Parking on Saturday');
    expect(message().textContent).toBe(written);
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { level: 3, name: /will see it$/u })).toBeDefined();
  });

  it('says nobody when Try again finds nobody', SLOW, async () => {
    await messages('state=countFailedNobody');
    await ms(COUNTING_MS);
    lost();
    await tryAgain();
    await ms(COUNTING_MS);
    nobody();
  });

  it.each([
    ['countFailedAgain', COUNTING_MS],
    ['countTimedOutAgain', COUNT_TIMES_OUT_MS],
  ])('brings the line back when Try again is lost too (%s)', SLOW, async (state, after) => {
    await messages(`state=${state}`);
    await ms(after);
    lost();
    await tryAgain();
    await ms(after);
    lost();
    expect(document.activeElement).toBe(preview());
    await tryAgain();
    await ms(COUNTING_MS);
    counted25();
  });

  it('clears the line at once on a switch, and counts afresh on the way back', SLOW, async () => {
    await messages('state=countFailed');
    await ms(COUNTING_MS);
    lost();
    pick('Coming');
    noFailure();
    expect(chip().textContent).toBe('Coming');
    pick('Hasn’t replied');
    waiting();
    await ms(COUNTING_MS);
    counted25();
  });

  it('clears the line for a saved audience with the same conditions too', SLOW, async () => {
    await messages('state=countFailedAgain');
    await ms(COUNTING_MS);
    lost();
    pickSaved('No reply yet');
    waiting('No reply yet');
    await ms(COUNTING_MS);
    lost('No reply yet');
    pick('Hasn’t replied');
    waiting();
    await ms(COUNTING_MS);
    counted25();
    pickSaved('No reply yet');
    expect(chip().textContent).toBe('No reply yet · 25 guests');
    expect(off()).toBe('false');
    noFailure();
  });

  it('gives a saved audience its own ten seconds when it is picked mid-count', SLOW, async () => {
    await messages('state=countTimedOut');
    await ms(COUNT_TIMES_OUT_MS - 1000);
    waiting();
    pickSaved('No reply yet');
    await ms(2000);
    waiting('No reply yet');
    await ms(COUNT_TIMES_OUT_MS);
    lost('No reply yet');
  });

  it(
    'counts again when the audience is saved under a name while the line shows',
    SLOW,
    async () => {
      await messages('state=countFailed');
      await ms(COUNTING_MS);
      lost();
      fireEvent.click(chip());
      fireEvent.click(screen.getByRole('button', { name: 'Save this audience' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Name this audience' }), {
        target: { value: 'Still to reply' },
      });
      lost();
      fireEvent.click(screen.getByRole('button', { name: 'Save audience' }));
      waiting('Still to reply');
      await ms(COUNTING_MS);
      expect(chip().textContent).toBe('Still to reply · 25 guests');
      expect(off()).toBe('false');
      noFailure();
    },
  );

  it('keeps Coming when the earlier count times out after it', SLOW, async () => {
    await messages('state=countTimedOut');
    waiting();
    pick('Coming');
    await ms(COUNTING_MS);
    await ms(COUNT_TIMES_OUT_MS);
    expect(chip().textContent).toBe('Coming · 96');
    expect(off()).toBe('false');
    expect(screen.queryByText(NOBODY)).toBeNull();
    noFailure();
  });

  it.each([
    ['es', 'No se ha podido contar a los invitados de este público.', 'Reintentar'],
    ['fr', 'Impossible de compter les invités de cette audience.', 'Réessayer'],
    ['pt', 'Não foi possível contar os convidados deste público.', 'Tentar novamente'],
  ])('says it in %s', SLOW, async (locale, line, action) => {
    await messages(`state=countFailed&locale=${locale}`);
    await ms(COUNTING_MS);
    expect(screen.getByRole('alert').textContent).toContain(line);
    expect(screen.getByRole('button', { name: action })).toBeDefined();
  });

  it.each([['es'], ['fr'], ['pt']])('marks the nobody sentence as %s', SLOW, async (locale) => {
    await messages(`state=countNobody&locale=${locale}`);
    const why = document.getElementById(
      document.querySelector('[data-focus="preview"]')?.getAttribute('aria-describedby') ?? '',
    );

    expect(why?.querySelector(`[lang="${locale}"]`)?.textContent).toBe(
      t('eventMessages.nobodyToPreview', { lng: locale }),
    );
  });

  it('lets Send through to the check while the count is held', SLOW, async () => {
    await messages('state=countPending');
    send();
    expect(screen.queryByText(REFUSED)).toBeNull();
    await ms(COUNTING_MS);
    expect(screen.queryByText(REFUSED)).toBeNull();
    expect(screen.getByRole('alertdialog')).toBeDefined();
  });

  it('keeps the check’s number when the first count is lost after it', SLOW, async () => {
    await messages('state=countTimedOut');
    await ms(1000);
    waiting();
    send();
    await ms(COUNTING_MS);
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    unnamed();

    await ms(COUNT_TIMES_OUT_MS);
    namesLost();
    await namesAgain();
    await ms(COUNTING_MS);
    counted25();
  });

  it('asks once more by itself after the check found guests', SLOW, async () => {
    await messages('state=countFailed');
    await ms(COUNTING_MS);
    lost();
    await sendAndChange();
    unnamed();
    await ms(COUNTING_MS);
    counted25();
  });

  it('says the list did not load when that ask is lost too, and asks no more', SLOW, async () => {
    await messages('state=countFailedAgain');
    await ms(COUNTING_MS);
    lost();
    await sendAndChange();
    unnamed();
    await ms(COUNTING_MS);
    namesLost();
    await ms(COUNT_TIMES_OUT_MS * 6);
    namesLost();
    await namesAgain();
    await ms(COUNTING_MS);
    counted25();
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { level: 3, name: /will see it$/u })).toBeDefined();
  });

  it('brings the line back when Try again does not find who they are', SLOW, async () => {
    await messages('state=countNamesLostAgain');
    await vi.waitFor(() => expect(document.activeElement).toBe(message()));
    unnamed();
    await ms(COUNTING_MS);
    namesLost();
    expect(document.activeElement).toBe(message());
    await namesAgain();
    await ms(COUNTING_MS);
    namesLost();
    expect(document.activeElement).toBe(preview());
    await namesAgain();
    await ms(COUNTING_MS);
    counted25();
  });

  it('takes To to nobody when Try again finds that everyone has replied', SLOW, async () => {
    await messages('state=countNamesLostNobody');
    unnamed();
    await ms(COUNTING_MS);
    namesLost();
    await namesAgain();
    await ms(COUNTING_MS);
    nobody();
    expect(document.activeElement).toBe(preview());
    send();
    expect(screen.getByText(REFUSED)).toBeDefined();
  });

  it.each([
    ['the check', false],
    ['Send later', true],
  ])('goes back to writing when Try again empties To with %s open', SLOW, async (_open, later) => {
    await messages('state=countNamesLostNobody');
    await ms(COUNTING_MS);
    namesLost();
    await namesAgain();
    send();
    expect(screen.getByRole('alertdialog')).toBeDefined();
    if (later) {
      fireEvent.click(document.querySelector('[data-focus="later"]') as HTMLElement);
      expect(screen.getByRole('dialog')).toBeDefined();
    }
    await ms(COUNTING_MS);
    refusedForNobody();
  });

  async function confirmedAsToEmpties(): Promise<void> {
    await messages('state=countNamesLostNobody');
    await ms(COUNTING_MS);
    namesLost();
    await namesAgain();
    send();
    fireEvent.click(screen.getByRole('button', { name: 'Send to 25 people' }));
    await ms(COUNTING_MS);
  }

  it('leaves a confirmed Send to its own answer, which sends nothing to nobody', SLOW, async () => {
    await confirmedAsToEmpties();
    expect(screen.getByRole('alertdialog')).toBeDefined();
    expect(screen.queryByText(REFUSED)).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Send to 25 people' }).getAttribute('aria-disabled'),
    ).toBe('true');

    await ms(ANSWER_MS);
    await ms(1);
    refusedForNobody();
    await ms(ANSWER_MS * 6);
    refusedForNobody();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    pick('Coming');
    expect(screen.queryByText(REFUSED)).toBeNull();
  });

  it('keeps that message as Not sent when the host has opened another', SLOW, async () => {
    await confirmedAsToEmpties();
    const list = within(screen.getByRole('region', { name: 'Messages' }));

    fireEvent.click(list.getByRole('link', { name: /^Kwame Mensah/u }));
    await ms(ANSWER_MS);

    const row = list.getByRole('link', { name: /^New message, .*Not sent/u });

    fireEvent.click(row);
    await ms(COUNTING_MS);
    refusedForNobody();
  });

  it('goes back to writing when the retry empties To while the check loads', SLOW, async () => {
    await messages('assistant=beside&state=countNamesLostNobody');
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    await ms(COUNTING_MS);
    lost();
    fireEvent.click(retry() as HTMLElement);
    send();
    expect(screen.getByText('Loading the numbers')).toBeDefined();
    await ms(COUNTING_MS);
    refusedForNobody();
    await ms(COUNTING_MS);
    refusedForNobody();
  });

  it('offers See who only once the guests’ names are in', SLOW, async () => {
    await messages('state=countNamesLost');
    fireEvent.click(chip());
    expect(seeWho()).toBeNull();
    await ms(COUNTING_MS);
    namesLost();
    expect(seeWho()).toBeNull();
    fireEvent.click(retry() as HTMLElement);
    expect(seeWho()).toBeNull();
    await ms(COUNTING_MS);
    expect(seeWho()).not.toBeNull();
  });

  it('heads the Assistant’s draft with To’s number once everyone has replied', SLOW, async () => {
    await messages('assistant=beside&state=countNamesLostNobody');
    const headed = (count: number): HTMLElement[] =>
      screen.queryAllByText(new RegExp(`^Draft for Hasn’t replied · ${count}$`, 'u'));

    expect(headed(25)).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    await ms(COUNTING_MS);
    await tryAgain();
    await ms(COUNTING_MS);
    nobody();
    expect(headed(25)).toHaveLength(0);
    expect(headed(0)).not.toHaveLength(0);
  });

  it('opens the check from Send while the list is on its way, and after', SLOW, async () => {
    await messages('state=countNamesLostAgain');
    unnamed();
    send();
    expect(screen.getByRole('alertdialog')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    await ms(COUNTING_MS);
    namesLost();
    send();
    expect(screen.getByRole('alertdialog')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    namesLost();
  });

  it('clears that line on a switch, and keeps the number for the same guests', SLOW, async () => {
    await messages('state=countNamesLostAgain');
    await ms(COUNTING_MS);
    namesLost();
    pickSaved('No reply yet');
    unnamed('No reply yet · 25 guests');
    await ms(COUNTING_MS);
    namesLost('No reply yet · 25 guests');
    pick('Coming');
    noFailure();
    await ms(COUNTING_MS);
    expect(chip().textContent).toBe('Coming · 96');
    expect(off()).toBe('false');
  });

  it.each([
    ['es', 'No se ha podido cargar la lista de invitados.', 'Reintentar'],
    ['fr', 'Impossible de charger la liste des invités.', 'Réessayer'],
    ['pt', 'Não foi possível carregar a lista de convidados.', 'Tentar novamente'],
  ])('says the list did not load in %s', SLOW, async (locale, line, action) => {
    await messages(`state=countNamesLost&locale=${locale}`);
    await ms(COUNTING_MS);
    expect(screen.getByRole('alert').textContent).toContain(line);
    expect(screen.getByRole('button', { name: action })).toBeDefined();
  });

  it.each([['countPendingNobody'], ['countFailedNobody']])(
    'refuses Send for nobody only once the check has answered (%s)',
    SLOW,
    async (state) => {
      await messages(`state=${state}`);
      await ms(COUNTING_MS);
      send();
      expect(screen.queryByText(REFUSED)).toBeNull();
      expect(screen.getByText('Loading the numbers')).toBeDefined();
      await ms(COUNTING_MS);
      expect(screen.getByText(REFUSED)).toBeDefined();
      nobody();
    },
  );
});
