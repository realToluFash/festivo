import { cleanup, render, screen } from '@testing-library/react';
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

async function opened(path: string): Promise<HTMLElement> {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
  const bells = await screen.findAllByRole('button', { name: /^Notifications/u }, WAIT);

  expect(bells).toHaveLength(1);

  return bells[0]!;
}

function follows(first: Element, then: Element): boolean {
  return (first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('Messages keeps the bell at the top right of the right pane (sc-125908)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(cleanup);

  it.each([
    ['no conversation open', AT],
    ['loading', `${AT}?state=loading`],
    ['the composer at To', `${AT}?state=to`],
    ['the composer while writing', `${AT}?state=write`],
    ['the invitation’s composer', `${AT}?state=inviteWrite`],
  ])('puts one bell in the pane’s top row: %s', SLOW, async (_name, path) => {
    const bell = await opened(path);

    expect(bell.closest('.mg-pane')).not.toBeNull();
    expect(bell.closest('.mg-bell-row, .mg-to-row')).not.toBeNull();
  });

  it.each([
    ['Automatic messages', `${AT}/automatic`],
    ['while its card loads', `${AT}/automatic?state=loading`],
    ['without messages.manage', `${AT}/automatic?state=viewOnly`],
  ])('puts the bell after the heading and before the card: %s', SLOW, async (_name, path) => {
    const bell = await opened(path);
    const heading = screen.getByRole('heading', { level: 2, name: 'Automatic messages' });
    const card = document.querySelector('.am-card');

    expect(heading.closest('.mg-bell-row')).toBe(bell.closest('.mg-bell-row'));
    expect(follows(heading, bell)).toBe(true);
    expect(card).not.toBeNull();
    expect(follows(bell, card!)).toBe(true);
  });
});
