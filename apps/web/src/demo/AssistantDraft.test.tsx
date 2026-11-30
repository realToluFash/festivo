import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

function open(at: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

const at = (state: string) => open(`/demo/events/new?from=enquiry&state=${state}`);

describe('Draft with the assistant on New event from an enquiry (sc-31233)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('is on New event from an enquiry only', async () => {
    open('/demo/events/new');
    await screen.findByRole('textbox', { name: /Event name/ });
    expect(screen.queryByRole('button', { name: 'Draft with the assistant' })).toBeNull();

    at('ready');
    expect(await screen.findByRole('button', { name: 'Draft with the assistant' })).toBeDefined();
  });

  it('marks each proposal with its source, and still lets the person type', async () => {
    at('proposed');

    expect(await screen.findByRole('button', { name: 'Draft again' })).toBeDefined();
    expect(screen.getAllByText('Proposed')).toHaveLength(6);
    expect(
      screen.getByText(
        'From the note of yesterday: “they’ve moved it to the 19th, same venue. Ceremony at 14:00 in the garden”',
      ),
    ).toBeDefined();
    expect(screen.getByText('From the enquiry')).toBeDefined();
    expect(
      screen.getByText('The assistant read the 5 newest notes. 2 older notes weren’t read.'),
    ).toBeDefined();
    const settle = screen.getByRole('region', { name: 'Still to settle' });
    expect(within(settle).getByText('the venue’s address')).toBeDefined();
    const name = screen.getByRole('textbox', { name: /Event name/ });
    expect(name.getAttribute('aria-describedby')).toMatch(/-name-mark .*-name-from/);
    expect((name as HTMLInputElement).value).toBe('Ada & Obinna’s wedding');
  });

  it('takes the mark off on Accept, and puts the earlier value back on Dismiss', async () => {
    at('proposed');

    fireEvent.click(await screen.findByRole('button', { name: 'Accept Event name' }));
    expect(screen.getAllByText('Proposed')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Venue name' }));
    expect(screen.getAllByText('Proposed')).toHaveLength(4);
    const venue = screen.getByRole('textbox', { name: /^Venue name/ }) as HTMLInputElement;
    expect(venue.value).toBe('Hampton Court, Surrey');
  });

  it('asks before creating with proposals left, and Check them goes to the first', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    at('confirm');

    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByText('3 fields are still proposals.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Check them' }));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /Event name/ }));
  });

  it('drafts while the form stays editable, and keeps what the person typed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    at('ready');

    fireEvent.click(await screen.findByRole('button', { name: 'Draft with the assistant' }));
    expect(screen.getByText('Drafting from Ada Okafor’s enquiry…')).toBeDefined();
    const name = screen.getByRole('textbox', { name: /Event name/ }) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Okafor wedding' } });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(name.value).toBe('Okafor wedding');
    expect(screen.getAllByText('Proposed')).toHaveLength(5);
  });

  it('says it could not draft, and drops the button when the assistant was switched off', async () => {
    at('failed');
    expect(
      await screen.findByText(
        'The assistant couldn’t draft this. The form has what the enquiry says.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Draft with the assistant' })).toBeDefined();
  });

  it('has no Draft button once switched off after the form opened', async () => {
    at('failed-off');
    await screen.findByText(
      'The assistant couldn’t draft this. The form has what the enquiry says.',
    );
    expect(screen.queryByRole('button', { name: /Draft/ })).toBeNull();
  });
});
