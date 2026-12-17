import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
const TELL = 'Tell on WhatsApp, Olumide Bello';
const ENDED =
  'This event finished more than 30 days ago, so you can no longer write to its guests.';

async function messages(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function rowOf(name: string) {
  return within(screen.getByText(name).closest('li') as HTMLElement);
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

describe('Who it reached: Tell on WhatsApp at a desk (sc-115363)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    sessionStorage.clear();
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it(
    'offers it to a mobile number that takes texts, between Try SMS instead and the mark',
    SLOW,
    async () => {
      await messages('tellWhatsApp');

      expect(screen.getAllByRole('link', { name: /^Tell on WhatsApp, / })).toHaveLength(5);
      expect(rowOf('Diego Herrera').queryByRole('link', { name: /Tell on WhatsApp/u })).toBeNull();
      expect(rowOf('Diego Herrera').getByText('Stopped texts')).toBeTruthy();
      expect(rowOf('Joaquín Ruiz').queryByRole('link', { name: /Tell on WhatsApp/u })).toBeNull();

      const tell = rowOf('Olumide Bello').getByRole('link', { name: TELL });

      expect(tell.textContent).toBe('Tell on WhatsApp');
      expect(tell.getAttribute('href')).toMatch(/^whatsapp:\/\/send\?phone=2348035550142&text=/u);
      const acts = screen.getByText('Olumide Bello').closest('li')?.querySelector('.mg-acts');

      expect([...(acts?.children ?? [])].map((one) => one.textContent)).toEqual([
        'Try SMS instead',
        'Fix email address',
        'Tell on WhatsApp',
        'Mark as told in person',
      ]);
    },
  );

  it('asks on the row in place of its actions; Not sent records nothing', SLOW, async () => {
    await messages('tellWhatsApp');

    fireEvent.click(rowOf('Olumide Bello').getByRole('link', { name: TELL }));
    const question = screen.getByRole('group', { name: 'Told Olumide Bello on WhatsApp?' });

    await vi.waitFor(() => expect(document.activeElement).toBe(question));
    expect(rowOf('Olumide Bello').queryByRole('button', { name: 'Try SMS instead' })).toBeNull();
    expect(
      within(question)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Not sent', 'Mark as told']);

    fireEvent.click(within(question).getByRole('button', { name: 'Not sent' }));
    expect(screen.queryByRole('group', { name: /on WhatsApp\?/u })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Reached 133 of 142' })).toBeDefined();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('link', { name: TELL })),
    );
  });

  it(
    'Mark as told records the mark, reads Marked as told, and focus goes to the list',
    SLOW,
    async () => {
      await messages('tellQuestion');

      const question = screen.getByRole('group', { name: 'Told Olumide Bello on WhatsApp?' });

      fireEvent.click(within(question).getByRole('button', { name: 'Mark as told' }));
      expect(screen.getByRole('heading', { level: 2, name: 'Reached 134 of 142' })).toBeDefined();
      expect(said()).toContain('Olumide Bello is marked as told.');
      await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H3'));
      expect(
        rowOf('Olumide Bello').getByText('Marked as told by Folake Adeyemi at 09:44'),
      ).toBeDefined();
    },
  );

  it('keeps the question after a mark not saved, and after a reload in the tab', SLOW, async () => {
    await messages('tellNotSaved');

    expect(said()).toContain('Not saved. Olumide Bello is still not reached. Try again.');
    expect(screen.getByRole('group', { name: 'Told Olumide Bello on WhatsApp?' })).toBeDefined();
    cleanup();

    await messages('reasons');
    expect(screen.getByRole('group', { name: 'Told Olumide Bello on WhatsApp?' })).toBeDefined();
  });

  it(
    'is off with the reason on an event that can’t send, while the mark still works',
    SLOW,
    async () => {
      await messages('closedReached');

      const tell = rowOf('Olumide Bello').getByRole('link', { name: TELL });

      expect(tell.getAttribute('aria-disabled')).toBe('true');
      expect(tell.hasAttribute('href')).toBe(false);
      expect(tell.tabIndex).toBe(0);
      expect(tell.getAttribute('aria-describedby')).not.toBeNull();
      expect(
        document.getElementById(tell.getAttribute('aria-describedby') ?? '')?.textContent,
      ).toBe(ENDED);
      fireEvent.click(tell);
      expect(screen.queryByRole('group', { name: /on WhatsApp\?/u })).toBeNull();

      fireEvent.click(
        rowOf('Olumide Bello').getByRole('button', { name: 'Mark as told in person' }),
      );
      expect(said()).toContain('Olumide Bello is marked as told.');
    },
  );
});
