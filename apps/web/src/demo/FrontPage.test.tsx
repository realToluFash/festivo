import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { FRONT_WORDS } from './frontPage.ts';

const tested = config();

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  atWideWidth();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  __setConfig(tested);
});

async function open(state: string, headline = FRONT_WORDS.en.headline) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/front-page?state=${state}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: headline });
}

/** The page's parts in reading order, by the first words of each. */
function order(): string[] {
  const main = document.getElementById('content')!;
  return [...main.querySelectorAll('h1, h2, .fp-ask, ul')].map((one) =>
    one.classList.contains('fp-ask') ? 'ask' : one.tagName === 'UL' ? 'second' : one.tagName,
  );
}

describe('the front page (sc-166422)', () => {
  it('has one h1, the three supports and the second order as h2 in order, and the tab reads Soirely alone', async () => {
    await open('en');

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      ...FRONT_WORDS.en.supports.map((one) => one.heading),
      FRONT_WORDS.en.secondHeading,
    ]);
    expect(document.title).toBe('Soirely');
  });

  it('on a desk puts the supports above the ask, and the second order under it', async () => {
    await open('en');

    expect(order()).toEqual(['H1', 'H2', 'H2', 'H2', 'ask', 'H2', 'second']);
  });

  it('at a phone’s width moves the ask under the line, the supports after it', async () => {
    vi.restoreAllMocks();
    atPhoneWidth();
    await open('en');

    expect(order()).toEqual(['H1', 'ask', 'H2', 'H2', 'H2', 'H2', 'second']);
  });

  it('moves the ask up at a desk’s width where the supports do not fit (#166522)', async () => {
    await open('no-room', FRONT_WORDS.fr.headline);

    expect(order()).toEqual(['H1', 'ask', 'H2', 'H2', 'H2', 'H2', 'second']);
  });

  it('has one primary, Get started to register, and Pricing beside it as a secondary', async () => {
    await open('en');
    const main = within(document.getElementById('content')!);

    const start = main.getByRole('link', { name: 'Get started' });
    expect(start.className).toContain('button-primary');
    expect(start.getAttribute('href')).toBe('/demo/create-account');
    expect(document.querySelectorAll('.button-primary')).toHaveLength(1);
    const pricing = main.getByRole('link', { name: 'Pricing' });
    expect(pricing.className).not.toContain('button-primary');
    expect(pricing.getAttribute('href')).toBe('/demo/pricing');
  });

  it('names the founding offer’s last start date in plain text, and is gone from 1 Apr 2027', async () => {
    await open('en');
    const line = screen.getByText(
      /Founding offer for planners whose contract starts on or before/u,
    );
    expect(line.tagName).toBe('P');
    expect(line.closest('a')).toBeNull();
    expect(line.textContent).toContain('31 March 2027');
    cleanup();

    await open('after-offer');
    expect(screen.queryByText(/Founding offer/u)).toBeNull();
    expect(screen.getByRole('link', { name: 'Get started' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Pricing' })).toHaveLength(2);
  });

  it('switches its words through the language pill', async () => {
    await open('en');

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), {
      target: { value: 'pt' },
    });

    expect(screen.getByRole('heading', { level: 1, name: FRONT_WORDS.pt.headline })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Começar' })).toBeTruthy();
  });

  it('says nothing the AC rules out, in any language', () => {
    const said = JSON.stringify(
      Object.values(FRONT_WORDS).map((w) => ({ ...w, founding: w.founding('31 March 2027') })),
    );

    expect(said).not.toMatch(/!/u);
    expect(said).not.toMatch(
      /\bUK\b|United Kingdom|Nigeria|£|€|\$|%|\btrial|\bessai|\bprueba|\bteste\b|couple|venue|corporate|\bAI\b|assistant|trusted/iu,
    );
    for (const w of Object.values(FRONT_WORDS))
      expect(w.headline.split(/\s+/u).length, w.headline).toBeLessThanOrEqual(12);
    expect(FRONT_WORDS.en.headline.split(/\s+/u).length).toBeLessThanOrEqual(8);
    expect(said).not.toMatch(/first|premiers|primeros|primeiros|\btap|\bclick|two presses/iu);
    expect(JSON.stringify(FRONT_WORDS.en).match(/press/gu)).toHaveLength(1);
    expect(FRONT_WORDS.en.line.split(/(?<=\.)\s/u)).toHaveLength(2);
  });
});
