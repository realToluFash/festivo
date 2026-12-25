import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { SWITCH_WORDS as W } from './supportSwitch.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const IRE = 'Ìrè Events';
const WEDDINGS = 'Ìrè Weddings';

async function open(search: string, heading = 'Billing') {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${search}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: heading }, FIRST_LOAD);

  return router;
}

const follow = (name: string) =>
  fireEvent.click(screen.getByRole('link', { name: `${name}, Billing` }));
const answer = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const named = () => document.querySelector('.sb-org')?.textContent ?? null;
const thisOne = () =>
  screen.getByText('This organisation', { selector: '.ct-on' }).parentElement?.textContent;

function expectNeutral() {
  const page = document.querySelector<HTMLElement>('#content');
  if (page == null) throw new Error('no page');
  expect(screen.getByText('Soirely Support')).toBeDefined();
  expect(named()).toBeNull();
  expect(page.textContent).not.toMatch(/Ìrè/u);
  expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
  expect(within(page).queryAllByRole('link')).toHaveLength(0);
  const outsideStandIns = within(page)
    .queryAllByRole('button')
    .filter((button) => button.closest('.bl-demo-only') == null)
    .map((button) => button.textContent);

  return outsideStandIns;
}

describe('Switching organisation on Billing in the support console (sc-207960)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('names nobody and offers no action until the destination is confirmed', async () => {
    await open('switch');
    expect(named()).toBe(IRE);

    follow(WEDDINGS);
    await screen.findByText('Loading billing…');
    expect(expectNeutral()).toEqual([]);

    answer(W.named);
    expect(named()).toBe(WEDDINGS);
    expect(thisOne()).toBe(`${WEDDINGS} · This organisation`);
    expect(screen.getByRole('button', { name: 'Grant credits…' })).toBeDefined();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
  });

  it('shows the name with one card still loading, then that card as the destination’s', async () => {
    await open('switch');
    follow(WEDDINGS);
    await screen.findByText('Loading billing…');

    answer(W.namedFirst);
    expect(named()).toBe(WEDDINGS);
    expect(screen.getByText('Loading billing account…')).toBeDefined();
    expect(screen.queryByText('This organisation')).toBeNull();

    answer(W.card);
    expect(thisOne()).toBe(`${WEDDINGS} · This organisation`);
  });

  it('keeps the page of the organisation gone back to when the other’s answer arrives', async () => {
    const router = await open('switch');
    follow(WEDDINGS);
    await screen.findByText('Loading billing…');

    await act(() => router.navigate(-1));
    expect(expectNeutral()).toEqual([]);
    answer(W.named);
    expect(named()).toBe(IRE);
    answer(W.left);
    expect(screen.getByText(W.leftArrived)).toBeDefined();
    expect(named()).toBe(IRE);
    expect(thisOne()).toBe(`${IRE} · This organisation`);

    await act(() => router.navigate(1));
    expect(expectNeutral()).toEqual([]);
    answer(W.named);
    expect(named()).toBe(WEDDINGS);
  });

  it('retries the destination after its name did not load', async () => {
    await open('switchFailed&org=org-ire-weddings');

    expect(screen.getByRole('alert').textContent).toContain('This page did not load.');
    expect(expectNeutral()).toEqual(['Try again']);

    answer('Try again');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(expectNeutral()).toEqual([]);
    answer(W.named);
    expect(named()).toBe(WEDDINGS);
  });

  it('says Organisation not found when the destination has gone', async () => {
    await open('switch');
    follow(WEDDINGS);
    await screen.findByText('Loading billing…');

    answer(W.gone);
    expect(screen.getByRole('heading', { level: 1, name: 'Organisation not found' })).toBeDefined();
    expect(screen.getByText(/^Staff only/u)).toBeDefined();
    expect(expectNeutral()).toEqual([]);
  });

  it.each([
    ['es', 'Facturación', 'Cargando la facturación…'],
    ['pt', 'Faturação', 'A carregar a faturação…'],
  ])('says it is loading in %s', async (lang, heading, line) => {
    await open(`switchLoading&org=org-ire-weddings&lang=${lang}`, heading);
    expect(screen.getByRole('status').textContent).toBe(line);
    expect(named()).toBeNull();
  });

  it('reads in French while it loads and once it did not load', async () => {
    await open('switchLoading&org=org-ire-weddings&lang=fr', 'Facturation');
    expect(screen.getByText('Chargement de la facturation…')).toBeDefined();

    answer(W.failed);
    expect(screen.getByRole('alert').textContent).toContain('Cette page n’a pas pu être chargée.');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();
  });
});
