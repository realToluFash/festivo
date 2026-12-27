import { coverOpensWhole } from '@soirely/domain';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import {
  EVENT_WORDS as W,
  type SampleEvent,
  instantOf,
  keepCopy,
  resetSample,
  sampleEvent,
  wallOf,
} from './events.ts';
import { HOST_CARD_WORDS as C, cardIsStale, pictureOf, withHostCard } from './hostCard.ts';

const tested = config();
const SLOW = { timeout: 20000 };

async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
}

const cover = (state: string) => open(`/demo/events/evt-wed-4?state=${state}`);
const part = () => screen.getByRole('group', { name: W.cover });
const button = (name: string | RegExp) => within(part()).getByRole('button', { name });
const toggle = () => within(part()).queryByRole('switch', { name: C.guests });
const isOn = () => toggle()?.getAttribute('aria-checked');
const openCover = () =>
  fireEvent.click(screen.getByRole('button', { name: new RegExp(W.yourPhoto, 'u') }));
const saveIsOff = () => button(W.save).getAttribute('aria-disabled') === 'true';

function stubPhoto(width: number, height: number) {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL() {} }),
  );
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = width;
      naturalHeight = height;
      onload: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
}

async function choose(file: File) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input == null) throw new Error('no file input');
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } });
    await Promise.resolve();
  });
}

const CARD = new File(['x'], 'card.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

afterEach(() => {
  __setConfig(tested);
  vi.unstubAllGlobals();
});

describe('which covers have more to open (sc-203585)', () => {
  it.each([
    [1920, 1080, false],
    [1920, 1081, false],
    [1616, 900, false],
    [1617, 900, true],
    [1584, 900, false],
    [1583, 900, true],
    [1080, 1920, true],
    [1080, 1512, true],
  ])('counts up to 1%% off 16:9 as 16:9: %i × %i', (width, height, whole) => {
    expect(coverOpensWhole({ width, height })).toBe(whole);
  });

  it('a photo looks blurry once 16:9 at 1200 × 675 enlarges it', () => {
    expect(pictureOf(null, { width: 1080, height: 1512 }).small).toBe(true);
    expect(pictureOf(null, { width: 1200, height: 1680 }).small).toBe(false);
  });
});

describe('a card that may be out of date (sc-203585)', () => {
  const event = sampleEvent('evt-wed-4') as SampleEvent;
  const { card } = withHostCard(event, 'wholeOn');
  if (card == null) throw new Error('no card');

  it('follows the start, the end and the venue, and clears once all three are back', () => {
    expect(cardIsStale(card, event)).toBe(false);
    expect(cardIsStale(card, { ...event, startsAt: '2026-11-05T17:00:00Z' })).toBe(true);
    expect(cardIsStale(card, { ...event, endsAt: '2026-11-06T17:00:00Z' })).toBe(true);
    expect(cardIsStale(card, { ...event, venue: null })).toBe(true);
    expect(cardIsStale({ ...card, guests: false }, { ...event, venue: null })).toBe(false);
  });

  it('clears once the start is put back through the Dates editor', () => {
    const stale = withHostCard(event, 'wholeStale').card;
    if (stale?.against == null) throw new Error('nothing to compare');
    const { date, time } = wallOf(stale.against.startsAt, event.timeZone);
    const startsAt = instantOf(date, time, event.timeZone) ?? '';

    expect(startsAt).not.toBe(stale.against.startsAt);
    expect(cardIsStale(stale, event)).toBe(true);
    expect(cardIsStale(stale, { ...event, startsAt })).toBe(false);
  });

  it('a duplicate keeps the cover, with the switch off and nothing to compare', () => {
    const copy = keepCopy({ ...event, photo: true, card }, '2027-11-05T18:00:00Z');

    expect(copy.photo).toBe(true);
    expect(copy.card).toEqual({ ...card, guests: false, against: null });
  });
});

describe('Cover, with Guests can open the whole picture (sc-203585)', () => {
  it.each(['wholeNone', 'wholeWide'])('has no switch on %s', SLOW, async (state) => {
    await cover(state);

    expect(part()).toBeDefined();
    expect(toggle()).toBeNull();
  });

  it('says who can see the picture before the host turns it on', SLOW, async () => {
    await cover('wholeOff');
    const told = toggle()?.getAttribute('aria-describedby') ?? '';

    expect(isOn()).toBe('false');
    expect(document.getElementById(told)?.textContent).toBe(C.disclosure);
    expect(saveIsOff()).toBe(true);
    fireEvent.click(toggle() as HTMLElement);
    expect(isOn()).toBe('true');
    fireEvent.click(button(W.save));

    await waitFor(() => expect(screen.queryByRole('group', { name: W.cover })).toBeNull());
    expect(screen.getByText(C.rowOn)).toBeDefined();
  });

  it('takes a small photo, says it may look blurry, and starts it off', SLOW, async () => {
    stubPhoto(1080, 1512);
    await cover('wholeOn');
    vi.useFakeTimers();
    await choose(CARD);
    await act(() => vi.advanceTimersByTimeAsync(1600));
    vi.useRealTimers();

    expect(within(part()).getByText(C.blurry)).toBeDefined();
    expect(isOn()).toBe('false');
    expect(saveIsOff()).toBe(false);
  });

  it('a failed pick keeps the card, its description and the switch', SLOW, async () => {
    await cover('wholePickRefused');

    expect(within(part()).getByRole('alert').textContent).toContain(W.refusedType);
    expect(part().querySelector('.ic-art')).not.toBeNull();
    expect(isOn()).toBe('true');
    expect(saveIsOff()).toBe(true);
  });

  it('a failed save says guests still see the last saved cover', SLOW, async () => {
    await cover('wholeSaveRefused');

    expect(within(part()).getByRole('alert').textContent).toContain(C.notSaved);
    expect(saveIsOff()).toBe(false);
  });

  it('opens again on what was saved, not on the failed save', SLOW, async () => {
    await cover('wholeSaveRefused');
    fireEvent.click(button(W.save));
    await waitFor(() => expect(screen.queryByRole('group', { name: W.cover })).toBeNull());
    openCover();

    expect(within(part()).queryByRole('alert')).toBeNull();
    expect(isOn()).toBe('true');
    expect(saveIsOff()).toBe(true);
  });

  it('opens again with the description saved for a small photo', SLOW, async () => {
    await cover('wholeSmall');
    fireEvent.change(within(part()).getByRole('textbox'), { target: { value: 'Our card' } });
    fireEvent.click(button(W.save));
    await waitFor(() => expect(screen.queryByRole('group', { name: W.cover })).toBeNull());
    openCover();

    expect((within(part()).getByRole('textbox') as HTMLInputElement).value).toBe('Our card');
    expect(saveIsOff()).toBe(true);
  });

  it.each([
    ['wholeStale', C.replace],
    ['wholeNone', W.upload],
  ])('on %s, focus goes from %s to the new photo’s picker', SLOW, async (state, from) => {
    stubPhoto(1080, 1512);
    await cover(state);
    button(from).focus();
    vi.useFakeTimers();
    await choose(CARD);
    await act(() => vi.advanceTimersByTimeAsync(1600));
    vi.useRealTimers();

    expect(document.activeElement).toBe(button(W.changePhoto));
  });

  it('leaves focus where the host has moved it while a photo uploads', SLOW, async () => {
    stubPhoto(1080, 1512);
    await cover('wholeOn');
    vi.useFakeTimers();
    await choose(CARD);
    button(W.cancel).focus();
    await act(() => vi.advanceTimersByTimeAsync(1600));
    vi.useRealTimers();

    expect(document.activeElement).toBe(button(W.cancel));
  });

  it('draws the old start on the card the warning is about', SLOW, async () => {
    await cover('wholeStale');

    expect(part().querySelector('.ic-art')?.textContent).toContain('16:00');
  });

  it('Stop showing it turns the switch off, lands on it, and waits for Save', SLOW, async () => {
    await cover('wholeStale');

    expect(button(C.replace)).toBeDefined();
    fireEvent.click(button(C.stop));
    expect(isOn()).toBe('false');
    expect(document.activeElement).toBe(toggle());
    expect(within(part()).queryByText(C.staleTitle)).toBeNull();
    expect(saveIsOff()).toBe(false);
    fireEvent.click(toggle() as HTMLElement);
    expect(within(part()).getByText(C.staleTitle)).toBeDefined();
  });

  it('Stop showing it ends the warning under the row once saved', SLOW, async () => {
    await cover('wholeStale');

    fireEvent.click(button(C.stop));
    fireEvent.click(button(W.save));

    await waitFor(() => expect(screen.queryByRole('group', { name: W.cover })).toBeNull());
    expect(screen.queryByText(C.staleRow)).toBeNull();
    expect(screen.queryByText(C.rowOn)).toBeNull();
  });

  it('Stop showing it, then Cancel, keeps the switch on and the warning', SLOW, async () => {
    await cover('wholeStale');

    fireEvent.click(button(C.stop));
    fireEvent.click(button(W.cancel));
    fireEvent.click(screen.getByRole('button', { name: W.discard }));

    await waitFor(() => expect(screen.queryByRole('group', { name: W.cover })).toBeNull());
    expect(screen.getByText(C.staleRow)).toBeDefined();
    expect(screen.getByText(C.rowOn)).toBeDefined();
  });

  it('warns under the Cover row before the edit is opened', SLOW, async () => {
    await cover('wholeStaleRow');

    expect(screen.queryByRole('group', { name: W.cover })).toBeNull();
    expect(screen.getByText(C.staleRow)).toBeDefined();
  });
});

describe('New event, with the hosts’ card chosen (sc-203585)', () => {
  it('offers the switch, off, and drops it with the photo', SLOW, async () => {
    await open('/demo/events/new?state=whole');
    const guests = screen.getByRole('switch', { name: C.guests });

    expect(document.querySelector('.ev-new-cover .ic-art')).not.toBeNull();
    expect(document.querySelector('.ev-new-cover .ev-scrim')).toBeNull();
    expect(guests.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(guests);
    expect(guests.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: W.removePhoto }));
    expect(screen.queryByRole('switch', { name: C.guests })).toBeNull();
    expect(screen.getByText(C.accepted)).toBeDefined();
  });

  it('says a small photo may look blurry', SLOW, async () => {
    await open('/demo/events/new?state=wholeSmall');

    expect(screen.getByText(C.blurry)).toBeDefined();
  });
});
