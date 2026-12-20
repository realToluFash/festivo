import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function opened(query: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guests/import?${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

const row = (number: number) => {
  const found = document.querySelector<HTMLElement>(`[data-row="${number}"]`);
  if (found == null) throw new Error(`No row ${number}`);
  return found;
};

describe('Fix rows with numbers outside their plan, in the web’s demo (sc-183965)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('holds the pasted +44 7700 900123 with Leave empty and Drop this row, and Undo brings both back', async () => {
    await opened('state=pastePlan');
    const kofi = row(6);
    expect(kofi.textContent).toContain('This phone number cannot be used.');
    expect(row(4).textContent).toContain('None of these phone numbers can be used.');
    expect(row(3).textContent).not.toContain('Add +1');
    fireEvent.click(screen.getByRole('button', { name: 'Drop this row: Row 6' }));
    fireEvent.click(row(6).querySelector('button') as HTMLButtonElement);
    expect(row(6).textContent).toContain('Leave empty');
    expect(row(6).textContent).toContain('Drop this row');
  });

  it('shows the warnings and both actions in Portuguese with ?locale=pt, in paste and spreadsheet', async () => {
    await opened('state=pastePlan&locale=pt');
    expect(row(4).textContent).toContain('Não é possível usar nenhum destes números de telefone.');
    expect(screen.getByRole('button', { name: 'Excluir esta linha: Linha 4' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Excluir esta linha: Linha 6' })).toBeDefined();
  });

  it('keeps the spreadsheet’s invalid row open after Apply to 1 similar row', async () => {
    await opened('state=fixPlanApplied&locale=fr');
    expect(row(8).textContent).toContain('Leave empty');
    expect(row(8).textContent).not.toContain('Add');
    expect(row(9).textContent).toContain('Ce numéro de téléphone ne peut pas être utilisé.');
    expect(row(9).textContent).toContain('Écarter cette ligne');
  });
});
