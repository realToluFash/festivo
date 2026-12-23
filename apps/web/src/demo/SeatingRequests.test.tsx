import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const LEAD = 'A chair with arms, and room beside it for crutches';
const COMPANION = 'Lip-reads, so a seat facing the speeches';
const LONG =
  'Walks with a frame: a clear path from the door and a firm chair with arms that does not fold, please';

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/seating?state=${state}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, { timeout: 8000 });
}

function saidWith(button: HTMLElement): string {
  const id = button.getAttribute('aria-describedby');

  return id == null ? '' : (document.getElementById(id)?.textContent ?? '');
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('what a guest wrote in Access, Other (sc-202198)', () => {
  it(
    'opens under the party picked, each with whose it is, and goes with the pick',
    SLOW,
    async () => {
      await seating('accessPicked');
      const kwame = screen.getByRole('button', { name: /Kwame Mensah \+ 1/u });

      expect(saidWith(kwame)).toBe(
        `Access needsKwame Mensah${LEAD}Guest of Kwame Mensah${COMPANION}`,
      );
      fireEvent.click(screen.getByRole('button', { name: /^Lucía Ortega/u }));
      expect(screen.queryByText(LEAD)).toBeNull();
      expect(screen.queryByText('Access needs')).toBeNull();
    },
  );

  it('names whose it is when only one of the party wrote any', SLOW, async () => {
    await seating('accessPickedOne');

    expect(saidWith(screen.getByRole('button', { name: /Kwame Mensah \+ 1/u }))).toBe(
      `Access needsGuest of Kwame Mensah${COMPANION}`,
    );
  });

  it('is the companion’s own once the lead has a seat', SLOW, async () => {
    await seating('accessCompanion');

    expect(saidWith(screen.getByRole('button', { name: /^Guest of Kwame Mensah/u }))).toBe(
      `Access needs${COMPANION}`,
    );
    expect(screen.queryByText(LEAD)).toBeNull();
  });

  it.each(['accessTable', 'accessRow'])(
    'is said with the person on their own seat’s line, %s',
    SLOW,
    async (state) => {
      await seating(state);

      expect(saidWith(screen.getByRole('button', { name: 'Kwame Mensah' }))).toBe(
        `Access needs${LEAD}`,
      );
      expect(saidWith(screen.getByRole('button', { name: 'Guest of Kwame Mensah' }))).toBe(
        `Access needs${COMPANION}`,
      );
    },
  );

  it(
    'is on each person’s line in the panel of a table selected on the Floor plan',
    SLOW,
    async () => {
      await seating('accessFloor');

      expect(saidWith(screen.getByRole('button', { name: /Seat 1\s*Kwame Mensah/u }))).toBe(
        `Access needs${LEAD}`,
      );
      expect(
        saidWith(screen.getByRole('button', { name: /Seat 2\s*Guest of Kwame Mensah/u })),
      ).toBe(`Access needs${COMPANION}`);
      expect(document.querySelectorAll('.st-asked')).toHaveLength(2);
    },
  );

  it.each([
    ['accessLong', /Kwame Mensah \+ 1/u],
    ['accessLongSeated', /^Kwame Mensah$/u],
  ])('is whole at 100 characters, %s', SLOW, async (state, name) => {
    await seating(state);

    expect(LONG).toHaveLength(100);
    expect(screen.getByText(LONG)).toBeDefined();
    expect(saidWith(screen.getByRole('button', { name }))).toContain(LONG);
  });

  it('is there on a single seat', SLOW, async () => {
    await seating('accessSeat');

    expect(saidWith(screen.getByRole('button', { name: 'Guest of Kwame Mensah' }))).toBe(
      `Access needs${COMPANION}`,
    );
  });

  it.each(['accessNone', 'accessPickedNone', 'accessNoGuests', 'accessReadOnly'])(
    'leaves no text and no label, %s',
    SLOW,
    async (state) => {
      await seating(state);

      expect(document.querySelector('.st-asked')).toBeNull();
      expect(screen.queryByText('Access needs')).toBeNull();
    },
  );
});
