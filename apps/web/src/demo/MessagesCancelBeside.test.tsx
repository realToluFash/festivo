import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { FOLLOW_UP, GATES, resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const CANCELLED = 'Cancelled. Nothing was sent; your message is back in the box.';

async function messages(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function notSent(): HTMLElement | null {
  return document.querySelector('.is-not-sent');
}

function box(): HTMLElement {
  return screen.getByRole('textbox', { name: 'Message' });
}

describe('A follow-up that fails while a Cancel is held keeps its line (sc-178072)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => cleanup());

  it('says both, cancelled first, in two regions, with both words in the box', SLOW, async () => {
    await messages('cancelBesideSendOffline');

    const text = box().textContent ?? '';
    expect(text.indexOf(FOLLOW_UP)).toBeLessThan(text.indexOf(GATES));
    const status = screen.getByText(CANCELLED).closest('[role="status"]') as HTMLElement;
    const line = notSent() as HTMLElement;
    expect(status.textContent).toBe(CANCELLED);
    expect(line.textContent).toBe('Not sent. Check your connection and try again.');
    expect(status.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('settles the Not sent line quietly, so the failure is not said again', SLOW, async () => {
    await messages('cancelBesideSendOffline');

    const line = notSent() as HTMLElement;
    expect(line.getAttribute('role')).toBeNull();
    expect(line.getAttribute('aria-live')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says a refused Send and a failed Later… in their own words', SLOW, async () => {
    await messages('cancelBesideSendRefused');
    expect(notSent()?.textContent).toBe('Not sent. Try again in a moment.');
    cleanup();
    resetInbox();
    await messages('cancelBesideScheduleOffline');
    expect(notSent()?.textContent).toMatch(
      /^Not scheduled for .+ at 17:00\. Check your connection and try again\.$/,
    );
    cleanup();
    resetInbox();
    await messages('cancelBesideScheduleRefused');
    expect(notSent()?.textContent).toMatch(
      /^Not scheduled for .+ at 17:00\. Try again in a moment\.$/,
    );
  });

  it('takes the Not sent line away once the box is emptied', SLOW, async () => {
    await messages('cancelBesideSendOffline');
    const field = box();

    field.replaceChildren();
    fireEvent.input(field);

    expect(notSent()).toBeNull();
    expect(screen.getByText(CANCELLED)).toBeDefined();
  });

  it(
    'takes it away when Send opens the check, and Change it brings back the cancelled line alone',
    SLOW,
    async () => {
      await messages('cancelBesideSendOffline');

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Change it' }));

      expect(screen.getByText(CANCELLED)).toBeDefined();
      expect(screen.queryByText('Not sent. Check your connection and try again.')).toBeNull();
    },
  );

  it('opens on the cancelled line alone after Send and Change it', SLOW, async () => {
    await messages('cancelBesideCleared');

    expect(box().textContent).toContain(GATES);
    expect(screen.getByText(CANCELLED)).toBeDefined();
    expect(notSent()).toBeNull();
  });

  it('keeps the cancelled line alone with no failure (as sc-134137)', SLOW, async () => {
    await messages('cancelBesideNone');

    expect(screen.getByText(CANCELLED)).toBeDefined();
    expect(notSent()).toBeNull();
  });
});
