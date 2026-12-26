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

describe('Crew links when something fails (sc-3896)', () => {
  it('keeps the old link when Replace link fails', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cuesReplaceFailed');
    const dialog = await screen.findByRole('dialog', { name: 'Crew links' }, SLOW);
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

describe('Crew links (sc-212706)', () => {
  it('puts the crew link and its warning before the owners’ cue links', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cues');
    const dialog = await screen.findByRole('dialog', { name: 'Crew links' }, SLOW);
    const crew = within(dialog).getByRole('region', { name: 'Crew link' });

    expect(
      within(dialog)
        .getAllByRole('heading', { level: 3 })
        .map((one) => one.textContent),
    ).toEqual(['Crew link', 'Cue links']);
    expect(
      within(crew)
        .getByText(/including items hidden from guests/)
        .compareDocumentPosition(within(crew).getByRole('button', { name: 'Copy crew link' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the crew link alone when no item has an owner', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=noOwners');
    fireEvent.click(await screen.findByRole('button', { name: 'Crew links' }, SLOW));
    const dialog = screen.getByRole('dialog', { name: 'Crew links' });

    expect(within(dialog).getByRole('button', { name: 'Copy crew link' })).toBeDefined();
    expect(within(dialog).queryByRole('region', { name: 'Cue links' })).toBeNull();
  });

  it('offers nothing on an empty schedule', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=empty');
    await screen.findByRole('heading', { level: 1, name: /^Schedule/ }, { timeout: 5000 });

    expect(screen.queryByRole('button', { name: 'Crew links' })).toBeNull();
  });

  it('replaces the crew link and leaves the cue links as they were', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cues');
    const dialog = await screen.findByRole('dialog', { name: 'Crew links' }, SLOW);
    const crew = within(dialog).getByRole('region', { name: 'Crew link' });
    const cues = within(dialog).getByRole('region', { name: 'Cue links' });
    const linkIn = (part: HTMLElement) => within(part).getAllByText(/^https:/)[0]?.textContent;
    const before = [linkIn(crew), linkIn(cues)];

    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    expect(document.activeElement).toBe(
      within(crew).getByRole('button', { name: 'Keep this link' }),
    );
    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));

    expect(within(dialog).getByRole('status').textContent).toBe('Crew link replaced.');
    expect(linkIn(crew)).not.toBe(before[0]);
    expect(linkIn(cues)).toBe(before[1]);
  });

  it('marks what is on now on the crew page, with real headings and lists', SLOW, async () => {
    open('/demo/crew');
    await screen.findByRole('heading', { level: 1, name: 'Running order' }, SLOW);

    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      'Thursday 5 November',
      'Friday 6 November',
    ]);
    expect(screen.getAllByText('Now').map((one) => one.closest('li')?.textContent)).toEqual([
      '15:0590 minNowDrinks receptionGarden · Venue',
      '15:0560 minNowPhotosGarden · Photographer',
    ]);
  });
});
