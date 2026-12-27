import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { MW } from './menuLine.ts';
import { EMPTIED_AFTER_MS, SWM } from './switchToMenu.ts';

const tested = config();
const SLOW = { timeout: 8000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4?area=budget&state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, SLOW);
  await waitFor(() => expect(document.querySelector('.bt-loading')).toBeNull(), SLOW);
}

const main = () => screen.getByRole('main');
const SWITCHED = 'Catering is costed from the menu now. Its rate of £48 a head is gone.';

describe('a Per head line costed from the menu instead (sc-164563)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
  });

  it('switches the opened line, and Undo puts it back, said and not shown', SLOW, async () => {
    await open('switch_opened');
    const group = within(main()).getByRole('group', { name: 'Catering' });
    fireEvent.click(within(group).getByRole('button', { name: SWM.action }));

    const undo = await within(main()).findByRole('button', { name: 'Undo' });
    expect(main().textContent).toContain(SWITCHED);
    await waitFor(() => expect(document.activeElement).toBe(undo));
    expect(document.querySelector('[data-line="dinner"]')?.textContent).toContain(MW.basis);

    fireEvent.click(undo);

    await waitFor(() => expect(within(main()).queryByRole('button', { name: 'Undo' })).toBeNull());
    const said = document.querySelector('.visually-hidden[aria-live="polite"]');
    expect(said?.textContent).toBe('Catering is back at £48 a head.');
    expect(document.querySelector('[data-line="dinner"]')?.textContent).toContain('£48.00');
  });

  it.each([
    ['switch_undo_gone', 'Not put back. Catering is no longer on the budget.'],
    ['switch_undo_currency', 'Not put back. The event’s currency has changed since.'],
  ])('refuses Undo in %s, keeping the bar with its cross', SLOW, async (state, words) => {
    await open(state);
    fireEvent.click(within(main()).getByRole('button', { name: 'Undo' }));

    const bar = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.bud-undo');
      expect(found?.textContent).toContain(words);
      return found as HTMLElement;
    });
    expect(within(bar).queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(document.activeElement).toBe(bar);
  });

  it('keeps Undo, focused and with no cross, when Undo fails on the connection', SLOW, async () => {
    await open('switch_undo_failed');
    const undo = within(main()).getByRole('button', { name: 'Undo' });
    fireEvent.click(undo);

    const bar = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.bud-undo');
      expect(found?.textContent).toContain(SWM.refused.failed());
      return found as HTMLElement;
    });
    const again = within(bar).getByRole('button', { name: 'Undo' });
    expect(document.activeElement).toBe(again);
    expect(bar.querySelectorAll('svg')).toHaveLength(1);
    expect(again.querySelector('svg')).not.toBeNull();

    fireEvent.click(again);

    await waitFor(() => expect(within(main()).queryByRole('button', { name: 'Undo' })).toBeNull());
    expect(document.querySelector('[data-line="dinner"]')?.textContent).toContain('£48.00');
  });

  it(
    'keeps Undo focused as another session empties Costs, and Enter is refused (sc-173259)',
    SLOW,
    async () => {
      await open('switch_emptying');
      await waitFor(() =>
        expect(document.activeElement).toBe(within(main()).getByRole('button', { name: 'Undo' })),
      );
      expect(document.querySelectorAll('[data-line]')).toHaveLength(1);

      await waitFor(() => expect(document.querySelectorAll('[data-line]')).toHaveLength(0), SLOW);
      const undo = within(main()).getByRole('button', { name: 'Undo' });
      expect(main().textContent).toContain(SWITCHED);
      await waitFor(() => expect(document.activeElement).toBe(undo));

      fireEvent.click(undo);

      const bar = await waitFor(() => {
        const found = document.querySelector<HTMLElement>('.bud-undo');
        expect(found?.textContent).toContain(SWM.refused.gone('Catering'));
        return found as HTMLElement;
      });
      expect(document.activeElement).toBe(bar);
    },
  );

  it('leaves focus where the person moved it when Costs empties (sc-173259)', SLOW, async () => {
    await open('switch_emptying');
    const undo = within(main()).getByRole('button', { name: 'Undo' });
    await waitFor(() => expect(document.activeElement).toBe(undo));
    const elsewhere = within(main())
      .getAllByRole('button')
      .find((one) => one !== undo);
    elsewhere?.focus();
    expect(document.activeElement).toBe(elsewhere);

    await waitFor(() => expect(document.querySelectorAll('[data-line]')).toHaveLength(0), SLOW);
    await new Promise((done) => window.setTimeout(done, 200));
    expect(document.activeElement).not.toBe(within(main()).getByRole('button', { name: 'Undo' }));
  });

  it('never empties Costs once Undo has put Catering back (sc-173259)', SLOW, async () => {
    await open('switch_emptying');
    fireEvent.click(within(main()).getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(document.querySelector('[data-line="dinner"]')?.textContent).toContain('£48.00'),
    );

    await new Promise((done) => window.setTimeout(done, EMPTIED_AFTER_MS + 300));
    expect(document.querySelectorAll('[data-line]')).toHaveLength(1);
  });

  it('draws the switch bar above the first card once Costs is empty', SLOW, async () => {
    await open('switch_emptied');
    const undo = within(main()).getByRole('button', { name: 'Undo' });
    expect(main().textContent).toContain(SWITCHED);
    expect(document.querySelectorAll('[data-line]')).toHaveLength(0);
    await waitFor(() => expect(document.activeElement).toBe(undo));
  });

  it('is refused while the budget already has a cost from the menu', SLOW, async () => {
    await open('switch_second_menu');
    const group = within(main()).getByRole('group', { name: 'Catering' });
    const action = within(group).getByRole('button', { name: SWM.action });
    fireEvent.click(action);

    const alert = within(group).getByRole('alert');
    expect(alert.textContent).toBe(MW.refused);
    expect(action.getAttribute('aria-describedby')).toBe(alert.id);
    expect(within(main()).queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('is offered only on a Per head line, to who may manage the budget', SLOW, async () => {
    await open('switch_per_table');
    expect(within(main()).queryByRole('button', { name: SWM.action })).toBeNull();
    cleanup();
    await open('switch_read_only');
    expect(within(main()).getByRole('group', { name: 'Catering' })).toBeTruthy();
    expect(within(main()).queryByRole('button', { name: SWM.action })).toBeNull();
    expect(main().textContent).toContain(SWM.guard);
    expect(main().textContent).not.toContain('plan no longer includes them');
  });

  it('keeps the guard on the vendor page its links open', SLOW, async () => {
    await open('switch_read_only');
    const links = [...main().querySelectorAll<HTMLAnchorElement>('a[href*="area=budget"]')];
    const vendor = links.find((link) => link.href.includes('vendor='));
    expect(vendor).toBeDefined();
    for (const link of links.filter((one) => one.href.includes('vendor=')))
      expect(link.href).toContain('state=switch_read_only');
    fireEvent.click(vendor as HTMLAnchorElement);

    await waitFor(() => expect(main().textContent).toContain(SWM.guard), SLOW);
    expect(main().textContent).not.toContain('plan no longer includes them');
  });

  it(
    'switches from Add a cost beside one Per head Catering line, and adds nothing',
    SLOW,
    async () => {
      await open('add_cost_menu_one');
      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: SWM.action }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(main().textContent).toContain(
        'Dinner is costed from the menu now. Its rate of £68 a head is gone.',
      );
      expect(document.querySelectorAll('[data-line]')).toHaveLength(9);
      await waitFor(() =>
        expect(document.activeElement).toBe(within(main()).getByRole('button', { name: 'Undo' })),
      );
    },
  );

  it('is not offered in Add a cost beside two Per head Catering lines', SLOW, async () => {
    await open('add_cost_menu');
    expect(
      within(screen.getByRole('dialog')).queryByRole('button', { name: SWM.action }),
    ).toBeNull();
  });
});
