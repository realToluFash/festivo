import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

function open(at: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

const guests = (state: string) => open(`/demo/guests?assistant=${state}`);
const panel = () => screen.getByRole('complementary', { name: 'Assistant' });

describe('the assistant beside an event area (sc-3982)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('opens beside Guests from the header’s button, says it is AI, and closes with Esc back to the button', async () => {
    guests('closed');
    const button = await screen.findByRole('button', { name: 'Assistant' });

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();

    fireEvent.click(button);
    expect(within(panel()).getByText('Knows: Adaeze & Tunde’s wedding › Guests')).toBeDefined();
    expect(
      within(panel()).getByText('This is AI and can be wrong. It suggests changes; you decide.'),
    ).toBeDefined();
    expect(
      within(panel()).getByText(
        'I can answer questions here, but I do not draft or change anything.',
      ),
    ).toBeDefined();
    const input = within(panel()).getByRole('textbox', { name: 'Ask about this event' });
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole('heading', { name: 'Guests', level: 1 })).toBeDefined();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant' }));

    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }));
    expect(
      within(panel()).getByText('This is AI and can be wrong. It suggests changes; you decide.'),
    ).toBeDefined();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Close the assistant' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant' }));
  });

  it('keeps Ask disabled for an empty question or only spaces and line breaks, and has no chips', async () => {
    guests('empty');
    const ask = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('button', { name: 'Ask' });
    const input = within(panel()).getByRole('textbox', { name: 'Ask about this event' });

    expect((ask as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '  \n \n ' } });
    expect((ask as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'Who is coming?' } });
    expect((ask as HTMLButtonElement).disabled).toBe(false);
    expect(within(panel()).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('shows Working from 3 s, then the answer with the server’s Looked at, announced once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guests('empty');
    const input = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('textbox', { name: 'Ask about this event' });

    fireEvent.change(input, { target: { value: 'Who still needs a seat?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(within(panel()).getByText('Who still needs a seat?')).toBeDefined();
    expect(within(panel()).queryByText(/^Working…/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(within(panel()).getByText(/^Working… 3/)).toBeDefined();
    expect(within(panel()).getByRole('button', { name: 'Stop' })).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(within(panel()).queryByText(/^Working…/)).toBeNull();
    expect(within(panel()).queryByText('28 unseated guests')).toBeNull();
    expect(within(panel()).getByRole('status', { hidden: false, name: '' }).textContent).toBe('');
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(within(panel()).getByText('28 unseated guests')).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(within(panel()).getByText('3 tables with space')).toBeDefined();
    expect(within(panel()).getByRole('link', { name: 'Seating' })).toBeDefined();
    expect(within(panel()).getByRole('status', { hidden: false, name: '' }).textContent).toMatch(
      /^28 guests who are coming/,
    );
  });

  it('draws Looked at as plain text, never a link or a button, and says when nothing was read', async () => {
    guests('nothing');
    const looked = (await screen.findByText('Looked at:')).parentElement;

    expect(looked?.textContent).toBe('Looked at: nothing from this event');
    expect(within(looked as HTMLElement).queryByRole('link')).toBeNull();
    expect(within(looked as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('names a guest who resolves and calls the other a guest you can’t see', async () => {
    guests('guests');

    expect(await screen.findByText('Lucas Moreau')).toBeDefined();
    expect(screen.getByText('a guest you can’t see')).toBeDefined();
  });

  it('keeps the question when busy, and holds Try again after a 429', async () => {
    guests('busy');
    expect(
      await screen.findByText('The assistant is busy right now. Your question has been kept.'),
    ).toBeDefined();
    expect(
      (
        within(panel()).getByRole('textbox', {
          name: 'Ask about this event',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe('Who still needs a seat, and where is there room?');
    expect(
      (within(panel()).getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('holds Try again until Retry-After has passed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guests('busy429');
    const again = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('button', { name: 'Try again' });

    expect((again as HTMLButtonElement).disabled).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(
      (within(panel()).getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('puts a refused question back in the input with no Try again, and keeps it out of the conversation', async () => {
    guests('refused');
    expect(await screen.findByText('The assistant cannot answer that.')).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(
      (
        within(panel()).getByRole('textbox', {
          name: 'Ask about this event',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe('Which of them are vegetarian?');
    expect(
      within(panel()).queryByText('Which of them are vegetarian?', { selector: 'p' }),
    ).toBeNull();
    expect(
      within(panel()).queryByText('The assistant is busy right now. Your question has been kept.'),
    ).toBeNull();
  });

  it('keeps the question when it could not answer, with Try again at once', async () => {
    guests('failed');
    expect(
      await screen.findByText('The assistant could not answer. Your question has been kept.'),
    ).toBeDefined();
    expect(
      (within(panel()).getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      within(panel()).queryByText('The assistant is busy right now. Your question has been kept.'),
    ).toBeNull();
  });

  it('offers Start again only once the conversation holds a question, and it moves focus to the input', async () => {
    guests('empty');
    await screen.findByRole('complementary', { name: 'Assistant' });
    expect(within(panel()).queryByRole('button', { name: 'Start again' })).toBeNull();

    guests('working');
    const again = await screen.findAllByRole('button', { name: 'Start again' });
    fireEvent.click(again[again.length - 1] as HTMLElement);
    await act(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Ask about this event');
  });

  it('answers a new question after Start again from the working sample', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guests('working');
    fireEvent.click(
      await within(await screen.findByRole('complementary', { name: 'Assistant' })).findByRole(
        'button',
        { name: 'Start again' },
      ),
    );
    const input = within(panel()).getByRole('textbox', { name: 'Ask about this event' });

    fireEvent.change(input, { target: { value: 'Who still needs a seat?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(within(panel()).getByText(/^Working… 3/)).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(within(panel()).getByText('28 unseated guests')).toBeDefined();
  });

  it('swaps Ask for Stop while it works, and Stop keeps the question marked Stopped (sc-3988)', async () => {
    guests('working');
    const stop = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('button', { name: 'Stop' });

    expect(within(panel()).queryByRole('button', { name: 'Ask' })).toBeNull();
    fireEvent.click(stop);
    expect(within(panel()).getByText('Stopped', { selector: '.ap-ended' })).toBeDefined();
    expect(
      within(panel()).getByText('Who still needs a seat, and where is there room?'),
    ).toBeDefined();
    expect(within(panel()).queryByText('Looked at:')).toBeNull();
    expect(within(panel()).queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Ask' })).toBeDefined();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Ask about this event');
    expect(within(panel()).getByRole('status', { hidden: false, name: '' }).textContent).toBe(
      'Stopped',
    );
  });

  it('keeps the text already written when stopped part way, with no Looked at (sc-3988)', async () => {
    guests('writing');
    const stop = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('button', { name: 'Stop' });

    expect(within(panel()).getByText(/^28 guests who are coming/)).toBeDefined();
    expect(within(panel()).queryByText(/^Working…/)).toBeNull();
    fireEvent.click(stop);
    expect(within(panel()).getByText(/^28 guests who are coming/)).toBeDefined();
    expect(within(panel()).getByText('Stopped', { selector: '.ap-ended' })).toBeDefined();
    expect(within(panel()).queryByText('Looked at:')).toBeNull();
    expect(within(panel()).queryByRole('link', { name: 'Seating' })).toBeNull();
  });

  it('says a dropped answer was cut off, keeps its text, and Try again asks the same question (sc-3988)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guests('cutOff');
    const again = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('button', { name: 'Try again' });

    expect(within(panel()).getByText('The answer was cut off.')).toBeDefined();
    expect(within(panel()).getByText('Table 7, 2 chairs free')).toBeDefined();
    expect(within(panel()).queryByText('Looked at:')).toBeNull();
    fireEvent.click(again);
    expect(within(panel()).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Stop' })).toBeDefined();
    expect(
      within(panel()).getAllByText('Who still needs a seat, and where is there room?'),
    ).toHaveLength(2);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(within(panel()).getByText('28 unseated guests')).toBeDefined();
    expect(within(panel()).getAllByText('The answer was cut off.')).toHaveLength(1);
    expect(within(panel()).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('holds a cut-off turn’s Try again while offline, tied to the offline line (sc-3988)', async () => {
    guests('cutOffOffline');
    const again = (await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('button', { name: 'Try again' })) as HTMLButtonElement;
    const line = within(panel()).getByText('You are offline. Your question has been kept.');

    expect(again.disabled).toBe(true);
    expect(again.getAttribute('aria-describedby')).toBe(line.closest('[id]')?.id);
    fireEvent.click(again);
    expect(within(panel()).queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('cuts a stream off part way when the demo drops it, announcing that and not the fragments (sc-3988)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guests('empty');
    const aside = await screen.findByRole('complementary', { name: 'Assistant' });

    fireEvent.change(within(aside).getByRole('combobox'), { target: { value: 'cutOff' } });
    const input = within(panel()).getByRole('textbox', { name: 'Ask about this event' });
    fireEvent.change(input, { target: { value: 'Who still needs a seat?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(() => vi.advanceTimersByTimeAsync(6000));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(
      within(panel()).getByText('The answer was cut off.', { selector: '.ap-cut > p' }),
    ).toBeDefined();
    expect(within(panel()).getByRole('button', { name: 'Try again' })).toBeDefined();
    expect(within(panel()).getByRole('status', { hidden: false, name: '' }).textContent).toBe(
      'The answer was cut off.',
    );
  });

  it('returns focus to the unavailable line when the assistant goes unavailable with the panel open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guests('empty');
    const input = await within(
      await screen.findByRole('complementary', { name: 'Assistant' }),
    ).findByRole('textbox', { name: 'Ask about this event' });

    fireEvent.change(within(panel()).getByRole('combobox'), {
      target: { value: 'unavailable' },
    });
    fireEvent.change(input, { target: { value: 'Who still needs a seat?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect((screen.getByRole('button', { name: 'Assistant' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.keyDown(within(panel()).getByRole('textbox', { name: 'Ask about this event' }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
    expect(document.activeElement?.textContent).toBe('The assistant is not available right now.');
  });

  it('disables Ask offline and keeps the question', async () => {
    guests('offline');
    expect(await screen.findByText('You are offline. Your question has been kept.')).toBeDefined();
    expect(
      (within(panel()).getByRole('button', { name: 'Ask' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (
        within(panel()).getByRole('textbox', {
          name: 'Ask about this event',
        }) as HTMLTextAreaElement
      ).value,
    ).not.toBe('');
  });

  it('shows the button disabled when unavailable, and none when off', async () => {
    guests('unavailable');
    const button = await screen.findByRole('button', { name: 'Assistant' });

    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('The assistant is not available right now.')).toBeDefined();
  });

  it('shows no button at all when the organisation has turned it off', async () => {
    guests('off');
    await screen.findByRole('heading', { name: 'Guests', level: 1 });
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });

  it('replaces the input when the conversation is full, and Start again clears it', async () => {
    guests('full');
    expect(
      await screen.findByText('This conversation is full. Start again to ask more.'),
    ).toBeDefined();
    expect(within(panel()).queryByRole('textbox', { name: 'Ask about this event' })).toBeNull();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Start again' }));
    expect(within(panel()).getByRole('textbox', { name: 'Ask about this event' })).toBeDefined();
    expect(within(panel()).queryByText('Lucas Moreau')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Guests', level: 1 })).toBeDefined();
  });

  it('opens a long conversation on its latest turn, and again after it is closed', async () => {
    const shown: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this);
    };
    try {
      const latest = () => panel().querySelector('.ap-talk')?.lastElementChild;
      guests('full');
      await screen.findByText('This conversation is full. Start again to ask more.');
      expect(shown.at(-1)).toBe(latest());
      expect(shown.at(-1)?.textContent).toContain('Who has a nut allergy?');

      fireEvent.click(within(panel()).getByRole('button', { name: 'Close the assistant' }));
      shown.length = 0;
      fireEvent.click(screen.getByRole('button', { name: 'Assistant' }));
      expect(shown.at(-1)).toBe(latest());
      expect(shown.at(-1)?.textContent).toContain('Who has a nut allergy?');
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('offers Ask an owner when drafting is off, then says the owner was sent the link', async () => {
    guests('questionsOnlyAsk');
    expect(
      await screen.findByText('Drafting is off until 1 December, or sooner if credits are added.'),
    ).toBeDefined();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Ask an owner' }));
    expect(
      within(panel()).getByText('The owner has been sent the link to Plan and billing.'),
    ).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });

  it('keeps the conversation and changes the Knows line as the person moves between areas', async () => {
    open('/demo/events/evt-wed-4/assistant?area=guests&state=guests');
    expect(await screen.findByText('Knows: Adaeze & Tunde’s wedding › Guests')).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: 'Schedule' }));
    expect(await screen.findByText('Knows: Adaeze & Tunde’s wedding › Schedule')).toBeDefined();
    expect(within(panel()).getByText('Lucas Moreau')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Service' })).toBeDefined();
  });
});
