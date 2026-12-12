import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function opened(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/guests/import?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

describe('Import guests from a spreadsheet, in the web’s demo (sc-3781)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('reads the file on the device, and Stop goes back with nothing changed', async () => {
    await opened('file');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: /Drop the file here/u }));

    expect(screen.getByText('Reading “Guest list.xlsx”, on this device')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeDefined();
  });

  it('Choose another file goes back to the drop area without the Stop line', async () => {
    await opened('sheets');
    fireEvent.click(screen.getByRole('button', { name: 'Choose another file' }));

    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeDefined();
    expect(screen.queryByText(/Nothing was read/u)).toBeNull();
  });

  it('gives the no-rows refusal for the Empty sheet, with the drop area under it', async () => {
    await opened('sheets');
    fireEvent.click(screen.getByRole('radio', { name: /Notes/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this sheet' }));
    const alert = screen.getByRole('alert');

    expect(within(alert).getByText('That sheet has no rows')).toBeDefined();
    expect(within(alert).getByText(/your guest list is as it was/u)).toBeDefined();
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeDefined();
  });

  it('keeps Next pressable on Columns, and sends focus to the column still to decide', async () => {
    await opened('columns');
    fireEvent.click(screen.getByRole('button', { name: 'Decide the last column first' }));

    expect(document.activeElement).toBe(
      screen.getByRole('combobox', { name: 'Means: Table pref' }),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Which column means what' }),
    ).toBeDefined();
  });

  it('decides a row, updates Will be created, and Undo puts it back', async () => {
    await opened('fix');
    const row = screen.getByRole('heading', { level: 3, name: 'Tomás Ruiz' }).closest('li');
    if (row == null) throw new Error('no row');
    fireEvent.click(within(row).getByRole('button', { name: 'Use “tomas@gmail.com”' }));

    expect(within(row).getByText('Email: tomas@gmail.com')).toBeDefined();
    expect(screen.getByText('205')).toBeDefined();
    fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('204')).toBeDefined();
  });

  it('says Nothing here when no row is still to decide', async () => {
    await opened('fixNothing');

    expect(screen.getByText('Nothing here')).toBeDefined();
  });

  it('with rows open, Create sends nothing and opens the first open row', async () => {
    await opened('createOpen');
    vi.useFakeTimers();
    fireEvent.click(
      screen.getByRole('button', { name: /^Create 208 guests · 4 rows still to decide$/u }),
    );
    act(() => vi.runAllTimers());

    expect(
      screen.getByRole('heading', { level: 1, name: '4 of 214 rows need a look' }),
    ).toBeDefined();
    expect(document.activeElement?.textContent).toBe('Tomás Ruiz');
    expect(
      screen.getByRole('button', { name: /Still to decide/u }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('goes from Columns straight to Create when no row needs a look', async () => {
    await opened('columnsClean');
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'Check it before anything is created' }),
    ).toBeDefined();
    const fix = screen.getByText('Fix rows').closest('li');
    expect(fix?.className).toContain('is-done');
    expect(screen.getByRole('button', { name: 'Create 214 guests' })).toBeDefined();
  });

  it('offers no keep-for-later while nothing is decided to create', async () => {
    await opened('createNoneDecided');

    expect(screen.queryByRole('button', { name: /keep .* for later/u })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Create 0 guests · 10 rows still to decide' }),
    ).toBeDefined();
    expect(screen.getByText('Decide them first.')).toBeDefined();
  });

  it('says Update when the decided rows only update guests, then reads updated', async () => {
    await opened('createUpdates');
    vi.useFakeTimers();

    expect(screen.queryByRole('button', { name: /^Create \d/u })).toBeNull();
    expect(screen.getByText('Will be updated')).toBeDefined();
    expect(screen.queryByText('Will be created')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Update 4 guests' }));
    act(() => vi.runAllTimers());

    expect(screen.getByRole('heading', { level: 1, name: '4 guests updated' })).toBeDefined();
    expect(
      screen.getByText(
        'Their details are updated in Guests. 1 skipped as already on the list. 1 row dropped.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Invite the new guests' })).toBeNull();
    expect(screen.getByRole('link', { name: 'See them in Guests' })).toBeDefined();
  });

  it('with only updates and rows open, offers no keep-for-later and opens the open rows', async () => {
    await opened('createUpdatesOpen');
    vi.useFakeTimers();

    expect(screen.queryByRole('button', { name: /keep .* for later/u })).toBeNull();
    expect(screen.getByText('Decide them first.')).toBeDefined();
    fireEvent.click(
      screen.getByRole('button', { name: 'Update 4 guests · 2 rows still to decide' }),
    );
    act(() => vi.runAllTimers());

    expect(
      screen.getByRole('heading', { level: 1, name: '2 of 6 rows need a look' }),
    ).toBeDefined();
    expect(document.activeElement?.textContent).toBe('Ngozi Eze');
  });

  it('with nothing to add, offers See them in Guests and no button that adds nobody', async () => {
    await opened('createNothing');

    expect(screen.getByText('Nothing in this file will be added.')).toBeDefined();
    expect(screen.queryByText(/^Will be (created|updated)$/u)).toBeNull();
    expect(screen.getByText('Every row is decided.')).toBeDefined();
    expect(screen.queryByText('Decide them first.')).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Create|Update) \d/u })).toBeNull();
    expect(screen.getByRole('link', { name: 'See them in Guests' })).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Change: 5 already on the list · skipped' }),
    ).toBeDefined();
  });

  it('shows the updated page on its own state', async () => {
    await opened('updated');

    expect(screen.getByRole('heading', { level: 1, name: '4 guests updated' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Invite the new guests' })).toBeNull();
  });

  it('creates the decided rows and keeps the rest for later', async () => {
    await opened('createOpen');
    vi.useFakeTimers();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create the 208 decided rows now, keep 4 for later' }),
    );
    act(() => vi.runAllTimers());

    expect(screen.getByRole('heading', { level: 1, name: '208 guests created' })).toBeDefined();
    expect(screen.getByText(/4 rows are kept on this device for 7 days/u)).toBeDefined();
  });

  it('asks before Choose a different file discards the kept rows', async () => {
    await opened('kept');
    fireEvent.click(screen.getByRole('button', { name: 'Choose a different file' }));
    const ask = screen.getByRole('alertdialog', {
      name: 'Discard the 4 kept rows from “Guest list.xlsx”?',
    });

    expect(
      within(ask).getByText(
        'They were never created. The 208 guests created from it stay in Guests.',
      ),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep them' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(
      screen.getByRole('heading', { level: 1, name: '4 of 4 rows need a look' }),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Choose a different file' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard them and choose a file' }));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Import guests from a spreadsheet' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeDefined();
  });

  it('shows sc-3930’s refusal over Check it before anything is created', async () => {
    await opened('createPlan');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 100 people per event' });

    expect(
      within(dialog).getByText(/The file has 269 people, and this event has room for 38 more/u),
    ).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back to the import' }));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Check it before anything is created' }),
    ).toBeDefined();
  });

  it('offers Invite the new guests only while it may', async () => {
    await opened('created');
    expect(screen.getByRole('button', { name: 'Invite the new guests' })).toBeDefined();
  });

  it('shows See them in Guests alone otherwise', async () => {
    await opened('createdNoInvite');
    expect(screen.queryByRole('button', { name: 'Invite the new guests' })).toBeNull();
    expect(screen.getByRole('link', { name: 'See them in Guests' })).toBeDefined();
  });
  describe('a row whose guest was deleted before Update (sc-129650)', () => {
    const rowOf = (name: string) => {
      const row = screen.getByRole('heading', { level: 3, name }).closest('li');
      if (row == null) throw new Error('no row');
      return row;
    };

    it('reopens the row on Still to decide as Not accepted, with only its two fixes', async () => {
      await opened('createGone');
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: /A guest to update was deleted/u }));
      fireEvent.click(screen.getByRole('button', { name: 'Update 4 guests' }));
      act(() => vi.runAllTimers());

      expect(
        screen.getByText('Row 2 was not accepted, so nothing was updated. It is open in Fix rows.'),
      ).toBeDefined();
      expect(screen.getByRole('button', { name: /Still to decide/u }).ariaPressed).toBe('true');
      const row = rowOf('Adaeze Okafor');
      expect(within(row).getByText('Not accepted')).toBeDefined();
      expect(
        within(row).getByText(
          'Adaeze Okafor is no longer on the list, so there is nobody to update. Add them as a new guest, or drop the row.',
        ),
      ).toBeDefined();
      expect(
        within(row)
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual(['Add as a new guest', 'Drop this row']);
    });

    it('counts Add as a new guest in Create, beside the updates still decided', async () => {
      await opened('fixGone');
      fireEvent.click(
        within(rowOf('Adaeze Okafor')).getByRole('button', { name: 'Add as a new guest' }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));

      expect(screen.getByRole('button', { name: 'Create 1 guest' })).toBeDefined();
      expect(screen.getByText(/including 3 guests whose details are updated/u)).toBeDefined();
    });

    it('leaves a dropped row out, and Undo opens it again', async () => {
      await opened('fixGoneDropped');
      const row = rowOf('Adaeze Okafor');
      expect(within(row).getByText('Dropped · not created')).toBeDefined();
      fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
      fireEvent.click(screen.getByRole('button', { name: /Still to decide/u }));

      expect(within(rowOf('Adaeze Okafor')).getByText('Not accepted')).toBeDefined();
    });

    it('asks again, undecided, when another guest now has their email', async () => {
      await opened('fixGoneOther');
      const row = rowOf('Adaeze Okafor');

      expect(within(row).getByText('Already on the list')).toBeDefined();
      expect(
        within(row).getByText('Ada Okafor is already on the list, with the same email.'),
      ).toBeDefined();
      expect(within(row).getByRole('button', { name: 'Update their details' })).toBeDefined();
      expect(within(row).queryByRole('button', { name: 'Undo' })).toBeNull();
    });

    it('reopens several refused rows in file order, each on its own terms', async () => {
      await opened('fixGoneSeveral');

      expect(
        screen.getByText(
          'Rows 2, 4 were not accepted, so nothing was updated. They are open in Fix rows.',
        ),
      ).toBeDefined();
      expect(screen.getAllByRole('heading', { level: 3 }).map((one) => one.textContent)).toEqual([
        'Adaeze Okafor',
        'Claire Martin',
      ]);
      expect(within(rowOf('Adaeze Okafor')).getByText('Not accepted')).toBeDefined();
      const other = rowOf('Claire Martin');
      expect(within(other).getByText('Already on the list')).toBeDefined();
      expect(
        within(other).getByText('Ada Okafor is already on the list, with the same mobile number.'),
      ).toBeDefined();
    });

    it('focuses the first of several reopened rows after Update', async () => {
      await opened('createGone');
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: /Two deleted/u }));
      fireEvent.click(screen.getByRole('button', { name: 'Update 4 guests' }));
      act(() => vi.runOnlyPendingTimers());
      act(() => vi.runOnlyPendingTimers());

      expect(
        screen.getByText(
          'Rows 2, 3 were not accepted, so nothing was updated. They are open in Fix rows.',
        ),
      ).toBeDefined();
      expect(document.activeElement?.textContent).toBe('Adaeze Okafor');
    });

    it('offers the two-deleted outcome only when two rows are decided as Update', async () => {
      await opened('createGoneMixed');

      expect(screen.getByRole('button', { name: /A guest to update was deleted/u })).toBeDefined();
      expect(screen.queryByRole('button', { name: /Two deleted/u })).toBeNull();
    });

    it('reopens only the refused row of a file that also creates', async () => {
      await opened('createGoneMixed');
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: /^Create \d/u }));
      act(() => vi.runAllTimers());

      expect(
        screen.getByText(
          'Row 118 was not accepted, so nothing was created. It is open in Fix rows.',
        ),
      ).toBeDefined();
      expect(screen.getAllByRole('heading', { level: 3 }).map((one) => one.textContent)).toEqual([
        'Emeka Obi',
      ]);
    });
  });

  describe('a row refused on a value, in the pressed button’s verb (sc-130913)', () => {
    const rowOf = (name: string) => {
      const row = screen.getByRole('heading', { level: 3, name }).closest('li');
      if (row == null) throw new Error('no row');
      return row;
    };
    const pressRefused = (button: RegExp) => {
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: /A mobile the API refuses/u }));
      fireEvent.click(screen.getByRole('button', { name: button }));
      act(() => vi.runAllTimers());
    };
    const sentence = (verb: string) =>
      `This was not accepted when the guests were ${verb}. Change it here, or drop the row.`;

    it('says updated after Update, with Leave empty and Drop this row', async () => {
      await opened('createUpdates');
      pressRefused(/^Update 4 guests$/u);

      expect(
        screen.getByText('Row 5 was not accepted, so nothing was updated. It is open in Fix rows.'),
      ).toBeDefined();
      expect(screen.getByRole('button', { name: /Still to decide/u }).ariaPressed).toBe('true');
      const row = rowOf('Bisi Adeyemi');
      expect(within(row).getByText('Not accepted')).toBeDefined();
      expect(within(row).getByText(sentence('updated'))).toBeDefined();
      expect(within(row).getByText('+44 7700 900456')).toBeDefined();
      expect(
        within(row)
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual(['Leave empty', 'Drop this row']);
    });

    it('says created after Create, as today', async () => {
      await opened('create');
      pressRefused(/^Create \d/u);

      expect(
        screen.getByText(
          'Row 47 was not accepted, so nothing was created. It is open in Fix rows.',
        ),
      ).toBeDefined();
      expect(within(rowOf('Funmi Bakare')).getByText(sentence('created'))).toBeDefined();
    });

    it('says created for a row decided as Update in a file that also creates', async () => {
      await opened('createValueMixed');
      pressRefused(/^Create \d/u);

      expect(within(rowOf('Emeka Obi')).getByText(sentence('created'))).toBeDefined();
    });

    it('keeps Update the button once Leave empty is decided after an Update', async () => {
      await opened('fixValueUpdate');
      fireEvent.click(within(rowOf('Bisi Adeyemi')).getByRole('button', { name: 'Leave empty' }));
      fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));

      expect(screen.getByRole('button', { name: 'Update 4 guests' })).toBeDefined();
    });

    it.each([
      ['fixValueUpdate', 'Bisi Adeyemi', 'updated'],
      ['fixValue', 'Funmi Bakare', 'created'],
      ['fixValueMixed', 'Emeka Obi', 'created'],
    ] as const)('opens %s with %s’s row saying %s', async (state, name, verb) => {
      await opened(state);

      expect(within(rowOf(name)).getByText(sentence(verb))).toBeDefined();
    });
  });
});

describe('one fix on every row like it, in the web’s demo (sc-147758)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  const rowNamed = (name: string) => {
    const row = screen.getByRole('heading', { level: 3, name }).closest('li');
    if (row == null) throw new Error(`no row ${name}`);

    return row;
  };

  it('offers the press on a decided row, keeps it under Still to decide, and Undo all puts it back', async () => {
    await opened('fixLike');
    fireEvent.click(screen.getByRole('button', { name: /^Still to decide/u }));
    fireEvent.click(within(rowNamed('Ada Okafor')).getByRole('button', { name: 'Add +44' }));
    const press = within(rowNamed('Ada Okafor')).getByRole('button', {
      name: 'Apply to 28 similar rows: Add +44',
    });
    press.focus();
    fireEvent.click(press);

    expect(document.activeElement).toBe(
      within(rowNamed('Ada Okafor')).getByRole('button', { name: 'Undo all 28: Add +44' }),
    );
    expect(screen.getByRole('status').textContent).toBe(
      'Add +44: applied to 28 more rows. 35 still to decide.',
    );
    expect(screen.queryByRole('heading', { level: 3, name: 'Ben Okafor' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Undo all 28: Add +44' }));
    expect(screen.getByRole('status').textContent).toBe('Undone on 28 rows. 63 still to decide.');
    expect(
      within(rowNamed('Ada Okafor')).getByRole('button', {
        name: 'Apply to 28 similar rows: Add +44',
      }),
    ).toBeDefined();
    expect(within(rowNamed('Ben Okafor')).getByRole('button', { name: 'Add +44' })).toBeDefined();
  });

  it('lets a decided row with nothing like it leave Still to decide at once', async () => {
    await opened('fixLikeCased');
    expect(
      within(rowNamed('Femi Silva')).getByRole('button', {
        name: 'Apply to 10 similar rows: Create a group “Family”',
      }),
    ).toBeDefined();
    fireEvent.click(
      within(rowNamed('Grace Silva')).getByRole('button', { name: 'Create a group “family”' }),
    );

    expect(screen.queryByRole('heading', { level: 3, name: 'Grace Silva' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 3, name: 'Femi Silva' })).toBeNull();
  });

  it('says one row in the singular, and Undo on the row it sits on takes Undo all away', async () => {
    await opened('fixLikeOneApplied');
    const row = rowNamed('Grace Costa');

    expect(
      within(row).getByRole('button', { name: 'Undo the other one: Preference' }),
    ).toBeDefined();
    fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    expect(
      within(rowNamed('Grace Costa')).queryByRole('button', { name: /Undo the other/u }),
    ).toBeNull();
  });

  it('offers nothing on Drop this row', async () => {
    await opened('fixLike');
    fireEvent.click(within(rowNamed('Ada Okafor')).getByRole('button', { name: 'Drop this row' }));

    expect(within(rowNamed('Ada Okafor')).queryByRole('button', { name: /similar/u })).toBeNull();
  });
});
