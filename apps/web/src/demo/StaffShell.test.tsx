import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { ANSWERED } from './assistantPanel.ts';
import { RW } from './roster.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  atWideWidth();
});

async function open(path: string, title: string | RegExp = 'Staff'): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/staff/${path}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: title }, { timeout: 8000 });
}

describe('the Staff page’s Assistant (sc-213934 #221015)', () => {
  it.each([
    ['roster', 'Staff'],
    ['roster?state=staffErased', 'Staff'],
    ['roster/paste', RW.paste],
    ['jobs', 'Staff'],
    ['stations?state=populated', 'Staff'],
    ['hours', 'Staff'],
  ])('ends the crumb row of %s with Assistant, closed, then the bell', async (path, title) => {
    await open(path, title);
    const button = screen.getByRole('button', { name: 'Assistant' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.closest('.ev-crumb-row')).not.toBeNull();
    expect(button.nextElementSibling?.classList.contains('desk-bell')).toBe(true);
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
  });

  it('opens the panel on Staff and closes it again', async () => {
    await open('stations?state=noFloorLead');
    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }));
    const panel = await screen.findByRole('complementary', { name: 'Assistant' });
    expect(panel.textContent).toContain('Adaeze & Tunde’s wedding › Staff');
    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }));
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
  });

  it('moves the button to the top bar at a phone’s width', async () => {
    atPhoneWidth();
    await open('stations?state=noFloorLead');
    const button = screen.getByRole('button', { name: 'Assistant' });
    expect(button.closest('.today-side')).not.toBeNull();
    expect(button.closest('.ev-crumb-row')).toBeNull();
  });

  it('opens with the panel in the state ?assistant= names', async () => {
    await open('stations?assistant=answered');
    const panel = screen.getByRole('complementary', { name: 'Assistant' });
    expect(panel.textContent).toContain(ANSWERED.question);
    expect(panel.textContent).toContain(ANSWERED.lookedAt[0]);
  });

  it.each([
    ['roster', 'es-ES', 'Asistente'],
    ['roster', 'fr-FR', 'Assistant'],
    ['roster', 'pt-BR', 'Assistente'],
    ['roster/paste', 'es-ES', 'Asistente'],
    ['jobs', 'es-ES', 'Asistente'],
    ['stations', 'es-ES', 'Asistente'],
    ['hours', 'es-ES', 'Asistente'],
  ])(
    'says the button of %s in %s, in the crumb row and the phone bar',
    async (path, locale, name) => {
      await open(`${path}?locale=${locale}`, /./);
      expect(screen.getByRole('button', { name }).closest('.ev-crumb-row')).not.toBeNull();
      cleanup();
      atPhoneWidth();
      await open(`${path}?locale=${locale}`, /./);
      expect(screen.getByRole('button', { name }).closest('.today-side')).not.toBeNull();
    },
  );
});
