import { act, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { EN, TRY_MS, WORDS, openingOf } from './startFailed.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/start-failed?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByText(openingOf(state).words.line);

  return router;
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const content = () => document.getElementById('content') as HTMLElement;
const pill = () => content().querySelector('button') as HTMLButtonElement;
const status = () => screen.getByRole('status');

function press(): HTMLButtonElement {
  const button = pill();
  button.focus();
  fireEvent.click(button);

  return button;
}

describe('the web’s start-up failure in the design demo (sc-162066)', () => {
  it('opens on one line and Try again, and nothing else on the page', async () => {
    await open('failed');

    expect(content().querySelectorAll('button')).toHaveLength(1);
    expect(pill().textContent).toBe(EN.tryAgain);
    expect(pill().getAttribute('aria-busy')).toBe('false');
    expect(content().textContent).toBe(EN.line + EN.tryAgain);
    expect(document.querySelector('.stf')?.getAttribute('lang')).toBe('en');
    expect(status().textContent).toBe('');
  });

  it('shows busy while it tries, starts nothing on a second press, and comes back to the message', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open('failed');

    const button = press();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.textContent).toBe(EN.trying);
    expect(button.querySelector('.stf-turn')?.getAttribute('aria-hidden')).toBe('true');
    expect(status().textContent).toBe(EN.trying);

    await wait(TRY_MS / 2);
    fireEvent.click(button);
    await wait(TRY_MS / 2);

    expect(button.getAttribute('aria-busy')).toBe('false');
    expect(button.textContent).toBe(EN.tryAgain);
    expect(status().textContent).toBe(EN.line);
    expect(document.activeElement).toBe(button);

    await wait(TRY_MS);
    expect(button.getAttribute('aria-busy')).toBe('false');
  });

  it('holds the busy state on ?state=trying, focus on the button', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open('trying');

    expect(pill().getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(pill());
    await wait(TRY_MS * 2);
    expect(pill().getAttribute('aria-busy')).toBe('true');
  });

  it('opens Soirely in place once the connection is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const router = await open('failed');

    fireEvent.click(screen.getByRole('switch', { name: /connection is back/ }));
    press();
    await wait(TRY_MS);

    expect(router.state.location.pathname).toBe('/demo/privacy');
  });

  it('draws Spanish, the longest line, with the page in it', async () => {
    await open('es');

    expect(document.querySelector('.stf')?.getAttribute('lang')).toBe('es');
    expect(pill().textContent).toBe(WORDS.es.tryAgain);
  });

  it('says Trying again in the page’s language', async () => {
    await open('es-trying');

    expect(pill().textContent).toBe(WORDS.es.trying);
    expect(status().textContent).toBe(WORDS.es.trying);
  });

  it('wears Garden, the palette this browser last showed, light as everywhere', async () => {
    await open('garden');
    expect(document.documentElement.dataset.scheme).toBe('garden');
    expect(document.querySelector('.stf')?.className).toBe('stf');
  });

  it('wears Violet on a browser that has shown no palette', async () => {
    await open('violet');
    expect(document.documentElement.dataset.scheme).toBe('violet');
  });

  it('draws the ring on ?state=focus', async () => {
    await open('focus');
    expect(pill().classList.contains('stf-ring')).toBe(true);
    expect(document.activeElement).toBe(pill());
  });
});
