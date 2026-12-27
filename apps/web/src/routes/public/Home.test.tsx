import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { routes } from '../index.tsx';

const pricing = {
  currency: 'GBP',
  sold: true,
  plans: [{ plan: 'enterprise', sales: 'contract' }],
  offer: null,
};

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(pricing));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function open(path = '/') {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

describe('The front page signed out (sc-23145)', () => {
  it('offers Sign in in its header, after the language switch', () => {
    open();

    const header = screen.getByRole('banner');
    const signIn = within(header).getByRole('link', { name: 'Sign in' });
    const language = within(header).getByRole('combobox', { name: 'Language' });

    expect(signIn.getAttribute('href')).toBe('/sign-in');
    expect(signIn.getAttribute('target')).toBeNull();
    expect(
      language.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    ['?utm_source=META-B&utm_source=email&fbclid=abc&utm_campaign=x', '?utm_source=meta-b'],
    ['?utm_source=facebook&utm_source=meta', ''],
    ['?utm_source=&utm_source=email', ''],
  ])('keeps only the first allowed source from %s', (search, expected) => {
    open(`/${search}`);

    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Pricing' }).getAttribute('href')).toBe(
      `/pricing${expected}`,
    );
    expect(within(header).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe(
      `/sign-in${expected}`,
    );
    expect(screen.getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe(
      `/register${expected}`,
    );
  });

  it('keeps Get started as its only primary button', () => {
    const { container } = open();

    const primary = container.querySelectorAll('.button-primary');
    expect(primary).toHaveLength(1);
    expect(primary[0]?.textContent).toBe('Get started');
    expect(primary[0]?.getAttribute('href')).toBe('/register');
    expect(screen.getByRole('link', { name: 'Sign in' }).classList.contains('button-primary')).toBe(
      false,
    );
    expect(screen.getByRole('link', { name: 'Service status' }).getAttribute('href')).toBe(
      '/status',
    );
  });
});

describe('The front page in the settled look (sc-23146)', () => {
  it('puts Service status at its foot as a text link, not beside Get started', () => {
    open();

    const footer = screen.getByRole('contentinfo');
    const status = within(footer).getByRole('link', { name: 'Service status' });

    expect(status.classList.contains('link-button')).toBe(true);
    expect(status.classList.contains('button')).toBe(false);
    expect(
      within(screen.getByRole('main')).queryByRole('link', { name: 'Service status' }),
    ).toBeNull();
  });

  it('draws the language switch as a pill naming the language, over the same select', () => {
    open();

    const language = within(screen.getByRole('banner')).getByRole('combobox', {
      name: 'Language',
    });

    expect(language.closest('.language-pill')?.textContent).toContain('English');
    expect(
      within(language)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Automatic (en)', 'English', 'Español', 'Français', 'Português']);
  });

  it('carries no em dash in the line under the tagline', () => {
    open();

    expect(screen.getByRole('main').textContent).not.toContain('—');
  });
});

describe('The guest-list front page (sc-166422)', () => {
  it('shows the approved headings and links directly to Pricing beside Get started', () => {
    open();

    const main = within(screen.getByRole('main'));
    expect(
      main.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent),
    ).toEqual(['The guest list that keeps up']);
    expect(
      main.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      'The answers come to you',
      'The seating plan and the kitchen sheet keep up',
      'The night runs from the same list',
      'Around the guest list',
    ]);
    expect(main.getByRole('link', { name: 'Pricing' }).getAttribute('href')).toBe('/pricing');
    expect(document.title).toBe('Soirely');
  });

  it('shows the Pricing cutoff in plain text through the last day and removes it at UTC midnight', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-04-15T23:59:59Z') });
    const scheduleTimeout = vi.spyOn(window, 'setTimeout');
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ ...pricing, offer: { lastStart: '2027-04-15' } }),
    );
    open();

    const line = await screen.findByText(
      'Founding offer for planners whose contract starts on or before 15 April 2027.',
    );
    expect(line.tagName).toBe('P');
    expect(line.closest('a')).toBeNull();
    const [url, options] = vi.mocked(fetch).mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/pricing\?country=GB$/u);
    expect(new Headers(options?.headers).has('Authorization')).toBe(false);

    // The offer can render before its effect schedules expiry and installs the listener.
    await waitFor(() => expect(scheduleTimeout).toHaveBeenCalledWith(expect.any(Function), 1_000));
    act(() => {
      vi.setSystemTime(new Date('2027-04-16T00:00:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Assert in the same turn as the clock change so the expiry timer cannot satisfy this check.
    expect(screen.queryByText(/Founding offer/u)).toBeNull();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Pricing' }).getAttribute('href'),
    ).toBe('/pricing');
  });

  it('keeps both links when Pricing returns no offer', async () => {
    open();
    const response = await vi.mocked(fetch).mock.results[0]?.value;
    expect(response?.ok).toBe(true);

    const main = within(screen.getByRole('main'));
    expect(main.queryByText(/Founding offer/u)).toBeNull();
    expect(main.getByRole('link', { name: 'Get started' })).toBeTruthy();
    expect(main.getByRole('link', { name: 'Pricing' })).toBeTruthy();
  });
});

describe('The front page’s footer (sc-201508)', () => {
  it('gives Contact with an address to copy, then the policies and Service status', () => {
    open();

    const footer = within(screen.getByRole('contentinfo'));
    const contact = footer.getByRole('link', { name: 'Contact' });
    const address = footer.getByText('support@soirely.com');
    const links = within(
      footer.getByRole('navigation', { name: 'Policies and service status' }),
    ).getAllByRole('link');

    expect(contact.getAttribute('href')).toBe('mailto:support@soirely.com');
    expect(address.closest('a')).toBeNull();
    expect(
      links.map((link) => [
        link.textContent,
        link.getAttribute('href'),
        link.getAttribute('target'),
      ]),
    ).toEqual([
      ['Terms', '/terms', null],
      ['Privacy', '/privacy', null],
      ['Refund policy', '/refund-policy', null],
      ['Service status', '/status', null],
    ]);
  });
});
