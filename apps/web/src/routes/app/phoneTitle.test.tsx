import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { cssRule, mediaBlock, stylesheet } from '../../test-styles.ts';
import { routes } from '../index.tsx';

const NARROW = '(width <= 40rem)';
const PARTS = stylesheet(`${import.meta.dirname}/../../components`, 'SettingsParts.css');
const DEMO = stylesheet(`${import.meta.dirname}/../../demo`, 'deskReflow.css');
const PHONE_TITLE = '.shell:not(.fits-phone) .desk-title:not(.vd-desk *)';

afterEach(() => {
  vi.restoreAllMocks();
});

async function titleAt(path: string): Promise<HTMLElement> {
  const organisation = membership();
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake Adeyemi',
      email: 'folake@ire.events',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: 'Europe/London',
      waitingFor: null,
    },
  });
  vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

  return screen.findByRole('heading', { level: 1 });
}

it("gives a desk page's title the demo's size at a phone's width (sc-210692)", () => {
  const product = cssRule(PHONE_TITLE, mediaBlock(NARROW, PARTS)).trim();

  expect(product).toContain('font: var(--typeTitlePhone);');
  expect(product).toBe(
    cssRule('.today.desk:not(.dp-fit) .desk-title', mediaBlock(NARROW, DEMO)).trim(),
  );
});

it.each([
  ['/app/settings/vendors', false],
  ['/app/settings/data-and-control/delete-guest-data', true],
])('%s takes the phone title: %s, as its demo does (sc-210692)', async (path, takes) => {
  const title = await titleAt(path);

  expect(title.matches('.shell .desk-title')).toBe(true);
  expect(title.matches(PHONE_TITLE)).toBe(takes);
});
