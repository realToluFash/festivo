import { cleanup, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { CHIP_NAMES } from './featureChip.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';
let fetched: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  fetched = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  const calls = [...fetched.mock.calls];

  fetched.mockRestore();
  expect(calls).toEqual([]);
  cleanup();
});

async function open(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function chipOf(text: string): SVGGElement {
  const chip = [...document.querySelectorAll<SVGGElement>('.rf-chip')].find(
    (one) =>
      [...one.querySelectorAll('text')]
        .map((t) => t.textContent)
        .join('')
        .replace(/ /gu, '') === text.replace(/ /gu, ''),
  );

  if (chip == null) throw new Error(`no chip for ${text}`);
  return chip;
}

describe('a feature’s long name in its chip (sc-112629)', () => {
  it('wraps each of the five names whole, hidden from screen readers', SLOW, async () => {
    await open('rfChipNames');
    for (const name of [CHIP_NAMES.wide, CHIP_NAMES.marks, CHIP_NAMES.spaced]) {
      const chip = chipOf(name);

      expect(Number(chip.dataset.lines)).toBeGreaterThan(1);
      expect(chip.getAttribute('aria-hidden')).toBe('true');
      expect(Number(chip.querySelector('rect')?.getAttribute('width'))).toBeLessThanOrEqual(176);
    }
    expect(chipOf('Cake table').dataset.lines).toBe('1');
    expect(chipOf('Bar').dataset.lines).toBe('1');
    expect(
      screen.getByRole('button', { name: new RegExp(`^${CHIP_NAMES.wide}`, 'u') }),
    ).toBeTruthy();
  });

  it('leaves an Exit’s chip as it was, symbol and word on one line', SLOW, async () => {
    await open('rfChipNames');
    const exits = [...document.querySelectorAll('.rf-chip')].filter(
      (one) => one.querySelector('.rf-glyph') != null,
    );

    expect(exits).toHaveLength(2);
    for (const exit of exits) expect(exit.querySelectorAll('text')).toHaveLength(1);
  });

  it('centres the chip across a 2 m room at 25%, the name whole', SLOW, async () => {
    await open('rfChipTinyRoom');
    const chip = chipOf(CHIP_NAMES.wide);
    const width = Number(chip.querySelector('rect')?.getAttribute('width'));

    expect(width).toBeGreaterThan(25);
    expect(width).toBeLessThanOrEqual(64 + 16 + 1);
  });

  it(
    'draws the chip over the room’s caption where they meet in a 2 m room at 25%',
    SLOW,
    async () => {
      await open('rfChipTinyRoom');
      const chip = chipOf(CHIP_NAMES.wide);
      const rect = chip.querySelector('rect');
      const caption = document.querySelector('.st-room-line');
      const top = Number(rect?.getAttribute('y'));
      const left = Number(rect?.getAttribute('x'));
      const right = left + Number(rect?.getAttribute('width'));
      const line = Number(caption?.getAttribute('y'));

      expect(caption).not.toBeNull();
      expect(top).toBeLessThan(line);
      expect(left).toBeLessThan(Number(caption?.getAttribute('x')) + 40);
      expect(right).toBeGreaterThan(Number(caption?.getAttribute('x')));
      expect(caption?.compareDocumentPosition(chip) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    },
  );

  it('wraps Cake table once it is saved longer', SLOW, async () => {
    await open('rfChipSaved');
    expect(Number(chipOf(CHIP_NAMES.saved).dataset.lines)).toBeGreaterThan(1);
    expect(screen.getByRole('heading', { name: CHIP_NAMES.saved })).toBeTruthy();
  });
});
