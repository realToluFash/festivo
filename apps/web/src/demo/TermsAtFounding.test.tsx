import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { startSwitcher } from './switcher.ts';
import { NAME_100, termsSentence } from './termsAtFounding.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LINE =
  'By creating Lumen Feiras, you accept Soirely’s Terms for it, including their Data Processing Agreement.';
const BLANK =
  'By creating your organisation, you accept Soirely’s Terms for it, including their Data Processing Agreement.';

function open(path: string): void {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function line(): HTMLElement | null {
  return document.querySelector('.tf-line');
}

/** The line as it reads on screen, without the new tab words only a screen reader hears. */
function seen(node: HTMLElement | null): string {
  const copy = node?.cloneNode(true) as HTMLElement | undefined;
  copy?.querySelectorAll('.visually-hidden').forEach((hidden) => hidden.remove());

  return copy?.textContent ?? '';
}

describe('the line', () => {
  it('names the organisation, or says your organisation while the name is blank', () => {
    expect(termsSentence('Lumen Feiras')).toBe(LINE);
    expect(termsSentence('   ')).toBe(BLANK);
  });

  it('takes a 100-character name whole', () => {
    expect([...NAME_100].length).toBe(100);
    expect(termsSentence(NAME_100).includes(NAME_100)).toBe(true);
  });
});

describe('founding accepts Soirely’s Terms on Ready to create it? (sc-150522)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    startSwitcher(null);
  });

  afterEach(cleanup);

  it(
    'puts the line directly over Create organisation, with Terms opening /terms in a new tab',
    SLOW,
    async () => {
      open('/demo/events?create=ready&terms=line');
      const dialog = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);
      const create = within(dialog).getByRole('button', { name: 'Create organisation' });
      const terms = within(dialog).getByRole('link', { name: 'Terms (opens in a new tab)' });

      expect(seen(line())).toBe(LINE);
      expect(line()?.nextElementSibling?.contains(create)).toBe(true);
      expect(terms.getAttribute('href')).toBe('/demo/terms');
      expect(terms.getAttribute('target')).toBe('_blank');
      expect(create.getAttribute('aria-describedby')).toBe(line()?.id);
      expect(within(dialog).queryByRole('checkbox')).toBeNull();
    },
  );

  it('wraps a 100-character name inside the line, never cut', SLOW, async () => {
    open('/demo/events?create=ready&terms=long');
    await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);

    expect(line()?.querySelector('.tf-name')?.textContent).toBe(NAME_100);
  });

  it('keeps the line while Creating…, and creates on the press', SLOW, async () => {
    open('/demo/events?create=ready&terms=line');
    const dialog = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create organisation' }));
    expect(within(dialog).getByRole('button', { name: 'Creating…' })).toBeDefined();
    expect(seen(line())).toBe(LINE);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
  });

  it('keeps the line over a refusal, as the walk draws it today', SLOW, async () => {
    open('/demo/events?create=limited&terms=line');
    const dialog = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);

    expect(within(dialog).getByText('Too many new organisations for now.')).toBeDefined();
    expect(seen(line())).toBe(LINE);
  });

  it('shows no line while the Terms are not published', SLOW, async () => {
    open('/demo/events?create=ready&terms=unpublished');
    const dialog = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);

    expect(line()).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Create organisation' })).toBeDefined();
  });
});

describe('founding accepts Soirely’s Terms on A few details (sc-150522)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(cleanup);

  async function details(path: string): Promise<void> {
    open(path);
    await screen.findByRole('heading', { level: 1, name: 'A few details' }, WAIT);
  }

  it('never names the organisation: the line reads the same blank and typed (pm, #153042)', async () => {
    await details('/demo/create-account?page=details');
    expect(seen(line())).toBe(BLANK);
    expect(line()?.nextElementSibling?.textContent).toBe('Save and continue');

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: 'Lumen Feiras' },
    });
    expect(seen(line())).toBe(BLANK);
  });

  it('opens with the name typed, and the line still names no organisation', async () => {
    await details('/demo/create-account?page=details&state=terms-typed');
    expect((screen.getByLabelText('Organisation name') as HTMLInputElement).value).toBe(
      'Lumen Feiras',
    );
    expect(seen(line())).toBe(BLANK);
  });

  it('shows no line once an invitation is accepted and no organisation is named', async () => {
    await details('/demo/ways-in?page=details&state=accepted');
    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDefined();
    expect(screen.getByText('Invitation from Ade Bankole · Member')).toBeDefined();
    expect(screen.getByText('You joined Ire Events as Member.')).toBeDefined();
    expect(line()).toBeNull();
  });

  it('shows no line for a managed account, which founds nothing', async () => {
    await details('/demo/ways-in?page=details&state=managedNone');
    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(line()).toBeNull();
  });

  it('shows no line while the Terms are not published', async () => {
    await details('/demo/create-account?page=details&state=terms-unpublished');
    expect(screen.getByLabelText('Organisation name')).toBeDefined();
    expect(line()).toBeNull();
  });
});
