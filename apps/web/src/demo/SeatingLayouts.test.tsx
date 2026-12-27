import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function panel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Panel' });
}

let fetched: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  fetched = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  const calls = [...fetched.mock.calls];

  fetched.mockRestore();
  expect(calls).toEqual([]);
});

describe('the No seating plan yet card (sc-4718)', () => {
  it('offers both starts, and neither without Manage seating', SLOW, async () => {
    await seating('layCard');
    expect(screen.getByRole('button', { name: 'Start the plan' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start from a layout' })).toBeTruthy();

    await seating('layCardReadOnly');
    expect(screen.queryByRole('button', { name: 'Start the plan' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start from a layout' })).toBeNull();
  });
});

describe('Start from a layout', () => {
  it('says Choose a layout with nothing chosen, then copies the one chosen', SLOW, async () => {
    await seating('layCard');
    fireEvent.click(screen.getByRole('button', { name: 'Start from a layout' }));
    const radios = within(panel()).getAllByRole('radio');

    expect(screen.queryByRole('tab', { name: 'Seat' })).toBeNull();
    expect(radios).toHaveLength(3);
    expect(
      within(panel()).getByRole('img', { name: 'Room 18 m by 24 m, 12 tables, 104 seats' }),
    ).toBeTruthy();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Use this layout' }));
    expect(within(panel()).getByText('Choose a layout.')).toBeTruthy();

    fireEvent.click(within(panel()).getByRole('radio', { name: /^Garden room, Hotel Lumière/u }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Use this layout' }));
    expect(
      await screen.findByText(
        'The plan is ready, copied from Garden room, Hotel Lumière. Nobody is seated yet.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('No seating plan yet')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Seat' })).toBeTruthy();
  });

  it('says none is saved yet and offers only Close', SLOW, async () => {
    await seating('layFromNone');
    expect(within(panel()).getByText('No layout is saved yet.')).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: 'Use this layout' })).toBeNull();
  });

  it('meets the 409 when a colleague started the plan meanwhile', SLOW, async () => {
    await seating('layConflict');
    expect(within(panel()).getByRole('alert').textContent).toContain(
      'This event has a plan now, so a layout can only start an empty one.',
    );
  });
});

describe('Layouts beside Room settings', () => {
  it('is not offered without Manage seating', SLOW, async () => {
    await seating('layReadOnly');
    expect(within(panel()).queryByRole('button', { name: 'Layouts' })).toBeNull();
  });

  it('saves the room, refusing a blank or taken Name', SLOW, async () => {
    await seating('layList');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Save as a layout' }));
    const name = within(panel()).getByRole('textbox', { name: 'Name' }) as HTMLInputElement;

    expect(name.value).toBe('Main hall, The Landmark');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    expect(
      within(panel()).getByText(
        'Your organisation already has a layout called Main hall, The Landmark.',
      ),
    ).toBeTruthy();
    fireEvent.change(name, { target: { value: ' ' } });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    expect(within(panel()).getByText('Enter a name for the layout.')).toBeTruthy();
    fireEvent.change(name, { target: { value: 'Main hall, evening' } });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Saved as a layout. Use it from any event’s Seating page.'),
    ).toBeTruthy();
    expect(within(panel()).getByText('Main hall, evening')).toBeTruthy();
  });

  it('refuses the 51st layout', SLOW, async () => {
    await seating('laySaveLimit');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    expect(within(panel()).getByRole('alert').textContent).toBe(
      'Your organisation has 50 layouts. Delete one to save another.',
    );
  });

  it('asks before deleting, saying plans made from it are unaffected', SLOW, async () => {
    await seating('layList');
    fireEvent.click(
      within(panel()).getByRole('button', { name: 'Delete Ceremony lawn, Ashby Manor' }),
    );
    const ask = await screen.findByRole('alertdialog', {}, WAIT);

    expect(within(ask).getByText('Plans made from it are unaffected.')).toBeTruthy();
  });
});

describe('the Room heading in Spanish and French (sc-159808)', () => {
  it('draws the Room heading in French, its links still opening their panels', SLOW, async () => {
    await seating('layHeadFr');
    const heading = within(panel()).getByRole('heading', { level: 2, name: 'Salle' });
    const head = heading.parentElement!;

    expect(head.getAttribute('lang')).toBe('fr');
    fireEvent.click(within(head).getByRole('button', { name: 'Dispositions' }));
    expect(
      await within(panel()).findByRole('button', { name: 'Save as a layout' }, WAIT),
    ).toBeTruthy();
  });

  it('says Sala, Configuración de la sala and Distribuciones', SLOW, async () => {
    await seating('layHeadEs');
    const head = within(panel()).getByRole('heading', { level: 2, name: 'Sala' }).parentElement!;

    expect(within(head).getByRole('button', { name: 'Configuración de la sala' })).toBeTruthy();
    expect(within(head).getByRole('button', { name: 'Distribuciones' })).toBeTruthy();
  });
});
