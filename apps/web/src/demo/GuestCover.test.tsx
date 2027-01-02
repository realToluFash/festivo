import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { GUEST_COVER_PAGES } from './guestCover.ts';

const tested = config();

async function open(query: string): Promise<HTMLElement> {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guest?${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('banner');

  return document.querySelector('.gp-cover') as HTMLElement;
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
});

afterEach(() => {
  __setConfig(tested);
});

describe('names and details over any cover (sc-203779)', () => {
  it.each(['light', 'dark', 'card', 'cardMoved'])(
    'shows the %s photo and no confetti',
    async (cover) => {
      const card = await open(`state=open&cover=${cover}`);

      expect(card.classList.contains('is-photo')).toBe(true);
      expect(card.querySelector('.gc-art')).not.toBeNull();
      expect(card.querySelector('.gp-piece')).toBeNull();
    },
  );

  it('frames the repositioned card from its top', async () => {
    const card = await open('state=open&cover=cardMoved');

    expect(card.querySelector('.gc-art')?.getAttribute('preserveAspectRatio')).toBe(
      'xMidYMin slice',
    );
  });

  it('falls back to the event’s own colour when the photo does not load, every line kept', async () => {
    const card = await open('state=open&cover=failed');
    fireEvent.error(card.querySelector('.ev-photo') as HTMLElement);

    expect(card.classList.contains('is-photo')).toBe(false);
    expect(card.querySelectorAll('.gp-piece')).toHaveLength(7);
    expect(card.querySelector('.gc-words')?.textContent).toMatch(
      /^You are invitedMaria Fernanda Albuquerque SantosAdaeze & Tunde’s weddingThu, Nov 5\s–\sSat, Nov 7\s· 18:00\s· The Landmark$/u,
    );
  });

  it('keeps the answer’s tag inside the shaded words', async () => {
    const card = await open('state=coming&cover=light');

    expect(card.querySelector('.gc-words .gp-tag')?.textContent).toBe('Coming');
  });

  it('says a long guest name the same way in the cover and at the foot', async () => {
    const card = await open('state=open&cover=card&names=long');
    const name = card.querySelector('.gp-cover-guest')?.textContent ?? '';

    expect(name).toContain('Okonkwo-Williams of Umuahia');
    expect(screen.getByRole('button', { name: new RegExp(name, 'u') })).toBeDefined();
  });

  it.each(['household', 'householdChief', 'householdReturning', 'withYou'])(
    'says the long guest name, and never the sample one, in %s',
    async (state) => {
      await open(`state=${state}&names=long`);

      expect(screen.getAllByText(/Okonkwo-Williams of Umuahia/u).length).toBeGreaterThan(1);
      expect(document.body.textContent).not.toContain('Maria Fernanda');
    },
  );

  it('links each state once', () => {
    const links = GUEST_COVER_PAGES.flatMap((one) => one.states).map((one) => one.to);

    expect(new Set(links).size).toBe(links.length);
  });
});

describe('the shade behind the cover’s words', () => {
  const css = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');
  const INK = [21, 23, 28];
  const lit = (value: number) =>
    value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;
  const luminance = ([r = 0, g = 0, b = 0]: readonly number[]) =>
    0.2126 * lit(r) + 0.7152 * lit(g) + 0.0722 * lit(b);

  it('sets the words white itself, since a photo cover otherwise dims them to 70%', () => {
    expect(css('../components/EventsList.css')).toMatch(
      /\.ev-card\.is-photo,[^}]*color: color-mix\(in srgb, var\(--colorInkOnDark\) 70%/u,
    );
    expect(css('../routes/guest/coverWords.css')).toMatch(
      /^\.gc-words \{[^}]*\n {2}color: var\(--colorInkOnDark\);/mu,
    );
  });

  it('keeps the confetti under the scrim, so no white piece shows through behind a letter', () => {
    expect(css('../routes/guest/coverWords.css')).toMatch(
      /^\.gp-cover \.gp-piece \{[^}]*\n {2}z-index: 0;/mu,
    );
  });

  it('leaves white text 4.5:1 on a pure white photo at the scrim’s lightest', () => {
    const shade = Number(
      /\.gc-words::before[^}]*var\(--colorInk\) (\d+)%/u.exec(
        css('../routes/guest/coverWords.css'),
      )?.[1],
    );
    const scrims = [
      ...css('../components/EventsList.css').matchAll(/var\(--evScrim\) (\d+)%/gu),
      ...['guest.css', '../routes/guest/guestPage.css'].flatMap((file) =>
        [...css(file).matchAll(/is-grey \.ev-scrim \{[^}]*\}/gu)].flatMap(([rule]) => [
          ...rule.matchAll(/var\(--colorInk\) (\d+)%/gu),
        ]),
      ),
    ].map((one) => Number(one[1]));
    const through = (1 - Math.min(...scrims) / 100) * (1 - shade / 100);
    const behind = INK.map((ink) => 255 * through + ink * (1 - through));

    expect(scrims).toHaveLength(9);
    expect(1.05 / (luminance(behind) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
