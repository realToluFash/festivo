import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { routes } from '../index.tsx';

const TOKEN = 'tok_ada_0123456789abcdef';

function open(at: string): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new TypeError('offline');
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

describe('the footer of a page opened from a link (sc-48788)', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['the guest’s page', `/i/${TOKEN}`],
    ['a guest’s page whose link does not work', '/i/short'],
    ['Your messages from an email’s link', `/your-messages#${TOKEN}`],
    ['Your messages from a text’s link', `/your-messages/texts#${TOKEN}`],
    ['Your messages from the guest’s page', `/i/${TOKEN}/messages`],
    ['the shared budget', `/b/${TOKEN}`],
  ])('ends %s, its links opening a new tab with no token and no referrer', (_, at) => {
    open(at);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText(`© ${new Date().getFullYear()} Soirely`)).toBeTruthy();

    const terms = within(footer).getByRole('link', { name: 'Terms, opens in a new tab' });
    const privacy = within(footer).getByRole('link', { name: 'Privacy, opens in a new tab' });
    expect(terms.getAttribute('href')).toBe('/terms?lang=en');
    expect(privacy.getAttribute('href')).toBe('/privacy?lang=en');
    for (const link of [terms, privacy]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.textContent).not.toContain(TOKEN);
    }

    const main = screen.getByRole('main');
    expect(main.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
