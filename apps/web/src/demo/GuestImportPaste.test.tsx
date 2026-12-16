import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { WORKED } from './pasteList.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function opened(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/guests/import?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

const box = () => screen.getByRole('textbox', { name: 'Paste the list' });
const row = (number: number) => {
  const found = document.querySelector<HTMLElement>(`[data-row="${number}"]`);
  if (found == null) throw new Error(`No row ${number}`);
  return found;
};
const steps = () =>
  within(screen.getByRole('list', { name: 'Import steps' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('Or paste a list, on Import in the web’s demo (sc-171854)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('opens the labelled box under the drop area, focus in it, and Use a file instead closes it', async () => {
    await opened('file');
    expect(screen.getByRole('heading', { level: 1, name: 'Import guests' })).toBeDefined();
    expect(steps()[0]).toContain('File or list');
    fireEvent.click(screen.getByRole('button', { name: 'Or paste a list' }));

    expect(document.activeElement).toBe(box());
    expect(box().getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use a file instead' }));
    expect(screen.queryByRole('textbox', { name: 'Paste the list' })).toBeNull();
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeDefined();
  });

  it('says there is nothing to read under the box, tied to it, with focus kept in it', async () => {
    await opened('paste');
    fireEvent.change(box(), { target: { value: '🙏🏾\n-----' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the list' }));
    const said = screen.getByRole('alert');

    expect(said.textContent).toContain('Nothing to read. Paste one guest per line.');
    expect(box().getAttribute('aria-describedby')).toContain(said.id);
    expect(box().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(box());
  });

  it('takes Nothing to read away once the box holds some text', async () => {
    await opened('paste');
    fireEvent.change(box(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the list' }));
    expect(screen.getByRole('alert').textContent).toContain('Nothing to read.');
    fireEvent.change(box(), { target: { value: '  \n ' } });
    expect(screen.queryByRole('alert')).not.toBeNull();
    fireEvent.change(box(), { target: { value: 'Ada Obi' } });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(box().getAttribute('aria-invalid')).not.toBe('true');
  });

  it('refuses a list over 5,000 rows in its own words, the text kept in the box', async () => {
    await opened('pasteTooMany');
    const alert = screen.getByRole('alert');

    expect(alert.textContent).toContain('Your list has 5,214 rows');
    expect(alert.textContent).toContain('Paste the list in parts');
    expect(alert.textContent).toContain('Nothing was imported, and your guest list is as it was.');
    expect(alert.textContent).not.toMatch(/file/u);
    expect((box() as HTMLTextAreaElement).value.split('\n')).toHaveLength(5214);
  });

  it('reads the worked example into Fix rows: 3 of 7, All in line order, no Columns', async () => {
    await opened('paste');
    fireEvent.change(box(), { target: { value: WORKED } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the list' }));

    expect(
      screen.getByRole('heading', { level: 1, name: '3 of 7 rows need a look' }),
    ).toBeDefined();
    expect(steps()).toHaveLength(3);
    expect(steps()[0]).toContain('List');
    expect(steps().join(' ')).not.toMatch(/Columns|File/u);
    expect(screen.getByRole('button', { name: /^All/u }).getAttribute('aria-pressed')).toBe('true');
    expect(
      within(row(1)).getByText('Good morning, here is our side 🙏🏾', { selector: 'h3' }),
    ).toBeDefined();
    expect(within(row(3)).getByText('+44 7911 123456')).toBeDefined();
    expect(
      within(row(7)).getByText('• Uncle Segun 08099887766', {
        normalizer: (text) => text.replace(/\s+/gu, ' '),
      }),
    ).toBeDefined();
    expect(within(row(2)).getByRole('button', { name: 'Add +234' })).toBeDefined();
  });

  it('applies Add +234 to rows 6 and 7, and row 6 still needs its name', async () => {
    await opened('pasteFix');
    fireEvent.click(within(row(2)).getByRole('button', { name: 'Add +234' }));
    fireEvent.click(within(row(2)).getByRole('button', { name: /Apply to 2 similar rows/u }));

    expect(within(row(6)).getByText('Phone: +234 812 345 6789')).toBeDefined();
    expect(within(row(7)).getByText('Phone: +234 809 988 7766')).toBeDefined();
    expect(within(row(6)).getByText('No name')).toBeDefined();
    expect(
      screen.getByRole('heading', { level: 1, name: '1 of 7 rows need a look' }),
    ).toBeDefined();
  });

  it('names row 6 by its number as pasted, and Drop this row stays beside it', async () => {
    await opened('pasteApplied');
    expect(within(row(6)).getByRole('button', { name: /Drop this row/u })).toBeDefined();
    fireEvent.click(
      within(row(6)).getByRole('button', { name: 'Use the phone as the name for now' }),
    );

    expect(within(row(6)).getByText('Named “0812 345 6789” for now')).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'All 7 rows decided' })).toBeDefined();
  });

  it('offers Use for each of Aunty Bisi’s two numbers, the code added', async () => {
    await opened('pasteTwo');

    expect(within(row(8)).getByText(/has 2 phone numbers/u)).toBeDefined();
    expect(within(row(8)).getByRole('button', { name: 'Use +234 803 111 2222' })).toBeDefined();
    expect(within(row(8)).getByRole('button', { name: 'Use +234 705 333 4444' })).toBeDefined();
  });

  it('goes Back to the text as pasted, and Read the list on it keeps every decision', async () => {
    await opened('pasteApplied');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect((box() as HTMLTextAreaElement).value).toBe(WORKED);
    fireEvent.click(screen.getByRole('button', { name: 'Read the list' }));
    expect(within(row(7)).getByText('Phone: +234 809 988 7766')).toBeDefined();
  });

  it('reads changed text afresh, with no earlier decision kept', async () => {
    await opened('pasteBack');
    fireEvent.change(box(), { target: { value: `${WORKED}\nKemi Ade 0803 999 1111` } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the list' }));

    expect(
      screen.getByRole('heading', { level: 1, name: '4 of 8 rows need a look' }),
    ).toBeDefined();
  });

  it('speaks of the pasted list, never a file, from Fix rows on', async () => {
    await opened('pasteKept');
    expect(screen.getByText(/Kept from your pasted list on/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Start a new import' }));

    const ask = screen.getByRole('alertdialog');
    expect(ask.textContent).toContain('your pasted list');
    expect(ask.textContent).not.toMatch(/file|spreadsheet/iu);
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard them and start again' }));
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeDefined();
  });

  it('keeps file and spreadsheet out of Create for a paste, its two limit refusals included', async () => {
    await opened('pasteCreate');
    const body = document.querySelector('.gi-step-body')?.textContent ?? '';

    expect(body).not.toMatch(/file|spreadsheet/iu);
    expect(body).toContain('The list you pasted is never changed.');

    for (const [pill, figure] of [
      ['Over people per event (sc-3930)', '96 of 100 people'],
      ['Over the 10,000 ceiling', '9,996 of 10,000 people'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: pill }));
      fireEvent.click(screen.getByRole('button', { name: /^Create the 5 decided rows now/u }));
      const refusal = await screen.findByRole('dialog', {}, { timeout: 5000 });
      const words = refusal.textContent ?? '';

      expect(words).not.toMatch(/file|spreadsheet/iu);
      expect(words).toContain(
        'Nothing was imported. Your pasted list has 7 people, and this event has room for 4 more.',
      );
      expect(words).toContain(figure);
      expect(words).toContain('companions in your list count as people');
      expect(words).toContain('The list you pasted is kept as it was. Nothing is lost.');
      fireEvent.click(within(refusal).getByRole('button', { name: 'Back to the import' }));
    }
  });

  it('shows the rows a paste must check: an address, a person twice, a +44 number, a joined line, two numbers', async () => {
    await opened('pasteChecks');

    expect(within(row(1)).getByText('“ada@nodot” isn’t an email address.')).toBeDefined();
    expect(within(row(3)).getByText('Twice in the list')).toBeDefined();
    expect(within(row(4)).getByText('This number is too short for the UK.')).toBeDefined();
    expect(within(row(8)).getByText('This number is too short for the US.')).toBeDefined();
    expect(within(row(9)).getByText('This number is too short for the Netherlands.')).toBeDefined();
    expect(within(row(5)).getByText('2')).toBeDefined();
    expect(
      within(row(6)).getByRole('button', { name: 'Use the phone as the name for now' }),
    ).toBeDefined();
    fireEvent.click(within(row(7)).getByRole('button', { name: 'Use +234 705 666 7777' }));
    fireEvent.click(
      within(row(7)).getByRole('button', { name: 'Use the phone as the name for now' }),
    );

    expect(within(row(7)).getByText('Named “0705 666 7777” for now')).toBeDefined();
    expect(document.querySelector('.gi-step-body')?.textContent).not.toMatch(/file|spreadsheet/iu);
  });

  it('refuses Create while the organisation is read-only, keeping the pasted list in its words', async () => {
    await opened('pasteReadOnly');
    const refusal = await screen.findByRole('dialog', {}, { timeout: 5000 });
    const words = refusal.textContent ?? '';

    expect(words).toContain('is read-only until the payment is made.');
    expect(words).toContain(
      'The pasted list is kept, so you can import it once the payment is made.',
    );
    expect(words).not.toMatch(/file|spreadsheet/iu);
    expect(within(refusal).getByRole('button', { name: 'Update payment method' })).toBeDefined();
    fireEvent.click(within(refusal).getByRole('button', { name: 'Back to the import' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks about a pasted row already on the list, and says an update comes from the pasted list', async () => {
    await opened('pasteOnList');

    expect(
      within(row(1)).getByText('Emeka Obi is already on the list, with the same mobile number.'),
    ).toBeDefined();
    expect(
      within(row(2)).getByText('Ngozi Eze is already on the list, with the same email.'),
    ).toBeDefined();
    expect(within(row(3)).queryByText('Already on the list')).toBeNull();
    fireEvent.click(within(row(1)).getByRole('button', { name: 'Update their details' }));
    fireEvent.click(within(row(2)).getByRole('button', { name: 'Skip this row' }));

    expect(
      within(row(1)).getByText('Their details are updated from your pasted list'),
    ).toBeDefined();
    expect(within(row(2)).getByText('Skipped · already on the list')).toBeDefined();
  });

  it('reopens a pasted row whose guest was deleted before Create, offering Add as a new guest', async () => {
    await opened('pasteGoneCreate');
    const foot = document.querySelector<HTMLElement>('.gi-step-body .gi-foot');
    if (foot == null) throw new Error('No foot');
    fireEvent.click(within(foot).getAllByRole('button').at(-1) as HTMLElement);

    const gone = await screen.findByText(
      'Emeka Obi is no longer on the list, so there is nobody to update. Add them as a new guest, or drop the row.',
      {},
      { timeout: 5000 },
    );

    expect(row(1).contains(gone)).toBe(true);
    expect(screen.getByText(/Row 1 was not accepted, so nothing was created/u)).toBeDefined();
    fireEvent.click(within(row(1)).getByRole('button', { name: 'Add as a new guest' }));
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    expect(
      within(row(1)).getByText('Added as a new guest, with the details from your pasted list'),
    ).toBeDefined();
    expect(document.querySelector('.gi-step-body')?.textContent).not.toMatch(/file|spreadsheet/iu);
  });

  it('reopens a row whose updated guest was deleted against the guest its email still meets', async () => {
    await opened('pasteOtherCreate');
    const foot = document.querySelector<HTMLElement>('.gi-step-body .gi-foot');
    if (foot == null) throw new Error('No foot');
    fireEvent.click(within(foot).getAllByRole('button').at(-1) as HTMLElement);

    const other = await screen.findByText(
      'Ngozi Eze is already on the list, with the same email.',
      {},
      { timeout: 5000 },
    );

    expect(row(1).contains(other)).toBe(true);
    expect(within(row(1)).queryByText(/no longer on the list/u)).toBeNull();
    expect(screen.getByText(/Row 1 was not accepted, so nothing was created/u)).toBeDefined();
    expect(within(row(1)).getByRole('button', { name: 'Skip this row' })).toBeDefined();
    fireEvent.click(within(row(1)).getByRole('button', { name: 'Update their details' }));
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    expect(
      within(row(1)).getByText('Their details are updated from your pasted list'),
    ).toBeDefined();
  });

  it('closes an earlier file refusal when the box opens', async () => {
    await opened('refusedType');
    fireEvent.click(screen.getByRole('button', { name: 'Or paste a list' }));

    expect(screen.queryByText(/isn’t a spreadsheet/u)).toBeNull();
  });

  it('lists a pasted run as Pasted list, with no quotation marks', async () => {
    await opened('runsPasted');

    expect(screen.getByRole('heading', { level: 3, name: /· Pasted list$/u })).toBeDefined();
  });
});
