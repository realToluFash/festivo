import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LINE = 'No recipients remain on the guest list';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/messages?state=${state}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

describe('the follow-up composer counts only guests still on the list (sc-178356)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => cleanup());

  it('counts the guests left when two have gone', SLOW, async () => {
    await messages('followFewer');

    expect(
      screen.getByText(
        'A follow-up goes to the same 140 guests, under the first message on their page.',
      ),
    ).toBeDefined();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it('counts the receipt over the guests still on the list (sc-174692)', SLOW, async () => {
    await messages('followFewer');

    expect(screen.getAllByText(/Reached 129 of 140/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Reached 131 of 142/u)).toBeNull();
  });

  it('checks the follow-up for the same 140 guests the line counts', SLOW, async () => {
    await messages('followFewer');

    fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'One more thing.' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));

    expect(await screen.findByRole('button', { name: 'Send to 140 people' })).toBeDefined();
    expect(screen.getByText('Sending to 140 people cannot be undone.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send to 142 people' })).toBeNull();
  });

  it('says nobody is left, with the field off and the line as its description', SLOW, async () => {
    await messages('followGone');

    const field = screen.getByRole('textbox', { name: 'Write a follow-up' });

    expect((field as HTMLInputElement).disabled).toBe(true);
    expect(field.getAttribute('aria-describedby')).toBe('mg-follow-gone');
    expect(document.getElementById('mg-follow-gone')?.textContent).toBe(LINE);
    expect(screen.queryByText(/A follow-up goes to the same/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' }).getAttribute('aria-describedby')).toBe(
      'mg-follow-gone',
    );
  });

  it('says nobody is left in Who it reached', SLOW, async () => {
    await messages('followGone');

    fireEvent.click(screen.getAllByRole('button', { name: 'Who it reached' })[0]!);

    expect(await screen.findByRole('heading', { level: 2, name: LINE }, WAIT)).toBeDefined();
    expect(screen.queryByRole('heading', { level: 2, name: /^Reached/u })).toBeNull();
  });

  it('counts everyone while all are still on the list', SLOW, async () => {
    await messages('manyNeedsYou');

    expect(
      screen.getByText(
        'A follow-up goes to the same 142 guests, under the first message on their page.',
      ),
    ).toBeDefined();
  });
});
