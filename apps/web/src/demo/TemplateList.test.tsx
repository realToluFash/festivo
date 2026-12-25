import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 15000 };
const AT = '/demo/events/evt-wed-4?area=budget';

async function open(state: string, extra = '') {
  const router = createMemoryRouter(routes, {
    initialEntries: [`${AT}&state=${state}${extra}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, SLOW);

  return router;
}

const rows = () => screen.getByRole('list', { name: 'Templates' });
const status = () => screen.getByRole('status', { name: '' });

async function answered() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}

describe('Templates: rename or delete a saved template (sc-2016)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
    if (vi.isFakeTimers()) vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('is reached from Other events, keeping who is looking', SLOW, async () => {
    const router = await open('home', '&as=ana');

    const other = screen.getByRole('region', { name: 'Other events' });
    fireEvent.click(within(other).getByRole('link', { name: /^Templates/u }));
    await screen.findByRole('heading', { level: 1, name: 'Templates' });
    expect(router.state.location.search).toBe('?area=budget&as=ana&state=templates');
  });

  it(
    'lists every template, each with Rename and Delete named for it, for an Owner',
    SLOW,
    async () => {
      await open('templates');

      expect(within(rows()).getAllByRole('listitem')).toHaveLength(3);
      expect(screen.getByText('9 costs, in GBP')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Rename Wedding, Lisbon' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Delete Summer party' })).toBeDefined();
      expect(screen.queryByText(/You can rename or delete the templates you saved/u)).toBeNull();
    },
  );

  it('gives a Lead the line, and Rename and Delete on hers alone', SLOW, async () => {
    await open('templates', '&as=ana');

    expect(
      screen.getByText(
        'You can rename or delete the templates you saved. An Owner or Admin can change the rest.',
      ),
    ).toBeDefined();
    expect(within(rows()).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Rename Wedding, London' })).toBeDefined();
  });

  it('says so when there are none, and loads again after a failure', SLOW, async () => {
    await open('templates_empty');
    expect(
      screen.getByText('No templates yet. Save one from a budget with Save as template.'),
    ).toBeDefined();
    cleanup();

    await open('templates_failed');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Loading templates…')).toBeDefined();
    await answered();
    expect(within(rows()).getAllByRole('listitem')).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('renames: the name shows at once, and Save unchanged closes', SLOW, async () => {
    await open('rename');
    const dialog = screen.getByRole('dialog', { name: 'Rename template' });
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    expect((name as HTMLInputElement).value).toBe('Wedding, London');
    await waitFor(() => expect(document.activeElement).toBe(name));

    fireEvent.change(name, { target: { value: '  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Enter a name for the template.')).toBeDefined();

    vi.useFakeTimers();
    fireEvent.change(name, { target: { value: ' Wedding in London ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answered();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(rows()).getByText('Wedding in London')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Rename Wedding in London' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('refuses a taken name at the field, and typing clears it', SLOW, async () => {
    await open('rename_taken');
    const dialog = screen.getByRole('dialog', { name: 'Rename template' });

    expect(within(dialog).getByRole('alert').textContent).toBe(
      'A template with that name already exists. Choose another name.',
    );
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Summer' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('keeps what was typed when no answer came, and saves on the next try', SLOW, async () => {
    await open('rename_offline');
    const dialog = screen.getByRole('dialog', { name: 'Rename template' });

    expect(within(dialog).getByRole('alert').textContent).toBe(
      'The template was not saved. Check your connection and try again.',
    );
    expect((within(dialog).getByRole('textbox') as HTMLInputElement).value).toBe(
      'Wedding in London',
    );
    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answered();
    expect(within(rows()).getByText('Wedding in London')).toBeDefined();
  });

  it('shows another refusal’s own sentence and stays open', SLOW, async () => {
    await open('rename_refused');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await answered();

    const dialog = screen.getByRole('dialog', { name: 'Rename template' });
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'The organisation’s plan does not include this.',
    );
  });

  it('asks before deleting, opening on Cancel, and says it was deleted', SLOW, async () => {
    await open('delete');
    const dialog = screen.getByRole('alertdialog', { name: 'Delete template' });

    const described = dialog.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toBe(
      'Delete the template “Wedding, London”? Budgets already started from it keep their costs. This cannot be undone.',
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' })),
    );

    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete template' }));
    await answered();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(rows()).getAllByRole('listitem')).toHaveLength(2);
    expect(status().textContent).toBe('“Wedding, London” was deleted.');
  });

  it(
    'deletes nothing on Escape or Cancel, and goes back to the Delete that opened it',
    SLOW,
    async () => {
      await open('templates');
      const opener = screen.getByRole('button', { name: 'Delete Summer party' });

      opener.focus();
      fireEvent.click(opener);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(opener));

      fireEvent.click(opener);
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
      );
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(within(rows()).getAllByRole('listitem')).toHaveLength(3);
      await waitFor(() => expect(document.activeElement).toBe(opener));

      vi.useFakeTimers();
      fireEvent.click(opener);
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete template' }),
      );
      await answered();
      expect(within(rows()).getAllByRole('listitem')).toHaveLength(2);
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    },
  );

  it('goes back to the Rename that opened it once renamed', SLOW, async () => {
    await open('templates');
    const opener = screen.getByRole('button', { name: 'Rename Summer party' });

    opener.focus();
    fireEvent.click(opener);
    vi.useFakeTimers();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Summer party, garden' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await answered();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Rename Summer party, garden' }),
    );
  });

  it('says the delete did not go when no answer came', SLOW, async () => {
    await open('delete_offline');

    expect(screen.getByRole('alert').textContent).toBe(
      'The template was not deleted. Check your connection and try again.',
    );
  });

  it('draws the last one deleted with the empty line under the status', SLOW, async () => {
    await open('deleted_last');

    expect(status().textContent).toBe('“Wedding, London” was deleted.');
    expect(
      screen.getByText('No templates yet. Save one from a budget with Save as template.'),
    ).toBeDefined();
  });

  it('takes the row away when it was deleted elsewhere', SLOW, async () => {
    await open('gone_elsewhere');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await answered();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(rows()).queryByText('Summer party')).toBeNull();
    expect(status().textContent).toBe('That template was already deleted.');
  });

  it('takes that row’s actions away on a 403', SLOW, async () => {
    await open('no_longer_yours');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const opener = screen.getByRole('button', { name: 'Delete Summer party' });
    await waitFor(() => expect(document.activeElement).toBe(document.body));
    opener.focus();
    vi.useFakeTimers();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Delete template' }));
    await answered();

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Summer party' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(screen.getByRole('button', { name: 'Delete Wedding, London' })).toBeDefined();
    expect(status().textContent).toBe('You can no longer change that template.');
  });

  it('never says deleted once the caller is off the event', SLOW, async () => {
    await open('event_gone');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await answered();

    expect(within(rows()).getAllByRole('listitem')).toHaveLength(3);
    expect(within(rows()).queryAllByRole('button')).toHaveLength(0);
    expect(status().textContent).toBe('Nothing was changed. This event is no longer available.');
  });

  it('brings nothing across from a template deleted after Start from loaded', SLOW, async () => {
    await open('start_deleted');

    expect(screen.getByRole('alert').textContent).toBe(
      'That template was deleted, so nothing was brought across.',
    );
    expect(screen.queryByRole('button', { name: /^Wedding, London/u })).toBeNull();
    expect(screen.getByRole('button', { current: true }).textContent).toContain('Rafael');
  });
});
