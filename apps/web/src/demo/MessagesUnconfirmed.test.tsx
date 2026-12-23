import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { FOLLOW_UP, MW, resetInbox } from './messages.ts';
import { UNCONFIRMED_WORDS } from './messagesUnconfirmed.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const CANCELLED = 'Cancelled. Nothing was sent; your message is back in the box.';
const WENT = 'Not cancelled. It went before your Cancel reached Soirely.';

async function messages(state: string) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

async function seconds(count: number): Promise<void> {
  for (let second = 0; second < count; second += 1) await act(() => vi.advanceTimersByTime(1000));
}

/** Focus moves just after the change that asks for it. */
const settle = () => act(() => vi.advanceTimersByTime(10));

const status = () => document.querySelector('.is-unconfirmed');
const row = () => document.querySelector<HTMLElement>('[data-row="new"]')!;
const bubble = () => screen.getByText(FOLLOW_UP).closest('li') as HTMLElement;
const cancel = () => within(bubble()).queryByRole('button', { name: 'Cancel' });
const spoken = (words: string) =>
  [...document.querySelectorAll('[role="status"]')].filter((one) => one.textContent === words);

const open = (thread: string) =>
  fireEvent.click(document.querySelector<HTMLElement>(`[data-row="${thread}"]`)!);
const said = (words: string) => screen.getByText(words).closest('li') as HTMLElement;
const cancelOf = (words: string) => within(said(words)).getByRole('button', { name: 'Cancel' });

const sendTo = () => screen.queryByRole('button', { name: /^Send to \d/ });

/** Written, checked and confirmed; Soirely answers two seconds later. */
async function sendFollowUp(words: string) {
  fireEvent.change(screen.getByRole('textbox', { name: /follow-up/ }), {
    target: { value: words },
  });
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  for (let step = 0; step < 20 && sendTo() == null; step += 1)
    await act(() => vi.advanceTimersByTime(100));
  fireEvent.click(sendTo()!);
  await settle();
}

describe('A follow-up whose Cancel is not yet confirmed, on the page (sc-203924)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it(
    'says it in the conversation and on the row, with no Cancel and no Who it reached',
    SLOW,
    async () => {
      await messages('unconfirmed');
      await seconds(1);

      expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
      expect(row().textContent).toContain(`Follow-up · ${UNCONFIRMED_WORDS.en}`);
      expect(within(bubble()).queryByRole('button')).toBeNull();
      expect(spoken(UNCONFIRMED_WORDS.en)).toHaveLength(1);
      expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    },
  );

  it('gives way to the cancelled line and the words, once', SLOW, async () => {
    await messages('unconfirmedCancelled');
    expect(status()).toBeNull();
    await seconds(5);
    expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
    await seconds(6);

    expect(status()).toBeNull();
    expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(FOLLOW_UP);
    expect(row().textContent).not.toContain('Follow-up');
    expect(spoken(UNCONFIRMED_WORDS.en)).toHaveLength(0);
  });

  it('gives way to It went and Who it reached', SLOW, async () => {
    await messages('unconfirmedWent');
    await seconds(11);

    expect(status()).toBeNull();
    expect(within(bubble()).getByText(WENT)).toBeDefined();
    expect(within(bubble()).getByRole('button', { name: 'Who it reached' })).toBeDefined();
    expect(screen.queryByText(CANCELLED)).toBeNull();
  });

  it('offers Cancel again while the countdown resumes from a Cancel at 9', SLOW, async () => {
    await messages('unconfirmedEarly');
    await seconds(5);

    expect(screen.getByText('Not cancelled. Check your connection and try again.')).toBeDefined();
    expect(within(bubble()).getByRole('button', { name: 'Cancel' })).toBeDefined();
    await seconds(4);
    expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
    await seconds(6);
    expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
  });

  it(
    'leaves the words and focus of a New alone, and waits with its line in its own conversation',
    SLOW,
    async () => {
      await messages('unconfirmedCancelled');
      await seconds(6);
      fireEvent.click(screen.getByRole('button', { name: 'New' }));
      const subject = await screen.findByRole('textbox', { name: /^Subject/ });
      fireEvent.change(subject, { target: { value: 'Band call at five' } });
      subject.focus();
      await seconds(6);

      expect(document.activeElement).toBe(subject);
      expect((subject as HTMLInputElement).value).toBe('Band call at five');
      expect(screen.queryByText(CANCELLED)).toBeNull();

      fireEvent.click(row());
      await seconds(1);
      expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(FOLLOW_UP);
    },
  );

  it('stays through failed rereads and reopening, and is said once', SLOW, async () => {
    await messages('unconfirmed');
    await seconds(12);
    fireEvent.click(document.querySelector<HTMLElement>('[data-row="ines"]')!);
    expect(status()).toBeNull();
    expect(row().textContent).toContain(UNCONFIRMED_WORDS.en);

    fireEvent.click(row());
    await settle();
    expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
    expect(spoken(UNCONFIRMED_WORDS.en)).toHaveLength(1);
  });

  it.each([
    { state: 'unconfirmedCancelled', at: 'Cancel at 1', resumes: 0 },
    { state: 'unconfirmedEarly', at: 'Cancel at 9', resumes: 4 },
  ])(
    '$at: focus on Cancel goes to its message’s bubble, then to the box with the words',
    SLOW,
    async ({ state, resumes }) => {
      await messages(state);
      await seconds(4);
      expect(document.activeElement).toBe(cancel());

      await seconds(1);
      if (resumes > 0) expect(document.activeElement).toBe(cancel());
      await seconds(resumes);
      await settle();

      expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
      expect(cancel()).toBeNull();
      expect(document.activeElement).toBe(bubble().querySelector('.mg-bubble'));
      expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');

      await seconds(6);
      await settle();
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Message' }));
    },
  );

  it.each([
    { state: 'unconfirmedCancelled', at: 'Cancel at 1', shows: 5 },
    { state: 'unconfirmedEarly', at: 'Cancel at 9', shows: 9 },
  ])(
    '$at: focus elsewhere stays there, through the status and the answer',
    SLOW,
    async ({ state, shows }) => {
      await messages(state);
      await seconds(1);
      const elsewhere = screen.getByRole('button', { name: 'New' });
      elsewhere.focus();

      await seconds(shows - 1);
      expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
      expect(document.activeElement).toBe(elsewhere);

      await seconds(6);
      expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
      expect(document.activeElement).toBe(elsewhere);
    },
  );

  it('keeps focus on the bubble when the message is confirmed sent', SLOW, async () => {
    await messages('unconfirmedWent');
    await seconds(5);
    await settle();
    const focused = bubble().querySelector('.mg-bubble');
    expect(document.activeElement).toBe(focused);

    await seconds(6);
    expect(within(bubble()).getByText(WENT)).toBeDefined();
    expect(document.activeElement).toBe(focused);
  });

  it('says it once, though the host leaves Messages and comes back', SLOW, async () => {
    await messages('unconfirmed');
    await seconds(1);
    expect(spoken(UNCONFIRMED_WORDS.en)).toHaveLength(1);

    cleanup();
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [AT] })} />);
    await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
    fireEvent.click(row());
    await seconds(1);

    expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.en);
    expect(spoken(UNCONFIRMED_WORDS.en)).toHaveLength(0);
  });

  it('says it was cancelled to a host who is in another conversation', SLOW, async () => {
    await messages('unconfirmedCancelled');
    await seconds(6);
    fireEvent.click(document.querySelector<HTMLElement>('[data-row="ines"]')!);
    await seconds(5);

    expect(spoken(MW.cancelledSaid)).toHaveLength(1);
  });

  it(
    'keeps the caret in the host’s own words when the message comes back before them',
    SLOW,
    async () => {
      await messages('unconfirmedCancelled');
      await seconds(6);
      fireEvent.change(screen.getByRole('textbox', { name: /follow-up/ }), {
        target: { value: 'Gates' },
      });
      await settle();
      const box = screen.getByRole('textbox', { name: 'Message' });
      box.focus();
      await settle();
      window.getSelection()?.collapse(box.firstChild, 3);
      await seconds(5);

      expect(box.textContent).toBe(`${FOLLOW_UP}\n\nGates`);
      expect(document.activeElement).toBe(box);
      const at = window.getSelection()!;
      expect(at.focusNode?.textContent?.slice(at.focusOffset)).toBe('es');
    },
  );

  it('sends focus from an ordinary Cancel at 0 to its own message’s bubble', SLOW, async () => {
    await messages('countdown');
    const button = document.querySelector<HTMLElement>('[data-focus="cancel"]')!;
    const own = button.closest('li')?.querySelector('.mg-bubble');
    button.focus();
    await seconds(10);
    await settle();

    expect(button.isConnected).toBe(false);
    expect(own).not.toBeNull();
    expect(document.activeElement).toBe(own);
  });

  it('leaves focus elsewhere when an ordinary countdown reaches 0', SLOW, async () => {
    await messages('countdown');
    const elsewhere = screen.getByRole('button', { name: 'New' });
    elsewhere.focus();
    await seconds(10);
    await settle();

    expect(document.querySelector('[data-focus="cancel"]')).toBeNull();
    expect(document.activeElement).toBe(elsewhere);
  });

  it.each([
    { state: 'unconfirmedCancelled', by: 'the wait for an answer ending' },
    { state: 'unconfirmedEarly', by: 'a countdown reaching 0' },
  ])('leaves focus on another conversation’s Cancel through $by', SLOW, async ({ state }) => {
    await messages(state);
    open('parking');
    await settle();
    await sendFollowUp('Park behind the hall');
    await seconds(2);
    await settle();
    expect(document.activeElement).toBe(cancelOf('Park behind the hall'));

    for (let left = 7; left > 0 && !row().textContent?.includes(UNCONFIRMED_WORDS.en); left -= 1)
      await seconds(1);
    await settle();

    expect(row().textContent).toContain(UNCONFIRMED_WORDS.en);
    expect(document.activeElement).toBe(cancelOf('Park behind the hall'));
  });

  it(
    'leaves focus on another conversation’s Cancel when an ordinary countdown ends',
    SLOW,
    async () => {
      await messages('countdown');
      open('parking');
      await settle();
      await sendFollowUp('Park behind the hall');
      await seconds(2);
      await settle();
      expect(document.activeElement).toBe(cancelOf('Park behind the hall'));

      for (let left = 8; left > 0 && row().textContent?.includes('Sending in'); left -= 1)
        await seconds(1);
      await settle();

      expect(row().textContent).not.toContain('Sending in');
      expect(document.activeElement).toBe(cancelOf('Park behind the hall'));
    },
  );

  it(
    'finishes a Send confirmed before the cancellation is, then gives the words back beside it',
    SLOW,
    async () => {
      await messages('unconfirmedCancelled');
      await seconds(8);
      expect(status()).not.toBeNull();
      await sendFollowUp('Gates');
      await seconds(1);
      expect(status()).not.toBeNull();
      await seconds(2);
      await settle();

      expect(status()).toBeNull();
      expect(document.activeElement).toBe(cancelOf('Gates'));
      expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(FOLLOW_UP);
    },
  );

  it('finishes that Send though the host has gone to another conversation', SLOW, async () => {
    await messages('unconfirmedCancelled');
    await seconds(8);
    await sendFollowUp('Gates');
    open('ines');
    await seconds(3);
    await settle();

    expect(spoken(MW.cancelledSaid)).toHaveLength(1);
    open('new');
    await settle();
    expect(cancelOf('Gates')).toBeDefined();
    expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(FOLLOW_UP);
  });

  it('marks the status with its language', SLOW, async () => {
    await messages('unconfirmedFr');

    expect(status()?.getAttribute('lang')).toBe('fr');
    expect(status()?.textContent).toBe(UNCONFIRMED_WORDS.fr);
    expect(row().textContent).toContain(`Suivi · ${UNCONFIRMED_WORDS.fr}`);
  });
});
