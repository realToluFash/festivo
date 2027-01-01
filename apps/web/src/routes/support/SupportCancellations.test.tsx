import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { TimeZoneOption } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../api.ts';
import { setLanguage } from '../../i18n/index.ts';
import { __setSessionState } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { atWideWidth } from '../../test-widths.ts';
import { __forgetZoneCities } from '../../zoneCities.ts';
import { routes } from '../index.tsx';

type Json = Record<string, unknown>;

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(
      join(
        import.meta.dirname,
        `../../../../../services/api/tests/Fixtures/SupportBilling/${name}.json`,
      ),
      'utf8',
    ),
  );
}

const CARDS = fixture('cards') as Record<string, Json>;
/** The card and one payment's notice evidence, as SupportCancellationsTest proves the API answers them. */
const { card: CARD, notice: NOTICE } = fixture('cancellations') as {
  card: { purchases: Json[]; cases: Json[] };
  notice: Json;
};
const [CASE] = CARD.cases as [Json];
const [DECEMBER, NOVEMBER] = CARD.purchases as [Json, Json];
const ORG = (CARDS.organisation as { organisation: { id: string } }).organisation.id;
const INVOICE = (CARDS.invoices as { invoices: Json[] }).invoices[0]!;
const ON_CASE = {
  ...INVOICE,
  id: NOVEMBER.invoiceId,
  number: NOVEMBER.number,
  cancellationId: CASE.id,
  notice: NOTICE,
};

const PAYMENTS = 'Payments and invoices';
const CANCELLATIONS = 'Cancellations';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

const refusing = (errors: Record<string, string>) =>
  json(
    {
      type: 'https://soirely.com/errors/validation_failed',
      title: 'Invalid.',
      status: 422,
      violations: Object.entries(errors).map(([propertyPath, message]) => ({
        propertyPath,
        message,
        code: 'validation_failed',
      })),
    },
    422,
  );

type Answer = (body: Json) => Response | Promise<Response>;

const READS: Json = {
  ...CARDS,
  overrides: {
    offered: { limits: [], features: [] },
    window: { first: '2026-12-12', last: '2027-01-10', days: 30 },
    active: [],
    ended: [],
  },
  cancellations: CARD,
  invoices: { ...CARDS.invoices, invoices: [ON_CASE], awaitingRefunds: [] },
};

/** Opens Billing on `reads`, and answers each POST with the function `posts` holds for its path. */
async function open(posts: Record<string, Answer> = {}, reads: Json = {}) {
  const sent: [string, Json][] = [];
  const read: string[] = [];
  const cards = { ...READS, ...reads };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const prefix = `/api/support/organisations/${ORG}/billing`;
    const { pathname } = new URL(String(input));
    if (!pathname.startsWith(prefix)) throw new TypeError('Failed to fetch');
    const path = pathname.slice(prefix.length).replace(/^\//u, '') || 'organisation';
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Json;
      sent.push([path, body]);
      const answer = posts[path];
      if (answer == null) throw new Error(`Nothing answers ${path}`);

      return answer(body);
    }
    read.push(path);

    return path in cards ? json(cards[path]) : json({ status: 404, title: 'Not found.' }, 404);
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/support/organisations/${ORG}/billing`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Billing' });
  await waitFor(() => expect(within(card(CANCELLATIONS)).queryByText(/^Loading/u)).toBeNull());
  await waitFor(() => expect(within(card(PAYMENTS)).queryByText(/^Loading/u)).toBeNull());

  return { sent, times: (path: string) => read.filter((one) => one === path).length };
}

function card(name: string): HTMLElement {
  const section = screen.getByRole('heading', { level: 2, name }).closest('section');
  if (section == null) throw new Error(`No ${name} card`);

  return section;
}

async function ask(on: string, button: string, title: string): Promise<HTMLElement> {
  fireEvent.click(within(card(on)).getByRole('button', { name: button }));

  return screen.findByRole('dialog', { name: title });
}

function type(dialog: HTMLElement, fields: Record<string, string>): void {
  for (const [label, value] of Object.entries(fields))
    fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

function press(dialog: HTMLElement, name: string): void {
  fireEvent.click(within(dialog).getByRole('button', { name }));
}

const recordDialog = async () =>
  ask(CANCELLATIONS, 'Record a cancellation…', 'Record a cancellation');

beforeEach(() => {
  atWideWidth();
  const organisation = membership();
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Ana Lima',
      email: 'ana@soirely.example',
      verified: true,
      complete: true,
      awaiting: null,
      userId: 'u1',
      needsOrganisation: false,
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: 'Africa/Lagos',
      waitingFor: null,
      hasPassword: true,
      providers: [],
    },
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await setLanguage(null);
  __forgetZoneCities();
});

describe('Cancellations in the support console (sc-202823)', () => {
  it('shows an open case with what keeps it open, its dates, its steps and its history', async () => {
    await open();

    const article = within(card(CANCELLATIONS)).getByRole('article', {
      name: 'Solo, monthly · invoice 2026-11-0318',
    });
    const shown = within(article);
    expect(shown.getByText('Open')).toBeTruthy();
    const reasons = shown.getByText('Still open because').parentElement!;
    expect(within(reasons).getAllByRole('listitem')).toHaveLength(4);
    expect(shown.getByText('Nov 9, 2026', { selector: 'strong' })).toBeTruthy();
    expect(shown.getByText('txn_01jdt6x4b8n2q5s7v9y1c3f6h8')).toBeTruthy();
    expect(
      shown.getAllByRole('heading', { level: 4 }).map(({ textContent }) => textContent),
    ).toHaveLength(5);
    expect(article.textContent).not.toMatch(/undefined|null|\{\{|support\.billing/u);
  });

  it('offers only the acts the API allows on the case', async () => {
    await open({}, { cancellations: { ...CARD, cases: [{ ...CASE, acts: ['follow'] }] } });

    const article = within(card(CANCELLATIONS)).getByRole('article');
    expect(
      within(article)
        .getAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(['Record a follow-up…']);
  });

  it.each([
    ['match', ['Match a Paddle refund…']],
    ['none', []],
  ])('offers a settled case only the match the API allows: %s', async (allowed, shown) => {
    const settled = {
      ...CASE,
      standing: 'settled',
      left: [],
      closures: [],
      acts: allowed === 'match' ? ['match'] : [],
    };
    await open({}, { cancellations: { ...CARD, cases: [settled] } });

    const article = within(card(CANCELLATIONS)).getByRole('article');
    expect(within(article).getByText('Settled')).toBeTruthy();
    expect(
      within(article)
        .queryAllByRole('button')
        .map(({ textContent }) => textContent),
    ).toEqual(shown);
    expect(article.querySelectorAll('.sx-foot')).toHaveLength(shown.length);
  });

  it('says there are none, and offers Record only when there is a purchase to record on', async () => {
    await open({}, { cancellations: { purchases: [], cases: [] } });

    expect(within(card(CANCELLATIONS)).queryByRole('button')).toBeNull();
    expect(within(card(CANCELLATIONS)).queryByRole('article')).toBeNull();
    expect(card(CANCELLATIONS).querySelector('.sb-none')?.textContent).not.toBe('');
  });

  it('records a message as typed, says so, and reads both cards again', async () => {
    const { sent, times } = await open({
      'cancellations/question': () => json({ question: null }),
      cancellations: () => json({ told: [{ code: 'recorded', params: {} }] }, 201),
    });

    const dialog = await recordDialog();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Soirely Support/u }));
    type(dialog, {
      Purchase: NOVEMBER.invoiceId as string,
      'Date sent': '2026-11-09',
      'Time sent': '09:15',
      'Time zone': 'Europe/London',
      'Date Soirely received it': '2026-11-10',
      'Time, in UTC': '11:30',
      'Where the message is kept': 'Ticket 1',
    });
    press(dialog, 'Record');

    expect(
      await within(card(CANCELLATIONS)).findByText(
        'Cancellation recorded. It stays open until it is acknowledged, ended and refunded.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent.filter(([path]) => path === 'cancellations')).toEqual([
      [
        'cancellations',
        {
          form: {
            origin: 'soirely',
            purchase: NOVEMBER.invoiceId,
            date: '2026-11-09',
            time: '09:15',
            zone: 'Europe/London',
            gotDate: '2026-11-10',
            gotTime: '11:30',
            keptAt: 'Ticket 1',
          },
        },
      ],
    ]);
    await waitFor(() => expect([times('cancellations'), times('invoices')]).toEqual([2, 2]));
  });

  it('names the zone’s city in the language shown, and keeps the zone and time chosen through a change of language', async () => {
    const { sent } = await open({
      'cancellations/question': () => json({ question: null }),
      cancellations: () => json({ told: [{ code: 'recorded', params: {} }] }, 201),
    });
    vi.spyOn(api, 'timezones').mockImplementation(
      async (language = 'en') =>
        [
          { id: 'Europe/London', city: language === 'en' ? 'London' : 'Londres' },
        ] as TimeZoneOption[],
    );
    const dialog = await recordDialog();
    type(dialog, { 'Date sent': '2026-11-09', 'Time sent': '09:15', 'Time zone': 'Europe/London' });
    const zone = within(dialog).getByLabelText<HTMLSelectElement>('Time zone');
    const readout = () => document.querySelector('.sx-case')?.textContent;
    expect(zone.selectedOptions[0]?.textContent).toBe('London time');
    expect(readout()).toContain('London time');

    for (const [language, line] of [
      ['es', 'Hora de Londres'],
      ['fr', 'Heure de Londres'],
      ['pt', 'Hora de Londres'],
      ['en', 'London time'],
    ] as const) {
      await act(async () => {
        await setLanguage(language);
      });
      await waitFor(() => expect(zone.selectedOptions[0]?.textContent).toBe(line));
      expect(readout()).toContain(line);
      expect(zone.value).toBe('Europe/London');
    }

    press(dialog, 'Record');
    await waitFor(() =>
      expect(sent.find(([path]) => path === 'cancellations')?.[1]).toMatchObject({
        form: { date: '2026-11-09', time: '09:15', zone: 'Europe/London' },
      }),
    );
  });

  it('asks which cancellation the message is for when the API has to be told', async () => {
    const { sent } = await open({
      'cancellations/question': () =>
        json({
          question: {
            number: DECEMBER.number,
            separate: 'offered',
            interval: 'month',
            where: 'uk',
            choices: [
              {
                id: CASE.id,
                number: NOVEMBER.number,
                sent: { date: '2026-11-09', time: '09:15', zone: 'Europe/London' },
                closed: false,
                how: 'charge',
                first: false,
              },
            ],
          },
        }),
      cancellations: () => refusing({ separate: 'Say where that evidence is kept.' }),
    });

    const dialog = await recordDialog();
    type(dialog, { Purchase: DECEMBER.invoiceId as string });
    expect(
      await within(dialog).findByRole('radio', {
        name: /The cancellation of invoice 2026-11-0318/u,
      }),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^A separate cancellation/u }));
    press(dialog, 'Record');

    expect(await within(dialog).findByText('Say where that evidence is kept.')).toBeTruthy();
    expect(sent.at(-1)).toEqual([
      'cancellations',
      { form: { purchase: DECEMBER.invoiceId, belongs: 'separate' } },
    ]);
  });

  it('asks no sending time of a message Paddle has not dated', async () => {
    await open();

    const dialog = await recordDialog();
    expect(within(dialog).getByLabelText('Date sent')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Paddle/u }));
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Not known yet/u }));

    expect(within(dialog).queryByLabelText('Date sent')).toBeNull();
    expect(within(dialog).getByLabelText('Date Paddle told Soirely')).toBeTruthy();
  });

  it('puts each refusal under its field, focuses the first, and clears it once edited', async () => {
    await open({
      cancellations: () =>
        refusing({
          date: 'Enter the date it was sent.',
          keptAt: 'Say where the message is kept.',
        }),
    });

    const dialog = await recordDialog();
    press(dialog, 'Record');

    await within(dialog).findByText('Enter the date it was sent.');
    const date = within(dialog).getByLabelText('Date sent');
    expect(date.getAttribute('aria-invalid')).toBe('true');
    const told = date.getAttribute('aria-describedby')!.split(' ');
    expect(told.map((id) => document.getElementById(id)?.textContent)).toContain(
      'Enter the date it was sent.',
    );
    await waitFor(() => expect(document.activeElement).toBe(date));

    fireEvent.change(date, { target: { value: '2026-11-09' } });
    expect(within(dialog).queryByText('Enter the date it was sent.')).toBeNull();
    expect(within(dialog).getByText('Say where the message is kept.')).toBeTruthy();
  });

  it('keeps the dialog and what was typed when Soirely does not answer', async () => {
    const { times } = await open({
      cancellations: () => Promise.reject(new TypeError('Failed to fetch')),
    });

    const dialog = await recordDialog();
    type(dialog, { 'Where the message is kept': 'Ticket 1' });
    press(dialog, 'Record');

    expect(
      await within(dialog).findByText(
        'Soirely did not answer, so this may not be saved. Press Record again: the same message is never recorded twice.',
      ),
    ).toBeTruthy();
    expect(
      (within(dialog).getByLabelText('Where the message is kept') as HTMLInputElement).value,
    ).toBe('Ticket 1');
    expect(times('cancellations')).toBe(1);
  });

  it('sends an act on its case, and an amount as a plain decimal', async () => {
    const path = `cancellations/${String(CASE.id)}/kept`;
    const { sent } = await open({ [path]: () => json({ told: [{ code: 'kept', params: {} }] }) });

    const dialog = await ask(CANCELLATIONS, 'Record an amount kept…', 'Record an amount kept');
    type(dialog, {
      'Amount kept': '4',
      'Where Paddle’s record of this transaction is kept': 'Ticket 31',
    });
    press(dialog, 'Save');

    expect(await within(card(CANCELLATIONS)).findByText('Recorded an amount kept.')).toBeTruthy();
    expect(sent).toEqual([[path, { form: { amount: '4.00', evidence: 'Ticket 31' } }]]);
  });

  it('says above the fields what the API refuses about one the dialog does not show', async () => {
    const path = `cancellations/${String(CASE.id)}/close`;
    await open(
      { [path]: () => refusing({ legal: 'Say where Legal’s review is kept.' }) },
      {
        cancellations: {
          ...CARD,
          cases: [{ ...CASE, closing: { ...(CASE.closing as Json), legal: false } }],
        },
      },
    );

    const dialog = await ask(CANCELLATIONS, 'Close without a refund…', 'Close without a refund');
    press(dialog, 'Close case');

    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Say where Legal’s review is kept.',
    );
  });
});

describe('Notice evidence on a payment (sc-202823)', () => {
  const PATH = `invoices/${String(NOVEMBER.invoiceId)}/notice-evidence`;

  it('adds evidence, says so, and reads both cards again', async () => {
    const { sent, times } = await open({ [PATH]: () => new Response(null, { status: 204 }) });

    const dialog = await ask(
      PAYMENTS,
      'Notice evidence for invoice 2026-11-0318…',
      'Notice evidence for invoice 2026-11-0318',
    );
    expect(within(dialog).queryByLabelText('Date the buyer received it')).toBeNull();
    type(dialog, { 'What it shows': 'late' });
    type(dialog, {
      'Date the buyer received it': '2026-11-03',
      'Who it is from, and where it is kept': 'Paddle, ticket 9',
      'Date of the evidence': '2026-11-04',
    });
    press(dialog, 'Save');

    expect(
      await within(card(PAYMENTS)).findByText('Notice evidence saved for invoice 2026-11-0318.'),
    ).toBeTruthy();
    expect(sent).toEqual([
      [
        PATH,
        {
          form: {
            kind: 'late',
            on: '2026-11-03',
            source: 'Paddle, ticket 9',
            dated: '2026-11-04',
          },
        },
      ],
    ]);
    await waitFor(() => expect([times('cancellations'), times('invoices')]).toEqual([2, 2]));
  });

  it('corrects the entry that stands, naming it, and never one already corrected', async () => {
    const { sent } = await open({ [PATH]: () => refusing({ wrong: 'Say why it is wrong.' }) });
    const payments = within(card(PAYMENTS));
    expect(payments.getByText('Superseded')).toBeTruthy();
    const correct = payments.getAllByRole('button', { name: /^Correct… /u });
    expect(correct).toHaveLength(1);

    fireEvent.click(correct[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Correct notice evidence' });
    press(dialog, 'Save');

    expect(await within(dialog).findByText('Say why it is wrong.')).toBeTruthy();
    const [standing] = NOTICE.entries as [Json];
    expect(sent).toEqual([[PATH, { form: { corrects: standing.id } }]]);
  });

  it('shows none on a payment that is no Solo or Agency purchase', async () => {
    await open({}, { invoices: CARDS.invoices });

    expect(
      within(card(PAYMENTS)).queryByRole('button', { name: /^Notice evidence for invoice/u }),
    ).toBeNull();
  });
});

describe('A refund on a payment with an open cancellation (sc-202823)', () => {
  const PATH = `invoices/${String(NOVEMBER.invoiceId)}/refunds`;
  const asked = () =>
    json({ id: 'r1', status: 'requested', amount: 1, currency: 'USD', number: NOVEMBER.number });

  it.each([
    [/^The cancellation recorded on it/u, CASE.id],
    [/^Something else/u, null],
  ])('sends what it is for once it is chosen: %s', async (choice, cancellationId) => {
    const { sent } = await open({ [PATH]: asked });

    const dialog = await ask(
      PAYMENTS,
      'Refund invoice 2026-11-0318…',
      'Refund invoice 2026-11-0318',
    );
    type(dialog, { Reason: 'Cancelled, ticket 1' });
    press(dialog, 'Refund');
    expect(await within(dialog).findByText('Choose what it is for.')).toBeTruthy();
    expect(sent).toEqual([]);

    fireEvent.click(within(dialog).getByRole('radio', { name: choice }));
    press(dialog, 'Refund');
    await waitFor(() =>
      expect(sent).toEqual([
        [PATH, { how: 'full', amount: '', reason: 'Cancelled, ticket 1', cancellationId }],
      ]),
    );
  });

  it('asks nothing more, and sends nothing more, on a payment without one', async () => {
    const { sent } = await open(
      { [PATH]: asked },
      {
        invoices: {
          ...CARDS.invoices,
          invoices: [{ ...ON_CASE, cancellationId: null }],
          awaitingRefunds: [],
        },
      },
    );

    const dialog = await ask(
      PAYMENTS,
      'Refund invoice 2026-11-0318…',
      'Refund invoice 2026-11-0318',
    );
    expect(within(dialog).queryByText('What it is for')).toBeNull();
    type(dialog, { Reason: 'Charged twice' });
    press(dialog, 'Refund');
    await waitFor(() =>
      expect(sent).toEqual([[PATH, { how: 'full', amount: '', reason: 'Charged twice' }]]),
    );
  });
});
