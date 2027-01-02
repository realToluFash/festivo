import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LayersContext } from '../../../layers.ts';
import { BillingAccountCard } from './BillingAccountCard.tsx';

const YEAR = new Date().getUTCFullYear();
const JOINS = `${String(YEAR)}-12-14T12:00:00+00:00`;
const LEAVES = `${String(YEAR + 1)}-01-20T12:00:00+00:00`;

function json(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(status: number, code: string, more: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, status, title: 'No', ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const row = (
  id: string,
  name: string,
  more: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  name,
  plan: 'enterprise',
  here: false,
  line: null,
  action: 'paySeparately',
  renews: LEAVES,
  ...more,
});

const IRE = row('ire', 'Ìrè Events', { here: true });
const ACME = row('acme', 'Acme Events');
const LAGOS = row('lagos', 'Lagos Supper Club');

const READ = (organisations: unknown[], add = 'add') => ({
  currency: 'USD',
  timeZone: 'UTC',
  add,
  organisations,
});

const candidate = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id,
  name,
  plan: 'enterprise',
  open: false,
  joinsAt: JOINS,
  price: { amount: 24900, currency: 'USD', interval: 'month' },
  priceHere: { amount: 24900, currency: 'USD', interval: 'month' },
  ...more,
});

const METHOD = {
  currency: 'USD',
  countryCode: 'NG',
  creditBalance: 0,
  paymentMethod: { type: 'card', brand: 'visa', last4: '5556', expiryMonth: 3, expiryYear: 2030 },
  organisations: 3,
};

interface Sent {
  method: string;
  path: string;
  body: unknown;
}

type Answer = (sent: Sent) => Response | Promise<Response>;

function answering(read: Answer, more: Record<string, Answer> = {}) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const one: Sent = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      body: init?.body == null ? null : JSON.parse(String(init.body)),
    };
    sent.push(one);
    if (one.method === 'GET' && url.pathname.endsWith('/account/organisations')) return read(one);
    const key = `${one.method} ${url.pathname.split('/billing/account/')[1] ?? ''}`;
    const answer = more[key];
    if (answer == null) throw new TypeError(`Failed to fetch ${key}`);

    return answer(one);
  });

  return sent;
}

function showing() {
  const host = document.createElement('div');
  document.body.append(host);
  const counted = vi.fn();
  const alone = vi.fn();
  render(
    <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
      <BillingAccountCard
        organisationId="ire"
        account={METHOD as never}
        locale="en"
        onCount={counted}
        onLoading={() => undefined}
        onAlone={alone}
      />
    </LayersContext.Provider>,
  );

  return { counted, alone };
}

const show = () => showing().counted;

const card = () => screen.getByRole('region', { name: 'On this account' });
const names = () =>
  within(card())
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.desk-row-name')?.textContent);

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('On this account (sc-3944)', () => {
  it('lists this organisation first, then the others by name, with what each row offers', async () => {
    answering(() => json(READ([LAGOS, ACME, IRE])));
    const counted = show();

    expect(
      await screen.findByText(
        '3 organisations share this account’s payment method and credits, all in USD.',
      ),
    ).toBeTruthy();
    expect(names()).toEqual(['Ìrè Events', 'Acme Events', 'Lagos Supper Club']);
    expect(within(card()).getByText('This organisation')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay separately for Acme Events…' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add an organisation' })).toBeTruthy();
    await waitFor(() => {
      expect(counted).toHaveBeenLastCalledWith(3);
    });
  });

  it('reads one organisation alone, and shows nothing to press to billing.read', async () => {
    answering(() => json(READ([{ ...IRE, action: null }], 'none')));
    show();

    expect(await screen.findByText('Only this organisation is on this account.')).toBeTruthy();
    expect(within(card()).queryByRole('button')).toBeNull();
  });

  it('says why Add an organisation is not offered', async () => {
    answering(() => json(READ([IRE], 'needsMethod')));
    show();

    expect(
      await screen.findByText('Add a payment method to pay for other organisations here.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add an organisation' })).toBeNull();
  });

  it('draws each row’s line', async () => {
    answering(() =>
      json(
        READ([
          IRE,
          row('odu', 'Oduduwa Weddings', {
            line: { kind: 'joins', at: JOINS },
            action: 'cancelJoin',
          }),
          row('eko', 'Èkó Nights', { line: { kind: 'joinsOpen' }, action: 'cancelJoin' }),
          row('acme', 'Acme Events', { line: { kind: 'leaves', at: LEAVES }, action: 'keep' }),
        ]),
      ),
    );
    const counted = show();

    expect(await screen.findByText('Joins on Dec 14')).toBeTruthy();
    expect(screen.getByText('Joins once its open payment is settled')).toBeTruthy();
    expect(screen.getByText(`Pays separately from Jan 20, ${String(YEAR + 1)}`)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Keep it on this account: Acme Events' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Pay separately: Èkó Nights won’t join' }),
    ).toBeTruthy();
    await waitFor(() => expect(counted).toHaveBeenLastCalledWith(2));
  });

  it('fails on its own, then tries again', async () => {
    let fail = true;
    answering(() => (fail ? problem(500, 'internal') : json(READ([IRE]))));
    show();

    expect(await screen.findByText('On this account did not load.')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Only this organisation is on this account.')).toBeTruthy();
  });

  it('adds an organisation from another currency, naming both prices first', async () => {
    let rows = [IRE, ACME, LAGOS];
    const sent = answering(() => json(READ(rows)), {
      'GET candidates': () =>
        json({
          organisations: [
            candidate('maison', 'Maison Lumière', {
              price: { amount: 22900, currency: 'EUR', interval: 'month' },
            }),
          ],
        }),
      'POST organisations': () => {
        rows = [...rows, row('maison', 'Maison Lumière', { line: { kind: 'joins', at: JOINS } })];

        return json({ line: { kind: 'joins', at: JOINS } }, 201);
      },
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an organisation' }));
    expect(await screen.findByText('Organisations where you also manage billing.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Maison Lumière/u }));

    const ask = await screen.findByRole('alertdialog', {
      name: 'Add Maison Lumière to this account?',
    });
    expect(
      within(ask).getByText('Maison Lumière joins this account on Dec 14, at its next renewal.'),
    ).toBeTruthy();
    expect(within(ask).getByText('Enterprise at EUR 229 a month')).toBeTruthy();
    expect(within(ask).getByText('From Dec 14')).toBeTruthy();
    expect(within(ask).getByText('Enterprise at USD 249 a month')).toBeTruthy();
    expect(
      within(ask).getByText(
        'From then it’s paid with Visa ending 5556, and it uses this account’s credits.',
      ),
    ).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Add Maison Lumière' }));

    expect(await screen.findByText('Maison Lumière joins this account on Dec 14.')).toBeTruthy();
    expect(sent.find((one) => one.method === 'POST')?.body).toEqual({ organisationId: 'maison' });
    await waitFor(() => expect(screen.getByText('Joins on Dec 14')).toBeTruthy());
  });

  it('asks for an organisation billed yearly with its yearly prices', async () => {
    answering(() => json(READ([IRE, ACME, LAGOS])), {
      'GET candidates': () =>
        json({
          organisations: [
            candidate('maison', 'Maison Lumière', {
              price: { amount: 229000, currency: 'EUR', interval: 'year' },
              priceHere: { amount: 249000, currency: 'USD', interval: 'year' },
            }),
            candidate('kola', 'Kola Kitchen', {
              price: { amount: 249000, currency: 'USD', interval: 'year' },
              priceHere: { amount: 249000, currency: 'USD', interval: 'year' },
            }),
          ],
        }),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an organisation' }));
    fireEvent.click(await screen.findByRole('button', { name: /Maison Lumière/u }));
    const ask = await screen.findByRole('alertdialog', {
      name: 'Add Maison Lumière to this account?',
    });
    expect(within(ask).getByText('Enterprise at EUR 2,290 a year')).toBeTruthy();
    expect(within(ask).getByText('Enterprise at USD 2,490 a year')).toBeTruthy();

    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add an organisation' }));
    fireEvent.click(await screen.findByRole('button', { name: /Kola Kitchen/u }));
    const again = await screen.findByRole('alertdialog', {
      name: 'Add Kola Kitchen to this account?',
    });
    expect(within(again).getByText('It stays on Enterprise at USD 2,490 a year.')).toBeTruthy();
  });

  it('adds an organisation on Free at once, and says an empty list', async () => {
    answering(() => json(READ([IRE])), {
      'GET candidates': () =>
        json({
          organisations: [
            candidate('ireti', 'Ireti Studio', {
              plan: 'free',
              joinsAt: null,
              price: null,
              priceHere: null,
            }),
          ],
        }),
      'POST organisations': () => json({ line: null }, 201),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an organisation' }));
    fireEvent.click(await screen.findByRole('button', { name: /Ireti Studio/u }));
    expect(await screen.findByText('Ireti Studio is on Free, so it joins now.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Ireti Studio' }));
    expect(await screen.findByText('Ireti Studio is on this account now.')).toBeTruthy();
  });

  it('says there is nobody to add', async () => {
    answering(() => json(READ([IRE])), {
      'GET candidates': () => json({ organisations: [] }),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an organisation' }));
    expect(
      await screen.findByText('There’s no other organisation where you manage billing.'),
    ).toBeTruthy();
  });

  it.each([
    [
      403,
      'x',
      'Only someone who manages billing in both organisations can add Oduduwa Weddings here. Nothing has changed.',
    ],
    [
      409,
      'already_on_account',
      'Oduduwa Weddings is already on or joining a billing account. Nothing has changed.',
    ],
    [
      409,
      'on_contract',
      'Oduduwa Weddings is now paid by invoice under a contract, so it cannot join this account. Nothing has changed.',
    ],
    [409, 'no_payment_method', 'Add a payment method to pay for other organisations here.'],
    [409, 'open_payment', 'Settle this account’s open payment to add an organisation.'],
  ])('says a refused add (%i %s) in the question', async (status, code, words) => {
    answering(() => json(READ([IRE])), {
      'GET candidates': () => json({ organisations: [candidate('odu', 'Oduduwa Weddings')] }),
      'POST organisations': () => problem(status, code),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an organisation' }));
    fireEvent.click(await screen.findByRole('button', { name: /Oduduwa Weddings/u }));
    const add = await screen.findByRole('button', { name: 'Add Oduduwa Weddings' });
    add.focus();
    fireEvent.click(add);

    expect(await screen.findByText(words)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }));
  });

  it('cancels a join with no question', async () => {
    let rows = [
      IRE,
      row('odu', 'Oduduwa Weddings', { line: { kind: 'joins', at: JOINS }, action: 'cancelJoin' }),
    ];
    answering(() => json(READ(rows)), {
      'DELETE organisations/odu/join': () => {
        rows = [IRE];

        return json(null, 204);
      },
    });
    show();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Pay separately: Oduduwa Weddings won’t join' }),
    );
    expect(
      await screen.findByText('Oduduwa Weddings won’t join this account. Nothing was charged.'),
    ).toBeTruthy();
  });

  it('lets another organisation pay separately, after asking', async () => {
    let rows = [IRE, ACME, LAGOS];
    answering(() => json(READ(rows)), {
      'POST organisations/acme/leave': () => {
        rows = [IRE, { ...ACME, line: { kind: 'leaves', at: LEAVES }, action: 'keep' }, LAGOS];

        return json({ at: LEAVES });
      },
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Pay separately for Acme Events…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Let Acme Events pay separately?' });
    expect(
      within(ask).getByText(
        `From Jan 20, ${String(YEAR + 1)}, its next renewal, Acme Events pays on its own, on Free from that date.`,
      ),
    ).toBeTruthy();
    expect(
      within(ask).getByText('The credits stay on this account, with its balance.'),
    ).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Take Acme Events off this account' }));

    expect(
      await screen.findByText(
        `Acme Events pays separately from Jan 20, ${String(YEAR + 1)}. Until then, nothing changes.`,
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Keep it on this account: Acme Events' }),
      ).toBeTruthy(),
    );
  });

  it('takes an organisation on Free off the account at once, with no date', async () => {
    const IRETI = row('ireti', 'Ireti Studio', { plan: 'free', renews: null });
    let rows = [IRE, ACME, IRETI];
    answering(() => json(READ(rows)), {
      'POST organisations/ireti/leave': () => {
        rows = [IRE, ACME];

        return json({ at: null });
      },
    });
    const { alone } = showing();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Pay separately for Ireti Studio…' }),
    );
    const ask = await screen.findByRole('alertdialog', {
      name: 'Let Ireti Studio pay separately?',
    });
    expect(within(ask).getByText('Ireti Studio pays on its own from now, on Free.')).toBeTruthy();
    expect(within(ask).queryByText(/renewal/)).toBeNull();
    fireEvent.click(
      within(ask).getByRole('button', { name: 'Take Ireti Studio off this account' }),
    );

    expect(await screen.findByText('Ireti Studio now pays separately.')).toBeTruthy();
    await waitFor(() => expect(names()).toEqual(['Ìrè Events', 'Acme Events']));
    expect(
      screen.queryByRole('button', { name: 'Keep it on this account: Ireti Studio' }),
    ).toBeNull();
    expect(alone).not.toHaveBeenCalled();
  });

  it('reads the whole page again when this organisation, on Free, pays separately', async () => {
    const IRETI = row('ireti', 'Ireti Studio', { plan: 'free', here: true });
    let rows = [{ ...IRE, here: false }, IRETI];
    answering(() => json(READ(rows)), {
      'POST organisations/ireti/leave': () => {
        rows = [{ ...IRETI, action: null }];

        return json({ at: null });
      },
    });
    const { alone } = showing();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Pay separately for Ireti Studio…' }),
    );
    const ask = await screen.findByRole('alertdialog', {
      name: 'Let Ireti Studio pay separately?',
    });
    expect(within(ask).getByText('Ireti Studio pays on its own from now, on Free.')).toBeTruthy();
    fireEvent.click(
      within(ask).getByRole('button', { name: 'Take Ireti Studio off this account' }),
    );

    expect(await screen.findByText('Ireti Studio now pays separately.')).toBeTruthy();
    expect(alone).toHaveBeenCalledOnce();
    await waitFor(() => expect(names()).toEqual(['Ireti Studio']));
  });

  it('names the organisations that keep the credits when this one pays separately', async () => {
    answering(() => json(READ([IRE, ACME, LAGOS])));
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Pay separately for Ìrè Events…' }));
    expect(
      await screen.findByText(
        'The credits stay on this account, with Acme Events and Lagos Supper Club, which keep them.',
      ),
    ).toBeTruthy();
  });

  it.each([
    [
      403,
      'x',
      'Only someone who manages billing in Acme Events or in an organisation on this account can do this. Nothing has changed.',
    ],
    [
      409,
      'only_organisation',
      'Acme Events is the only organisation on this account now, so it has no other to pay separately from. Nothing has changed.',
    ],
  ])('says a refused Pay separately (%i)', async (status, code, words) => {
    answering(() => json(READ([IRE, ACME])), {
      'POST organisations/acme/leave': () => problem(status, code),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Pay separately for Acme Events…' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Take Acme Events off this account' }),
    );
    expect(await screen.findByText(words)).toBeTruthy();
  });

  it('keeps it on this account with no question', async () => {
    let rows = [IRE, { ...ACME, line: { kind: 'leaves', at: LEAVES }, action: 'keep' }];
    answering(() => json(READ(rows)), {
      'DELETE organisations/acme/leave': () => {
        rows = [IRE, ACME];

        return json(null, 204);
      },
    });
    show();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Keep it on this account: Acme Events' }),
    );
    expect(
      await screen.findByText(
        `Acme Events stays on this account. Nothing changes on Jan 20, ${String(YEAR + 1)}.`,
      ),
    ).toBeTruthy();
  });

  const PAYER =
    'Only someone who manages billing in an organisation staying on this account can keep Acme Events on it. Nothing has changed.';
  const LEAVER =
    'Only someone who manages billing in Acme Events can keep it on this account. Nothing has changed.';

  it.each([
    [false, undefined, PAYER],
    [true, undefined, LEAVER],
    [false, 'itself', LEAVER],
    [true, 'another', PAYER],
  ])(
    'words a refused Keep for whoever chose Pay separately (leaving side: %s, chosen by %s)',
    async (leaver, chosenBy, words) => {
      const acme = { ...ACME, here: leaver, line: { kind: 'leaves', at: LEAVES }, action: 'keep' };
      answering(() => json(READ([{ ...IRE, here: !leaver }, acme])), {
        'DELETE organisations/acme/leave': () =>
          problem(403, 'billing_manage_required', chosenBy == null ? {} : { chosenBy }),
      });
      show();

      fireEvent.click(
        await screen.findByRole('button', { name: 'Keep it on this account: Acme Events' }),
      );
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.getByText(words)).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: 'Keep it on this account: Acme Events' }),
      ).toBeNull();
    },
  );

  it.each([
    [
      'already_staying',
      [IRE, ACME],
      'Acme Events is already staying on this account. Nothing has changed.',
    ],
    [
      'paid_separately',
      [IRE],
      `Acme Events has paid separately since Jan 20, ${String(YEAR + 1)}. To pay for it here again, use Add an organisation. Nothing has changed.`,
    ],
  ])('says a Keep refused %s, with the card as it now is', async (code, after, words) => {
    let rows: unknown[] = [IRE, { ...ACME, line: { kind: 'leaves', at: LEAVES }, action: 'keep' }];
    answering(() => json(READ(rows)), {
      'DELETE organisations/acme/leave': () => {
        rows = after;

        return problem(409, code, { since: LEAVES });
      },
    });
    show();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Keep it on this account: Acme Events' }),
    );
    expect(await screen.findByText(words)).toBeTruthy();
    await waitFor(() => expect(names()).toHaveLength(after.length));
  });
});
