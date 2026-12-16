import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { routes } from '../index.tsx';

const TOKEN = 'Q7v4abcdefghijkmnopqrs';

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });
}

const notFound = () =>
  json({ type: 'https://soirely.com/errors/not_found', title: 'Not found', status: 404 }, 404);

const SHARE = {
  kind: 'share',
  share: {
    scope: 'whole',
    event: {
      id: 'e1',
      name: 'Adaeze and Tunde',
      timeZone: 'Europe/London',
      currency: 'GBP',
      cover: null,
    },
    sharedBy: 'Ireti Events',
    updatedAt: '2026-11-03T14:32:00+00:00',
    heads: { coming: 96, ifAllCome: 127, stillToAnswer: 31 },
    days: 3,
    total: { confirmed: '18400.00', potential: '21900.00' },
    notPriced: 0,
    perHead: { confirmed: '191.67', potential: '172.44' },
    category: null,
    payer: null,
    lines: [],
    covers: [],
    payments: null,
  },
};

async function open(answers: (() => Response)[], path = `/b/${TOKEN}`): Promise<string[]> {
  const sent: string[] = [];
  let next = 0;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    if (line !== 'POST /api/budget-shares/page') return json({});
    sent.push(String(init?.body ?? ''));
    const answer = answers[Math.min(next, answers.length - 1)]!;
    next += 1;

    return answer();
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

  return sent;
}

describe('a shared budget, signed out (sc-94)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens the budget with no sign-in and nothing to navigate to', async () => {
    const sent = await open([() => json(SHARE)]);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'The budget for Adaeze and Tunde' }),
    ).not.toBeNull();
    expect(screen.getByText('£18,400 to £21,900')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Print' })).not.toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(JSON.parse(sent[0]!)).toEqual({ token: TOKEN });
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
  });

  it('gives one answer for every link that opens nothing', async () => {
    await open([notFound]);

    expect(
      await screen.findByRole('heading', { name: 'This link does not open anything' }),
    ).not.toBeNull();
  });

  it('asks nothing of the server for a token that cannot be one', async () => {
    const sent = await open([() => json(SHARE)], '/b/short');

    expect(
      await screen.findByRole('heading', { name: 'This link does not open anything' }),
    ).not.toBeNull();
    expect(sent).toEqual([]);
  });

  it('asks for the passphrase, says a wrong one, and opens on the right one', async () => {
    const sent = await open([
      () => json({ kind: 'passphrase', eventName: 'Adaeze and Tunde', wrong: false }),
      () => json({ kind: 'passphrase', eventName: 'Adaeze and Tunde', wrong: true }),
      () => json(SHARE),
    ]);

    expect(
      await screen.findByRole('heading', { name: 'This link asks for a passphrase' }),
    ).not.toBeNull();
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'marigold' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That passphrase is not right. Check it and try again.',
    );
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'marigold-lace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'The budget for Adaeze and Tunde' }),
    ).not.toBeNull();
    expect(sent.map((body) => JSON.parse(body))).toEqual([
      { token: TOKEN },
      { token: TOKEN, passphrase: 'marigold' },
      { token: TOKEN, passphrase: 'marigold-lace' },
    ]);
  });

  it('says when to try again once locked, and to wait without a usable Retry-After', async () => {
    const locked = (headers: Record<string, string>) => () =>
      json(
        { type: 'https://soirely.com/errors/too_many_attempts', title: 'Too many', status: 429 },
        429,
        headers,
      );
    await open([
      () => json({ kind: 'passphrase', eventName: 'Adaeze and Tunde', wrong: false }),
      locked({ 'Retry-After': '900' }),
      locked({}),
    ]);

    await screen.findByRole('heading', { name: 'This link asks for a passphrase' });
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'marigold-lace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /^Too many wrong passphrases have been tried on this link\. Try again at \d{2}:\d{2}\.$/u,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(
      await screen.findByText(
        'Too many wrong passphrases have been tried on this link. Wait a moment, then try again.',
      ),
    ).not.toBeNull();
    expect(screen.getByText('Adaeze and Tunde')).not.toBeNull();
  });
});
