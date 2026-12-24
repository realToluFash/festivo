import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../index.tsx';

const TOKEN = 'a'.repeat(43);
const URL_OF_CARD = 'https://storage.test/c/large.webp';
const CARD = { url: URL_OF_CARD, width: 1080, height: 1512, description: null, outOfDate: false };
const SEE = 'See the invitation card';

function pageWith(card: object | null, more: object = {}) {
  return {
    guest: {
      fullName: 'Adaeze Okafor',
      reply: null,
      needs: {
        allergies: [],
        otherAllergy: null,
        diet: [],
        otherDiet: null,
        access: [],
        otherAccess: null,
        changed: null,
      },
      places: 0,
      unnamed: [],
      companions: [],
    },
    language: { chosen: null, host: null, organisation: 'en' },
    event: {
      id: '0193f5a8-0000-7000-8000-000000000001',
      name: 'Amara & Tobi',
      type: 'wedding',
      cover: null,
      hosts: ['Amara', 'Tobi'],
      startsAt: '2030-11-14T16:00:00+01:00',
      timeZone: 'Africa/Lagos',
      venue: { name: 'The Civic Centre', address: 'Ozumba Mbadiwe Ave, Lagos' },
    },
    card,
    phase: 'live',
    started: false,
    onTheDay: false,
    answersOpen: true,
    ...more,
  };
}

function open(...pages: object[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const { pathname } = new URL(typeof input === 'string' ? input : (input as Request).url);
    if (pathname !== '/api/guest-links/page') throw new TypeError('Failed to fetch');
    const body = pages.length > 1 ? pages.shift() : pages[0];

    return new Response(JSON.stringify(body), {
      headers: { 'Content-Type': 'application/json' },
    });
  });

  return render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/i/${TOKEN}`] })} />,
  );
}

async function openCard(): Promise<HTMLElement> {
  const see = await screen.findByRole('button', { name: SEE });
  see.focus();
  fireEvent.click(see);

  return screen.getByRole('dialog', { name: 'Invitation card' });
}

const picture = () => document.querySelector<HTMLImageElement>('.ic-viewer img')!;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('The hosts’ invitation card on a guest’s page (sc-203585)', () => {
  it('has no button when the hosts have not opened it', async () => {
    open(pageWith(null));

    await screen.findByRole('heading', { name: 'You are invited' });
    expect(screen.queryByRole('button', { name: SEE })).toBeNull();
  });

  it('sits under the cover, before the answers, and asks for the picture only once opened', async () => {
    open(pageWith(CARD));

    const see = await screen.findByRole('button', { name: SEE });
    expect(see.closest('.ic-under-cover')).not.toBeNull();
    const answer = screen.getByRole('button', { name: /be there/u });
    expect(see.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector(`img[src="${URL_OF_CARD}"]`)).toBeNull();
  });

  it('follows Where on the day, so the entry code keeps its place', async () => {
    const page = pageWith(CARD, { phase: 'live', started: true, onTheDay: true });
    open({
      ...page,
      guest: { ...page.guest, reply: { answer: 'coming', at: '2030-10-17T14:20:00+01:00' } },
      checkInCode: { code: 'AB12CD', qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' },
    });

    const see = await screen.findByRole('button', { name: SEE });
    const where = screen.getByRole('heading', { name: 'Where' });
    expect(see.closest('.ic-under-cover')).toBeNull();
    expect(where.compareDocumentPosition(see) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens over an inert page with focus on Close, zooms, and gives focus back', async () => {
    open(pageWith(CARD));
    const dialog = await openCard();

    expect(within(dialog).getByText('Loading the card…')).toBeDefined();
    expect(document.querySelector('.guest-page:not(.ic-viewer)')?.hasAttribute('inert')).toBe(true);
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' })),
    );

    expect(picture().getAttribute('src')).toBe(URL_OF_CARD);
    fireEvent.load(picture());
    expect(
      within(dialog).getByRole('img', {
        name: 'The hosts’ invitation card. The details are on this page.',
      }),
    ).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zoom in' }));
    expect(within(dialog).getByText('Zoom 150%')).toBeDefined();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: SEE })),
    );
  });

  it('says a failed load, and Try again can show it', async () => {
    open(pageWith({ ...CARD, description: 'Our card in green and gold' }));
    const dialog = await openCard();

    fireEvent.error(picture());
    expect(within(dialog).getByRole('alert').textContent).toContain('The card did not load.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(within(dialog).getByText('Loading the card…')).toBeDefined();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));

    fireEvent.load(picture());
    expect(within(dialog).getByRole('img', { name: 'Our card in green and gold' })).toBeDefined();
  });

  it('says the page has the latest once details have changed', async () => {
    open(pageWith({ ...CARD, outOfDate: true }));

    expect(
      within(await openCard()).getByText(
        'Some details have changed since this card was made. This page has the latest.',
      ),
    ).toBeDefined();
  });

  it('closes when a refresh takes the card away, with focus on the event heading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open(pageWith(CARD), pageWith(null));
    await openCard();

    await act(async () => vi.advanceTimersByTimeAsync(31_000));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', { name: SEE })).toBeNull();
    expect(document.querySelector('.guest-page')?.hasAttribute('inert')).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector('[data-focus="h1"]')),
    );
  });
});
