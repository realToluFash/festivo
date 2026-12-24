import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { t } from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const FAILED = 'We could not count the guests for this audience.';
const REFUSED = 'Nobody matches these conditions, so there is no one to send it to.';
const NOBODY = 'No guests chosen yet, so there is nobody to preview it as.';
const NOTE = 'The garden gate is on the left.';
const SUBJECT = 'On the day: the side door';
const LOCALES = [
  ['es', 'No se ha podido contar a los invitados de este público.', 'Reintentar'],
  ['fr', 'Impossible de compter les invités de cette audience.', 'Réessayer'],
  ['pt', 'Não foi possível contar os convidados deste público.', 'Tentar novamente'],
];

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

const at = (key: string): HTMLElement =>
  document.querySelector(`[data-focus="${key}"]`) as HTMLElement;
const chip = (): string | null => at('to-chip').textContent;
const preview = (): HTMLElement => at('preview');
const off = (): string | null => preview().getAttribute('aria-disabled');
const inset = (): HTMLElement | null => screen.queryByRole('region', { name: /^Invitation · /u });
const note = (): HTMLTextAreaElement => at('body') as HTMLTextAreaElement;
const subject = (): HTMLInputElement => at('subject') as HTMLInputElement;

async function ms(count: number): Promise<void> {
  await act(() => vi.advanceTimersByTime(count));
}

async function letThrough(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Let it through' }));
  await ms(COUNTING_MS);
}

function pick(name: string): void {
  fireEvent.click(at('to-chip'));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'To' })).getByRole('radio', {
      name: new RegExp(`^${name}\\s*\\d*$`, 'u'),
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Close To' }));
}

async function edit(): Promise<void> {
  const button = await screen.findByRole('button', { name: 'Edit' });

  await vi.waitFor(() => expect(document.activeElement).toBe(button));
  fireEvent.click(button);
}

function waiting(): void {
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');
  expect(preview().getAttribute('aria-describedby')).toBeNull();
}

function lost(): void {
  expect(screen.getByRole('alert').textContent).toContain(FAILED);
  expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');
}

function nobody(): void {
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.getByText(NOBODY)).toBeDefined();
  expect(off()).toBe('true');
}

function ready(): void {
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('false');
}

async function tryAgain(): Promise<void> {
  const button = screen.getByRole('button', { name: 'Try again' });

  button.focus();
  fireEvent.click(button);
  waiting();
  await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  resetInbox();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Send invitations while its guests are counted (sc-204243)', () => {
  it('names To and waits until 14 guests come back, then previews one', SLOW, async () => {
    await messages('state=inviteCountPending');
    await ms(COUNT_TIMES_OUT_MS);
    waiting();
    expect(chip()).toBe('Not yet invited');
    expect(inset()).toBeNull();

    await letThrough();
    ready();
    expect(chip()).toBe('Not yet invited · 14');
    expect(inset()).not.toBeNull();
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { level: 3, name: /will see it$/u })).toBeDefined();
  });

  it('says nobody only once the count comes back with nobody', SLOW, async () => {
    await messages('state=inviteCountPendingNobody');
    waiting();
    await letThrough();
    nobody();
    expect(chip()).toBe('Not yet invited · 0');
    expect(inset()).toBeNull();
  });

  it('opens already counted, with nobody', SLOW, async () => {
    await messages('state=inviteCountNobody');
    nobody();
    await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
  });

  it('shows a new choice without the last number, then its own', SLOW, async () => {
    await messages('state=inviteCountSwitch');
    expect(chip()).toBe('Not yet invited · 14');
    ready();
    pick('Hasn’t replied');
    expect(chip()).toBe('Hasn’t replied');
    waiting();
    await letThrough();
    expect(chip()).toBe('Hasn’t replied · 25');
    ready();
  });

  it.each([
    ['inviteCountSwitchNobody', /came back after To had changed/u],
    ['inviteCountSwitchFailed', /failed after To had changed/u],
  ])('keeps Coming when the earlier count comes back late (%s)', SLOW, async (state, said) => {
    await messages(`state=${state}`);
    pick('Hasn’t replied');
    await ms(COUNTING_MS);
    expect(chip()).toBe('Hasn’t replied');
    waiting();
    pick('Coming');
    expect(chip()).toBe('Coming');
    waiting();
    await ms(COUNTING_MS);
    expect(chip()).toBe('Coming · 96');
    ready();

    await letThrough();
    expect(screen.getByText(said)).toBeDefined();
    expect(chip()).toBe('Coming · 96');
    ready();
  });

  it.each([
    ['inviteCountFailed', COUNTING_MS],
    ['inviteCountTimedOut', COUNT_TIMES_OUT_MS],
  ])('says the count was lost, and Try again keeps the note (%s)', SLOW, async (state, after) => {
    await messages(`state=${state}`);
    await vi.waitFor(() => expect(document.activeElement).toBe(note()));
    fireEvent.change(note(), { target: { value: NOTE } });
    await ms(after - 100);
    waiting();
    await ms(100);
    lost();
    expect(document.activeElement).toBe(note());

    await tryAgain();
    await ms(COUNTING_MS);
    ready();
    expect(chip()).toBe('Not yet invited · 14');
    expect(note().value).toBe(NOTE);
    expect(document.activeElement).toBe(preview());
  });

  it('says nobody when Try again finds nobody', SLOW, async () => {
    await messages('state=inviteCountFailedNobody');
    await ms(COUNTING_MS);
    lost();
    await tryAgain();
    await ms(COUNTING_MS);
    nobody();
  });

  it.each([
    ['inviteCountFailedAgain', COUNTING_MS],
    ['inviteCountTimedOutAgain', COUNT_TIMES_OUT_MS],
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
    ready();
  });

  it('clears the line at once when To changes', SLOW, async () => {
    await messages('state=inviteCountFailed');
    await ms(COUNTING_MS);
    lost();
    pick('Coming');
    waiting();
    await ms(COUNTING_MS);
    expect(chip()).toBe('Coming · 96');
    ready();
  });

  it('lets Send through to the check while the count is held', SLOW, async () => {
    await messages('state=inviteCountPending');
    fireEvent.click(at('send'));
    expect(screen.getByText('Loading the numbers')).toBeDefined();
    await ms(COUNTING_MS);
    expect(screen.getByRole('button', { name: 'Send to 14 people' })).toBeDefined();
  });

  it('refuses Send for nobody only once the check has answered', SLOW, async () => {
    await messages('state=inviteCountPendingNobody');
    fireEvent.click(at('send'));
    expect(screen.queryByText(REFUSED)).toBeNull();
    await ms(COUNTING_MS);
    expect(screen.getByText(REFUSED)).toBeDefined();
    nobody();
  });

  it.each(LOCALES)('says it in %s', SLOW, async (locale, line, action) => {
    await messages(`state=inviteCountFailed&locale=${locale}`);
    await ms(COUNTING_MS);
    expect(screen.getByRole('alert').textContent).toContain(line);
    expect(screen.getByRole('button', { name: action })).toBeDefined();
  });
});

describe('Edit on a Scheduled message while its guests are counted (sc-204243)', () => {
  it('waits until 96 guests come back, then previews the edits and saves', SLOW, async () => {
    await messages('state=editCountPending');
    expect(screen.queryByRole('button', { name: 'Let it through' })).toBeNull();
    await edit();
    await ms(COUNT_TIMES_OUT_MS);
    waiting();
    fireEvent.change(subject(), { target: { value: SUBJECT } });

    await letThrough();
    ready();
    fireEvent.click(preview());
    expect(
      await screen.findByRole('heading', { level: 3, name: 'As Kwame Mensah will see it' }),
    ).toBeDefined();
    expect(document.querySelector('.mg-page-subject')?.textContent).toBe(SUBJECT);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

    fireEvent.click(at('preview-edit'));
    await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
    expect(subject().value).toBe(SUBJECT);
    ready();
    expect(document.querySelector('.mg-stream')?.textContent).not.toContain(SUBJECT);
    fireEvent.click(at('save'));
    expect(document.querySelector('.mg-stream')?.textContent).toContain(SUBJECT);
  });

  it('saves from the preview too', SLOW, async () => {
    await messages('state=editCountPending');
    await edit();
    fireEvent.change(subject(), { target: { value: SUBJECT } });
    await letThrough();
    fireEvent.click(preview());
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(document.querySelector('.mg-stream')?.textContent).toContain(SUBJECT);
    await vi.waitFor(() => expect(document.activeElement).toBe(at('edit')));
  });

  it('opens Edit on the box after Reload leaves the preview', SLOW, async () => {
    await messages('state=editConflict');
    await ms(COUNTING_MS);
    ready();
    fireEvent.click(preview());
    expect(at('preview-edit')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(at('preview-edit')).toBeNull();

    fireEvent.click(at('edit'));
    expect(at('preview-edit')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(at('body')));
  });

  it('says nobody only once the count comes back with nobody', SLOW, async () => {
    await messages('state=editCountPendingNobody');
    await edit();
    await ms(COUNTING_MS);
    waiting();
    await letThrough();
    nobody();
  });

  it('counts nobody a moment after Edit', SLOW, async () => {
    await messages('state=editCountNobody');
    await edit();
    await ms(COUNTING_MS);
    nobody();
  });

  it.each([
    ['editCountFailed', COUNTING_MS],
    ['editCountTimedOut', COUNT_TIMES_OUT_MS],
  ])('says the count was lost, and Try again keeps the edits (%s)', SLOW, async (state, after) => {
    await messages(`state=${state}`);
    await edit();
    fireEvent.change(subject(), { target: { value: SUBJECT } });
    await vi.waitFor(() => expect(document.activeElement).toBe(at('body')));
    const written = at('body').textContent;

    await ms(after);
    lost();
    expect(document.activeElement).toBe(at('body'));
    await tryAgain();
    await ms(COUNTING_MS);
    ready();
    expect(subject().value).toBe(SUBJECT);
    expect(at('body').textContent).toBe(written);
    expect(document.activeElement).toBe(preview());
    expect(document.querySelector('.mg-stream')?.textContent).not.toContain(SUBJECT);
  });

  it('says nobody when Try again finds nobody', SLOW, async () => {
    await messages('state=editCountFailedNobody');
    await edit();
    await ms(COUNTING_MS);
    lost();
    await tryAgain();
    await ms(COUNTING_MS);
    nobody();
  });

  it.each([
    ['editCountFailedAgain', COUNTING_MS],
    ['editCountTimedOutAgain', COUNT_TIMES_OUT_MS],
  ])('brings the line back when Try again is lost too (%s)', SLOW, async (state, after) => {
    await messages(`state=${state}`);
    await edit();
    await ms(after);
    lost();
    await tryAgain();
    await ms(after);
    lost();
    expect(document.activeElement).toBe(preview());
    await tryAgain();
    await ms(COUNTING_MS);
    ready();
  });

  it('saves while the line shows', SLOW, async () => {
    await messages('state=editCountFailed');
    await edit();
    fireEvent.change(subject(), { target: { value: SUBJECT } });
    await ms(COUNTING_MS);
    lost();
    fireEvent.click(at('save'));
    expect(document.querySelector('.mg-stream')?.textContent).toContain(SUBJECT);
  });

  it.each(LOCALES)('says it in %s', SLOW, async (locale, line, action) => {
    await messages(`state=editCountFailed&locale=${locale}`);
    fireEvent.click(at('edit'));
    await ms(COUNTING_MS);
    expect(screen.getByRole('alert').textContent).toContain(line);
    expect(screen.getByRole('button', { name: action })).toBeDefined();
  });

  it.each([['es'], ['fr'], ['pt']])('marks the nobody sentence as %s', SLOW, async (locale) => {
    await messages(`state=editCountNobody&locale=${locale}`);
    fireEvent.click(at('edit'));
    await ms(COUNTING_MS);
    const why = document.getElementById(preview().getAttribute('aria-describedby') ?? '');

    expect(why?.querySelector(`[lang="${locale}"]`)?.textContent).toBe(
      t('eventMessages.nobodyToPreview', { lng: locale }),
    );
  });
});
