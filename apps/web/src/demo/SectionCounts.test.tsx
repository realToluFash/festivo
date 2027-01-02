import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string, lang = 'en'): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/how-its-going?state=${state}&lang=${lang}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Service' }, { timeout: 8000 });
}

const select = (name: string) => screen.getByRole('button', { name: `Show ${name} in Queue` });
const row = (name: string) => {
  const found = select(name).closest('.hig-section');
  if (!(found instanceof HTMLElement)) throw new Error(`No row for ${name}`);
  return found;
};
const COUNTS = /\d+ of \d+|left each/u;

describe('/demo/how-its-going’s section counts (sc-223966)', () => {
  it('keeps 8 of 8 and 0 left each on Mains, and none for a section with no tables', async () => {
    await open('sectionServed');
    expect(within(row('Section A')).getByText('8 of 8')).toBeTruthy();
    expect(within(row('Section A')).getByText('0 left each')).toBeTruthy();
    expect(within(row('Section D')).getByText('0 of 8')).toBeTruthy();
    expect(within(row('Section E')).queryByText(COUNTS)).toBeNull();
    expect(within(row('Section E')).getByText('Yinka Hassan · No tray')).toBeTruthy();
  });

  it('drops both counts on Dessert where nobody is due, staffed or not', async () => {
    await open('nobodyDue');
    for (const name of ['Section A', 'Section C', 'Section E'])
      expect(within(row(name)).queryByText(COUNTS)).toBeNull();
    expect(within(row('Section C')).getByText('Nobody on it')).toBeTruthy();
    expect(select('Section C').textContent).toBe('Section C');
    expect(within(row('Section A')).getByText('Kunle Ajayi · No tray')).toBeTruthy();
    expect(within(row('Section D')).getByText('0 of 8')).toBeTruthy();
  });

  it('follows the course while the card is open, with its section still marked', async () => {
    await open('sectionServed');
    fireEvent.click(select('Section E'));
    fireEvent.click(screen.getByRole('button', { name: /the room moves to Dessert$/u }));
    expect(within(row('Section A')).queryByText(COUNTS)).toBeNull();
    expect(select('Section E').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/No tables in Section E yet/u)).toBeTruthy();
  });
  it('ends service on the last course, where Mains moves on', async () => {
    await open('sectionServed');
    expect(screen.getByRole('button', { name: 'Next course' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /the room moves to Dessert$/u }));
    expect(screen.queryByRole('button', { name: 'Next course' })).toBeNull();
    expect(screen.getByRole('button', { name: 'End service…' })).toBeTruthy();
  });

  it('drops the counts in another language as in English', async () => {
    await open('nobodyDue', 'fr');
    const a = screen.getByRole('button', { name: 'Afficher Section A dans File d’attente' });
    const found = a.closest('.hig-section');
    expect(found?.textContent).toContain('Kunle Ajayi · Sans plateau');
    expect(found?.textContent).not.toMatch(/\d+ sur \d+|par personne/u);
  });

  it('marks a late section in the language asked for', async () => {
    await open('populated', 'fr');
    expect(screen.getAllByText('En retard').length).toBeGreaterThan(0);
    expect(screen.queryByText('Behind')).toBeNull();
  });

  it('pauses a tray in the language asked for', async () => {
    await open('sectionServed', 'fr');
    const pause = screen.getByRole('button', {
      name: 'Mettre en pause le plateau de Funmi Bakare pour Table 9',
    });
    expect(pause.textContent).toBe('Mettre en pause');
    fireEvent.click(pause);
    expect(screen.getByText('En pause')).toBeTruthy();
  });
});
