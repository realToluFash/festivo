import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { startSwitcher } from './switcher.ts';
import { TERMS_REFUSED, linedAtOpening, refusesFirst, termsAskOf } from './termsAtFounding.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const FAILED = 'Creating the organisation did not work. Nothing was created.';

function open(path: string): void {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function line(): HTMLElement | null {
  return document.querySelector('.tf-line');
}

function refusal(): HTMLElement | null {
  return screen.queryByText(TERMS_REFUSED);
}

describe('a press that did not accept the Terms (sc-158263)', () => {
  it('refuses the first press after older Terms or a failed read, and opens refused on its own', () => {
    expect(termsAskOf('changed')).toBe('changed');
    expect(termsAskOf('line')).toBeNull();
    expect(refusesFirst('changed')).toBe(true);
    expect(refusesFirst('missing')).toBe(true);
    expect(refusesFirst('refused')).toBe(false);
    expect(linedAtOpening('missing')).toBe(false);
    expect(linedAtOpening('changed')).toBe(true);
  });
});

describe('Ready to create it? refuses, shows the line and asks again (sc-158263)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    startSwitcher(null);
  });

  afterEach(cleanup);

  it('opens refused: the message over the line over Create organisation', SLOW, async () => {
    open('/demo/events?create=ready&terms=refused');
    const dialog = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);
    const message = refusal()?.closest('[role="alert"]');

    expect(message?.nextElementSibling).toBe(line());
    expect(within(dialog).queryByText(FAILED)).toBeNull();
    expect(within(dialog).getByRole('heading', { name: 'Ready to create it?' })).toBeDefined();
    expect(document.activeElement).toBe(
      within(dialog).getByRole('button', { name: 'Create organisation' }),
    );
  });

  it(
    'shows no line after a failed read, then the line and the message once refused, and founds on the next press',
    SLOW,
    async () => {
      open('/demo/events?create=ready&terms=missing');
      const dialog = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);

      expect(line()).toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Create organisation' }));
      expect(within(dialog).getByRole('button', { name: 'Creating…' })).toBeDefined();

      await waitFor(() => expect(refusal()).not.toBeNull(), WAIT);
      expect(line()).not.toBeNull();
      expect(within(dialog).getByRole('heading', { name: 'Ready to create it?' })).toBeDefined();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Create organisation' }));
      expect(refusal()).toBeNull();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
    },
  );
});

describe('A few details refuses, keeps the fields and asks again (sc-158263)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(cleanup);

  async function details(path: string): Promise<void> {
    open(path);
    await screen.findByRole('heading', { level: 1, name: 'A few details' }, WAIT);
  }

  it('opens refused: the message over the line over Save and continue', async () => {
    await details('/demo/create-account?page=details&state=terms-refused');
    const message = refusal()?.closest('[role="alert"]');

    expect(message?.nextElementSibling).toBe(line());
    expect(line()?.nextElementSibling?.textContent).toBe('Save and continue');
  });

  it(
    'refuses the first press with the fields kept, and the message stays until the next',
    SLOW,
    async () => {
      await details('/demo/create-account?page=details&state=terms-missing');
      expect(line()).toBeNull();

      fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Ada Obi' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

      await waitFor(() => expect(refusal()).not.toBeNull(), WAIT);
      expect(line()).not.toBeNull();
      expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Ada Obi');
      expect((screen.getByLabelText('Organisation name') as HTMLInputElement).value).toBe(
        'Lumen Feiras',
      );

      fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
      expect(refusal()).toBeNull();
      await waitFor(
        () => expect(screen.queryByRole('heading', { level: 1, name: 'A few details' })).toBeNull(),
        WAIT,
      );
    },
  );
});
