import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const tested = config();
const SLOW = { timeout: 20000 };

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string, extra = ''): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/schedule?state=${state}${extra}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: /^Schedule · / }, { timeout: 8000 });
}

const button = (name: string) => screen.queryByRole('button', { name });
const said = () => screen.getAllByRole('status').find((one) => one.classList.contains('mn-said'));

describe('/demo/events/evt-wed-4/schedule (sc-3893)', () => {
  it('shows the day’s tabs and a table per place, Main first', SLOW, async () => {
    await open('populated');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Schedule · Fri 6 Nov');
    const tabs = within(screen.getByRole('tablist', { name: 'Days' })).getAllByRole('tab');
    expect(tabs.map((one) => one.textContent)).toEqual([
      'Thu 5 Nov · 2 items',
      'Fri 6 Nov · 10 items',
      'Sat 7 Nov · 0 items',
    ]);
    const tables = screen.getAllByRole('table');
    expect(tables.map((one) => one.getAttribute('aria-labelledby'))).toEqual([
      'ro-place-main',
      'ro-place-garden',
      'ro-place-ballroom',
    ]);
    const heads = within(tables[0] as HTMLElement)
      .getAllByRole('columnheader')
      .map((one) => one.textContent);
    expect(heads).toEqual(['Move', 'Starts', 'Lasts', 'Item', 'Owner']);
    expect(screen.getByText('Sat 00:30')).toBeTruthy();
  });

  it('shows Nothing scheduled yet on a day with no items, with Add item', SLOW, async () => {
    await open('populated');
    fireEvent.click(screen.getByRole('tab', { name: 'Sat 7 Nov · 0 items' }));
    expect(screen.getByRole('heading', { name: 'Nothing scheduled yet' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add item' })).toHaveLength(2);
  });

  it(
    'refuses a blank form beside each field, focus on Title, and saves nothing',
    SLOW,
    async () => {
      await open('populated');
      fireEvent.click(button('Add item') as HTMLElement);
      fireEvent.click(button('Save item') as HTMLElement);
      expect(document.activeElement?.id).toBe('ro-title');
      expect(screen.getByText('Enter a title.')).toBeTruthy();
      expect(screen.getByText('Choose the date and time it starts.')).toBeTruthy();
      expect(screen.getAllByRole('tab')[1]?.textContent).toBe('Fri 6 Nov · 10 items');
    },
  );

  it('adds an item after midnight to the day before', SLOW, async () => {
    await open('populated');
    fireEvent.click(button('Add item') as HTMLElement);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Carriages' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-07' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '01:30' } });
    fireEvent.click(button('Save item') as HTMLElement);
    expect(said()?.textContent).toBe('Carriages added.');
    expect(screen.getAllByRole('tab')[1]?.textContent).toBe('Fri 6 Nov · 11 items');
    expect(document.activeElement?.textContent).toBe('Carriages');
  });

  it(
    'refuses a start outside the event with the window’s sentence, focus on Date',
    SLOW,
    async () => {
      await open('startOutside');
      expect(document.activeElement?.id).toBe('ro-date');
      expect(
        screen.getByText('Choose a time between Thu 5 Nov, 06:00 and Sat 7 Nov, 15:00.').className,
      ).toBe('desk-error');
    },
  );

  it('says what a changed place does, and a new place', SLOW, async () => {
    await open('placeMoved');
    expect(screen.getByText('[It moves to Garden’s table and keeps its start.]')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: /^Place/ }), {
      target: { value: 'Terrace' },
    });
    expect(screen.getByText('A new place. Terrace gets its own table on this day.')).toBeTruthy();
  });

  it('holds 200 items: the notice, focus on it, nothing saved', SLOW, async () => {
    await open('atLimit');
    fireEvent.click(button('Save item') as HTMLElement);
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toContain('This schedule has 200 items');
    expect(document.activeElement).toBe(notice);
    expect(screen.getAllByRole('tab')[1]?.textContent).toBe('Fri 6 Nov · 198 items');
  });

  it(
    'checks the form before Keep mine saves it, focus on the first wrong field',
    SLOW,
    async () => {
      await open('conflict');
      fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } });
      fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Keep mine' }));
      expect(document.activeElement?.id).toBe('ro-title');
      expect(screen.getByText('Enter a title.')).toBeTruthy();
      expect(said()?.textContent).toBe('');
      expect(screen.getByRole('alert')).toBeTruthy();
    },
  );

  it('files a place typed in another case under the day’s table', SLOW, async () => {
    await open('populated');
    fireEvent.click(button('Add item') as HTMLElement);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Lawn games' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '16:00' } });
    fireEvent.change(screen.getByRole('textbox', { name: /^Place/ }), {
      target: { value: 'garden' },
    });
    expect(screen.queryByText(/^A new place\./)).toBeNull();
    fireEvent.click(button('Save item') as HTMLElement);
    expect(screen.getAllByRole('table')).toHaveLength(3);
  });

  it('offers Theirs and Yours on a 412, and Use theirs refills the form', SLOW, async () => {
    await open('conflict');
    const notice = screen.getByRole('alert');
    const rows = within(notice)
      .getAllByRole('rowheader')
      .map((one) => one.textContent);
    expect(rows).toEqual(['Title', 'Starts', 'Owner', 'Role']);
    fireEvent.click(within(notice).getByRole('button', { name: 'Use theirs' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByLabelText(/^Owner/) as HTMLInputElement).value).toBe('Tunde Bakare');
  });

  it('asks before deleting, then gives Undo, which puts it back', SLOW, async () => {
    await open('editing');
    fireEvent.click(button('Delete item…') as HTMLElement);
    expect(screen.getByText('Delete Speeches?')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Keep it');
    fireEvent.click(button('Delete item') as HTMLElement);
    expect(screen.queryByRole('button', { name: 'Speeches' })).toBeNull();
    expect(screen.getByText('Speeches deleted.')).toBeTruthy();
    fireEvent.click(button('Undo') as HTMLElement);
    expect(screen.getByRole('button', { name: 'Speeches' })).toBeTruthy();
    expect(said()?.textContent).toBe('Speeches is back.');
  });

  it('keeps what was entered when a save fails, and Save item tries again', SLOW, async () => {
    await open('saveFailed');
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toBe('Not saved. What you entered is still here. Try again.');
    expect(document.activeElement).toBe(notice);
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Speeches and toasts');
    fireEvent.click(button('Save item') as HTMLElement);
    expect(said()?.textContent).toBe('Speeches and toasts saved.');
  });

  it('leaves the item in place when a delete fails', SLOW, async () => {
    await open('deleteFailed');
    expect(document.activeElement?.textContent).toBe(
      'Not deleted. Nothing was changed. Try again.',
    );
    expect(screen.getByRole('button', { name: 'Speeches' })).toBeTruthy();
    fireEvent.click(button('Delete item…') as HTMLElement);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when Undo fails, with no toast left to press', SLOW, async () => {
    await open('undoFailed');
    const line = screen.getByRole('alert');
    expect(line.textContent).toBe('Speeches was not brought back. Add it again with Add item.');
    expect(document.activeElement).toBe(line);
    expect(button('Undo')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Speeches' })).toBeNull();
    fireEvent.click(button('Add item') as HTMLElement);
    expect(button('Undo')).toBeNull();
    expect(screen.queryByText('Speeches deleted.')).toBeNull();
    expect(
      screen.getByText('Speeches was not brought back. Add it again with Add item.'),
    ).toBeTruthy();
  });

  it('offers Add it again when someone else deleted the item', SLOW, async () => {
    await open('gone');
    expect(screen.getByRole('heading', { name: 'Edit item' })).toBeTruthy();
    expect(document.activeElement?.textContent).toContain('Someone else deleted this item');
    expect(button('Delete item…')).toBeNull();
    fireEvent.click(button('Cancel') as HTMLElement);
    expect(document.activeElement?.id).toBe('ro-add');
  });

  it('adds the item again when someone else deleted it', SLOW, async () => {
    await open('gone');
    fireEvent.click(button('Add it again') as HTMLElement);
    expect(said()?.textContent).toBe('Speeches and toasts added.');
    expect(screen.getByRole('button', { name: 'Speeches and toasts' })).toBeTruthy();
  });

  it('is read only without run_of_show.manage', SLOW, async () => {
    await open('readOnly');
    expect(button('Add item')).toBeNull();
    expect(button('Speeches')).toBeNull();
    expect(
      screen.getByText('You can see this schedule. Ask whoever runs the event to change it.'),
    ).toBeTruthy();
  });

  it('opens the run view from its header, as a reader when it is read only', SLOW, async () => {
    await open('readOnly');
    expect(screen.getByRole('link', { name: 'Run view' }).getAttribute('href')).toBe(
      '/demo/events/evt-wed-4/run?as=reader',
    );
  });

  it('leaves the run view out of an empty schedule', SLOW, async () => {
    await open('empty');
    expect(screen.queryByRole('link', { name: 'Run view' })).toBeNull();
  });

  it('picks a place by its name and count', SLOW, async () => {
    await open('placePicker');
    expect(button('Place: Main')?.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Ballroom/ }));
    expect(button('Place: Ballroom')).toBeTruthy();
  });

  it('writes times as the reader’s locale does, and names the zone when away', SLOW, async () => {
    await open('populated', '&locale=en-US&zone=away');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Schedule · Fri, Nov 6');
    expect(screen.getByText(/^10 items · 13:30 to 01:00 · 3 places · ./)).toBeTruthy();
  });

  it(
    'draws seven day tabs whose counts read in the reader’s language (sc-64803)',
    SLOW,
    async () => {
      await open('sevenDays', '&locale=fr-FR');
      const tabs = within(screen.getByRole('tablist', { name: 'Days' })).getAllByRole('tab');
      expect(tabs).toHaveLength(7);
      expect(tabs[2]?.textContent).toMatch(/· 1 élément$/);
      expect(tabs[3]?.textContent).toMatch(/· 12 éléments$/);
      fireEvent.keyDown(tabs[0] as HTMLElement, { key: 'ArrowLeft' });
      expect(tabs[6]?.getAttribute('aria-selected')).toBe('true');
    },
  );
});

describe('Course on the item form (sc-3898)', () => {
  it('lists the menu’s courses in order, each with its served time and holder', SLOW, async () => {
    await open('coursePicker');
    const list = document.getElementById('ro-course-list') as HTMLElement;
    const rows = within(list)
      .getAllByRole('button')
      .filter((one) => one.classList.contains('ro-course-row'))
      .map((one) => one.textContent);
    expect(rows).toEqual([
      'No course',
      'Starter served 17:30 · linked to Dinner',
      'Main served 19:50 · linked to Mains go out',
      'Dessert served 21:30',
      'Late-night bites',
    ]);
    expect(document.activeElement?.id).toBe('ro-course-first');
  });

  it('asks before moving a link, and Keep it leaves it where it was', SLOW, async () => {
    await open('coursePicker');
    fireEvent.click(screen.getByRole('button', { name: /^Main served/ }));
    expect(screen.getByText('Main is linked to Mains go out.')).toBeTruthy();
    expect(document.activeElement?.id).toBe('ro-move-cancel');
    fireEvent.click(screen.getByRole('button', { name: 'Keep it on Mains go out' }));
    expect(screen.queryByText('Main is linked to Mains go out.')).toBeNull();
    expect(document.getElementById('ro-course')?.textContent).toBe('No course');
  });

  it('moves the link on Save: the row shows Main, Mains go out loses it', SLOW, async () => {
    await open('courseMove');
    fireEvent.click(screen.getByRole('button', { name: 'Move the link' }));
    expect(screen.getByText('Mains go out loses this course when you save.')).toBeTruthy();
    fireEvent.click(button('Save item') as HTMLElement);
    const late = document.getElementById('ro-open-late')?.closest('tr') as HTMLElement;
    const mains = document.getElementById('ro-open-mains')?.closest('tr') as HTMLElement;
    expect(within(late).getByText('Course · Main')).toBeTruthy();
    expect(within(mains).queryByText(/^Course · /)).toBeNull();
  });

  it('points to the Menu page when the menu has no courses', SLOW, async () => {
    await open('courseNone');
    expect(screen.getByText('No courses on the menu yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the menu' }).getAttribute('href')).toBe(
      '/demo/events/evt-wed-4/menu',
    );
  });

  it(
    'offers no Course field without menu.read, and the rest of the form as before',
    SLOW,
    async () => {
      await open('courseRefused');
      expect(document.getElementById('ro-course')).toBeNull();
      expect(screen.getByRole('textbox', { name: /Title/ })).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Fixed time' })).toBeTruthy();
    },
  );

  it('says an item lost its course when the course left the menu', SLOW, async () => {
    await open('courseUnlinked');
    expect(screen.getByText('Mains go out is no longer linked to a course.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull();
  });

  it('ends the unlinked notice on a save from that item’s form', SLOW, async () => {
    await open('courseUnlinked');
    fireEvent.click(document.getElementById('ro-open-mains') as HTMLElement);
    fireEvent.click(button('Save item') as HTMLElement);
    expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull();
  });

  it('ends the unlinked notice when that item is deleted', SLOW, async () => {
    await open('courseUnlinked');
    fireEvent.click(document.getElementById('ro-open-mains') as HTMLElement);
    fireEvent.click(button('Delete item…') as HTMLElement);
    fireEvent.click(button('Delete item') as HTMLElement);
    expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull();
  });

  it(
    'keeps the notice and says so under it when Dismiss fails, focus on Dismiss (sc-128276)',
    SLOW,
    async () => {
      await open('dismissOffline');
      const notice = document.getElementById('ro-unlinked-mains-go-out') as HTMLElement;
      const line = within(notice).getByRole('alert');
      expect(line.textContent).toBe('Not dismissed. Check your connection and try again.');
      expect(notice.getAttribute('aria-atomic')).toBe('false');
      expect(document.activeElement).toBe(within(notice).getByRole('button', { name: 'Dismiss' }));
    },
  );

  it(
    'says to try again in a moment when the server refuses the Dismiss (sc-128276)',
    SLOW,
    async () => {
      await open('dismissRefused');
      expect(screen.getByRole('alert').textContent).toBe('Not dismissed. Try again in a moment.');
    },
  );

  it(
    'fails once, then ends the notice and its line on the next press (sc-128276)',
    SLOW,
    async () => {
      await open('dismissFails');
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.getByText('Not dismissed. Check your connection and try again.')).toBeTruthy();
      expect(screen.getByText('Mains go out is no longer linked to a course.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull();
      expect(screen.queryByText('Not dismissed. Check your connection and try again.')).toBeNull();
      expect(document.activeElement?.tagName).toBe('H2');
    },
  );

  it(
    'puts focus on the place picker, not a hidden table name, when the last notice goes at 320 px (sc-128276)',
    SLOW,
    async () => {
      const laidOut = vi
        .spyOn(HTMLElement.prototype, 'getClientRects')
        .mockImplementation(function (this: HTMLElement) {
          return (this.id === 'ro-picker' ? [new DOMRect()] : []) as unknown as DOMRectList;
        });
      try {
        await open('dismissFails');
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        expect(document.activeElement).toBe(document.getElementById('ro-picker'));
      } finally {
        laidOut.mockRestore();
      }
    },
  );

  it('shows the line only under the notice whose Dismiss failed (sc-128276)', SLOW, async () => {
    await open('dismissTwo');
    const dinner = document.getElementById('ro-unlinked-dinner') as HTMLElement;
    const mains = document.getElementById('ro-unlinked-mains-go-out') as HTMLElement;
    expect(within(dinner).queryByRole('alert')).toBeTruthy();
    expect(within(mains).queryByRole('alert')).toBeNull();
    fireEvent.click(within(dinner).getByRole('button', { name: 'Dismiss' }));
    expect(document.getElementById('ro-unlinked-dinner')).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('ro-unlinked-mains-go-out'));
  });

  it('keeps each failed notice its own line (sc-134826)', SLOW, async () => {
    await open('dismissTwoFails');
    const dinner = document.getElementById('ro-unlinked-dinner') as HTMLElement;
    const mains = document.getElementById('ro-unlinked-mains-go-out') as HTMLElement;
    const mainsDismiss = within(mains).getByRole('button', { name: 'Dismiss' });
    const dinnerDismiss = within(dinner).getByRole('button', { name: 'Dismiss' });
    fireEvent.click(mainsDismiss);
    const mainsLine = within(mains).getByRole('alert');
    expect(mainsLine.textContent).toBe('Not dismissed. Try again in a moment.');
    dinnerDismiss.focus();
    fireEvent.click(dinnerDismiss);
    expect(within(dinner).getByRole('alert').textContent).toBe(
      'Not dismissed. Check your connection and try again.',
    );
    expect(within(mains).getByRole('alert')).toBe(mainsLine);
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(document.activeElement).toBe(dinnerDismiss);
  });

  it('reads a repeat failure with the same reason as a new line (sc-134826)', SLOW, async () => {
    await open('dismissRefusedAgain');
    const mains = document.getElementById('ro-unlinked-mains-go-out') as HTMLElement;
    const firstLine = within(mains).getByRole('alert');
    fireEvent.click(within(mains).getByRole('button', { name: 'Dismiss' }));
    const repeatLine = within(mains).getByRole('alert');
    expect(repeatLine.textContent).toBe(firstLine.textContent);
    expect(repeatLine).not.toBe(firstLine);
    fireEvent.click(within(mains).getByRole('button', { name: 'Dismiss' }));
    expect(document.getElementById('ro-unlinked-mains-go-out')).toBeNull();
  });

  it(
    'gives a notice pressed again one line, with the latest reason, and leaves the other (sc-134826)',
    SLOW,
    async () => {
      await open('dismissTwoFailed');
      const dinner = document.getElementById('ro-unlinked-dinner') as HTMLElement;
      const mains = document.getElementById('ro-unlinked-mains-go-out') as HTMLElement;
      expect(document.activeElement).toBe(within(dinner).getByRole('button', { name: 'Dismiss' }));
      expect(within(mains).getByRole('alert').textContent).toBe(
        'Not dismissed. Try again in a moment.',
      );
      const dinnerLine = within(dinner).getByRole('alert');
      fireEvent.click(within(mains).getByRole('button', { name: 'Dismiss' }));
      expect(within(mains).getAllByRole('alert')).toHaveLength(1);
      expect(within(mains).getByRole('alert').textContent).toBe(
        'Not dismissed. Check your connection and try again.',
      );
      expect(within(dinner).getByRole('alert')).toBe(dinnerLine);
      fireEvent.click(within(mains).getByRole('button', { name: 'Dismiss' }));
      expect(document.getElementById('ro-unlinked-mains-go-out')).toBeNull();
      expect(within(dinner).getByRole('alert')).toBe(dinnerLine);
    },
  );

  it('takes only its own line when a failed notice ends on a save (sc-134826)', SLOW, async () => {
    await open('dismissTwoFailed');
    fireEvent.click(document.getElementById('ro-open-mains') as HTMLElement);
    expect(screen.queryByText('Not saved. What you entered is still here. Try again.')).toBeNull();
    fireEvent.click(button('Save item') as HTMLElement);
    expect(document.getElementById('ro-unlinked-mains-go-out')).toBeNull();
    const dinner = document.getElementById('ro-unlinked-dinner') as HTMLElement;
    expect(within(dinner).getByRole('alert').textContent).toBe(
      'Not dismissed. Check your connection and try again.',
    );
  });

  it('says nothing in an open item form when the Dismiss fails (sc-128276)', SLOW, async () => {
    await open('dismissFormOpen');
    expect(screen.queryByText('Not saved. What you entered is still here. Try again.')).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it("holds a long course pill inside the Item column, as the desk's schedule does (sc-3898)", () => {
    expect(cssRule('.ro-course', stylesheet(import.meta.dirname, 'schedule.css'))).toContain(
      'max-width: min(18rem, var(--roWordCap, 100%));',
    );
  });
});

describe('Move on a row (sc-3894)', () => {
  const dialog = () => screen.getByRole('dialog', { name: 'Move Dinner' });
  const rows = (place: string) =>
    within(screen.getByRole('table', { name: place }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent ?? '');

  it('offers the places on the item’s own track, and lists every changed time', SLOW, async () => {
    await open('populated');
    fireEvent.click(screen.getByRole('button', { name: 'Move Dinner' }));
    const places = within(dialog())
      .getAllByRole('listitem')
      .map((one) => one.textContent);
    expect(places).toEqual([
      'To the start',
      'After Speeches',
      'After First dance',
      'After Dancing',
      'To the end',
    ]);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'After Speeches' }));
    expect(within(dialog()).getByText('Moves 2 items:')).toBeTruthy();
    expect(within(dialog()).getByText('Speeches, 19:15 to 17:45')).toBeTruthy();
    expect(within(dialog()).getByText('Dinner, 17:30 to 18:15')).toBeTruthy();
    expect(rows('Ballroom')[1]).toContain('17:30');
  });

  it('applies the move in one change, then Undo puts every time back', SLOW, async () => {
    await open('moveChanges');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('2 items moved.')).toBeTruthy();
    expect(rows('Ballroom')[1]).toContain('Speeches');
    expect(rows('Ballroom')[2]).toContain('18:15');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(said()?.textContent).toBe('Move undone. Every time is back as it was.');
    expect(rows('Ballroom')[1]).toContain('Dinner');
  });

  it('refuses Undo once a moved item is edited, and the move stands', SLOW, async () => {
    await open('moveChanges');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Speeches' }));
    fireEvent.change(screen.getByLabelText(/^Owner/), { target: { value: 'Tunde Bakare' } });
    fireEvent.click(button('Save item') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Not undone. Speeches changed after the move, so the move stands.',
    );
    expect(rows('Ballroom')[1]).toContain('Speeches');
  });

  it('closes on Cancel · Esc and on Escape, changing nothing', SLOW, async () => {
    await open('moveChanges');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(rows('Ballroom')[1]).toContain('Dinner');
    expect(document.activeElement?.id).toBe('ro-grip-dinner');
  });

  it('shows the list again as the schedule now stands after a 412', SLOW, async () => {
    await open('moveStaleNext');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    expect(within(dialog()).getByRole('alert').textContent).toContain('Nothing was moved.');
    expect(within(dialog()).getByText('Dinner, 17:30 to 18:30')).toBeTruthy();
    expect(within(dialog()).getByRole('button', { name: 'Move' })).toBeTruthy();
  });

  it('keeps a fixed-time item where it is and flags the collision', SLOW, async () => {
    await open('moveCollision');
    const move = screen.getByRole('dialog', { name: 'Move Speeches' });
    expect(within(move).queryByText(/^First dance,/)).toBeNull();
    expect(within(move).getByText('Dancing would run into First dance at 20:00')).toBeTruthy();
  });

  it('judges the move at the clock read as the place was chosen (#198385)', SLOW, async () => {
    await open('moveClock');
    expect(screen.getByText(/the sample clock reads 19:40/)).toBeTruthy();
    const at1940 = screen.getByRole('dialog', { name: 'Move Cake' });
    expect(within(at1940).getByText('Moves 2 items:')).toBeTruthy();
    expect(at1940.querySelector('.mv-collision')).toBeNull();
    cleanup();

    await open('moveClockHeld');
    expect(screen.getByText(/the sample clock reads 19:50/)).toBeTruthy();
    expect(
      screen.getByRole('dialog', { name: 'Move Cake' }).querySelector('.mv-collision'),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel · Esc' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Cake' }));
    fireEvent.click(screen.getByRole('button', { name: 'After Dinner' }));
    const again = screen.getByRole('dialog', { name: 'Move Cake' });
    expect(within(again).getByText('Speeches would run into First dance at 20:00')).toBeTruthy();
    expect(within(again).getByRole('button', { name: 'Move' })).toBeTruthy();
  });

  it(
    'refuses a start outside the event’s times, naming it, with Cancel · Esc only',
    SLOW,
    async () => {
      await open('moveOutside');
      const move = screen.getByRole('dialog', { name: 'Move Long lunch' });
      expect(within(move).getByRole('alert').textContent).toContain(
        'Not moved. 1 item would start outside the event’s times:',
      );
      expect(within(move).getByText('Farewell toast, 14:00 to 16:00')).toBeTruthy();
      expect(
        within(move)
          .getAllByRole('button')
          .map((one) => one.textContent),
      ).toEqual(['Cancel · Esc']);
    },
  );

  it('restores nothing when an item changed after the move, and says so', SLOW, async () => {
    await open('moveUndoRefused');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Not undone. Speeches changed after the move, so the move stands.',
    );
    expect(rows('Ballroom')[1]).toContain('Speeches');
  });

  it(
    'goes back to the places under the amber line when a 409 takes the place away',
    SLOW,
    async () => {
      await open('moveGoneNext');
      const move = screen.getByRole('dialog', { name: 'Move Late food' });
      fireEvent.click(within(move).getByRole('button', { name: 'Move' }));
      expect(within(move).getByRole('alert').textContent).toBe(
        'Someone changed the schedule after this list was shown. Nothing was moved. These are the places now.',
      );
      expect(within(move).queryByRole('button', { name: 'After Speeches' })).toBeNull();
      expect(within(move).getByRole('button', { name: 'After First dance' })).toBeTruthy();
    },
  );

  it('says no place is left, with Cancel · Esc only', SLOW, async () => {
    await open('moveNoneLeft');
    expect(within(dialog()).getByText('No place is left for it now.')).toBeTruthy();
    expect(
      within(dialog())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel · Esc']);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel · Esc' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.id).toBe('ro-open-dinner');
  });

  it(
    'keeps Move open with the amber line when its item was deleted, and leaves to the next item',
    SLOW,
    async () => {
      await open('moveDeletedNext');
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
      const move = screen.getByRole('dialog', { name: 'Move Dinner' });
      const line = within(move).getByRole('alert');
      expect(line.textContent).toBe('Dinner was deleted after Move was opened. Nothing was moved.');
      expect(document.activeElement).toBe(line);
      expect(
        within(move)
          .getAllByRole('button')
          .map((one) => one.textContent),
      ).toEqual(['Cancel · Esc']);
      expect(button('Dinner')).toBeNull();
      fireEvent.click(within(move).getByRole('button', { name: 'Cancel · Esc' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement?.id).toBe('ro-open-speeches');
    },
  );

  it('opens on the deleted item’s line, and Esc leaves to the next item', SLOW, async () => {
    await open('moveDeleted');
    expect(within(dialog()).getByRole('alert').textContent).toBe(
      'Dinner was deleted after Move was opened. Nothing was moved.',
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.id).toBe('ro-open-speeches');
  });

  it(
    'keeps the list when Move never reaches the API, and moves on the next press',
    SLOW,
    async () => {
      await open('moveOfflineNext');
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
      expect(within(dialog()).getByRole('alert').textContent).toBe(
        'Not moved. Check your connection and try again.',
      );
      expect(within(dialog()).getByText('Moves 2 items:')).toBeTruthy();
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
      expect(screen.getByText('2 items moved.')).toBeTruthy();
    },
  );

  it(
    'moves an item with no length among items that start with it, changing no time',
    SLOW,
    async () => {
      await open('moveNoTimes');
      const move = screen.getByRole('dialog', { name: 'Move Lights down' });
      expect(within(move).getByText('No times change.')).toBeTruthy();
      expect(within(move).queryByText(/^Moves/)).toBeNull();
      fireEvent.click(within(move).getByRole('button', { name: 'Move' }));
      expect(screen.getByText('1 item moved.')).toBeTruthy();
      const order = rows('Ballroom').map((row) =>
        row.includes('Lights down') ? 'L' : row.includes('Sparklers out') ? 'S' : '',
      );
      expect(order.join('')).toBe('SL');
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(
        rows('Ballroom')
          .map((row) =>
            row.includes('Lights down') ? 'L' : row.includes('Sparklers out') ? 'S' : '',
          )
          .join(''),
      ).toBe('LS');
    },
  );

  it('names a deleted item from the move’s own list when Undo is refused', SLOW, async () => {
    await open('moveUndoDeleted');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Not undone. Speeches was deleted after the move, so the move stands.',
    );
  });

  it('keeps Undo when it never reaches the API, and undoes on the next press', SLOW, async () => {
    await open('moveUndoOffline');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Not undone. Check your connection and try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('lands a row dropped on the track’s last row To the end', SLOW, async () => {
    await open('populated');
    const transfer = { setData: () => undefined, effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(screen.getByRole('button', { name: 'Move Dinner' }), {
      dataTransfer: transfer,
    });
    const last = screen.getByText('Late food').closest('tr') as HTMLElement;
    fireEvent.dragOver(last, { dataTransfer: transfer });
    expect(within(last).getByText('To the end')).toBeTruthy();
    fireEvent.drop(last, { dataTransfer: transfer });
    expect(within(dialog()).getByText('To the end')).toBeTruthy();
    expect(within(dialog()).queryByText('After Late food')).toBeNull();
  });

  it('gives started items no Move, and places begin after the last of them', SLOW, async () => {
    await open('moveUnderWay');
    expect(button('Move Dinner')).toBeNull();
    expect(rows('Ballroom')[1]).toContain('Done');
    fireEvent.click(screen.getByRole('button', { name: 'Move Late food' }));
    const places = within(screen.getByRole('dialog', { name: 'Move Late food' }))
      .getAllByRole('listitem')
      .map((one) => one.textContent);
    expect(places).toEqual(['After Speeches', 'After First dance']);
  });

  it(
    'shows Skipped and Now where Move would be, and leaves a row with no place empty',
    SLOW,
    async () => {
      await open('moveLate');
      expect(rows('Ballroom')[3]).toContain('Skipped');
      expect(rows('Ballroom')[4]).toContain('Now');
      expect(button('Move Late food')).toBeNull();
      expect(rows('Ballroom')[5]).not.toMatch(/Done|Now|Skipped/);
    },
  );

  it('has no Move without run_of_show.manage', SLOW, async () => {
    await open('readOnly');
    expect(screen.queryAllByRole('button', { name: /^Move / })).toHaveLength(0);
  });
});

describe('Undo after a move that kept times, and the order held (sc-3894)', () => {
  const rows = (place: string) =>
    within(screen.getByRole('table', { name: place }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent ?? '');
  const titles = (place: string, names: readonly string[]) =>
    rows(place).flatMap((row) => names.filter((name) => row.includes(name)));

  it('refuses Undo once the moved item is edited, when no time changed', SLOW, async () => {
    await open('moveNoTimes');
    const move = screen.getByRole('dialog', { name: 'Move Lights down' });
    fireEvent.click(within(move).getByRole('button', { name: 'Move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lights down' }));
    fireEvent.change(screen.getByLabelText(/^Owner/), { target: { value: 'Tunde Bakare' } });
    fireEvent.click(button('Save item') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Not undone. Lights down changed after the move, so the move stands.',
    );
    expect(titles('Ballroom', ['Lights down', 'Sparklers out'])).toEqual([
      'Sparklers out',
      'Lights down',
    ]);
  });

  it('takes Undo away once the move is undone', SLOW, async () => {
    await open('moveNoTimes');
    const move = screen.getByRole('dialog', { name: 'Move Lights down' });
    fireEvent.click(within(move).getByRole('button', { name: 'Move' }));
    fireEvent.click(button('Undo') as HTMLElement);
    expect(screen.getAllByText(/^Move undone\./).length).toBeGreaterThan(0);
    expect(button('Undo')).toBeNull();
    expect(document.activeElement?.id).toBe('ro-grip-lights');
  });

  it('takes Undo away once it is refused, so the move stands', SLOW, async () => {
    await open('moveUndoDeleted');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain('so the move stands.');
    expect(button('Undo')).toBeNull();
  });

  it('names a moved item deleted by hand as deleted', SLOW, async () => {
    await open('moveChanges');
    const move = screen.getByRole('dialog', { name: 'Move Dinner' });
    fireEvent.click(within(move).getByRole('button', { name: 'Move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Speeches' }));
    fireEvent.click(button('Delete item…') as HTMLElement);
    fireEvent.click(button('Delete item') as HTMLElement);
    fireEvent.click(button('Undo') as HTMLElement);
    fireEvent.click(button('Undo') as HTMLElement);
    expect(screen.getByRole('alert').textContent).toBe(
      'Not undone. Speeches was deleted after the move, so the move stands.',
    );
  });

  it(
    'keeps an item’s place in the order when neither its start nor Place changed',
    SLOW,
    async () => {
      await open('populated');
      fireEvent.click(screen.getByRole('button', { name: 'Drinks reception' }));
      fireEvent.change(screen.getByLabelText(/^Owner/), { target: { value: 'Tunde Bakare' } });
      fireEvent.click(button('Save item') as HTMLElement);
      expect(titles('Garden', ['Drinks reception', 'Photos'])).toEqual([
        'Drinks reception',
        'Photos',
      ]);
    },
  );

  it('puts a deleted item back where it was in the order', SLOW, async () => {
    await open('populated');
    fireEvent.click(screen.getByRole('button', { name: 'Drinks reception' }));
    fireEvent.click(button('Delete item…') as HTMLElement);
    fireEvent.click(button('Delete item') as HTMLElement);
    fireEvent.click(button('Undo') as HTMLElement);
    expect(titles('Garden', ['Drinks reception', 'Photos'])).toEqual([
      'Drinks reception',
      'Photos',
    ]);
  });
});

const SHEET = stylesheet(import.meta.dirname, 'schedule.css');

describe('The item table at 320 px (sc-216033)', () => {
  const words = {
    'es-ES': ['Inicio', 'Elemento', 'Hora fija', 'Visible para los invitados', 'Terminado'],
    'fr-FR': ['Début', 'Élément', 'Heure fixe', 'Visible par les invités', 'Terminé'],
    'pt-BR': ['Início', 'Item', 'Hora fixa', 'Visível para os convidados', 'Concluído'],
  };

  it.each(Object.entries(words))(
    'reads its headings, pills and marks in %s',
    SLOW,
    async (locale, all) => {
      await open('narrowNight', `&locale=${locale}`);
      const table = screen.getByRole('table');
      for (const word of all) expect(within(table).getAllByText(word)).not.toHaveLength(0);
    },
  );

  it('gives a Move button to every row, and none to a reader', SLOW, async () => {
    await open('narrow');
    expect(document.querySelectorAll('.ro-grip')).toHaveLength(5);
    cleanup();
    await open('narrowReadOnly');
    expect(document.querySelectorAll('.ro-grip')).toHaveLength(0);
  });

  it('marks only the start after midnight as the next day’s', SLOW, async () => {
    await open('narrow');
    const marked = [...document.querySelectorAll('.is-next-day')];
    expect(marked.map((one) => one.textContent)).toEqual(['Sat 00:30']);
  });

  const folded = mediaBlock(
    '(width <= 720px)',
    SHEET.slice(SHEET.lastIndexOf('@media (width <= 720px)')),
  );
  const small = mediaBlock('(width <= 24rem)', SHEET);

  it('wraps a pill between words, and takes the columns beside Item from a word’s cap', () => {
    expect(cssRule('.ro-pill', folded)).toContain('white-space: normal');
    const cap = cssRule('.ro-fit', folded);
    expect(cap).toMatch(/--roWordCap: [^;]*var\(--roStarts\)[^;]*var\(--roHandle\)/u);
    expect(cssRule('.ro-fit:has(.ro-handle)', folded)).toContain('--roHandle: calc(');
    expect(cssRule('.ro-fit:has(.is-next-day)', folded)).toContain('--roStarts: 92px');
  });

  it('stands a weekday above its time, and the night’s words under their mark, under 24rem', () => {
    expect(cssRule('.ro-table td.ro-starts', small)).toContain('white-space: normal');
    expect(cssRule('.ro-fit:has(.is-next-day)', small)).toContain('--roStarts: 72px');
    expect(cssRule('.ro-mark', small)).toContain('flex-direction: column');
    expect(cssRule('.ro-fit:has(.ro-mark) .ro-table .ro-starts', small)).toContain('width: 56px');
    expect(cssRule('.ro-fit:has(.ro-mark)', small)).toContain('--roStarts: 56px');
  });
});

const PHONE = mediaBlock(
  '(width <= 40rem)',
  SHEET.slice(SHEET.lastIndexOf('@media (width <= 40rem)')),
);

describe('Long rows inside the card from 641 to 720 px (sc-220062)', () => {
  it.each([
    ['es-ES', 'Mover'],
    ['fr-FR', 'Déplacer'],
    ['pt-BR', 'Mover'],
  ])('writes Move in %s, and leaves it out for a reader', SLOW, async (locale, move) => {
    await open('card', `&locale=${locale}`);
    expect([...document.querySelectorAll('.ro-grip-word')].map((one) => one.textContent)).toEqual([
      move,
      move,
      move,
      move,
    ]);
    cleanup();
    await open('cardReadOnly', `&locale=${locale}`);
    expect(document.querySelectorAll('.ro-table tbody tr')).toHaveLength(4);
    expect(document.querySelectorAll('.ro-grip')).toHaveLength(0);
  });

  it.each([
    ['en-GB', 'Course · Dessert'],
    ['es-ES', 'Pase · Dessert'],
    ['fr-FR', 'Service · Dessert'],
    ['pt-BR', 'Serviço · Dessert'],
  ])('writes the course tag in %s as the product does', SLOW, async (locale, tag) => {
    await open('card', `&locale=${locale}`);
    expect(screen.getByText(tag)).toBeDefined();
  });

  it('takes Move’s word from a pill’s cap, and only its button at 40rem', () => {
    const folded = mediaBlock(
      '(width <= 720px)',
      SHEET.slice(SHEET.lastIndexOf('@media (width <= 720px)')),
    );
    expect(cssRule('.ro-fit:has(.ro-handle)', folded)).toContain('var(--roGrip)');
    expect(cssRule('.ro-fit', folded)).toContain('--roGrip: 94px');
    expect(cssRule('.ro-fit', PHONE)).toContain('--roGrip: var(--sizeHit)');
  });

  it('tightens Move up to 41rem only, in a card with a course and Move, and leaves the lit row’s bar clear', () => {
    const tight = mediaBlock('(40rem < width <= 41rem)', SHEET);
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip)', tight)).toContain('--roGrip: 83px');
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip) .ro-handle', tight)).toContain(
      'padding-left: 3px',
    );
    expect(cssRule('.ro-table tr.is-lit td:first-child', SHEET)).toContain('inset 3px 0 0');
  });

  it('keeps Move’s focus ring within the 3px beside it, up to 41rem (sc-223248)', () => {
    const tight = mediaBlock('(40rem < width <= 41rem)', SHEET);
    const ring = cssRule('.ro-fit:has(.ro-course):has(.ro-grip) .ro-grip', tight);
    expect(ring).toMatch(/--deskRing:\s*0 0 0 2px var\(--colorAccent\),\s*0 0 0 3px /u);
  });

  it('leaves a card with a course and no Move as it was, up to 41rem', () => {
    const tight = mediaBlock('(40rem < width <= 41rem)', SHEET);
    const cards = tight.match(/\.ro-fit[^\s{]*/gu) ?? [];
    expect(cards).toHaveLength(3);
    for (const card of cards) expect(card).toContain(':has(.ro-grip)');
  });
});

describe('Long rows inside the card from 721 to 1022 px (sc-221811)', () => {
  it.each([
    ['es-ES', 'Duración', 'Responsable', 'Mover Doors open'],
    ['fr-FR', 'Durée', 'Responsable', 'Déplacer Doors open'],
    ['pt-BR', 'Duração', 'Responsável', 'Mover Doors open'],
  ])('heads the columns and names Move in %s', SLOW, async (locale, lasts, owner, move) => {
    await open('card', `&locale=${locale}`);
    expect(screen.getByRole('columnheader', { name: lasts })).toBeDefined();
    expect(screen.getByRole('columnheader', { name: owner })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: move }));
    expect(screen.getByRole('dialog')).toBeDefined();
  });

  const RANGE = '@media (720px < width <= 1022px)';
  const wide = mediaBlock('(720px < width <= 1022px)', SHEET.slice(SHEET.lastIndexOf(RANGE)));

  it('shares what the other columns leave between a course and an owner, never more', () => {
    const share = (rule: string) => Number(/var\(--roShared\) \* ([\d.]+)/u.exec(rule)?.[1]);
    expect(
      share(cssRule('.ro-table', wide)) + share(cssRule('.ro-table .ro-owner', wide)),
    ).toBeCloseTo(1);
    expect(cssRule('.ro-table', wide)).toContain('var(--roHandle)');
  });

  it('folds a card under 35rem as at 720 px, by the card’s width', () => {
    const folded = wide.slice(wide.indexOf('@container (width < 35rem)'));
    expect(cssRule('.ro-table .ro-wide', folded)).toContain('display: none');
    expect(cssRule('.ro-under', folded)).toContain('display: block');
  });
});

describe('Five French rows inside the card from 1023 to 1100 px (sc-224581, sc-225354)', () => {
  const HELD = '.ro-fit:has(.is-next-day):has(.ro-grip) .ro-course';

  it(
    'shortens the course only with Move and a next-day start, and only in that range',
    SLOW,
    async () => {
      expect(cssRule(HELD, mediaBlock('(1022px < width <= 1100px)', SHEET))).toContain(
        'min(18rem, calc(100cqw - 25rem))',
      );
      await open('narrow', '&locale=fr-FR');
      expect(document.querySelectorAll(HELD)).toHaveLength(1);
      expect(screen.getByRole('columnheader', { name: 'Responsable' })).toBeDefined();
      cleanup();
      await open('narrowReadOnly', '&locale=fr-FR');
      expect(document.querySelectorAll('.ro-course')).toHaveLength(1);
      expect(document.querySelectorAll(HELD)).toHaveLength(0);
      cleanup();
      await open('card', '&locale=fr-FR');
      expect(document.querySelectorAll(HELD)).toHaveLength(0);
    },
  );
});

describe('The running night’s rows inside the card from 1023 to 1100 px (sc-224983)', () => {
  const HELD = '.ro-fit:has(.ro-mark) .ro-course';

  it('ends the course sooner in that range', () => {
    expect(cssRule(HELD, mediaBlock('(1022px < width <= 1100px)', SHEET))).toContain(
      'min(18rem, calc(100cqw - 25rem))',
    );
  });

  it.each([
    ['narrowNight', 1],
    ['narrow', 0],
    ['narrowReadOnly', 0],
  ])('reaches the course in %s: %i', SLOW, async (state, held) => {
    await open(state, '&locale=fr-FR');
    expect(document.querySelectorAll('.ro-course')).toHaveLength(1);
    expect(document.querySelectorAll(HELD)).toHaveLength(held);
  });
});

describe('The running day’s trail and switch at 320 px (sc-220063)', () => {
  it.each([
    ['en-GB', 'Events', 'Schedule', 'Run of show'],
    ['es-ES', 'Eventos', 'Programa', 'Escaleta'],
    ['fr-FR', 'Événements', 'Programme', 'Déroulé'],
    ['pt-BR', 'Eventos', 'Programa', 'Alinhamento'],
  ])(
    'shows both in %s, and the switch goes there and back',
    SLOW,
    async (locale, events, title, run) => {
      await open('narrowNight', `&locale=${locale}`);
      const shown = () => document.querySelector('.nt-switch [aria-current="page"]')?.textContent;
      const crumb = document.querySelector('.ev-crumb') as HTMLElement;
      expect(within(crumb).getByRole('link', { name: events })).toBeDefined();
      expect(crumb.querySelector('[aria-current="page"]')?.textContent).toBe(title);
      expect(shown()).toBe(title);
      fireEvent.click(screen.getByRole('link', { name: run }));
      await waitFor(() => expect(shown()).toBe(run));
      const views = document.querySelector('.nt-switch') as HTMLElement;
      fireEvent.click(within(views).getByRole('link', { name: title }));
      await waitFor(() => expect(shown()).toBe(title));
    },
  );

  it('stands the switch under the trail, up to 60rem beside the sidebar too (sc-223248)', () => {
    const beside = mediaBlock('(width <= 60rem)', SHEET);
    const row = '.ro .ev-crumb-row:has(.nt-switch)';
    expect(cssRule(row, beside)).toContain('flex-wrap: wrap');
    expect(cssRule(`${row} .ev-crumb`, beside)).toContain('flex: 1 0 100%');
    expect(cssRule('.ro .ev-crumb-row .nt-switch', beside)).toContain('margin-inline-start: 0');
  });

  it('scrolls a wide table inside its card, where the keyboard reaches it (sc-223248)', async () => {
    await open('narrowNight');
    const table = screen.getByRole('table', { name: 'Main' });
    const frame = screen.getByRole('group', { name: 'Main' });
    expect(frame.tabIndex).toBe(0);
    expect(table.parentElement).toBe(frame);
    expect(cssRule('.ro-fit', SHEET)).toContain('overflow-x: auto');
  });

  it.each([
    ['en-GB', 'Assistant'],
    ['es-ES', 'Asistente'],
    ['fr-FR', 'Assistant'],
    ['pt-BR', 'Assistente'],
  ])(
    'groups Assistant with the bell in %s, and opens its panel (sc-223248)',
    SLOW,
    async (locale, word) => {
      await open('narrowNight', `&locale=${locale}`);
      const button = screen.getByRole('button', { name: word });
      expect(button.parentElement?.className).toBe('ap-top');
      expect(button.parentElement?.querySelector('.desk-bell')).not.toBeNull();
      fireEvent.click(button);
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(document.querySelector('aside.ap')).not.toBeNull();
    },
  );
});
