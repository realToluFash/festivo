import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LOCALES } from '@soirely/domain';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { setLanguage } from '../i18n/index.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { frontWords } from './frontPage.ts';
import { OFFER, foundingLineShows, lastStartDate } from './pricing.ts';

const LANGS = ['en', 'es', 'fr', 'pt'] as const;
const tested = config();
const windowHeight = window.innerHeight;

function windowOf(height: number): void {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  atWideWidth();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  windowOf(windowHeight);
  __setConfig(tested);
});

async function open(state: string, headline = frontWords('en').headline) {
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
      ...frontWords('en').supports.map((one) => one.heading),
      frontWords('en').secondHeading,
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
    await open('no-room', frontWords('fr').headline);

    expect(order()).toEqual(['H1', 'ask', 'H2', 'H2', 'H2', 'H2', 'second']);
  });

  it('moves the ask up by itself once the window is too short for the supports above it, and back when it is tall enough', async () => {
    const heights: Record<string, { bottom: number; height: number }> = {
      'fp-lead': { bottom: 380, height: 220 },
      'fp-supports': { bottom: 0, height: 220 },
      'fp-ask': { bottom: 0, height: 44 },
    };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const part = Object.keys(heights).find((one) => this.classList.contains(one));
      return { ...(part == null ? { bottom: 0, height: 0 } : heights[part]) } as DOMRect;
    });
    windowOf(800);
    await open('en');

    expect(order()).toEqual(['H1', 'H2', 'H2', 'H2', 'ask', 'H2', 'second']);

    windowOf(600);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(order()).toEqual(['H1', 'ask', 'H2', 'H2', 'H2', 'H2', 'second']);

    windowOf(800);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(order()).toEqual(['H1', 'H2', 'H2', 'H2', 'ask', 'H2', 'second']);
  });

  it('keeps watching the ask on the page after it moves up, so a later change in its height is still measured', async () => {
    const watched = new Set<Element>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly mine = new Set<Element>();
        observe(part: Element) {
          this.mine.add(part);
          watched.add(part);
        }
        unobserve(part: Element) {
          this.mine.delete(part);
          watched.delete(part);
        }
        disconnect() {
          for (const part of this.mine) watched.delete(part);
          this.mine.clear();
        }
      },
    );
    const heights: Record<string, { bottom: number; height: number }> = {
      'fp-lead': { bottom: 380, height: 220 },
      'fp-supports': { bottom: 0, height: 220 },
      'fp-ask': { bottom: 0, height: 44 },
    };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const part = Object.keys(heights).find((one) => this.classList.contains(one));
      return { ...(part == null ? { bottom: 0, height: 0 } : heights[part]) } as DOMRect;
    });
    windowOf(800);
    try {
      await open('en');
      expect(watched.has(document.querySelector('.fp-ask')!)).toBe(true);

      windowOf(600);
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      expect(order()).toEqual(['H1', 'ask', 'H2', 'H2', 'H2', 'H2', 'second']);
      expect(watched.has(document.querySelector('.fp-ask')!)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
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

  it('names the founding offer’s last start date in plain text, and is gone from 16 Apr 2027', async () => {
    await open('en');
    const line = screen.getByText(
      /Founding offer for planners whose contract starts on or before/u,
    );
    expect(line.tagName).toBe('P');
    expect(line.closest('a')).toBeNull();
    expect(line.textContent).toContain('15 April 2027');
    cleanup();

    await open('after-offer');
    expect(screen.queryByText(/Founding offer/u)).toBeNull();
    expect(screen.getByRole('link', { name: 'Get started' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Pricing' })).toHaveLength(2);
  });

  it('writes the last start date as Pricing does for the browser, and drops it with Pricing’s offer', async () => {
    await open('en&browser=en-US');

    expect(screen.getByText(/Founding offer/u).textContent).toBe(
      frontWords('en').founding(lastStartDate('en-US')),
    );
    expect(screen.getByText(/Founding offer/u).textContent).toContain('April 15, 2027');
    cleanup();

    await open('fr', frontWords('fr').headline);
    expect(screen.getByText(frontWords('fr').founding(lastStartDate('fr-FR')))).toBeTruthy();
    expect(lastStartDate('fr-FR')).toBe('15 avril 2027');
    expect(foundingLineShows(OFFER.endsBefore - 1)).toBe(true);
    expect(foundingLineShows(OFFER.endsBefore)).toBe(false);
  });

  it('opens on Automatic, in the browser’s language, and comes back to it from a chosen one', async () => {
    await open('fr', frontWords('fr').headline);
    const pill = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Langue' });

    expect(pill.value).toBe('');
    expect([...pill.options].map((one) => one.textContent)).toEqual([
      'Automatique (fr)',
      ...LOCALES.map((one) => one.nativeName),
    ]);

    fireEvent.change(pill, { target: { value: 'en' } });
    expect(screen.getByRole('heading', { level: 1, name: frontWords('en').headline })).toBeTruthy();

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), {
      target: { value: '' },
    });
    expect(screen.getByRole('heading', { level: 1, name: frontWords('fr').headline })).toBeTruthy();
  });

  it('switches its words through the language pill', async () => {
    await open('en');

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), {
      target: { value: 'pt' },
    });

    expect(screen.getByRole('heading', { level: 1, name: frontWords('pt').headline })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Começar' })).toBeTruthy();
  });

  it('ends with Contact, its address to copy, then the three policies and Service status (sc-201508)', async () => {
    await open('en');
    const footer = within(screen.getByRole('contentinfo'));

    expect(
      footer.getAllByRole('link').map((one) => [one.textContent, one.getAttribute('href')]),
    ).toEqual([
      ['Contact', 'mailto:support@soirely.com'],
      ['Terms', '/demo/terms'],
      ['Privacy', '/demo/privacy'],
      ['Refund policy', '/demo/refund-policy'],
      ['Service status', '/status'],
    ]);
    expect(footer.getByText('support@soirely.com').closest('a')).toBeNull();
    const links = within(footer.getByRole('navigation', { name: 'Policies and service status' }));
    expect(links.getAllByRole('link')).toHaveLength(4);
  });

  it('says nothing the AC rules out, in any language', () => {
    const said = JSON.stringify(
      LANGS.map((lang) => frontWords(lang)).map((w) => ({
        ...w,
        founding: w.founding('15 April 2027'),
      })),
    );

    expect(said).not.toMatch(/!/u);
    expect(said).not.toMatch(
      /\bUK\b|United Kingdom|Nigeria|£|€|\$|%|\btrial|\bessai|\bprueba|\bteste\b|couple|venue|corporate|\bAI\b|assistant|trusted/iu,
    );
    for (const w of LANGS.map((lang) => frontWords(lang)))
      expect(w.headline.split(/\s+/u).length, w.headline).toBeLessThanOrEqual(12);
    expect(frontWords('en').headline.split(/\s+/u).length).toBeLessThanOrEqual(8);
    expect(said).not.toMatch(/first|premiers|primeros|primeiros|\btap|\bclick|two presses/iu);
    expect(JSON.stringify(frontWords('en')).match(/press/gu)).toHaveLength(1);
    expect(frontWords('en').line.split(/(?<=\.)\s/u)).toHaveLength(2);
  });
});

describe('the demo against the front page it stands for (#7924)', () => {
  /** The words FrontPageContent prints, in reading order, the founding line aside. */
  function words(): string[] {
    const main = document.getElementById('content')!;
    return [...main.querySelectorAll('h1, .fp-line, h2, .fp-support p, li, .fp-ask-button')]
      .map((one) => one.textContent ?? '')
      .sort();
  }

  async function wordsAt(path: string): Promise<string[]> {
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
    await screen.findByRole('heading', { level: 1 });
    return words();
  }

  it.each(LANGS)('prints what / prints in %s', async (lang) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ currency: 'GBP', sold: false, plans: [], offer: null }),
    );
    await setLanguage(lang);
    try {
      const home = await wordsAt('/');
      cleanup();

      expect(await wordsAt(`/demo/front-page?state=${lang}`)).toEqual(home);
    } finally {
      await setLanguage(null);
    }
  });
});
