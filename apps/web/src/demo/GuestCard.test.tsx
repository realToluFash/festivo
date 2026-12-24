import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { pinched, zoomedIn, zoomedOut } from '../cardZoom.ts';
import { HOLD_MS } from './guest.ts';
import { CARD_DESCRIPTION, CARD_LOAD_MS, CARD_REFRESH_MS, GUEST_CARD_PAGES } from './guestCard.ts';

const tested = config();
const SEE = { name: 'See the invitation card' };

async function guest(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guest?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('contentinfo', { hidden: true });
}

const page = () => document.querySelector('.gp') as HTMLElement;
const viewer = () => screen.getByRole('dialog', { name: 'Invitation card' });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

describe('See the invitation card, on the guest’s page (sc-203585)', () => {
  it('sits under the cover, before the answers', async () => {
    await guest('card');
    const see = screen.getByRole('button', SEE);
    const yes = screen.getByRole('button', { name: /Yes, I’ll be there/u });

    expect(see.closest('.gp-left')?.querySelector('.gp-cover')).not.toBeNull();
    expect(see.compareDocumentPosition(yes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the card in the cover with the words on their shade, and nothing drawn beside it', async () => {
    await guest('card');
    const cover = document.querySelector('.gp-cover') as HTMLElement;

    expect(cover.querySelector('.ic-art.is-crop')).not.toBeNull();
    expect(cover.querySelector('.gc-words')).not.toBeNull();
    expect(cover.querySelector('.ev-card-photo, .gp-piece')).toBeNull();
  });

  it('follows the code and the venue for a Coming guest on the day', async () => {
    await guest('cardOnTheDay');
    const see = screen.getByRole('button', SEE);

    expect(see.previousElementSibling?.getAttribute('aria-labelledby')).toBe('gp-where-h');
  });

  it.each(['cardOnTheDayNever', 'cardPaused', 'cardFinished'])('stays on %s', async (state) => {
    await guest(state);

    expect(screen.getByRole('button', SEE).closest('.ic-under-cover')).not.toBeNull();
  });

  it.each(['cardCalledOff', 'cardOff'])('is not there on %s', async (state) => {
    await guest(state);

    expect(screen.queryByRole('button', SEE)).toBeNull();
  });
});

describe('the card, opened whole (sc-203585)', () => {
  it('loads, shows the whole card with the hosts’ description, and gives focus back', async () => {
    await guest('card');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', SEE));

    expect(within(viewer()).getByRole('status').textContent).toBe('Loading the card…');
    expect(page().hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.textContent).toBe('Close');
    await wait(CARD_LOAD_MS);
    expect(within(viewer()).getByRole('img', { name: CARD_DESCRIPTION })).toBeDefined();

    fireEvent.keyDown(viewer(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(page().hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', SEE));
  });

  it('lands by itself from the loading state', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('cardLoading');
    await wait(HOLD_MS);

    expect(within(viewer()).getByRole('img')).toBeDefined();
  });

  it('zooms by its buttons, says how far, and stops at both ends', async () => {
    await guest('cardOpen');
    const nearer = screen.getByRole('button', { name: 'Zoom in' });
    const farther = screen.getByRole('button', { name: 'Zoom out' });

    expect(farther.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(nearer);
    expect(screen.getByRole('status').textContent).toBe('Zoom 150%');
    for (let press = 0; press < 5; press++) fireEvent.click(nearer);
    expect(screen.getByRole('status').textContent).toBe('Zoom 400%');
    expect(nearer.getAttribute('aria-disabled')).toBe('true');
    expect(
      screen.getByRole('region', { name: 'Invitation card' }).style.getPropertyValue('--icZoom'),
    ).toBe('4');
  });

  it('keeps the middle of the card in the middle of the stage, on opening and on each zoom', async () => {
    const stageOf = (of: Element) => of.closest<HTMLElement>('.ic-stage');
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const stage = stageOf(this);
      if (stage == null) return new DOMRect();
      if (stage === this) return new DOMRect(0, 60, 390, 660);
      const zoom = Number(stage.style.getPropertyValue('--icZoom') || 1);
      const [width, height] = [358 * zoom, 501 * zoom];
      const start = (room: number, size: number) => Math.max(16, (room - size) / 2);

      return new DOMRect(
        start(390, width) - stage.scrollLeft,
        60 + start(660, height) - stage.scrollTop,
        width,
        height,
      );
    });
    const sizes = [
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(390),
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(660),
    ];
    const offCentre = () => {
      const stage = screen.getByRole('region', { name: 'Invitation card' });
      const card = within(stage).getByRole('img').getBoundingClientRect();

      return [card.x + card.width / 2 - 195, card.y + card.height / 2 - 390].map(Math.round);
    };

    await guest('cardZoomed');
    expect(offCentre().map(Math.abs)).toEqual([0, 0]);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(offCentre().map(Math.abs)).toEqual([0, 0]);
    [rects, ...sizes].forEach((one) => one.mockRestore());
  });

  it('keeps every zoom between the whole card and four times it', () => {
    expect([zoomedIn(1.2), zoomedOut(1.2), zoomedIn(4), zoomedOut(1)]).toEqual([1.5, 1, 4, 1]);
    expect([pinched(1, 0.2), pinched(2, 1.5), pinched(3, 9)]).toEqual([1, 3, 4]);
  });

  it('says so when details have changed since the card was made', async () => {
    await guest('cardStale');

    expect(within(viewer()).getByText(/^Some details have changed since/u)).toBeDefined();
  });

  it('describes a card whose hosts wrote nothing', async () => {
    await guest('cardNoDescription');

    expect(
      screen.getByRole('img', {
        name: 'The hosts’ invitation card. The details are on this page.',
      }),
    ).toBeDefined();
  });

  it('a card that did not load can be tried again, or closed', async () => {
    await guest('cardFailed');
    vi.useFakeTimers();

    expect(within(viewer()).getByRole('alert').textContent).toBe('The card did not load.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(document.activeElement?.textContent).toBe('Close');
    await wait(CARD_LOAD_MS);
    expect(within(viewer()).getByRole('img')).toBeDefined();
  });

  it('closes when a refresh finds the event called off, and focus goes to the title', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('cardRefreshed');
    expect(viewer()).toBeDefined();
    await wait(CARD_REFRESH_MS);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', SEE)).toBeNull();
    expect(document.activeElement?.id).toBe('gp-h1');
  });

  it('stays closed when the guest closes it before the card lands', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('cardLoading');
    fireEvent.click(within(viewer()).getByRole('button', { name: 'Close' }));
    await wait(HOLD_MS);

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens on the whole card again after a zoomed one is closed', async () => {
    await guest('cardZoomed');
    expect(within(viewer()).getByText('Zoom 200%')).toBeDefined();
    vi.useFakeTimers();
    fireEvent.click(within(viewer()).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', SEE));
    await wait(CARD_LOAD_MS);

    expect(within(viewer()).getByText('Zoom 100%')).toBeDefined();
  });

  it.each(GUEST_CARD_PAGES.flatMap((one) => one.states.map(({ to }) => [one.name, to] as const)))(
    '%s: %s opens as its list says',
    async (list, to) => {
      await guest(new URL(to, 'https://soirely.test').searchParams.get('state') ?? '');

      expect(screen.queryByRole('dialog') != null).toBe(list === 'The card, opened whole');
    },
  );
});
