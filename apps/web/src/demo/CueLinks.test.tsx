import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const SLOW = { timeout: 15000 };
const tested = config();

function open(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  __setConfig(tested);
});

describe('Cue links when something fails (sc-3896)', () => {
  it('keeps the old link when Replace link fails', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cuesReplaceFailed');
    const dialog = await screen.findByRole('dialog', { name: 'Cue links' }, SLOW);
    const kemi = within(dialog).getByRole('listitem', { name: 'Kemi Adebayo' });

    expect(within(dialog).getByRole('status').textContent).toBe(
      'The link for Kemi Adebayo was not replaced, so the old link still works. Try again.',
    );
    expect(within(kemi).queryByText(/Replaced at/)).toBeNull();
    expect(document.activeElement).toBe(within(kemi).getByRole('button', { name: 'Replace link' }));
  });

  it('says the preview did not load, and Try again loads it', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule/cues/kemi-adebayo?load=failed');
    const frame = await screen.findByRole('region', { name: 'Preview' }, SLOW);

    expect(within(frame).getByRole('status').textContent).toBe('The preview did not load.');
    expect(screen.getByRole('link', { name: 'Back to the schedule' })).toBeDefined();
    fireEvent.click(within(frame).getByRole('button', { name: 'Try again' }));
    expect(within(frame).getByRole('status').textContent).toBe('Loading the preview…');
    expect(await within(frame).findByText('Your cues, Kemi Adebayo', {}, SLOW)).toBeDefined();
  });
});
