import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { forgetBudget } from './quotes.ts';
import { LONGEST_EVENT_NAME, ONE_WORD_EVENT_NAME } from './vendors.ts';

const tested = config();
const SLOW = { timeout: 15000 };
const at = (state: string, more = '') => `/demo/events/evt-wed-4?area=budget&state=${state}${more}`;

async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, SLOW);

  return router;
}

function section(name: string): HTMLElement {
  const found = within(screen.getByRole('main')).getByRole('heading', { name }).closest('section');
  if (found == null) throw new Error(`${name} is not drawn`);

  return found;
}

describe('the Budget page at a desk in A (sc-31779)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    forgetBudget();
  });

  it(
    'leads with the card: the range, the ceiling, the count and what needs you',
    SLOW,
    async () => {
      await open(at('populated'));
      const card = screen.getByRole('region', { name: 'Budget' });

      expect(card.textContent).toContain('This event will cost£19,730 to £23,060');
      expect(card.textContent).toContain('Over if all come');
      expect(card.textContent).toContain('2 costs not priced yet');
      expect(card.textContent).toContain('£206');
      expect(card.textContent).toContain('Bloom & Co’s balance, £840, was due Fri, Oct 30.');
      expect(within(card).getByRole('button', { name: /Mark paid/ })).toBeTruthy();
    },
  );

  it(
    'shows each cost’s settled amount in whole units, as sc-85’s Money and language says',
    SLOW,
    async () => {
      await open(at('populated'));
      const amounts = [...section('Costs').querySelectorAll('.bud-amount-value')].map(
        (one) => one.textContent ?? '',
      );

      expect(amounts).toContain('£6,528');
      expect(amounts.every((one) => /^£[\d,]+$/.test(one))).toBe(true);
    },
  );

  it('shows Against plan in whole units, as the product does (sc-85)', SLOW, async () => {
    await open(at('populated'));
    const amounts = [...section('Against plan').querySelectorAll('.bud-amount-value')].map(
      (one) => one.textContent ?? '',
    );

    expect(amounts).toHaveLength(4);
    expect(amounts.every((one) => /^£[\d,]+$/.test(one))).toBe(true);
  });

  it(
    'opens a rate in place, refuses letters at the field, and saves with Enter',
    SLOW,
    async () => {
      await open(at('populated'));
      fireEvent.click(within(section('Costs')).getByRole('button', { name: /^Dinner/ }));
      const rate = screen.getByLabelText('Rate for Dinner');

      fireEvent.change(rate, { target: { value: 'seventy' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.getByText('Enter a rate of 0 or more, in numbers only.')).toBeTruthy();
      expect(document.activeElement).toBe(rate);

      vi.useFakeTimers();
      fireEvent.change(rate, { target: { value: '70' } });
      fireEvent.keyDown(rate, { key: 'Enter' });
      expect(screen.getByRole('button', { name: 'Saving…' })).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText('Saved.')).toBeTruthy();
      expect(screen.getByRole('region', { name: 'Budget' }).textContent).toContain(
        '£19,922 to £23,326',
      );
    },
  );

  it(
    'warns under the field when a rate takes the event over its ceiling, and still saves',
    SLOW,
    async () => {
      await open(at('rate_warning'));

      expect(screen.getByText('£72 takes the event over its ceiling.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).not.toBe(
        'true',
      );
    },
  );

  it('removes a cost with Undo and no timer, and Undo puts it back', SLOW, async () => {
    await open(at('removed_priced'));

    expect(screen.getByText('DJ removed. The settled total fell by £900.')).toBeTruthy();
    expect(within(section('Costs')).queryByRole('button', { name: /^DJ/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(within(section('Costs')).getByRole('button', { name: /^DJ/ })).toBeTruthy();
  });

  it(
    'keeps the bar above No costs yet once the only cost is removed, and Undo puts it back',
    SLOW,
    async () => {
      await open(at('removed_last'));

      const bar = screen.getByText(/^Dinner removed\. The settled total fell by £/).closest('div');
      const card = screen.getByText('No costs yet');
      expect(bar).toBeTruthy();
      expect(bar!.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(within(section('Costs')).getByRole('button', { name: /^Dinner/ })).toBeTruthy();
      expect(screen.queryByText('No costs yet')).toBeNull();
    },
  );

  it(
    'puts focus on Undo when Dinner is removed again after Undo on removed_last',
    SLOW,
    async () => {
      await open(at('removed_last'));

      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      fireEvent.click(within(section('Costs')).getByRole('button', { name: /^Dinner/ }));
      fireEvent.click(within(section('Costs')).getByRole('button', { name: /^Remove/ }));
      expect(screen.getByText('No costs yet')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Undo' })).toBe(document.activeElement);
    },
  );

  it.each([
    [
      'removed_last_currency',
      'Not put back. The event’s currency has changed since it was removed.',
    ],
    ['removed_last_expired', 'Not put back. It was removed more than a day ago.'],
  ])('refuses Undo on %s, says why and offers Undo no more', SLOW, async (state, words) => {
    await open(at(state));

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    const bar = screen.getByText(words).closest('div');
    expect(document.activeElement).toBe(bar);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByText('No costs yet')).toBeTruthy();
  });

  it.each([
    [
      'undo_refused_currency',
      'Not put back. The event’s currency has changed since it was removed.',
    ],
    ['undo_refused_expired', 'Not put back. It was removed more than a day ago.'],
  ])('opens %s on the refusal', SLOW, async (state, words) => {
    await open(at(state));

    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('keeps the bar when every cost is removed in turn', SLOW, async () => {
    await open(at('populated'));

    for (let left = 20; left > 0; left--) {
      if (screen.queryByText('No costs yet') != null) break;
      const row = within(section('Costs')).getAllByRole('button', { name: /,/ })[0] as HTMLElement;
      fireEvent.click(row);
      fireEvent.click(within(section('Costs')).getByRole('button', { name: /^Remove/ }));
    }
    expect(screen.getByText('No costs yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBe(document.activeElement);
  });

  it('refuses Add a cost with three blank fields, sending nothing', SLOW, async () => {
    await open(at('add_cost_blank'));
    const dialog = await screen.findByRole('dialog', {}, SLOW);

    expect(within(dialog).getByText('3 fields need fixing, so nothing was sent.')).toBeTruthy();
    expect(within(dialog).getByText('Enter what it is.')).toBeTruthy();
    expect(within(dialog).getByText('Choose a category.')).toBeTruthy();
    expect(within(dialog).getByText('Choose how it is counted.')).toBeTruthy();
  });

  it('refuses a ceiling below 0, then saves it once fixed', SLOW, async () => {
    await open(at('ceiling_negative'));
    const dialog = await screen.findByRole('dialog', {}, SLOW);

    expect(
      within(dialog).getByText('The ceiling cannot be below 0. Enter 0 or more.'),
    ).toBeTruthy();
    vi.useFakeTimers();
    fireEvent.change(within(dialog).getByLabelText('Transport'), { target: { value: '640' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save the ceiling' }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Ceiling saved.')).toBeTruthy();
    expect(section('Ceiling').textContent).toContain('Transport · £640');
  });

  it(
    'starts first time from what the event knows, with Start from an earlier budget',
    SLOW,
    async () => {
      await open(at('first_time'));

      expect(screen.getByText('No costs yet')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Start from an earlier budget' })).toBeTruthy();
      cleanup();
      await open(at('nothing_to_start'));
      expect(screen.queryByRole('button', { name: 'Start from an earlier budget' })).toBeNull();
    },
  );

  it('carries margin on the card for Enterprise, and advises below cost', SLOW, async () => {
    await open(at('margin'));

    const paid = screen.getByRole('region', { name: 'Budget' }).textContent ?? '';
    expect(paid).toContain('Client total');
    expect(paid).toContain('Margin after payments£3,656 to £4,322');
    expect(paid).toContain('14.5% to 14.8%');
    const title = screen.getByRole('heading', { level: 1, name: 'Budget' }).parentElement;
    expect(within(title as HTMLElement).queryByRole('link', { name: 'Who is paying' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Markup' }).textContent).toMatch(
      /Venue.*Photography/su,
    );
    expect(screen.getByText('Below cost: margin -£100.00.')).toBeTruthy();
    const rows = screen.getByText('Took £360 out of the margin: £9,000 against £8,640 planned');
    expect(rows.closest('li')?.textContent).toContain('Counted at its quote, £9,000');
    expect(
      screen.getByText('Took £350 out of the margin: £1,200 against £850 planned'),
    ).toBeTruthy();
    expect(screen.getByText('Added £100 to the margin: £800 against £900 planned')).toBeTruthy();
    expect(screen.getByText('Took £300 out of the margin: it covers no planned cost')).toBeTruthy();
    const unknown = screen.getByText(
      'Not known · 1 cost not priced yet · £1,000 counted against the margin',
    );
    expect(unknown.closest('li')?.textContent).toContain('Counted at its quote, £1,000');
    expect(unknown.closest('li')?.textContent).not.toContain('Took');
    const afterPayments = screen.getByRole('region', { name: 'Margin after payments' });
    expect(within(afterPayments).getAllByRole('listitem')).toHaveLength(5);
    expect(afterPayments.textContent).toMatch(
      /Savour Kitchen.*Bloom & Co.*Beat Collective.*Harbour Boats.*Delta Frames/su,
    );
    cleanup();
    await open(at('margin_before_paid'));
    const card = screen.getByRole('region', { name: 'Budget' }).textContent ?? '';
    expect(card).toContain('Client total');
    expect(card).not.toContain('Margin after payments');
    expect(screen.queryByRole('region', { name: 'Margin after payments' })).toBeNull();
    cleanup();
    await open(at('free', '&plan=free'));
    expect(screen.getByRole('region', { name: 'Budget' }).textContent).not.toContain(
      'Client total',
    );
  });

  it(
    'wraps the who-sees pill inside the card, by the rule every glass pill takes (sc-30767)',
    SLOW,
    async () => {
      const css = readFileSync(join(import.meta.dirname, 'demo.css'), 'utf8');
      const rule = /\.glass-wraps \.desk-glass:is\(li, span\) \{([^}]*)\}/u.exec(css)?.[1] ?? '';

      expect(rule).toContain('white-space: normal;');
      expect(rule).toContain('height: auto;');
      expect(rule).toContain('min-height: 28px;');
      expect(rule).toContain('max-width: 100%;');

      await open(at('margin'));
      const pill = screen.getByText('Only owners, admins and this event’s lead see this');
      expect(pill.tagName).toBe('LI');
      expect(pill.classList.contains('desk-glass')).toBe(true);
      expect(pill.parentElement?.classList.contains('glass-wraps')).toBe(true);
    },
  );

  it('is not available to someone who can only edit the event', SLOW, async () => {
    await open(at('populated', '&as=kemi'));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'This event is not available',
    );
    const sidebar = screen.getByRole('navigation', { name: 'Adaeze & Tunde’s wedding' });
    expect(within(sidebar).queryByRole('link', { name: 'Budget' })).toBeNull();
    expect(within(sidebar).getByRole('link', { name: 'Guests' })).toBeTruthy();
  });

  it('opens Due now from the reminder: Paid in one tap, with Undo (sc-1331)', SLOW, async () => {
    await open(at('due_now'));
    const dialog = await screen.findByRole('dialog', {}, SLOW);

    expect(within(dialog).getByText('From the reminder sent Nov 1 · 2 payments')).toBeTruthy();
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Paid' })[0]!);
    expect(within(dialog).getByText('Marked paid · £840.00')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo' }));
    expect(within(dialog).getAllByRole('button', { name: 'Paid' })).toHaveLength(2);
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Paid' })[0]!);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paid' }));
    expect(within(dialog).getByText('Nothing left to pay from this reminder')).toBeTruthy();
    expect(within(dialog).getAllByRole('button', { name: 'Undo' })).toHaveLength(2);
    cleanup();
    await open(at('due_read_only'));
    expect(
      within(await screen.findByRole('dialog', {}, SLOW)).queryByRole('button', { name: 'Paid' }),
    ).toBeNull();
  });

  it(
    'names a reminder across two events, each in its currency, with no total (sc-1331)',
    SLOW,
    async () => {
      await open(at('due_several'));
      const dialog = await screen.findByRole('dialog', {}, SLOW);

      expect(
        within(dialog).getByText('From the reminder sent Nov 1 · 3 payments across 2 events'),
      ).toBeTruthy();
      expect(within(dialog).getByText('€1,200.00')).toBeTruthy();
      expect(within(dialog).getAllByRole('button', { name: 'Paid' })).toHaveLength(3);
      expect(within(dialog).queryByText(/Total/)).toBeNull();
    },
  );

  it(
    'says what changed since, and settles with a link for each event (sc-1331)',
    SLOW,
    async () => {
      await open(at('due_changed'));
      let dialog = await screen.findByRole('dialog', {}, SLOW);

      expect(within(dialog).getByText('Nothing left to pay from this reminder')).toBeTruthy();
      expect(within(dialog).getByText(/No longer on the schedule$/)).toBeTruthy();
      expect(within(dialog).getByText(/Paid by Julien Moreau on Nov 2$/)).toBeTruthy();
      expect(within(dialog).getByText(/Cancelled$/)).toBeTruthy();
      expect(within(dialog).queryByRole('button', { name: 'Paid' })).toBeNull();
      cleanup();
      await open(at('due_done_several'));
      dialog = await screen.findByRole('dialog', {}, SLOW);
      expect(
        within(dialog).getByRole('link', { name: 'Everything due on Adaeze & Tunde’s wedding' }),
      ).toBeTruthy();
      expect(
        within(dialog).getByRole('link', { name: 'Everything due on Gala Fundación Lucía' }),
      ).toBeTruthy();
    },
  );

  it.each([
    ['due_done_several', 'Adaeze & Tunde’s wedding'],
    ['due_done_long', LONGEST_EVENT_NAME],
    ['due_done_one_word', ONE_WORD_EVENT_NAME],
  ])(
    'settles %s with each event’s link wrapping whole, every word in the link (sc-103479)',
    SLOW,
    async (state, name) => {
      await open(at(state));
      const dialog = await screen.findByRole('dialog', {}, SLOW);
      const links = within(dialog).getAllByRole('link');

      expect(links.map((one) => [one.textContent, one.getAttribute('href')])).toEqual([
        [`Everything due on ${name}`, '/demo/events/evt-wed-4?area=budget&view=due'],
        ['Everything due on Gala Fundación Lucía', '/demo/events/evt-gala-4'],
      ]);
      expect(links.every((one) => one.className === 'desk-text is-wraps')).toBe(true);
      expect(links.every((one) => one.childElementCount === 0)).toBe(true);
    },
  );

  it(
    'shows a refused tap in sc-88’s words under its row, and not found alone (sc-1331)',
    SLOW,
    async () => {
      await open(at('due_refused_paid'));
      let dialog = await screen.findByRole('dialog', {}, SLOW);

      expect(within(dialog).getByRole('alert').textContent).toBe(
        'Julien Moreau has already marked this paid, so nothing has changed.',
      );
      expect(within(dialog).getAllByRole('button', { name: 'Paid' })).toHaveLength(1);
      cleanup();
      await open(at('due_refused_plan'));
      dialog = await screen.findByRole('dialog', {}, SLOW);
      expect(within(dialog).getByRole('alert').textContent).toBe(
        'Payments cannot be marked paid on this organisation’s plan, so nothing has changed.',
      );
      expect(within(dialog).queryByRole('button', { name: 'Paid' })).toBeNull();
      expect(within(dialog).queryByRole('link', { name: 'Paid a different amount' })).toBeNull();
      cleanup();
      await open(at('due_not_found'));
      dialog = await screen.findByRole('dialog', {}, SLOW);
      expect(within(dialog).getByText('We cannot find these payments.')).toBeTruthy();
      expect(within(dialog).getByRole('link', { name: 'Go to your events' })).toBeTruthy();
      expect(within(dialog).queryByRole('button', { name: 'Paid' })).toBeNull();
    },
  );

  it(
    'says Due now is loading, and a failed read offers Try again, then the rows (sc-1331)',
    SLOW,
    async () => {
      await open(at('due_loading'));
      let dialog = await screen.findByRole('dialog', {}, SLOW);

      expect(within(dialog).getByRole('status').textContent).toBe('Loading the payments…');
      expect(within(dialog).queryByRole('button', { name: 'Paid' })).toBeNull();
      cleanup();
      await open(at('due_failed'));
      dialog = await screen.findByRole('dialog', {}, SLOW);
      expect(within(dialog).getByRole('alert').textContent).toBe(
        'These payments did not load. Check your connection and try again.',
      );
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
      expect(within(dialog).getByRole('status').textContent).toBe('Loading the payments…');
      expect(
        await within(dialog).findByText('From the reminder sent Nov 1 · 2 payments', {}, SLOW),
      ).toBeTruthy();
    },
  );

  it('opens Save as template over the page, from its row and from save_taken', SLOW, async () => {
    await open(at('save_taken'));
    const dialog = await screen.findByRole('dialog', {}, SLOW);

    expect(
      within(dialog).getByText('A template with that name already exists. Choose another name.'),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(
      within(section('Other events')).getByRole('button', { name: /Save as template/ }),
    );
    expect(await screen.findByRole('dialog', {}, SLOW)).toBeTruthy();
  });

  it(
    'says the card’s one thing: a payment due, else early on Add a price, else the ceiling',
    SLOW,
    async () => {
      await open(at('populated'));
      let card = screen.getByRole('region', { name: 'Budget' });
      expect(within(card).getByRole('button', { name: /Mark paid/ })).toBeTruthy();
      cleanup();

      await open(at('early_on'));
      card = screen.getByRole('region', { name: 'Budget' });
      expect(card.textContent).toContain('2 costs not priced yet.');
      fireEvent.click(within(card).getByRole('button', { name: /Add a price/ }));
      expect(screen.getByLabelText('Amount for Aisle arch')).toBeTruthy();
      cleanup();

      await open(at('nothing_due'));
      card = screen.getByRole('region', { name: 'Budget' });
      expect(card.textContent).toContain(
        'Settled, it is £19,730. If everyone comes, it would be £23,060 against £22,000.',
      );
      expect(within(card).queryByRole('button')).toBeNull();
    },
  );

  it(
    'says a saved template and applies a saved markup to the card and the rows',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await open(at('save_blank'));
      let dialog = await screen.findByRole('dialog', {}, SLOW);
      fireEvent.change(within(dialog).getByLabelText('Name'), {
        target: { value: 'Garden wedding' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      await act(async () => {
        vi.advanceTimersByTime(1500);
      });
      expect(screen.getByText('Template saved.')).toBeTruthy();
      cleanup();

      await open(at('markup'));
      dialog = await screen.findByRole('dialog', {}, SLOW);
      fireEvent.change(within(dialog).getByLabelText('Markup'), { target: { value: '25' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(screen.getByText('Markup saved.')).toBeTruthy();
      const card = screen.getByRole('region', { name: 'Budget' }).textContent ?? '';
      expect(card).toContain('£25,848 to £30,010');
      expect(section('Costs').textContent).toContain('25% markup, the event’s');
    },
  );

  it(
    'refuses 8OO in Charged at, and says a ceiling saved in another currency changes nothing',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await open(at('margin'));
      const field = screen.getByLabelText('Charged at');
      fireEvent.change(field, { target: { value: '8OO' } });
      fireEvent.click(within(section('Costs')).getByRole('button', { name: 'Save' }));
      expect(screen.getByText('Enter a price of 0 or more, in numbers only.')).toBeTruthy();
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(field);
      fireEvent.change(field, { target: { value: '950.505' } });
      fireEvent.click(within(section('Costs')).getByRole('button', { name: 'Save' }));
      expect(
        screen.getByText(
          'That has too many decimal places for this event’s currency. Enter the price like 12.50.',
        ),
      ).toBeTruthy();
      expect(document.activeElement).toBe(field);
      cleanup();

      await open(at('ceiling_decimals', '&currency=KWD'));
      const dialog = await screen.findByRole('dialog', {}, SLOW);
      fireEvent.change(within(dialog).getByLabelText('Transport'), {
        target: { value: '640.555' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save the ceiling' }));
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText('The sample stays in pounds, so nothing changed.')).toBeTruthy();
    },
  );
});
