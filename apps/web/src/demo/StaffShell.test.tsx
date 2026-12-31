import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { AREA_NAMES, AW } from './assistantPanel.ts';
import { sampleEvent } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WEDDING = 'evt-wed-4';
const NAME = sampleEvent(WEDDING)?.name ?? '';
const STAFF = `/demo/events/${WEDDING}/staff`;
const PAGES = [
  `${STAFF}/roster`,
  `${STAFF}/roster?state=staffErased`,
  `${STAFF}/roster/paste`,
  `${STAFF}/jobs`,
  `${STAFF}/stations`,
  `${STAFF}/hours`,
];

async function open(path: string): Promise<void> {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
}

const endsOf = (row: string): string[] =>
  [...(document.querySelector(row)?.children ?? [])]
    .flatMap((one) => [...one.classList])
    .filter((one) => one === 'ap-button' || one === 'desk-bell');

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  atWideWidth();
});

describe('the event’s Staff area carries Assistant beside the bell, as the product does (sc-219329)', () => {
  it.each(PAGES)('puts one before the bell on %s', SLOW, async (path) => {
    await open(path);

    expect(endsOf('.ev-crumb-row')).toEqual(['ap-button', 'desk-bell']);
    expect(screen.getAllByRole('button', { name: AW.assistant })).toHaveLength(1);
    expect(screen.queryByRole('complementary', { name: AW.assistant })).toBeNull();
  });

  it('opens the panel on Staff and gives the focus back on closing', SLOW, async () => {
    await open(PAGES[0]!);
    const button = screen.getByRole('button', { name: AW.assistant });
    fireEvent.click(button);

    const panel = screen.getByRole('complementary', { name: AW.assistant });
    expect(panel.textContent).toContain(AW.knows(NAME, AREA_NAMES.staff));
    fireEvent.click(screen.getByRole('button', { name: AW.close }));
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('moves it to the bar at a phone’s width', SLOW, async () => {
    atPhoneWidth();
    await open(PAGES[0]!);

    expect(endsOf('.today-side')).toEqual(['ap-button', 'desk-bell']);
    expect(endsOf('.ev-crumb-row')).not.toContain('ap-button');
  });

  it.each([
    ['es-ES', 'Asistente'],
    ['fr-FR', 'Assistant'],
    ['pt-BR', 'Assistente'],
  ])('names it in %s', SLOW, async (locale, name) => {
    await open(`${PAGES[0]}?locale=${locale}`);

    expect(screen.getByRole('button', { name })).toBeTruthy();
  });
});
