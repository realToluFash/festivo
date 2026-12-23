import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { CW, coursesAt } from './menuCourses.ts';
import {
  type CostsStateName,
  CSW,
  afterChange,
  allRows,
  costCourses,
  costSample,
  costsAt,
  fieldId,
  readCost,
  saveCosts,
  withSavedCosts,
} from './menuCosts.ts';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

async function open(state: CostsStateName, more = '') {
  cleanup();
  const router = createMemoryRouter(routes, { initialEntries: [costsAt(state, more)] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: CSW.title }, WAIT);
}

const field = (key: string) => document.getElementById(fieldId(key)) as HTMLInputElement;
const type = (key: string, value: string) => fireEvent.change(field(key), { target: { value } });
const said = (): string => document.getElementById('mcost-said')?.textContent ?? '';
const save = () => fireEvent.click(screen.getByRole('button', { name: CSW.saveCosts }));
const rows = () => allRows(costCourses(costSample()));

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Costs (sc-164045)', () => {
  it('lists every dish and variant in menu order, and no course without dishes', () => {
    const courses = costCourses(costSample());
    expect(courses.map((one) => one.name)).toEqual([
      'Starter',
      'Main',
      'Dessert',
      'Late-night bites',
    ]);
    expect(courses[1]?.rows.map((one) => [one.dish, one.variant, one.children])).toEqual([
      ['Jollof rice', 'Chicken', false],
      ['Jollof rice', 'Children’s portion', true],
      ['Jollof rice', 'Children’s plain', true],
      ['Jollof rice', 'Fish', false],
      ['Jollof rice', 'Beef', false],
      ['Jollof rice', 'Vegetable', false],
      ['Coconut rice', 'Fish', false],
      ['Coconut rice', 'Chicken', false],
      ['Suya wrap', null, false],
    ]);
    expect(rows()).toHaveLength(19);
  });

  it('reads blank as unpriced, 0 as a cost, and refuses what is not a number', () => {
    expect(readCost('', 'en', 'EUR')).toBeNull();
    expect(readCost('0', 'en', 'EUR')).toEqual({ minor: 0, currency: 'EUR' });
    expect(readCost('18,50', 'fr', 'EUR')).toEqual({ minor: 1850, currency: 'EUR' });
    expect(readCost('18.505', 'en', 'EUR')).toBe('wrong');
    expect(readCost('-3', 'en', 'EUR')).toBe('wrong');
    expect(readCost('1'.repeat(15), 'en', 'JPY')).not.toBe('wrong');
    expect(readCost('1'.repeat(16), 'en', 'JPY')).toBe('wrong');
  });

  it('sends nothing unchanged, and saves a cleared field as unpriced', () => {
    const all = rows();
    const how = { lang: 'en' as const, currency: 'EUR', answer: { kind: 'ok' } as const };
    expect(saveCosts(all, { 'c-pepper': '9.50' }, how)).toEqual({
      kind: 'none',
      status: CSW.noChange,
    });
    const outcome = saveCosts(all, { 'c-pepper': '', 'c-chinchin': '0' }, how);
    expect(outcome).toEqual({
      kind: 'saved',
      status: CSW.saved(2),
      costs: { 'c-pepper': null, 'c-chinchin': { minor: 0, currency: 'EUR' } },
    });
  });

  it('writes saved costs back onto the rows they came from, plain and variant', () => {
    const all = rows();
    const variant = all.find((one) => one.variant != null);
    expect(variant).toBeDefined();
    if (variant == null) return;
    const how = { lang: 'en' as const, currency: 'EUR', answer: { kind: 'ok' } as const };
    const outcome = saveCosts(all, { 'c-chinchin': '4.25', [variant.key]: '12' }, how);
    expect(outcome.kind).toBe('saved');
    if (outcome.kind !== 'saved') return;
    const after = allRows(costCourses(withSavedCosts(costSample(), outcome.costs)));
    const saved = (key: string) => after.find((one) => one.key === key)?.saved;
    expect(saved('c-chinchin')).toEqual({ minor: 425, currency: 'EUR' });
    expect(saved(variant.key)).toEqual({ minor: 1200, currency: 'EUR' });
  });

  it('names rows that left with a cost typed, and says nothing for untouched ones', () => {
    const before = rows();
    const typed = { 'c-chinchin': '4.50', 'c-jollof/v-fish': '21.00' };
    const one = afterChange(
      before,
      before.filter((row) => row.key !== 'c-chinchin'),
      typed,
      'en',
    );
    expect(one.status).toBe(CSW.removedOne('Chin chin'));
    expect(one.typed).toEqual({ 'c-jollof/v-fish': '21.00' });
    expect(
      afterChange(
        before,
        before.filter((row) => row.key !== 'c-zobo'),
        typed,
        'en',
      ).status,
    ).toBeNull();
    const two = afterChange(
      before,
      before.filter((row) => row.key !== 'c-chinchin' && row.key !== 'c-jollof/v-fish'),
      typed,
      'en',
    );
    expect(two.status).toBe(CSW.removedMany(2));
    const fish = before.find((row) => row.key === 'c-coconut/v-fish2');
    if (fish == null) throw new Error('Coconut rice, Fish is in the sample');
    const reshaped = before
      .filter((row) => row.dishId !== 'c-coconut')
      .concat({ ...fish, key: 'c-coconut', variant: null });
    expect(afterChange(before, reshaped, { 'c-coconut/v-chicken2': '16.00' }, 'en').status).toBe(
      CSW.changedShape('Coconut rice'),
    );
  });

  it('shows the count, names each field, and saves the changed ones', SLOW, async () => {
    await open('costs');
    expect(screen.getByText(CSW.notPriced(3, 19))).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Drinks' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Jollof rice, Fish' })).toBeTruthy();
    expect(field('c-chinchin').placeholder).toBe(CSW.noCostYet);

    type('c-chinchin', '4.50');
    expect(screen.getByText(CSW.notPriced(3, 19))).toBeTruthy();
    save();
    expect(said()).toBe(CSW.saved(1));
    expect(screen.getByText(CSW.notPriced(2, 19))).toBeTruthy();
  });

  it('refuses a cost that is not a number before sending, focus on the first', SLOW, async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    await open('costsInvalid');
    expect(said()).toBe(CSW.needNumber(2));
    expect(document.activeElement?.id).toBe(fieldId('c-moimoi'));
    expect(scrolled.mock.contexts).toContain(field('c-moimoi').closest('.mcost-field'));
    scrolled.mockRestore();
    expect(field('c-moimoi').getAttribute('aria-invalid')).toBe('true');
    type('c-moimoi', '6.00');
    expect(field('c-moimoi').getAttribute('aria-invalid')).toBe('false');
  });

  it('scrolls the whole cost field into view whenever its input receives focus', SLOW, async () => {
    await open('costsInvalid');
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    const first = field('c-pepper');
    const refused = field('c-jollof/v-veg');

    try {
      first.focus();
      expect(scrolled.mock.contexts.at(-1)).toBe(first.closest('.mcost-field'));
      expect(scrolled).toHaveBeenLastCalledWith({ block: 'nearest' });

      refused.focus();
      const wrapper = refused.closest('.mcost-field');
      expect(scrolled.mock.contexts.slice(-2)).toEqual([
        wrapper,
        wrapper?.querySelector('.mcost-error'),
      ]);
      expect(scrolled).toHaveBeenLastCalledWith({ block: 'nearest' });
    } finally {
      scrolled.mockRestore();
    }
  });

  it('scrolls a focused field when Save costs grows over it', SLOW, async () => {
    const observers = new WeakMap<Element, () => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly measure: () => void) {}

        observe(target: Element) {
          observers.set(target, this.measure);
        }

        disconnect = vi.fn();
      },
    );

    try {
      await open('costsLive');
      const input = screen.getByRole('textbox', { name: 'Meat pie' });
      const wrapper = input.closest('.mcost-field');
      const bar = screen.getByRole('button', { name: CSW.saveCosts }).closest('.mcost-bar');
      if (!(bar instanceof HTMLElement) || wrapper == null) {
        throw new Error('Expected the Meat pie field and Save costs bar');
      }
      const resize = observers.get(bar);
      if (resize == null) throw new Error('Expected Save costs to be observed');

      const height = vi.spyOn(bar, 'offsetHeight', 'get').mockReturnValue(77);
      const barBounds = vi
        .spyOn(bar, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, 723, 390, 77));
      vi.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 655, 390, 60));
      resize();
      input.focus();
      const scrolled = vi.spyOn(wrapper, 'scrollIntoView');

      resize();
      expect(scrolled).not.toHaveBeenCalled();

      height.mockReturnValue(118);
      barBounds.mockReturnValue(new DOMRect(0, 682, 390, 118));
      resize();

      expect(document.activeElement).toBe(input);
      expect(scrolled).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('clears a field of the page bottom padding as well as the bar at a desk, as the product does (sc-177835)', () => {
    const desk = mediaBlock('(width > 40rem)', stylesheet(import.meta.dirname, 'menuCosts.css'));
    const product = mediaBlock(
      '(width > 40rem)',
      stylesheet(`${import.meta.dirname}/../routes/app/events`, 'menuCosts.css'),
    );

    expect(cssRule('.mcost-field input', desk)).toBe(cssRule('.mcost-field input', product));
    expect(cssRule('.mcost-field input', desk)).toContain(
      'scroll-margin-bottom: calc(var(--mcostBar) + var(--spaceSm) + 48px)',
    );
    expect(
      cssRule(
        '.desk-page',
        stylesheet(`${import.meta.dirname}/../components`, 'SettingsParts.css'),
      ),
    ).toMatch(/padding: [^;]* 48px;/u);
  });

  it('keeps a Cost’s currency code on one line beside a box that may shrink, at 320 (sc-164045)', () => {
    const sheet = stylesheet(import.meta.dirname, 'menuCosts.css');

    expect(cssRule('.mcost-code', sheet)).toContain('white-space: nowrap;');
    expect(cssRule('.mcost-code', sheet)).toContain('flex: none;');
    expect(cssRule('.mcost-field .mcost-box', sheet)).toContain('min-width: 0;');
  });

  it('saves nothing when the API refuses one, then saves on the next press', SLOW, async () => {
    await open('costsRefused');
    expect(said()).toBe(CSW.kept);
    expect(screen.getByText(CSW.notSaved)).toBeTruthy();
    expect(document.activeElement?.id).toBe(fieldId('c-chinchin'));
    expect(field('c-pepper').value).toBe('10.00');
    save();
    expect(said()).toBe(CSW.saved(3));
  });

  it(
    'brings the last row’s input and its whole API refusal into view together (sc-181282)',
    SLOW,
    async () => {
      const top = vi.spyOn(HTMLInputElement.prototype, 'getBoundingClientRect');
      top.mockReturnValue(new DOMRect(0, -18, 288, 52));
      const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
      try {
        await open('costsRefusedLast');
        expect(said()).toBe(CSW.kept);
        expect(document.activeElement?.id).toBe(fieldId('c-pie'));
        const error = document.getElementById(`${fieldId('c-pie')}-error`);
        expect(error?.textContent).toBe(CSW.notSaved);
        const calls = scrolled.mock.contexts.map((at, n) => [at, scrolled.mock.calls[n]?.[0]]);
        expect(calls).toContainEqual([error, { block: 'end' }]);
        expect(calls).toContainEqual([field('c-pie'), { block: 'start' }]);
      } finally {
        vi.restoreAllMocks();
      }
      save();
      expect(said()).toBe(CSW.saved(4));
    },
  );

  it('keeps the numbers and shows the new code after a currency change', SLOW, async () => {
    await open('costsCurrency');
    expect(screen.getByRole('alert').textContent).toContain(CSW.currencyNow('GBP'));
    expect(document.activeElement?.id).toBe(fieldId('c-pepper'));
    expect(field('c-pepper').value).toBe('10.00');
    save();
    expect(said()).toBe(CSW.saved(3));
    expect(screen.queryByText(CSW.currencyNow('GBP'))).toBeNull();
  });

  it('keeps a row priced under Show unpriced only until the save', SLOW, async () => {
    await open('costsOnlyUnpriced');
    expect(field('c-pepper')).toBeNull();
    type('c-chinchin', '4.50');
    expect(field('c-chinchin')).toBeTruthy();
    save();
    expect(field('c-chinchin')).toBeNull();
  });

  it('shows the empty line on a menu with no dishes', SLOW, async () => {
    await open('costsEmpty');
    expect(screen.getByText(CSW.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CSW.saveCosts })).toBeNull();
  });

  it('keeps the Costs title over the cannot-reach card, as Menu does', SLOW, async () => {
    await open('costsCannotReach');
    expect(screen.getByRole('heading', { level: 2, name: CSW.cannotReach })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: CSW.tryAgain }));
    expect(await screen.findByRole('button', { name: CSW.saveCosts }, WAIT)).toBeTruthy();
  });

  it('asks before leaving in the shared dialog, Keep editing first', SLOW, async () => {
    await open('costsLeave');
    const ask = await screen.findByRole('alertdialog', { name: CSW.leaveTitle }, WAIT);
    const buttons = Array.from(ask.querySelectorAll('button')).map((one) => one.textContent);
    expect(buttons).toEqual([CSW.keepEditing, CSW.leave]);
    expect(document.activeElement?.textContent).toBe(CSW.keepEditing);
    expect(ask.classList.contains('dialog')).toBe(true);
    expect(ask.querySelector('.desk-ask')).toBeNull();
    expect((document.activeElement as HTMLElement).className).toBe('link-button');
  });

  it(
    'keeps the failed save line after a removal that arrived while it was in flight',
    SLOW,
    async () => {
      await open('costsRemovedOffline');
      expect(said()).toBe(CSW.offline);
      const both = `${CSW.removedOne('Chin chin')} ${CSW.offline}`;
      await vi.waitFor(() => expect(said()).toBe(both), WAIT);
      save();
      expect(said()).toBe(CSW.noChange);
    },
  );

  it('is not found without budget.read or menu.manage', SLOW, async () => {
    for (const more of ['&budget=no', '&manage=no']) {
      cleanup();
      const router = createMemoryRouter(routes, { initialEntries: [costsAt('costs', more)] });
      render(<RouterProvider router={router} />);
      await screen.findByRole('navigation', { name: CW.crumb }, WAIT);
      expect(screen.queryByRole('heading', { name: CSW.title })).toBeNull();
      expect(screen.queryByText(CSW.lock)).toBeNull();
    }
  });

  it('offers Price the menu on Menu only with budget.read', SLOW, async () => {
    cleanup();
    let router = createMemoryRouter(routes, { initialEntries: [coursesAt('menu')] });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: CW.title }, WAIT);
    expect(screen.getByRole('link', { name: CSW.priceTheMenu })).toBeTruthy();
    cleanup();
    router = createMemoryRouter(routes, { initialEntries: [coursesAt('menu', '&budget=no')] });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: CW.title }, WAIT);
    expect(screen.queryByRole('link', { name: CSW.priceTheMenu })).toBeNull();
  });
});
