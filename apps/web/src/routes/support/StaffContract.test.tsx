import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { atWideWidth } from '../../test-widths.ts';
import { routes } from '../index.tsx';

function signedIn(): void {
  const organisation = membership();
  const session: Session = {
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
    timezone: 'America/New_York',
    waitingFor: null,
    hasPassword: true,
    providers: [],
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

const FORM = {
  organisation: { id: 'org_9', name: 'Ire Events' },
  currency: 'USD',
  catalogueVersion: '2026-10',
  staff: 'Ana Lima',
};

function answering(saved: () => Response, form: () => Response = () => json(FORM)) {
  const sent: { path: string; body: unknown; key: string | null }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    sent.push({
      path,
      body: init?.body == null ? null : JSON.parse(String(init.body)),
      key: new Headers(init?.headers).get('Idempotency-Key'),
    });
    if (path === '/api/support/organisations/org_9/contract') return form();
    if (path === '/api/support/organisations/org_9/contracts') return saved();
    throw new TypeError('Failed to fetch');
  });

  return sent;
}

function open() {
  return render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: ['/support/organisations/org_9/contract'],
      })}
    />,
  );
}

function fill(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  atWideWidth();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('The staff contract form (sc-613)', () => {
  it('sends the term as typed and says the organisation is on Enterprise once Paddle has the invoice', async () => {
    signedIn();
    const sent = answering(() => json({ id: 'c1', startsOn: '2027-10-01' }, 201));
    open();

    const heading = await screen.findByRole('heading', { name: 'Put Ire Events on Enterprise' });
    const addContact = screen.getByRole('button', { name: 'Add another contact' });
    expect(addContact.closest('.desk')).toBe(heading.closest('.ct-staff-page'));
    expect(screen.getByText('The whole-term price before invoice tax.')).toBeTruthy();
    fill('Term starts', '2027-10-01');
    fill('Term ends', '2028-09-30');
    fill('Price for the term, in USD', '24,900');
    fill('Purchase order number', 'PO-2026-0412');
    fill('Email address 1', 'finance@ire.events');
    fill('Reason for this change', 'Renewal signed on 25 August 2027.');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));

    expect(
      await screen.findByText(
        'Ire Events is on Enterprise from October 1, 2027. Paddle has the invoice.',
      ),
    ).toBeTruthy();
    expect(sent.at(-1)?.body).toEqual({
      startsOn: '2027-10-01',
      endsOn: '2028-09-30',
      price: '24,900',
      discount: null,
      discountReason: null,
      paymentTerms: 'net_30',
      purchaseOrder: 'PO-2026-0412',
      billingContacts: ['finance@ire.events'],
      reason: 'Renewal signed on 25 August 2027.',
    });
  });

  it('updates the founding guidance from the configured cutoff and local catalogue as the dates change', async () => {
    signedIn();
    answering(
      () => json({}, 201),
      () =>
        json({
          ...FORM,
          currency: 'GBP',
          foundingOffer: {
            lastStart: '2027-05-16',
            hadContract: false,
            monthlyPrice: 19_900,
            annualPrice: 199_000,
          },
        }),
    );
    open();

    const offer = await screen.findByRole('region', { name: 'Founding offer' });
    expect(offer.getAttribute('aria-live')).toBe('polite');
    expect(offer.textContent).toContain('Enter when the term starts and ends');
    fill('Term starts', '2027-05-16');
    fill('Term ends', '2027-06-15');
    expect(offer.textContent).toContain('Founding offer applies');
    expect(offer.textContent).toContain('£199 for 1 month, before invoice tax.');
    const price = screen.getByLabelText<HTMLInputElement>('Price for the term, in GBP');
    expect(price.value).toBe('');
    fill('Price for the term, in GBP', '2000');

    fill('Term ends', '2028-05-15');
    expect(offer.textContent).toContain('£1,990 for 12 months, before invoice tax.');
    fill('Term starts', '2027-05-17');
    expect(offer.textContent).toContain('No founding offer');
    expect(offer.textContent).toContain(
      'None for this term. Enter the approved whole-term standard price.',
    );
    expect(price.value).toBe('2000');
  });

  it('marks each field the API refused, and says Paddle’s reason when it refuses the invoice', async () => {
    signedIn();
    let saved = () =>
      json(
        {
          type: 'https://soirely.com/errors/validation_failed',
          title: 'Check the form.',
          status: 422,
          violations: [
            {
              propertyPath: 'discount',
              message: 'Enter a discount above 0 and below 100, or leave it empty.',
            },
            { propertyPath: 'billingContacts[0]', message: 'Enter at least one billing contact.' },
          ],
        },
        422,
      );
    answering(() => saved());
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Save the contract' }));
    expect(
      await screen.findByText('Enter a discount above 0 and below 100, or leave it empty.'),
    ).toBeTruthy();
    expect(screen.getByText('Enter at least one billing contact.')).toBeTruthy();
    expect(screen.getByLabelText('Email address 1').getAttribute('aria-invalid')).toBe('true');

    saved = () =>
      json(
        {
          type: 'https://soirely.com/errors/conflict',
          title: 'The billing account has no country for tax.',
          status: 409,
          reason: 'The billing account has no country for tax.',
        },
        409,
      );
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Paddle refused the invoice: The billing account has no country for tax. Nothing was saved.',
    );
  });

  it.each([
    ['a 500', () => json({}, 500)],
    [
      'a 409 with no reason',
      () =>
        json({ type: 'https://soirely.com/errors/conflict', title: 'Conflict.', status: 409 }, 409),
    ],
    [
      'no answer',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  ])(
    'says a save that failed in Soirely after %s can be saved again, and Soirely cancels any invoice it left (sc-121152)',
    async (_, saved) => {
      signedIn();
      answering(saved);
      open();

      await screen.findByText('Put Ire Events on Enterprise');
      fill('Reason for this change', 'Renewal signed on 25 August 2027.');
      fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(
        'Saving did not finish: something went wrong in Soirely, and we cannot tell whether the contract was saved. Save again without changing anything: the contract will not be saved twice. If Paddle issued Ire Events an invoice for a save that did not finish, Soirely cancels it, so nothing is due on it.',
      );
      expect(alert.textContent).not.toMatch(
        /Paddle refused|Nothing was saved|look in Paddle|: \./u,
      );
      expect(screen.getByLabelText<HTMLInputElement>('Reason for this change').value).toBe(
        'Renewal signed on 25 August 2027.',
      );

      fill('Purchase order number', 'PO-2026-0412');
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it('says the invoice was cancelled when the save failed in Soirely after Paddle issued it (sc-121133)', async () => {
    signedIn();
    answering(() =>
      json(
        {
          type: 'https://soirely.com/errors/internal_error',
          title: 'Something went wrong on our side.',
          status: 500,
          invoice: 'cancelled',
        },
        500,
      ),
    );
    open();

    await screen.findByText('Put Ire Events on Enterprise');
    fill('Reason for this change', 'Renewal signed on 25 August 2027.');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Something went wrong in Soirely and the contract was not saved. Paddle had already sent Ire Events the invoice, so it has been cancelled and nothing is due on it: let them know before you save again.',
    );
    expect(alert.textContent).not.toMatch(/Paddle refused/u);
    expect(screen.getByLabelText<HTMLInputElement>('Reason for this change').value).toBe(
      'Renewal signed on 25 August 2027.',
    );

    fill('Purchase order number', 'PO-2026-0412');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends one Idempotency-Key for one set of values, and a new one once a field changes or the form opens again (sc-121133)', async () => {
    signedIn();
    const sent = answering(() => json({ id: 'c1', startsOn: '2027-10-01' }, 201));
    const { unmount } = open();
    const saves = () => sent.filter((one) => one.path.endsWith('/contracts'));

    await screen.findByText('Put Ire Events on Enterprise');
    fill('Term starts', '2027-10-01');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    await screen.findByRole('status');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    await vi.waitFor(() => expect(saves()).toHaveLength(2));
    fill('Reason for this change', 'Renewal signed on 25 August 2027.');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    await vi.waitFor(() => expect(saves()).toHaveLength(3));
    unmount();
    open();
    await screen.findByText('Put Ire Events on Enterprise');
    fill('Term starts', '2027-10-01');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    await vi.waitFor(() => expect(saves()).toHaveLength(4));
    await screen.findByRole('status');

    const [first, again, changed, reopened] = saves().map((one) => one.key);
    expect(first).toMatch(/^[0-9a-f-]{36}$/u);
    expect(again).toBe(first);
    expect(changed).not.toBe(first);
    expect(reopened).not.toBe(changed);
    expect(reopened).not.toBe(first);
  });

  it('answers Not found to anyone without the support billing permission', async () => {
    signedIn();
    answering(
      () => json({}, 500),
      () =>
        json(
          { type: 'https://soirely.com/errors/not_found', title: 'Not found.', status: 404 },
          404,
        ),
    );
    open();

    expect(await screen.findByRole('heading', { level: 1, name: /not/iu })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save the contract' })).toBeNull();
  });

  it('counts the purchase order’s characters from 80, as the person sees them', async () => {
    signedIn();
    answering(() => json({}, 500));
    open();

    await screen.findByText('Put Ire Events on Enterprise');
    fill('Purchase order number', `Ìrè-${'0'.repeat(98)}`);

    expect(screen.getByText('102 of 100 characters · 2 too many')).toBeTruthy();
  });

  it('takes a removed contact’s error away with it and leaves the next contact its own', async () => {
    signedIn();
    answering(() =>
      json(
        {
          type: 'https://soirely.com/errors/validation_failed',
          title: 'Check the form.',
          status: 422,
          violations: [
            { propertyPath: 'billingContacts[1]', message: 'The second address is wrong.' },
            { propertyPath: 'billingContacts[3]', message: 'The fourth address is wrong.' },
          ],
        },
        422,
      ),
    );
    open();

    const add = await screen.findByRole('button', { name: 'Add another contact' });
    for (const [at, address] of ['second', 'third@ire.events', 'fourth'].entries()) {
      fireEvent.click(add);
      fill(`Email address ${String(at + 2)}`, address);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    await screen.findByText('The second address is wrong.');

    fireEvent.click(screen.getByRole('button', { name: 'Remove email address 2' }));

    expect(screen.queryByText('The second address is wrong.')).toBeNull();
    const third = screen.getByLabelText<HTMLInputElement>('Email address 2');
    expect(third.value).toBe('third@ire.events');
    expect(third.getAttribute('aria-invalid')).toBe('false');
    const fourth = screen.getByLabelText<HTMLInputElement>('Email address 3');
    expect(fourth.value).toBe('fourth');
    expect(fourth.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('The fourth address is wrong.')).toBeTruthy();
  });
});
