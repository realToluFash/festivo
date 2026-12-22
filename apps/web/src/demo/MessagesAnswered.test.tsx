import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { WROTE_AGAIN, resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function list(): HTMLElement {
  return screen.getByRole('region', { name: 'Messages' });
}

function head(): HTMLElement {
  return screen.getByRole('heading', { level: 2, name: 'Inês Duarte' }).parentElement
    ?.parentElement as HTMLElement;
}

describe('an answered guest (sc-3976, Decided, 17 Dec, dev3 #187786)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it('sits in Done with neither action, and E does nothing', SLOW, async () => {
    await messages('answered');

    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
    expect(within(head()).queryByRole('button', { name: 'Mark as done' })).toBeNull();
    expect(within(head()).queryByRole('button', { name: 'Mark as waiting' })).toBeNull();
    expect(screen.queryByText(/^Done by /)).toBeNull();

    within(list())
      .getByRole('link', { name: /^Inês Duarte/ })
      .focus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'e' });

    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
    expect(screen.queryByText('Done.')).toBeNull();
  });

  it('comes back to Needs you with Mark as done when they write again', SLOW, async () => {
    await messages('answeredWritesAgain');

    expect(within(head()).queryByRole('button', { name: 'Mark as done' })).toBeNull();
    expect(await screen.findAllByText(WROTE_AGAIN.ines ?? '', {}, WAIT)).not.toHaveLength(0);
    expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();

    const done = within(head()).getByRole('button', { name: 'Mark as done' });

    expect(done.getAttribute('aria-keyshortcuts')).toBe('E');
    fireEvent.click(done);

    expect(await screen.findByText('Done.', {}, WAIT)).toBeDefined();
    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
  });

  it('moves to Done with neither action once answered', SLOW, async () => {
    await messages('conversation');
    const field = screen.getByRole('textbox', { name: 'Your answer' });

    fireEvent.change(field, { target: { value: 'Of course, bring him.' } });
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true });

    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
    expect(within(head()).queryByRole('button', { name: 'Mark as done' })).toBeNull();
    expect(within(head()).queryByRole('button', { name: 'Mark as waiting' })).toBeNull();
  });

  it('moves to Done once answered even when the notice is refused', SLOW, async () => {
    await messages('noticeBouncing');
    const field = screen.getByRole('textbox', { name: 'Your answer' });

    expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true });

    expect(
      within(screen.getByRole('log', { name: 'Inês Duarte' })).getByText(
        'Email · Not sent · Address is bouncing',
      ),
    ).toBeDefined();
    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
    expect(within(head()).queryByRole('button', { name: 'Mark as done' })).toBeNull();
    expect(within(head()).queryByRole('button', { name: 'Mark as waiting' })).toBeNull();
  });
});
