import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const MOVED = 'Now working in Casa Lumen Eventos.';
const WAIT = { timeout: 8000 };

function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/messages?link=${state}`],
  });
  render(<RouterProvider router={router} />);

  return router;
}

const pill = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^Organisation: ${name}`, 'u') });

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  resetInbox();
});

describe('A link to an event’s Messages from another organisation, sc-133431', () => {
  it(
    'draws Messages’ panes in Ire Events, then moves and says so across both panes',
    SLOW,
    async () => {
      open('moved');
      await screen.findByText('Loading the event…', undefined, WAIT);
      expect(document.querySelector('.mg[aria-busy="true"]')).not.toBeNull();
      expect(pill('Ire Events')).toBeTruthy();
      expect(screen.queryByText(MOVED)).toBeNull();

      const notice = await screen.findByText(MOVED, undefined, WAIT);
      expect(pill('Casa Lumen Eventos')).toBeTruthy();
      expect(notice.closest('[role="status"]')).not.toBeNull();
      expect(notice.closest('.mg-linked-said')).not.toBeNull();
      expect(notice.closest('.sw-switched')?.contains(document.activeElement)).toBe(false);
      expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
    },
  );

  it('lets the notice go once a conversation is opened', SLOW, async () => {
    open('moved');
    await screen.findByText(MOVED, undefined, WAIT);
    const first = document.querySelector<HTMLAnchorElement>('.mg-list-body a[href*="c="]');
    expect(first).not.toBeNull();
    if (first != null) fireEvent.click(first);
    expect(screen.queryByText(MOVED)).toBeNull();
    expect(pill('Casa Lumen Eventos')).toBeTruthy();
  });

  it('stays in Ire Events while it fails, and moves once Try again loads it', SLOW, async () => {
    open('failed');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }, WAIT));
    expect(pill('Ire Events')).toBeTruthy();
    expect(screen.queryByText(MOVED)).toBeNull();
    await screen.findByText(MOVED, undefined, WAIT);
    expect(pill('Casa Lumen Eventos')).toBeTruthy();
  });

  it('moves a role that may not open Messages, the notice above its refusal', SLOW, async () => {
    open('refused');
    const title = await screen.findByRole(
      'heading',
      { level: 1, name: 'You do not have access to this' },
      WAIT,
    );
    const notice = await screen.findByText(MOVED, undefined, WAIT);
    expect(pill('Casa Lumen Eventos')).toBeTruthy();
    expect(notice.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notice.closest('.desk-column')).toBeNull();
    expect(title.closest('.mg-refused')).toBeNull();
    expect(screen.queryByText('This event is not available')).toBeNull();
    expect(screen.queryByRole('link', { name: /^Messages/u })).toBeNull();
    expect(document.querySelector('nav [aria-current="page"]')).toBeNull();
  });

  it('says it is not available, and stays in Ire Events', SLOW, async () => {
    open('unavailable');
    await screen.findByRole('heading', { level: 1, name: 'This event is not available' }, WAIT);
    expect(pill('Ire Events')).toBeTruthy();
    expect(screen.queryByText(MOVED)).toBeNull();
  });

  it('opens Messages of the organisation already worked in with no notice', SLOW, async () => {
    open('same');
    await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
    await waitFor(() => expect(document.querySelector('.mg[aria-busy="true"]')).toBeNull(), WAIT);
    expect(pill('Ire Events')).toBeTruthy();
    expect(screen.queryByText(MOVED)).toBeNull();
    expect(document.querySelector('.mg-linked')).toBeNull();
  });
});
