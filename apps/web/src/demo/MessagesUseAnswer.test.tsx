import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { PUBLISHED, TYPED_DRAFT } from './messagesUseAnswer.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const USE = { name: 'Use an answer' };
const PARKING = PUBLISHED[0]!;

const AT = '/demo/events/evt-wed-4/messages';

async function messages(state: string | null, locale?: string) {
  const query = [state && `state=${state}`, locale && `locale=${locale}`].filter(Boolean);
  const router = createMemoryRouter(routes, {
    initialEntries: [query.length === 0 ? AT : `${AT}?${query.join('&')}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
  return router;
}

async function openGuest(name: string): Promise<HTMLElement> {
  const list = screen.getByRole('region', { name: 'Messages' });

  fireEvent.click(within(list).getByText(name));
  return screen.findByRole('log', { name }, WAIT);
}

const field = () => screen.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement;
const later = (ms: number) =>
  act(async () => {
    await new Promise((done) => setTimeout(done, ms));
  });

describe('Use an answer at a desk (sc-224271)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it('puts a picked answer under the draft and the caret at its end', SLOW, async () => {
    await messages('useAnswerDraft');
    fireEvent.click(await screen.findByRole('button', USE, WAIT));
    const menu = await screen.findByRole('menu', USE, WAIT);
    const rows = within(menu).getAllByRole('menuitem');

    expect(rows).toHaveLength(5);
    expect(document.activeElement).toBe(rows[0]);
    expect(within(menu).getByRole('menuitem', { name: PARKING.question })).toBe(rows[0]);

    fireEvent.click(rows[0]!);

    const next = `${TYPED_DRAFT}\n${PARKING.answer}`;

    expect(field().value).toBe(next);
    await waitFor(() => expect(document.activeElement).toBe(field()));
    expect(field().selectionStart).toBe(next.length);
    expect(screen.queryByRole('menu', USE)).toBeNull();
    expect(
      await screen.findByText('Answer added to your draft. Nothing has been sent.', {}, WAIT),
    ).toBeDefined();
  });

  it('lands a reply once, wherever the host goes while it is sending', SLOW, async () => {
    await messages('useAnswerDraft');

    fireEvent.change(field(), { target: { value: 'Ask for Sam at the gate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await openGuest('Kwame Mensah');
    expect(field().readOnly).toBe(false);
    await openGuest('Lucía Ortega');
    expect(field().readOnly).toBe(true);
    expect(field().value).toBe('Ask for Sam at the gate');
    await openGuest('Kwame Mensah');
    await later(2000);

    const thread = await openGuest('Lucía Ortega');

    expect(within(thread).getAllByText('Ask for Sam at the gate')).toHaveLength(1);
    expect(field().value).toBe('');
    expect(field().readOnly).toBe(false);
  });

  it('lands a reply once when Messages opens again while it is sending', SLOW, async () => {
    const router = await messages('useAnswerDraft');

    fireEvent.change(field(), { target: { value: 'Ask for Sam at the gate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(() => router.navigate(AT));

    const thread = await openGuest('Lucía Ortega');

    await later(2000);
    expect(within(thread).getAllByText('Ask for Sam at the gate')).toHaveLength(1);
    expect(field().value).toBe('');

    await act(() => router.navigate('/demo/events'));
    await act(() => router.navigate(AT));
    expect(
      within(await openGuest('Lucía Ortega')).getAllByText('Ask for Sam at the gate'),
    ).toHaveLength(1);
  });

  it.each([null, 'useAnswerDraft'])(
    'keeps each guest’s unsent words while the host is elsewhere, at %s',
    SLOW,
    async (state) => {
      const router = await messages(state);

      await openGuest('Lucía Ortega');
      fireEvent.change(field(), { target: { value: 'For Lucía alone' } });
      await openGuest('Kwame Mensah');
      expect(field().value).toBe('');
      fireEvent.change(field(), { target: { value: 'For Kwame alone' } });
      await openGuest('Lucía Ortega');
      expect(field().value).toBe('For Lucía alone');
      await openGuest('Kwame Mensah');
      expect(field().value).toBe('For Kwame alone');

      await act(() => router.navigate('/demo/events'));
      await act(() => router.navigate(AT));
      await openGuest('Lucía Ortega');
      expect(field().value).toBe('For Lucía alone');
    },
  );

  it.each(['the button', 'the keys'])(
    'sends nothing over 10,000 characters, by %s, then sends once at 10,000',
    SLOW,
    async (way) => {
      await messages('useAnswerFits');
      const send = () =>
        way === 'the keys'
          ? fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
          : fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const fits = `${field().value}\nÉ`;
      const thread = screen.getByRole('log', { name: 'Lucía Ortega' });
      const before = thread.textContent;

      fireEvent.change(field(), { target: { value: `${fits}X` } });
      send();
      expect(screen.getByRole('alert').textContent).toBe(
        'Shorten the message to 10,000 characters or fewer.',
      );
      await later(1700);
      expect(field().value).toBe(`${fits}X`);
      expect(field().readOnly).toBe(false);
      expect(thread.textContent).toBe(before);

      fireEvent.change(field(), { target: { value: fits } });
      expect(screen.queryByRole('alert')).toBeNull();
      send();
      send();
      await later(1700);
      expect(thread.textContent?.split('É')).toHaveLength(2);
      expect(field().value).toBe('');

      const row = within(screen.getByRole('region', { name: 'Messages' })).getByRole('link', {
        name: /^Lucía Ortega/u,
      });

      expect(row.getAttribute('aria-label')?.length).toBeLessThan(140);
      expect(row.querySelector('.desk-row-line')?.textContent).toMatch(
        /^On the guest’s page · .+…$/u,
      );
    },
  );

  it.each([
    ['en', 'Answer added to your draft. Nothing has been sent.'],
    ['es', 'Se ha añadido la respuesta al borrador. No se ha enviado nada.'],
    ['fr', 'La réponse a été ajoutée à votre brouillon. Rien n’a été envoyé.'],
    ['pt', 'A resposta foi adicionada ao rascunho. Não foi enviado nada.'],
  ])('says an answer went in, in its own language: %s', SLOW, async (locale, words) => {
    await messages('useAnswerPicker', locale);
    fireEvent.click((await screen.findAllByRole('menuitem', {}, WAIT))[0]!);
    expect((await screen.findByText(words, {}, WAIT)).closest('[lang]')?.getAttribute('lang')).toBe(
      locale,
    );
  });

  it('calls the event finished where its box says so', SLOW, async () => {
    await messages('closedEnded');
    expect(screen.getAllByText('Finished').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Live/)).toBeNull();
  });

  it('follows the arrow keys, and Escape goes back to the draft as it was', SLOW, async () => {
    await messages('useAnswerPicker');
    const menu = await screen.findByRole('menu', USE, WAIT);
    const rows = within(menu).getAllByRole('menuitem');

    fireEvent.keyDown(rows[0]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[4]);
    fireEvent.keyDown(rows[4]!, { key: 'Escape' });
    expect(screen.queryByRole('menu', USE)).toBeNull();
    expect(field().value).toBe(TYPED_DRAFT);
    await waitFor(() => expect(document.activeElement).toBe(field()));
  });

  it('keeps a draft the answer does not fit, until it is shortened', SLOW, async () => {
    await messages('useAnswerFits');
    const before = field().value;

    fireEvent.change(field(), { target: { value: `${before}a` } });
    fireEvent.click(await screen.findByRole('button', USE, WAIT));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Which letter/ }, WAIT));
    expect(screen.getByText(/would exceed the 10,000-character limit/)).toBeDefined();
    expect(field().value).toBe(`${before}a`);

    fireEvent.change(field(), { target: { value: before } });
    expect(screen.queryByText(/would exceed/)).toBeNull();
    fireEvent.click(screen.getByRole('button', USE));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Which letter/ }, WAIT));
    expect(field().value).toBe(`${before}\nÉ`);
  });

  it('offers Try again where the answers did not load', SLOW, async () => {
    await messages('useAnswerFailed');
    const again = await screen.findByRole('button', { name: 'Try again' }, WAIT);

    expect(document.activeElement).toBe(again);
    expect(field().value).toBe(TYPED_DRAFT);
    fireEvent.click(again);
    expect(await screen.findAllByRole('menuitem', {}, WAIT)).toHaveLength(5);
  });

  it('takes the action away once the last answer is gone, and says so', SLOW, async () => {
    await messages('useAnswerGone');
    fireEvent.click(await screen.findByRole('button', USE, WAIT));
    expect(
      await screen.findByText('This event no longer has any published answers.', {}, WAIT),
    ).toBeDefined();
    expect(screen.queryByRole('button', USE)).toBeNull();
    fireEvent.change(field(), { target: { value: 'Hello' } });
    expect(screen.queryByText(/no longer has any/)).toBeNull();
  });

  it('never opens a slow load in the next guest’s conversation', { timeout: 30000 }, async () => {
    await messages('useAnswerSlow');
    fireEvent.click(await screen.findByRole('button', USE, WAIT));
    const list = screen.getByRole('region', { name: 'Messages' });

    fireEvent.click(within(list).getByText('Kwame Mensah'));
    await screen.findByRole('log', { name: 'Kwame Mensah' }, WAIT);
    fireEvent.change(field(), { target: { value: 'Hello Kwame' } });
    await later(6500);
    expect(screen.queryByRole('menu', USE)).toBeNull();
    expect(field().value).toBe('Hello Kwame');
  });

  it.each(['useAnswerNone', 'useAnswerChecking', 'useAnswerSending', 'readOnly', 'notMatched'])(
    'has no action at %s',
    SLOW,
    async (state) => {
      await messages(state);
      await later(500);
      expect(screen.queryByRole('button', USE)).toBeNull();
    },
  );

  it.each([
    ['closedDraftAnswer', 'Valentina Restrepo'],
    ['closedEnded', 'Lucía Ortega'],
  ])('has no action in a conversation at %s', SLOW, async (state, guest) => {
    await messages(state);
    fireEvent.click(within(screen.getByRole('region', { name: 'Messages' })).getByText(guest));
    await screen.findByRole('log', { name: guest }, WAIT);
    await later(500);
    expect(field().disabled).toBe(true);
    expect(screen.queryByRole('button', USE)).toBeNull();
  });

  it.each(['noticeUnsubscribed', 'noticeQuiet', 'noChannel'])(
    'keeps the action at %s, where only the notice cannot go',
    SLOW,
    async (state) => {
      await messages(state);
      expect(await screen.findByRole('button', USE, WAIT)).toBeDefined();
    },
  );
});
