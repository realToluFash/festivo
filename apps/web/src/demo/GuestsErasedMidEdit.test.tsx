import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

function column(): HTMLElement {
  return screen.getByRole('main').querySelector<HTMLElement>('.gs-column') as HTMLElement;
}

function field(name: RegExp): HTMLInputElement {
  return within(column()).getByRole('textbox', { name }) as HTMLInputElement;
}

function save(): HTMLButtonElement {
  return within(column()).getByRole('button', { name: /^Save$|^Saving/u }) as HTMLButtonElement;
}

async function edit(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guests?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);
}

beforeEach(() => {
  cleanup();
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Edit recovers a draft after a companion is erased (sc-188765)', () => {
  it(
    'refuses Save, keeps Edit open and recovers the draft onto the latest guest',
    SLOW,
    async () => {
      await edit('erasedMidEdit');

      expect(screen.getByText('2 of 3 named')).toBeDefined();
      fireEvent.click(save());

      expect(
        await screen.findByText(
          'Not saved. A companion was erased while you were editing. Loading the latest version of this guest.',
          {},
          WAIT,
        ),
      ).toBeDefined();
      expect(screen.queryByDisplayValue('Bilal O. Hassan')).toBeNull();
      expect(screen.queryByText('2 of 3 named')).toBeNull();

      expect(
        await screen.findByText(
          'Not saved. A companion was erased while you were editing.',
          {},
          WAIT,
        ),
      ).toBeDefined();
      expect(field(/^Full name/u).value).toBe('Tariq A. Hassan');
      expect(field(/^Greet as/u).value).toBe('The Hassans');
      expect(screen.getByDisplayValue('Amira N. Hassan')).toBeDefined();
      expect(screen.queryByDisplayValue('Bilal O. Hassan')).toBeNull();
      expect((screen.getByPlaceholderText('Erased guest') as HTMLInputElement).readOnly).toBe(true);
      expect(screen.getByText('1 of 3 named')).toBeDefined();
    },
  );

  it(
    'saves the recovered draft, keeping the erased place and the other session’s change',
    SLOW,
    async () => {
      await edit('erasedRecovered');

      expect(
        screen.getByText(
          'Your changes to the place for the companion whose data was erased were not kept. The place still counts towards the total.',
        ),
      ).toBeDefined();
      expect(
        (screen.getByPlaceholderText('Guest of Tariq A. Hassan') as HTMLInputElement).value,
      ).toBe('');
      fireEvent.click(save());

      expect(await screen.findByText('Saved', {}, WAIT)).toBeDefined();
      expect(screen.getAllByText('Tariq A. Hassan').length).toBeGreaterThan(0);

      fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
      expect(field(/^Greet as/u).value).toBe('The Hassans');
      expect(screen.getByDisplayValue('Amira N. Hassan')).toBeDefined();
      expect(screen.getByText('1 of 3 named')).toBeDefined();
    },
  );

  it('holds Save while the latest guest has not loaded, and Try again recovers', SLOW, async () => {
    await edit('erasedLoadFailed');

    expect(screen.getByRole('alert').textContent).toContain(
      'Not saved, and the latest version of this guest did not load.',
    );
    expect(screen.queryByDisplayValue('Bilal O. Hassan')).toBeNull();
    expect(field(/^Full name/u).value).toBe('Tariq A. Hassan');

    fireEvent.click(save());
    expect(save().getAttribute('aria-busy')).toBeNull();

    fireEvent.click(within(column()).getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText(
        'Not saved. A companion was erased while you were editing.',
        {},
        WAIT,
      ),
    ).toBeDefined();
    expect(screen.getByText('1 of 3 named')).toBeDefined();
  });

  it.each([
    ['Use theirs', 'Amira Hassan-Ali'],
    ['Keep mine', 'Amira N. Hassan'],
  ])(
    'asks in the Companions row about a companion both sessions renamed; %s settles it and saves nothing until Save',
    SLOW,
    async (choice, kept) => {
      await edit('erasedConflict');

      const asked = screen.getByRole('alert');
      expect(asked.textContent).toContain(
        'Someone else changed this guest. Here is their version.',
      );
      expect(within(asked).getByText('Companions')).toBeDefined();
      expect(within(asked).getByText('Amira Hassan-Ali')).toBeDefined();
      expect(within(asked).getByText('Amira N. Hassan')).toBeDefined();
      expect(within(asked).queryByText('Full name')).toBeNull();
      expect(asked.textContent).toContain('nothing is saved until you press Save.');
      expect(asked.textContent).not.toContain('drops your changes');
      expect(save().getAttribute('aria-disabled')).toBe('true');

      fireEvent.click(within(asked).getByRole('button', { name: choice }));

      expect(
        screen.queryByText('Someone else changed this guest. Here is their version.'),
      ).toBeNull();
      expect(screen.getByDisplayValue(kept)).toBeDefined();
      expect(field(/^Full name/u).value).toBe('Tariq A. Hassan');
      expect(field(/^Greet as/u).value).toBe('The Hassans');
      expect(screen.queryByText('Saved')).toBeNull();
      expect(save().getAttribute('aria-disabled')).toBe('false');

      fireEvent.click(save());
      expect(await screen.findByText('Saved', {}, WAIT)).toBeDefined();
      fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
      expect(screen.getByDisplayValue(kept)).toBeDefined();
      expect(field(/^Full name/u).value).toBe('Tariq A. Hassan');
      expect(screen.getByText('1 of 3 named')).toBeDefined();
    },
  );

  it('does not ask when both sessions gave the companion the same name', SLOW, async () => {
    await edit('erasedSameRename');

    expect(
      screen.queryByText('Someone else changed this guest. Here is their version.'),
    ).toBeNull();
    expect(screen.getByDisplayValue('Amira N. Hassan')).toBeDefined();
    expect(save().getAttribute('aria-disabled')).toBe('false');
  });

  it('asks Theirs or Yours for a Full name both sessions changed', SLOW, async () => {
    await edit('erasedNameConflict');

    expect(
      screen.getByText('Someone else changed this guest. Here is their version.'),
    ).toBeDefined();
    expect(screen.getByText('Tariq Al-Hassan')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Use theirs' }));

    expect(field(/^Full name/u).value).toBe('Tariq Al-Hassan');
    expect(screen.getByDisplayValue('Amira N. Hassan')).toBeDefined();
  });

  it.each([
    ['Use theirs', 'Tariq Al-Hassan', 'Amira Hassan-Ali'],
    ['Keep mine', 'Tariq A. Hassan', 'Amira N. Hassan'],
  ])(
    'asks about Full name and a companion in one panel; %s settles both rows and saves nothing until Save',
    SLOW,
    async (choice, name, amira) => {
      await edit('erasedBothConflict');

      const asked = screen.getByRole('alert');
      expect(within(asked).getByText('Full name')).toBeDefined();
      expect(within(asked).getByText('Companions')).toBeDefined();
      expect(within(asked).getByText('Tariq Al-Hassan')).toBeDefined();
      expect(within(asked).getByText('Tariq A. Hassan')).toBeDefined();
      expect(within(asked).getByText('Amira Hassan-Ali')).toBeDefined();
      expect(within(asked).getByText('Amira N. Hassan')).toBeDefined();
      expect(within(asked).getAllByRole('button')).toHaveLength(2);
      expect(save().getAttribute('aria-disabled')).toBe('true');

      fireEvent.click(within(asked).getByRole('button', { name: choice }));

      expect(
        screen.queryByText('Someone else changed this guest. Here is their version.'),
      ).toBeNull();
      expect(field(/^Full name/u).value).toBe(name);
      expect(screen.getByDisplayValue(amira)).toBeDefined();
      expect(screen.getByDisplayValue('Yusuf Hassan')).toBeDefined();
      expect(field(/^Greet as/u).value).toBe('The Hassans');
      expect(screen.queryByText('Saved')).toBeNull();
      expect(save().getAttribute('aria-disabled')).toBe('false');

      fireEvent.click(save());
      expect(await screen.findByText('Saved', {}, WAIT)).toBeDefined();
      fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
      expect(field(/^Full name/u).value).toBe(name);
      expect(screen.getByDisplayValue(amira)).toBeDefined();
      expect(screen.getByDisplayValue('Yusuf Hassan')).toBeDefined();
      expect(screen.getByText('2 of 3 named')).toBeDefined();
    },
  );

  it('leaves nothing to save when the only change was to the erased place', SLOW, async () => {
    await edit('erasedOnlyPlace');

    expect(
      screen.getByText(
        'Your changes only affected the place for the companion whose data was erased. There is nothing left to save.',
      ),
    ).toBeDefined();
    fireEvent.click(save());

    expect(await within(column()).findByRole('button', { name: 'Edit' }, WAIT)).toBeDefined();
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('recovers again when another companion is erased before the next Save', SLOW, async () => {
    await edit('erasedAgain');

    expect(screen.getByText('1 of 3 named')).toBeDefined();
    fireEvent.click(save());

    expect(
      await screen.findByText(
        'Not saved. A companion was erased while you were editing. Loading the latest version of this guest.',
        {},
        WAIT,
      ),
    ).toBeDefined();
    expect(await screen.findByText('0 of 3 named', {}, WAIT)).toBeDefined();
    expect(screen.queryByDisplayValue('Amira N. Hassan')).toBeNull();
    expect(screen.getAllByPlaceholderText('Erased guest')).toHaveLength(2);
    expect(field(/^Full name/u).value).toBe('Tariq A. Hassan');
  });
});
