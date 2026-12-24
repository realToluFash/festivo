import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const WAIT = { timeout: 8000 };
const SLOW = { timeout: 20000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/guests/many?state=${state}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);
}

function bar(): HTMLElement {
  return screen.getByRole('region', { name: 'Selected guests' });
}

function cardSays(): string | null {
  return document.querySelector('.gs-says')?.textContent ?? null;
}

function page(): string {
  return document.body.textContent ?? '';
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('select many guests (sc-3776)', () => {
  it('shows the one bar sc-46880 shares, companions counted', SLOW, async () => {
    await open('some');

    const names = within(bar())
      .getAllByRole('button')
      .map((one) => one.textContent);

    expect(names).toEqual([
      'Mark as invited',
      'Send invitations',
      'Send reminder',
      'Add to group',
      'Remove from the list',
      'Clear',
    ]);
    expect(bar().textContent).toContain('4 selected');
    expect(bar().textContent).toContain('and 1 companion with them');
  });

  it('selects with the box and opens the guest from the rest of the row', SLOW, async () => {
    await open('none');
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: /^Amaka Eze/u });
    const row = screen.getByRole('link', { name: /^Amaka Eze/u });

    expect(row.contains(box)).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    expect(bar().textContent).toContain('1 selected');
    expect(row.getAttribute('href')).toMatch(/^\/demo\/guests\?guest=/u);
  });

  it('clears the selection when the search changes, and says so', SLOW, async () => {
    await open('some');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'So' },
    });

    await waitFor(() => expect(page()).toContain('Selection cleared.'));
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((box) => !box.checked)).toBe(
      true,
    );
  });

  it('moves the selected guests to a group, and the line takes the bar’s place', SLOW, async () => {
    await open('group');

    const dialog = await screen.findByRole('dialog', { name: 'Add 4 guests to a group' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to group' }));
    expect(dialog.textContent).toContain('Choose a group, or make a new one.');
    fireEvent.click(within(dialog).getByRole('radio', { name: /Bride’s side/u }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to group' }));

    await waitFor(() => expect(page()).toContain('4 moved to Bride’s side.'));
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
  });

  it('checks a new group’s name before anything is sent', SLOW, async () => {
    await open('newGroupBlank');

    const dialog = await screen.findByRole('dialog', { name: 'Add 4 guests to a group' });

    expect(dialog.textContent).toContain('Enter a name for the group.');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name of the new group' }), {
      target: { value: 'Cousins' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to group' }));

    await waitFor(() => expect(page()).toContain('4 moved to Cousins.'));
  });

  it('asks before removing, names who has arrived, and Undo puts them back', SLOW, async () => {
    await open('remove');

    const ask = await screen.findByRole('alertdialog', {
      name: 'Remove 3 guests and their 1 companion?',
    });

    expect(ask.textContent).toContain('Kwame Mensah has arrived, so they stay on the list.');
    expect(document.activeElement).toBe(
      within(ask).getByRole('button', { name: 'Keep on the list' }),
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove 3' }));

    await waitFor(() => expect(page()).toContain('3 guests and 1 companion removed.'));
    expect(page()).toContain(
      '4 not changed: a companion of Carlos Mendoza has arrived, Kwame Mensah has arrived, Sipho Dlamini has arrived and Yusuf Ibrahim has arrived.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(page()).toContain('3 guests are back on the list, as they were.'));
  });

  it('brings the bar back when Undo is pressed over boxes ticked meanwhile', SLOW, async () => {
    await open('removed');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Amaka Eze/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() => expect(page()).toContain('back on the list, as they were.'));
    expect(bar().textContent).toContain('1 selected');
  });

  it('keeps the selection when nothing changed, and Try again acts on it', SLOW, async () => {
    await open('failed');
    expect(page()).toContain('Nothing changed. We could not reach Soirely.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(page()).toContain('4 moved to Bride’s side.'));
  });

  it('takes Nothing removed away with the selection as it was (sc-181699)', SLOW, async () => {
    await open('nothingRemoved');
    expect(page()).toContain('Nothing removed.');
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
    const before = screen.getByRole<HTMLInputElement>('checkbox', {
      name: /^Select all \d+ shown$/u,
    });
    const was = { checked: before.checked, indeterminate: before.indeterminate };
    fireEvent.click(screen.getByRole('button', { name: 'Back to the selection' }));

    await waitFor(() => expect(page()).not.toContain('Nothing removed.'));
    const all = screen.getByRole<HTMLInputElement>('checkbox', { name: /^Select all \d+ shown$/u });
    await waitFor(() => expect(document.activeElement).toBe(all));
    expect({ checked: all.checked, indeterminate: all.indeterminate }).toEqual(was);
    expect(was).toEqual({ checked: false, indeterminate: true });
    expect(bar().textContent).toContain('1 selected');
    expect(within(bar()).getByRole('button', { name: 'Remove from the list' })).toBeTruthy();
    expect(within(bar()).getByRole('button', { name: 'Clear' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /^Kwame Mensah/u })).toHaveProperty(
      'checked',
      true,
    );
  });

  it('shows the empty event under Undo once everyone is removed (sc-50772)', SLOW, async () => {
    await open('removedAll');
    expect(page()).toContain('removed.');
    expect(page()).toContain('No guests yet');
    expect(page()).not.toContain('No guests match');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Add guest' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('empties the list from the bar and shows the empty event (sc-50772)', SLOW, async () => {
    await open('all');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Remove \d+$/u }));

    await waitFor(() => expect(page()).toContain('No guests yet'));
    expect(page()).not.toContain('No guests match');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
  });

  it(
    'keeps No guests match when a filtered removal leaves guests outside it (sc-50772)',
    SLOW,
    async () => {
      await open('filtered');
      fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
      fireEvent.click(await screen.findByRole('button', { name: /^Remove \d+$/u }));

      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2, name: 'No guests match' })).toBeTruthy(),
      );
      expect(page()).not.toContain('No guests yet');
      const shown = document.querySelector('.gs-shown');
      fireEvent.click(within(shown as HTMLElement).getByRole('button', { name: 'Clear' }));

      await waitFor(() => expect(screen.getByRole('link', { name: /^Amaka Eze/u })).toBeTruthy());
      expect(screen.queryByRole('heading', { name: 'No guests match' })).toBeNull();
    },
  );

  it(
    'draws No guests match with the removal line when others stay outside the filter (sc-178168)',
    SLOW,
    async () => {
      await open('removedFiltered');
      expect(screen.getByRole('heading', { level: 2, name: 'No guests match' })).toBeTruthy();
      expect(page()).not.toContain('No guests yet');
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

      await waitFor(() => expect(page()).toContain('back on the list, as they were.'));
      const [, shown = '0', all = '0'] = /(\d+) of (\d+) shown/u.exec(page()) ?? [];
      expect(Number(shown)).toBeGreaterThan(0);
      expect(Number(shown)).toBeLessThan(Number(all));
      expect(screen.queryByRole('heading', { name: 'No guests match' })).toBeNull();
    },
  );

  it('brings everyone back with Undo, rows and Select all again (sc-50772)', SLOW, async () => {
    await open('removedAll');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() => expect(page()).toContain('back on the list, as they were.'));
    expect(cardSays()).toMatch(/\d/u);
    expect(cardSays()).not.toBe('No guests yet');
    expect(screen.getByRole('checkbox', { name: /^Select all \d+ shown$/u })).toBeTruthy();
  });

  it(
    'holds Undo while the focus is on the docked line the arrow keys scroll (sc-173674)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await open('removedTwelveKept');
      const said = document.querySelector<HTMLElement>('.gm-said');

      act(() => {
        said?.focus();
      });
      expect(document.activeElement).toBe(said);
      act(() => {
        vi.advanceTimersByTime(12000);
      });
      expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();

      act(() => {
        screen.getByRole('heading', { level: 1, name: 'Guests' }).focus();
      });
      act(() => {
        vi.advanceTimersByTime(11000);
      });
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    },
  );

  it('moves focus to the title on Done once the Undo has run out (sc-50772)', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open('removedAll');
    fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));
    const name = await screen.findByRole('textbox', { name: 'Full name' });

    await waitFor(() => expect(document.activeElement).toBe(name));
    act(() => {
      vi.advanceTimersByTime(11000);
    });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Add guest' })).getByRole('button', {
        name: 'Done',
      }),
    );

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Guests' }),
      ),
    );
    expect(cardSays()).toBe('No guests yet');
  });

  it(
    'opens Add guest under the Undo and keeps the saved guest after it (sc-50772)',
    SLOW,
    async () => {
      await open('removedAll');
      fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));
      const name = await screen.findByRole('textbox', { name: 'Full name' });

      await waitFor(() => expect(document.activeElement).toBe(name));
      expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
      fireEvent.change(name, { target: { value: 'Zainab Bello' } });
      const form = screen.getByRole('region', { name: 'Add guest' });

      fireEvent.click(within(form).getByRole('button', { name: 'Add guest' }));

      await waitFor(() =>
        expect(screen.getByRole('link', { name: /^Zainab Bello/u })).toBeTruthy(),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      await waitFor(() => expect(page()).toContain('back on the list, as they were.'));
      expect(screen.getByRole('link', { name: /^Zainab Bello/u })).toBeTruthy();
      expect(screen.getByRole('link', { name: /^Amaka Eze/u })).toBeTruthy();
    },
  );

  it(
    'turns the group filter back on with Undo when nothing was saved (sc-50772)',
    SLOW,
    async () => {
      await open('removedAllFiltered');
      expect(page()).toContain('No guests yet');
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

      await waitFor(() => expect(page()).toContain('back on the list, as they were.'));
      expect(page()).toMatch(/(\d+) of \1 shown/u);
    },
  );

  it('clears the group filter when a guest is saved under the Undo (sc-50772)', SLOW, async () => {
    await open('removedAllFiltered');
    fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));
    const name = await screen.findByRole('textbox', { name: 'Full name' });

    fireEvent.change(name, { target: { value: 'Zainab Bello' } });
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Add guest' })).getByRole('button', {
        name: 'Add guest',
      }),
    );

    await waitFor(() => expect(screen.getByRole('link', { name: /^Zainab Bello/u })).toBeTruthy());
    expect(page()).not.toContain('No guests match');
    expect(page()).not.toMatch(/\d+ of \d+ shown/u);
    expect(screen.getByRole('checkbox', { name: 'Select the 1 shown' })).toBeTruthy();
  });

  it(
    'opens Groups from the header, as on the guests page, under the Undo too (sc-50772)',
    SLOW,
    async () => {
      await open('removedAll');
      const groups = screen.getByRole('button', { name: 'Groups' });

      fireEvent.click(groups);
      const column = await screen.findByRole('region', { name: 'Groups' });

      expect(groups.getAttribute('aria-pressed')).toBe('true');
      expect(page()).toContain('Undo');
      fireEvent.click(within(column).getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(document.activeElement).toBe(groups));
      expect(screen.queryByRole('region', { name: 'Groups' })).toBeNull();
    },
  );

  it('shows no boxes and no bar without guests.manage', SLOW, async () => {
    await open('viewOnly');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
  });
});

describe('the empty event in French beside the line at its cap (sc-178168, #182972)', () => {
  it('says the removal, No guests yet and Add guest in the product’s French', SLOW, async () => {
    await open('removedAll&locale=fr');

    expect(cardSays()).toBe('Aucun invité pour l’instant');
    expect(screen.getByRole('button', { name: 'Ajouter un invité' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy();
    expect(page()).toContain(
      'Vous avez retiré 101 invités de la liste, ainsi que 55 accompagnants.',
    );
  });

  it('words the line with guests kept and its seconds in French too', SLOW, async () => {
    await open('removedTwelveKept&locale=fr');

    const said = document.querySelector('.gm-line p');
    expect(said?.getAttribute('lang')).toBe('fr');
    expect(said?.textContent).not.toMatch(/not changed|has arrived/);
    expect(said?.textContent).toMatch(/12 invités inchangés\s:\sarrivée enregistrée pour/);
  });
});

describe('an emptied Draft keeps its guidance beside the line at its cap (sc-178168, 17 Dec)', () => {
  type Says = readonly [string, string, string, string];
  const EN: Says = [
    'No guests yet',
    'Guests can’t be invited until this event is live.',
    'Add guest',
    'Make live',
  ];
  const FR: Says = [
    'Aucun invité pour l’instant',
    'Vous ne pourrez inviter personne tant que cet événement n’est pas publié.',
    'Ajouter un invité',
    'Publier',
  ];
  const PT: Says = [
    'Ainda não há convidados',
    'Só é possível convidar pessoas depois de este evento ser publicado.',
    'Adicionar convidado',
    'Publicar',
  ];

  it.each([
    ['removedAllDraft', EN],
    ['removedAllFilteredDraft', EN],
    ['removedAllDraft&locale=fr', FR],
    ['removedAllFilteredDraft&locale=fr', FR],
    ['removedAllDraft&locale=pt', PT],
    ['removedAllFilteredDraft&locale=pt', PT],
  ])(
    '%s says No guests yet, why, Add guest and Make live',
    SLOW,
    async (state, [says, line, add, live]) => {
      await open(state);

      expect(cardSays()).toBe(says);
      expect(page()).toContain(line);
      expect(screen.getByRole('button', { name: add })).toBeTruthy();
      expect(screen.getByRole('button', { name: live })).toBeTruthy();
    },
  );
});

describe('an emptied Draft’s Make live answers its click (sc-178168, #7481)', () => {
  it.each(['removedAllDraft', 'removedAllFilteredDraft'])(
    '%s tells Make live has its own design',
    SLOW,
    async (state) => {
      await open(state);

      fireEvent.click(screen.getByRole('button', { name: 'Make live' }));

      expect(await screen.findByText('Make live has its own design.')).toBeDefined();
    },
  );
});

describe('No guests match in French and Portuguese beside the line at its cap (sc-178168, #185650)', () => {
  it.each([
    ['fr', 'Aucun invité ne correspond', 'Effacer'],
    ['pt', 'Nenhum convidado corresponde', 'Limpar'],
  ])('says the panel and its Clear in the product’s %s', SLOW, async (lng, heading, clear) => {
    await open(`removedFiltered&locale=${lng}`);

    const panel = screen.getByRole('heading', { level: 2, name: heading }).closest('.gs-none');
    expect(panel?.getAttribute('lang')).toBe(lng);
    fireEvent.click(within(panel as HTMLElement).getByRole('button', { name: clear }));

    await waitFor(() => expect(screen.queryByRole('heading', { name: heading })).toBeNull());
  });
});

describe('No guests match carries the product’s Clear (sc-178168, #185650)', () => {
  it('clears the filter and shows the guests kept', SLOW, async () => {
    await open('removedFiltered');

    const panel = screen
      .getByRole('heading', { level: 2, name: 'No guests match' })
      .closest('.gs-none');
    fireEvent.click(within(panel as HTMLElement).getByRole('button', { name: 'Clear' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'No guests match' })).toBeNull(),
    );
    expect(page()).not.toMatch(/\d+ of \d+ shown/u);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-focus')).toBe('find'));
  });
});

describe('Nothing removed offers its way back in the product’s words (sc-185685)', () => {
  it.each([
    ['fr', 'Revenir à la sélection'],
    ['pt', 'Voltar à seleção'],
  ])('words Back to the selection in %s', SLOW, async (lng, back) => {
    await open(`nothingRemovedTwelve&locale=${lng}`);

    fireEvent.click(screen.getByRole('button', { name: back }));

    await waitFor(() => expect(screen.queryByRole('button', { name: back })).toBeNull());
    expect(document.querySelector('.gm-said:not(:empty)')).toBeNull();
  });
});

describe('a removed state opens where a removal from far down leaves the window (sc-178168, #187784)', () => {
  function docked(matches: boolean) {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })),
    );
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    'removed',
    'removedAll',
    'removedAllFiltered',
    'removedAllDraft',
    'removedAllFilteredDraft',
    'removedFiltered',
    'removedTwelveKept',
  ])('%s goes to the page’s foot at 320 before the reveal', SLOW, async (state) => {
    docked(true);
    const to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

    await open(state);

    await waitFor(() => expect(to).toHaveBeenCalledWith(0, document.documentElement.scrollHeight));
  });

  it.each([
    ['removed', '.gs-row', -120, -64, -120],
    ['removedTwelveKept', '.gs-row', -120, -64, -120],
    ['removedFiltered', '.gs-none', -160, -37, -160],
  ])(
    '%s brings the last %s to the window’s top at 320',
    SLOW,
    async (state, last, top, bottom, by) => {
      docked(true);
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const shown = document.querySelectorAll('.gs-list :is(.gs-row, .gs-none)');
        if (this.matches('.gm-said')) return DOMRect.fromRect({ y: 118, height: 40 });
        if (this === shown[shown.length - 1] && this.matches(last)) {
          return DOMRect.fromRect({ y: top, height: bottom - top });
        }
        return DOMRect.fromRect();
      });

      await open(state);

      await waitFor(() => expect(scroll).toHaveBeenCalledWith(0, by));
    },
  );

  it('waits for the fonts before it measures the Draft card (#190254)', SLOW, async () => {
    docked(true);
    let arrive = (): void => {};
    const ready = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const loaded = document.fonts.ready;
    Object.defineProperty(document.fonts, 'ready', { configurable: true, value: ready });
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    try {
      await open('removedAllDraft&locale=pt');
      expect(scroll).not.toHaveBeenCalled();

      arrive();

      await waitFor(() => expect(scroll).toHaveBeenCalled());
    } finally {
      Object.defineProperty(document.fonts, 'ready', { configurable: true, value: loaded });
    }
  });

  it('drops a reveal the fonts held once Undo has left the removal', SLOW, async () => {
    docked(true);
    let arrive = (): void => {};
    const ready = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const loaded = document.fonts.ready;
    Object.defineProperty(document.fonts, 'ready', { configurable: true, value: ready });
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    try {
      await open('removed');
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

      await act(async () => {
        arrive();
        await ready;
      });

      expect(scroll).not.toHaveBeenCalled();
      expect(to).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(document.fonts, 'ready', { configurable: true, value: loaded });
    }
  });

  it('leaves the window where it is at a desk', SLOW, async () => {
    docked(false);
    const to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    await open('removedAll');

    expect(to).not.toHaveBeenCalledWith(0, document.documentElement.scrollHeight);
  });
});

describe('Arrivals during a bulk removal close it into Nothing removed (sc-187956)', () => {
  const NADIA = 'Nadia Haddad has arrived, so they stay on the list.';

  /** Nadia Haddad arrives first; the line then names them in row order, Sophie Laurent's row above. */
  it.each([
    ['removeArriving', ['Sophie Laurent has arrived, so they stay on the list.', NADIA]],
    [
      'removeArrivingCompanion',
      ['A companion of Sophie Laurent has arrived, so they stay on the list.', NADIA],
    ],
  ])('in %s, counts down to one, then closes with no press', SLOW, async (state, stays) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open(state);
    const two = await screen.findByRole('alertdialog', {
      name: 'Remove 2 guests and their 1 companion?',
    });
    const keep = within(two).getByRole('button', { name: 'Keep on the list' });

    act(() => {
      keep.focus();
    });
    expect(document.activeElement).toBe(keep);

    act(() => {
      vi.advanceTimersByTime(2600);
    });
    const one = await screen.findByRole('alertdialog', {
      name: 'Remove 1 guest and their 1 companion?',
    });

    expect(one.textContent).toContain(NADIA);
    expect(within(one).getByRole('button', { name: 'Remove 1' })).toBeTruthy();
    expect(document.activeElement).toBe(
      within(one).getByRole('button', { name: 'Keep on the list' }),
    );
    expect(document.activeElement).toBe(keep);

    act(() => {
      vi.advanceTimersByTime(2600);
    });
    await waitFor(() => expect(page()).toContain('Nothing removed.'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove 0' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    const said = document.querySelector<HTMLElement>('.gm-said');

    expect(said?.getAttribute('role')).toBe('status');
    expect(said?.textContent?.indexOf(stays[0] ?? '')).toBeLessThan(
      said?.textContent?.indexOf(stays[1] ?? '') ?? 0,
    );
    for (const why of stays) expect(said?.textContent).toContain(why);
    await waitFor(() => expect(document.activeElement).toBe(said));

    fireEvent.click(screen.getByRole('button', { name: 'Back to the selection' }));
    const all = screen.getByRole<HTMLInputElement>('checkbox', { name: /^Select all \d+ shown$/u });

    await waitFor(() => expect(document.activeElement).toBe(all));
    expect(bar().textContent).toContain('2 selected');
  });

  it('brings no arrival once the host keeps them on the list', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open('removeArriving');
    const ask = await screen.findByRole('alertdialog', {
      name: 'Remove 2 guests and their 1 companion?',
    });

    fireEvent.click(within(ask).getByRole('button', { name: 'Keep on the list' }));
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(page()).not.toContain('Nothing removed.');
    expect(bar().textContent).toContain('2 selected');
  });
});
