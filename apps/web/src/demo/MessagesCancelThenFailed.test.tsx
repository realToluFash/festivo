import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { ONE_PANE } from '../phoneWidth.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { FOLLOW_UP, GATES, SHUTTLE, resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

async function messages(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function box(): HTMLElement {
  return screen.getByRole('textbox', { name: 'Message' });
}

function failedLine(): string {
  return screen.getByRole('alert').querySelector('p')?.textContent ?? '';
}

function failedBubble(): HTMLElement {
  const alert = screen.getByRole('alert');
  return alert.closest('li') ?? alert;
}

function newRow(): HTMLElement {
  return within(screen.getByRole('region', { name: 'Messages' })).getByRole('link', {
    name: /^New message/,
  });
}

function listLink(name: RegExp): HTMLElement {
  return within(screen.getByRole('region', { name: 'Messages' })).getByRole('link', { name });
}

function row(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-row="${id}"]`);
}

function onePane(): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === ONE_PANE,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as never,
  );
}

async function seconds(count: number): Promise<void> {
  for (let second = 0; second < count; second += 1) await act(() => vi.advanceTimersByTime(1000));
}

describe('A Send or Schedule that fails after a Cancel closed its check (sc-134137, #172304, #172351)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it(
    'keeps the failed Send under its own bubble with Try again, and Gates in the box',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenSendFailed');

      expect(box().textContent).toBe(GATES);
      expect(
        screen.getByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeDefined();
      const failed = failedBubble();
      expect(failed.textContent).toContain(FOLLOW_UP);
      expect(failedLine()).toBe('Not sent. Check your connection and try again.');

      fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
      expect(screen.getByRole('alert').querySelector('p')).toBeNull();
      expect(
        within(failed).getByRole('button', { name: 'Try again' }).getAttribute('aria-disabled'),
      ).toBe('true');
      await seconds(2);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        screen.getByText(/Sending in \d+…/, { selector: '.mg-countdown-words' }),
      ).toBeDefined();
      expect(box().textContent).toBe(GATES);
    },
  );

  it(
    'names the failed Schedule’s time, and Try again schedules it for that time',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenScheduleFailed');

      expect(box().textContent).toBe(GATES);
      expect(failedLine()).toMatch(/^Not scheduled for .+ at 17:00\. Try again in a moment\.$/);
      expect(failedBubble().textContent).toContain(FOLLOW_UP);

      fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
      expect(screen.getByRole('alert').querySelector('p')).toBeNull();
      expect(screen.queryByText(/^Scheduled for /)).toBeNull();
      await seconds(2);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(box().textContent).toBe(GATES);
    },
  );

  it('puts a retried Send’s Cancel back first, then a blank line, then Gates', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('cancelThenSendFailed');

    fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
    await seconds(3);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await seconds(3);

    expect(box().textContent).toBe(`${FOLLOW_UP}\n\n${GATES}`);
  });

  it(
    'counts the retried Send and a Send after it each on its own, each with its own Cancel',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenSendFailed');

      fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
      await seconds(3);
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(await screen.findByRole('button', { name: /^Send to \d+ people$/ }, WAIT));
      await seconds(3);

      const counts = () =>
        screen
          .getAllByText(/Sending in \d+…/, { selector: '.mg-countdown-words' })
          .map((one) => one.textContent);
      const before = counts();
      expect(before).toHaveLength(2);
      await seconds(1);
      const after = counts();
      expect(after[0]).not.toBe(before[0]);
      expect(after[1]).not.toBe(before[1]);

      fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0] as HTMLElement);
      await seconds(3);
      expect(box().textContent).toBe(FOLLOW_UP);
      expect(counts()).toHaveLength(1);
    },
  );

  it.each([
    ['the retried Send first', 0, 1],
    ['the Send after it first', 1, 0],
  ] as const)(
    'answers two Cancels pressed a second apart, %s, each on its own (#172889)',
    SLOW,
    async (_order, first, second) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenSendFailed');

      fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
      await seconds(3);
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(await screen.findByRole('button', { name: /^Send to \d+ people$/ }, WAIT));
      await seconds(3);

      const cancels = screen.getAllByRole('button', { name: 'Cancel' });
      expect(cancels).toHaveLength(2);
      fireEvent.click(cancels[first] as HTMLElement);
      await seconds(1);
      fireEvent.click(cancels[second] as HTMLElement);
      await seconds(4);

      expect(screen.queryByText(/Sending in \d+…/, { selector: '.mg-countdown-words' })).toBeNull();
      expect(box().textContent).toContain(FOLLOW_UP);
      expect(box().textContent).toContain(GATES);
    },
  );

  it(
    'brings the line back when a Send’s Try again fails too, and the next one works',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenSendFailedAgain');

      expect(failedLine()).toBe('Not sent. Check your connection and try again.');
      fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
      await seconds(2);
      expect(failedLine()).toBe('Not sent. Try again in a moment.');
      const again = within(failedBubble()).getByRole('button', { name: 'Try again' });
      expect(again.getAttribute('aria-disabled')).toBeNull();
      expect(box().textContent).toBe(GATES);

      fireEvent.click(again);
      await seconds(2);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        screen.getByText(/Sending in \d+…/, { selector: '.mg-countdown-words' }),
      ).toBeDefined();
    },
  );

  it('says a Schedule’s time again when its Try again fails too', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('cancelThenScheduleFailedAgain');

    fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
    await seconds(2);
    expect(failedLine()).toMatch(
      /^Not scheduled for .+ at 17:00\. Check your connection and try again\.$/,
    );

    fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
    await seconds(2);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(box().textContent).toBe(GATES);
  });

  it(
    'keeps a New left waiting in its own row, tagged Not sent when refused, and retried in its own check (#172744)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenNewFailed');

      expect(box().textContent).toBe(GATES);
      expect(newRow().textContent).not.toContain('Not sent');
      await seconds(2);
      expect(newRow().textContent).toContain('Not sent');
      expect(box().textContent).toBe(GATES);

      fireEvent.click(newRow());
      const check = await screen.findByRole('alertdialog', {}, WAIT);
      expect(screen.getByDisplayValue(SHUTTLE)).toBeDefined();
      expect(within(check).getByRole('alert').textContent).toContain(
        'Not sent. Try again in a moment.',
      );

      fireEvent.click(within(check).getByRole('button', { name: /^Send to \d+ people$/ }));
      await seconds(2);
      expect(screen.getByText('Sending in 10…', { selector: '.mg-countdown-words' })).toBeDefined();

      fireEvent.click(
        within(screen.getByRole('region', { name: 'Messages' })).getByRole('link', {
          name: /^Parking and the dress code/,
        }),
      );
      expect(box().textContent).toBe(GATES);
    },
  );
  it(
    'waits for the next Send’s answer before a Cancel puts its words back, so Gates still goes (#173039)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenSendFailed');

      fireEvent.click(within(failedBubble()).getByRole('button', { name: 'Try again' }));
      await seconds(3);
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const send = await screen.findByRole('button', { name: /^Send to \d+ people$/ }, WAIT);
      await seconds(1);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(send);
      await seconds(4);

      const counting = screen.getAllByText(/Sending in \d+…/, { selector: '.mg-countdown-words' });
      expect(counting).toHaveLength(1);
      expect(counting[0]?.closest('li')?.textContent).toContain(GATES);
      expect(box().textContent).toBe(FOLLOW_UP);
    },
  );

  it(
    'keeps a New left after its retry in its own row, and leaves the host where they went (#173039)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenNewFailed');

      await seconds(2);
      fireEvent.click(newRow());
      const check = await screen.findByRole('alertdialog', {}, WAIT);
      fireEvent.click(within(check).getByRole('button', { name: /^Send to \d+ people$/ }));
      fireEvent.click(listLink(/^Inês Duarte/));
      expect(newRow()).toBeDefined();
      await seconds(3);

      expect(screen.getByRole('heading', { name: /Inês Duarte/ })).toBeDefined();
      expect(row('new2')?.textContent).toContain(SHUTTLE);
      fireEvent.click(listLink(/^Parking and the dress code/));
      expect(box().textContent).toBe(GATES);
    },
  );

  it(
    'keeps a refused New left without a retry in its own row, tagged Not sent (#173039)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenNewFailed');

      await seconds(2);
      fireEvent.click(newRow());
      await screen.findByRole('alertdialog', {}, WAIT);
      fireEvent.click(listLink(/^Inês Duarte/));

      expect(newRow().textContent).toContain('Not sent');
      fireEvent.click(newRow());
      expect(screen.getByDisplayValue(SHUTTLE)).toBeDefined();
    },
  );

  it(
    'with one pane, ‹ Messages keeps a New still waiting, and it goes (#173039)',
    SLOW,
    async () => {
      onePane();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('checkWaiting');

      fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
      expect(newRow()).toBeDefined();
      await seconds(3);
      fireEvent.click(row('new') as HTMLElement);
      expect(
        screen.getByText(/Sending in \d+…/, { selector: '.mg-countdown-words' }),
      ).toBeDefined();
    },
  );

  it(
    'with one pane, ‹ Messages keeps the refused New and the restored box (#173039)',
    SLOW,
    async () => {
      onePane();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenNewFailed');

      await seconds(2);
      fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
      fireEvent.click(newRow());
      await screen.findByRole('alertdialog', {}, WAIT);
      fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

      expect(newRow().textContent).toContain('Not sent');
      fireEvent.click(listLink(/^Parking and the dress code/));
      expect(box().textContent).toBe(GATES);
    },
  );

  it.each([
    ['two panes', false],
    ['one pane', true],
  ])(
    'with %s, a Send answered after the host left Gates leaves them where they went',
    SLOW,
    async (_width, narrow) => {
      if (narrow) onePane();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('cancelThenSendFailed');

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const check = await screen.findByRole('alertdialog', {}, WAIT);
      fireEvent.click(within(check).getByRole('button', { name: /^Send to \d+ people$/ }));
      if (narrow) fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
      else fireEvent.click(listLink(/^Inês Duarte/));
      await seconds(3);

      if (narrow) expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
      else expect(screen.getByRole('heading', { name: /Inês Duarte/ })).toBeDefined();
      expect(document.activeElement?.textContent).not.toBe('Cancel');
      fireEvent.click(listLink(/^Parking and the dress code/));
      expect(
        screen.getByText(/Sending in \d+…/, { selector: '.mg-countdown-words' }),
      ).toBeDefined();
    },
  );
});
