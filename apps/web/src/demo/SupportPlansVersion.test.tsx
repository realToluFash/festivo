import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import en from '../i18n/locales/en.json';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function billing(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Billing' }, FIRST_LOAD);
}

function subscription() {
  return within(screen.getByRole('region', { name: 'Subscription' }));
}

function dialog() {
  return within(screen.getByRole('dialog', { name: 'Change plans version' }));
}

describe('Change plans version on Billing in the support console (sc-147458)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('lists every published version, marking the one in force and the one it is on', async () => {
    await billing('versionChange');

    const radios = dialog().getAllByRole('radio');
    expect(radios.map((one) => one.getAttribute('value'))).toEqual([
      '2026-12-08',
      '2026-10-19',
      '2026-09-01',
    ]);
    expect(dialog().getByText('In force')).toBeDefined();
    expect(dialog().getByText('This subscription is on it')).toBeDefined();
    expect(dialog().getByLabelText('Reason')).toBeDefined();
  });

  it('moves this subscription and adds one Plans version line with the agent', async () => {
    await billing('versionChange');

    fireEvent.click(dialog().getByRole('button', { name: 'Move' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(
      'Ìrè Events is now on plans version 2026-12-08.',
    );
    expect(subscription().getByText('2026-12-08, in force from 8 Dec 2026')).toBeDefined();
    expect(subscription().getAllByText('Plans version')).toHaveLength(3);
    expect(subscription().getByText(/By Ana Lima · Reason: Promised December/u)).toBeDefined();
    expect(
      screen.getByText(/Moved Ìrè Events to another plans version · Soirely support/u),
    ).toBeDefined();
  });

  it('refuses the version it is on and a missing reason, and sends nothing', async () => {
    await billing('versionRefused');

    expect(
      dialog().getByText('This subscription is already on 2026-10-19. Choose another version.'),
    ).toBeDefined();
    expect(dialog().getByText('Enter a reason.')).toBeDefined();
    fireEvent.click(dialog().getByRole('button', { name: 'Move' }));
    expect(screen.getByRole('dialog')).toBeDefined();
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(dialog().getByRole('radio', { name: /2026-12-08/u }));
    expect(dialog().queryByText(/already on/u)).toBeNull();
  });

  it('refuses a version withdrawn while the dialog was open, and drops it', async () => {
    await billing('versionWithdrawn');

    expect(dialog().getByRole('alert').textContent).toContain(
      '2026-09-01 has been withdrawn since this list loaded, so nothing changed.',
    );
    expect(dialog().queryByRole('radio', { name: /2026-09-01/u })).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: 'Move' }));
    expect(dialog().getByText('Choose a plans version.')).toBeDefined();
  });

  it('says the list did not load, and lists none', async () => {
    await billing('versionListFailed');

    expect(dialog().getByRole('alert').textContent).toContain(
      'The plans versions did not load. Close this and try again.',
    );
    expect(dialog().queryAllByRole('radio')).toHaveLength(0);
  });

  it('says a failed move changed nothing, keeps the choice, and Move tries again', async () => {
    await billing('versionMoveFailed');

    expect(dialog().getByRole('alert').textContent).toContain(
      'The move did not go through, so nothing changed. Try again.',
    );
    expect(dialog().getByRole<HTMLInputElement>('radio', { name: /2026-12-08/u }).checked).toBe(
      true,
    );
    expect(dialog().getByLabelText<HTMLInputElement>('Reason').value).not.toBe('');

    fireEvent.click(dialog().getByRole('button', { name: 'Move' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(
      'Ìrè Events is now on plans version 2026-12-08.',
    );
  });

  it('opens from the page state only once: again, it opens with nothing chosen', async () => {
    for (const state of [
      'versionChange',
      'versionRefused',
      'versionWithdrawn',
      'versionListFailed',
      'versionMoveFailed',
    ]) {
      await billing(state);

      fireEvent.click(dialog().getByRole('button', { name: en.settings.dialogCancel }));
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.click(subscription().getByRole('button', { name: 'Change plans version…' }));

      expect(dialog().queryByRole('alert')).toBeNull();
      expect(dialog().queryByText(/already on|Enter a reason/u)).toBeNull();
      expect(
        dialog()
          .getAllByRole('radio')
          .filter((one) => (one as HTMLInputElement).checked),
      ).toHaveLength(0);
      expect(dialog().getByLabelText<HTMLInputElement>('Reason').value).toBe('');
      expect(dialog().getAllByRole('radio')).toHaveLength(state === 'versionWithdrawn' ? 2 : 3);
      cleanup();
    }
  });

  it('keeps a version the API withdrew out of the list when the dialog opens again', async () => {
    await billing('versionChange');

    fireEvent.click(dialog().getByRole('radio', { name: /2026-09-01/u }));
    fireEvent.click(dialog().getByRole('button', { name: 'Move' }));
    expect(dialog().getByRole('alert').textContent).toContain('2026-09-01 has been withdrawn');
    fireEvent.click(dialog().getByRole('button', { name: en.settings.dialogCancel }));
    fireEvent.click(subscription().getByRole('button', { name: 'Change plans version…' }));

    expect(dialog().queryByRole('radio', { name: /2026-09-01/u })).toBeNull();
    expect(dialog().getAllByRole('radio')).toHaveLength(2);
  });

  it('opens with nothing chosen after a move', async () => {
    await billing('versionChange');

    fireEvent.click(dialog().getByRole('button', { name: 'Move' }));
    fireEvent.click(subscription().getByRole('button', { name: 'Change plans version…' }));

    expect(
      dialog()
        .getAllByRole('radio')
        .filter((one) => (one as HTMLInputElement).checked),
    ).toHaveLength(0);
    expect(dialog().getByLabelText<HTMLInputElement>('Reason').value).toBe('');
  });

  it('shows the move made, and both marks on the version it is now on', async () => {
    await billing('versionMoved');

    const first = document.querySelector('.sb-history');
    expect(first?.textContent).toContain('Plans version2026-10-19 →  to 2026-12-08');
    expect(first?.textContent).toContain('By Ana Lima');
    fireEvent.click(subscription().getByRole('button', { name: 'Change plans version…' }));
    const now = dialog().getByRole('radio', { name: /2026-12-08/u });
    expect(now.closest('label')?.textContent).toContain('In force');
    expect(now.closest('label')?.textContent).toContain('This subscription is on it');
  });

  it('gives staff without billing the not-found page', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/support/billing?state=versionNoBilling'],
    });
    render(<RouterProvider router={router} />);

    expect(
      await screen.findByRole('heading', { level: 1, name: en.notFound.title }, FIRST_LOAD),
    ).toBeDefined();
    expect(screen.queryByText('Soirely Support')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Subscription' })).toBeNull();
  });
});
