import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const REFUSED =
  'Chief Okonkwo-Williams’s household is coming without them. Change the reply first.';

async function guests(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guests?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);
}

function column(): HTMLElement {
  return screen.getByRole('main').querySelector<HTMLElement>('.gs-column') as HTMLElement;
}

function householdSwitch(): HTMLElement {
  return screen.getByRole('switch', { name: 'Invited as a household' });
}

function save(): void {
  fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Guests, Invited as a household on Add guest (sc-5223)', () => {
  it(
    'sits under Places for companions, off, with its word and one line of help',
    SLOW,
    async () => {
      await guests('householdAddOff');

      expect(householdSwitch().getAttribute('aria-checked')).toBe('false');
      expect(within(householdSwitch()).getByText('Off')).toBeDefined();
      expect(
        screen.getByText(
          'They answer together, and the household can come even if the guest can’t.',
        ),
      ).toBeDefined();

      fireEvent.click(householdSwitch());

      expect(householdSwitch().getAttribute('aria-checked')).toBe('true');
      expect(within(householdSwitch()).getByText('On')).toBeDefined();
    },
  );

  it('hides at 0 places and turns off, coming back off', SLOW, async () => {
    await guests('householdAddOn');

    expect(householdSwitch().getAttribute('aria-checked')).toBe('true');
    for (let left = 3; left > 0; left -= 1)
      fireEvent.click(screen.getByRole('button', { name: 'Fewer places' }));

    expect(screen.queryByRole('switch', { name: 'Invited as a household' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More places' }));

    expect(householdSwitch().getAttribute('aria-checked')).toBe('false');

    cleanup();
    await guests('householdAddZero');

    expect(screen.queryByRole('switch', { name: 'Invited as a household' })).toBeNull();
  });
});

describe('Guests, Edit in the Chief case (sc-5223)', () => {
  it('refuses turning the switch off, under it, and clears on the next press', SLOW, async () => {
    await guests('householdEdit');

    fireEvent.click(householdSwitch());

    const refusal = screen.getByText(REFUSED);

    expect(householdSwitch().getAttribute('aria-checked')).toBe('true');
    expect(householdSwitch().getAttribute('aria-invalid')).toBe('true');
    expect(householdSwitch().getAttribute('aria-describedby')).toContain(refusal.id);
    await waitFor(() => expect(document.activeElement).toBe(householdSwitch()));

    fireEvent.click(screen.getByRole('button', { name: 'More places' }));

    expect(screen.queryByText(REFUSED)).toBeNull();
    expect(householdSwitch().getAttribute('aria-invalid')).toBe('false');
  });

  it(
    'gives a blank place the name it gets once saved, as the form changes (sc-172313)',
    SLOW,
    async () => {
      await guests('householdEdit');

      const field = (nth: number) =>
        screen.getByRole('textbox', {
          name: `Companion’s full name, ${nth} of 3`,
        }) as HTMLInputElement;

      const removes = () =>
        screen
          .getAllByRole('button', { name: /^Remove / })
          .map((button) => button.getAttribute('aria-label'));

      expect(field(3).placeholder).toBe('Guest of Chief Okonkwo-Williams');
      expect(removes()).toEqual([
        'Remove Mrs Adaeze Okonkwo-Williams',
        'Remove Kamsi Okonkwo-Williams',
        'Remove Chief Okonkwo-Williams’s guest',
      ]);

      fireEvent.change(field(1), { target: { value: '' } });

      expect(field(1).placeholder).toBe('Guest of Chief Okonkwo-Williams');
      expect(field(3).placeholder).toBe('Guest of Chief Okonkwo-Williams · 2');
      expect(removes()).toEqual([
        'Remove Chief Okonkwo-Williams’s guest',
        'Remove Kamsi Okonkwo-Williams',
        'Remove Chief Okonkwo-Williams’s guest · 2',
      ]);

      fireEvent.change(field(1), { target: { value: 'Mrs Adaeze Okonkwo-Williams' } });

      expect(field(3).placeholder).toBe('Guest of Chief Okonkwo-Williams');
      expect(removes()).toEqual([
        'Remove Mrs Adaeze Okonkwo-Williams',
        'Remove Kamsi Okonkwo-Williams',
        'Remove Chief Okonkwo-Williams’s guest',
      ]);
    },
  );

  it('refuses places typed down to 0, under the stepper, nothing changed', SLOW, async () => {
    await guests('householdEdit');

    const places = screen.getByRole('spinbutton', { name: 'Places for companions' });

    fireEvent.change(places, { target: { value: '0' } });

    expect(screen.getByText(REFUSED)).toBeDefined();
    expect(places.getAttribute('aria-invalid')).toBe('true');
    expect((places as HTMLInputElement).value).toBe('3');
    expect(householdSwitch()).toBeDefined();
  });

  it('refuses fewer places that would take the last place on Coming', SLOW, async () => {
    await guests('householdEdit');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Mrs Adaeze Okonkwo-Williams' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Kamsi Okonkwo-Williams' }));
    fireEvent.click(screen.getByRole('button', { name: 'More places' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Companion’s full name, 2 of 2' }), {
      target: { value: 'Obinna Okonkwo-Williams' },
    });

    expect(screen.queryByText(REFUSED)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Fewer places' }));

    const places = screen.getByRole('spinbutton', { name: 'Places for companions' });

    expect(screen.getByText(REFUSED)).toBeDefined();
    expect((places as HTMLInputElement).value).toBe('2');
    await waitFor(() => expect(document.activeElement).toBe(places));
  });

  it('refuses Remove on the last companion on Coming, under it', SLOW, async () => {
    await guests('householdRefusedRemove');

    const remove = screen.getByRole('button', { name: 'Remove Kamsi Okonkwo-Williams' });

    expect(remove.getAttribute('aria-describedby')).toBe(screen.getByText(REFUSED).id);
    await waitFor(() => expect(document.activeElement).toBe(remove));
    expect(screen.getByRole('textbox', { name: 'Companion’s full name, 1 of 1' })).toBeDefined();
  });

  it('opens each refusal as its state draws it', SLOW, async () => {
    for (const state of [
      'householdRefusedSwitch',
      'householdRefusedZero',
      'householdRefusedPlaces',
    ]) {
      await guests(state);

      expect(screen.getAllByText(REFUSED), state).toHaveLength(1);
      cleanup();
    }
  });

  it('opens Fewer places refused with a place still left', SLOW, async () => {
    await guests('householdRefusedPlaces');

    const places = screen.getByRole('spinbutton', { name: 'Places for companions' });

    expect((places as HTMLInputElement).value).toBe('2');
    expect(places.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('Guests, a household in the details (sc-5223)', () => {
  it(
    'shows the Chief case: Answered as a household, 3 of 4 coming, the holder first',
    SLOW,
    async () => {
      await guests('householdDetails');

      const household = within(column()).getByRole('heading', {
        level: 3,
        name: 'Household · 3 of 4 coming',
      });
      const rows = within(household.closest('section') as HTMLElement).getAllByRole('listitem');

      expect(within(column()).getByText('Answered as a household')).toBeDefined();
      expect(rows.map((row) => row.textContent)).toEqual([
        'Chief Okonkwo-WilliamsInvitation holder · Not coming',
        'Mrs Adaeze Okonkwo-WilliamsCompanion · Coming',
        'Kamsi Okonkwo-WilliamsCompanion · Coming',
        'Guest of Chief Okonkwo-WilliamsCompanion · Coming',
      ]);
      expect(within(column()).queryByText('That’s you')).toBeNull();
      expect(within(column()).queryByText('Named on your invitation')).toBeNull();
    },
  );

  it('shows a household Not coming, and Not sure yet with companions Held', SLOW, async () => {
    await guests('householdNotComing');

    expect(
      within(column()).getByRole('heading', { name: 'Household · 0 of 4 coming' }),
    ).toBeDefined();
    expect(within(column()).getByText('Invitation holder · Not coming')).toBeDefined();
    expect(within(column()).getAllByText('Companion · Not coming')).toHaveLength(3);

    cleanup();
    await guests('householdNotSure');

    expect(within(column()).getByText('Invitation holder · Not sure yet')).toBeDefined();
    expect(
      within(column()).getAllByText('Companion · Held · comes only if their host accepts'),
    ).toHaveLength(3);
  });

  it('shows the household’s reply on the list’s row, with no word of its own', SLOW, async () => {
    await guests('householdList');

    expect(
      screen.getByRole('link', { name: /^Chief Okonkwo-Williams, Coming · replied Oct 15/u }),
    ).toBeDefined();
  });
});

describe('Guests, Record a reply on a household (sc-5223)', () => {
  it('lists the named guest first, unticked in the Chief case', SLOW, async () => {
    await guests('householdRecord');

    const boxes = within(column()).getAllByRole('checkbox');

    expect(screen.getByRole('group', { name: 'Who’s coming' })).toBeDefined();
    expect(boxes.map((box) => box.closest('label')?.textContent)).toEqual([
      'Chief Okonkwo-Williams Invitation holder',
      'Mrs Adaeze Okonkwo-Williams',
      'Kamsi Okonkwo-Williams',
      'Guest of Chief Okonkwo-Williams',
    ]);
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(screen.getByText(/^4 people · 3 coming\./u)).toBeDefined();
  });

  it('refuses Coming with every row unticked, beside the ticks, nothing sent', SLOW, async () => {
    await guests('householdRecord');

    for (const box of within(column()).getAllByRole('checkbox'))
      if ((box as HTMLInputElement).checked) fireEvent.click(box);
    save();

    const first = within(column()).getAllByRole('checkbox')[0] as HTMLElement;

    expect(screen.getByText('Tick who is coming, or choose Not coming.')).toBeDefined();
    expect(first.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(first));
    expect(screen.queryByText('Reply recorded. It counts like any other reply.')).toBeNull();

    fireEvent.click(first);

    expect(screen.queryByText('Tick who is coming, or choose Not coming.')).toBeNull();
  });

  it('opens the refusal as its state draws it', SLOW, async () => {
    await guests('householdRecordRefused');

    expect(screen.getByText('Tick who is coming, or choose Not coming.')).toBeDefined();
  });
});
