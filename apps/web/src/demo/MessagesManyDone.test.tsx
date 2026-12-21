import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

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
  return screen.getByRole('heading', { level: 2, name: 'Parking at The Landmark' }).parentElement
    ?.parentElement as HTMLElement;
}

describe('a message to many marked done and waiting (sc-3976, AC 23)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it('marks a message to many with Not reached done, then waiting again', SLOW, async () => {
    await messages('manyNeedsYou');

    expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();
    const done = within(head()).getByRole('button', { name: 'Mark as done' });

    expect(done.getAttribute('aria-keyshortcuts')).toBe('E');
    fireEvent.click(done);

    expect(await screen.findByText('Done.', {}, WAIT)).toBeDefined();
    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
    expect(screen.getByText('Done by Folake Adeyemi at 09:41.')).toBeDefined();

    fireEvent.click(within(head()).getByRole('button', { name: 'Mark as waiting' }));

    expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();
    expect(screen.queryByText('Done by Folake Adeyemi at 09:41.')).toBeNull();
  });

  it('opens marked done: in Done with no Not reached tag, and Mark as waiting', SLOW, async () => {
    await messages('manyDone');

    expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
    expect(screen.getByText('Done by Folake Adeyemi at 10:05.')).toBeDefined();
    expect(within(head()).getByRole('button', { name: 'Mark as waiting' })).toBeDefined();
    expect(within(head()).queryByRole('button', { name: 'Mark as done' })).toBeNull();
    expect(within(list()).queryByText(/^Not reached/)).toBeNull();
  });

  it(
    'opens marked done for a read-only member: who marked it, and neither action',
    SLOW,
    async () => {
      await messages('manyDoneReadOnly');

      expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
      expect(screen.getByText('Done by Folake Adeyemi at 10:05.')).toBeDefined();
      expect(within(head()).queryByRole('button', { name: 'Mark as waiting' })).toBeNull();
      expect(within(head()).queryByRole('button', { name: 'Mark as done' })).toBeNull();
    },
  );

  it('E marks the open message to many done and waiting', SLOW, async () => {
    await messages('manyNeedsYou');

    within(head()).getByRole('button', { name: 'Mark as done' }).focus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'e' });

    expect(await screen.findByText('Done by Folake Adeyemi at 09:41.', {}, WAIT)).toBeDefined();

    within(head()).getByRole('button', { name: 'Mark as waiting' }).focus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'e' });

    expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();
  });
});
