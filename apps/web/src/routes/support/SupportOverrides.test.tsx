import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { atWideWidth } from '../../test-widths.ts';
import { routes } from '../index.tsx';

const ORG = '0193b3c4-0000-7000-8000-000000000001';
const PREFIX = `/api/support/organisations/${ORG}/billing`;

/** As SupportOverrideController answers a Free organisation on 11 Dec 2026. */
const LIVE_EVENTS = {
  id: 'o4',
  kind: 'limit',
  key: 'live_events',
  planValue: 2,
  value: 4,
  endsOn: '2026-12-18',
  agent: 'Ada Okafor',
  reason: 'Two weddings on 19 Dec, ticket 4210',
  addedAt: '2026-12-10T09:00:00+00:00',
  ended: null,
};

const EMAILS_ENDED = {
  id: 'o2',
  kind: 'limit',
  key: 'email',
  planValue: 2500,
  value: 5000,
  endsOn: '2026-12-20',
  agent: 'Ada Okafor',
  reason: 'Save-the-dates for a gala, ticket 4166',
  addedAt: '2026-12-01T09:00:00+00:00',
  ended: { by: 'Ana Lima', at: '2026-12-09T14:20:00+00:00', reason: 'The gala moved to March' },
};

const OVERRIDES = {
  offered: {
    limits: [
      { key: 'live_events', planValue: 2 },
      { key: 'email', planValue: 2500 },
    ],
    features: ['audit_log'],
  },
  window: { first: '2026-12-12', last: '2027-01-10', days: 30 },
  active: [LIVE_EVENTS],
  ended: [EMAILS_ENDED],
};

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
    timezone: 'Africa/Lagos',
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

interface Sent {
  path: string;
  body: unknown;
}

/** Every other card fails, so only Overrides reads; posts answer with `answer`. */
function answering(answer: (sent: Sent) => Response) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (init?.method === 'POST') {
      const one = { path: path.slice(PREFIX.length), body: JSON.parse(String(init.body)) };
      sent.push(one);

      return answer(one);
    }
    if (path === PREFIX)
      return json({ organisation: { id: ORG, name: 'Ìrè Events' }, staff: 'Ana Lima' });
    if (path === `${PREFIX}/overrides`) return json(OVERRIDES);

    return json({ status: 500 }, 500);
  });

  return sent;
}

async function overridesCard(): Promise<HTMLElement> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/support/organisations/${ORG}/billing`],
      })}
    />,
  );
  const heading = await screen.findByRole('heading', { level: 2, name: 'Overrides' });
  const section = heading.closest('section');
  if (section == null) throw new Error('No Overrides card');
  await within(section).findByText('Active');

  return section;
}

beforeEach(() => {
  atWideWidth();
  signedIn();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await i18next.changeLanguage('en');
});

describe('Overrides on Billing in the support console (sc-147454)', () => {
  it('lists the active override with End now and the ended one with who ended it', async () => {
    answering(() => json({}, 500));
    const card = await overridesCard();

    const rows = within(card).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Live eventsEnd now…Plan’s value 2 · New value 4 · Ends Dec 18, 2026, 23:59 UTCBy Ada Okafor · Reason: Two weddings on 19 Dec, ticket 4210',
      'Emails each monthPlan’s value 2,500 · New value 5,000Ended by Ana Lima · Dec 9, 2026, 14:20 UTC · Reason: The gala moved to March',
    ]);
    expect(within(card).getByRole('button', { name: 'End now: Live events…' })).toBeTruthy();
  });

  it('refuses Add override under each field before it sends anything', async () => {
    const sent = answering(() => json({}, 500));
    const card = await overridesCard();

    fireEvent.click(within(card).getByRole('button', { name: 'Add override…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    const what = within(dialog).getByRole('combobox', { name: 'What' });
    expect(
      within(what)
        .getAllByRole('group')
        .map((group) => group.getAttribute('label')),
    ).toEqual(['Limits', 'Features']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(within(dialog).getByText('Pick what to override.')).toBeTruthy();
    expect(within(dialog).getByText('Enter the new value.')).toBeTruthy();
    expect(within(dialog).getByText('Enter the date it ends.')).toBeTruthy();
    expect(within(dialog).getByText('Enter the reason.')).toBeTruthy();

    fireEvent.change(what, { target: { value: 'limit:email' } });
    fireEvent.change(within(dialog).getByLabelText('New value'), { target: { value: '4.000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Enter a whole number.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('New value'), { target: { value: '2500' } });
    fireEvent.change(within(dialog).getByLabelText('Ends'), { target: { value: '2027-01-20' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Enter more than the plan’s 2,500.')).toBeTruthy();
    expect(
      within(dialog).getByText('Pick a date up to Jan 10, 2027, 30 days from today.'),
    ).toBeTruthy();

    fireEvent.change(what, { target: { value: 'limit:live_events' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('End the active override first.')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('adds an override and shows it at the top of Active', async () => {
    const made = {
      ...LIVE_EVENTS,
      id: 'o5',
      key: 'email',
      planValue: 2500,
      value: 4000,
      endsOn: '2026-12-24',
      agent: 'Ana Lima',
      reason: 'Christmas newsletter, ticket 4252',
    };
    const sent = answering(() => json(made, 201));
    const card = await overridesCard();

    fireEvent.click(within(card).getByRole('button', { name: 'Add override…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'What' }), {
      target: { value: 'limit:email' },
    });
    fireEvent.change(within(dialog).getByLabelText('New value'), { target: { value: '4,000' } });
    fireEvent.change(within(dialog).getByLabelText('Ends'), { target: { value: '2026-12-24' } });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Christmas newsletter, ticket 4252' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(
      await within(card).findByText('Override added. It applies within a minute.'),
    ).toBeTruthy();
    expect(sent).toEqual([
      {
        path: '/overrides',
        body: {
          limit: 'email',
          feature: null,
          value: '4000',
          endsOn: '2026-12-24',
          reason: 'Christmas newsletter, ticket 4252',
        },
      },
    ]);
    expect(within(card).getAllByRole('listitem')[0]?.textContent).toContain(
      'By Ana Lima · Reason: Christmas newsletter, ticket 4252',
    );
  });

  it('reads New value with es grouping in es, and refuses en grouping there (sc-169217)', async () => {
    await i18next.changeLanguage('es');
    const t = (key: string) => i18next.t(`support.billing.overrides.${key}`);
    const sent = answering(() =>
      json({ ...LIVE_EVENTS, id: 'o5', key: 'email', value: 4000 }, 201),
    );
    render(
      <RouterProvider
        router={createMemoryRouter(routes, {
          initialEntries: [`/support/organisations/${ORG}/billing`],
        })}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: t('add') }));
    const dialog = await screen.findByRole('dialog', { name: t('title') });
    fireEvent.change(within(dialog).getByRole('combobox', { name: t('what') }), {
      target: { value: 'limit:email' },
    });
    fireEvent.change(within(dialog).getByLabelText(t('ends')), { target: { value: '2026-12-24' } });
    fireEvent.change(within(dialog).getByLabelText(t('reason')), {
      target: { value: 'Christmas newsletter, ticket 4252' },
    });

    const value = within(dialog).getByLabelText(t('newValue'));
    const submit = within(dialog).getByRole('button', { name: t('verb') });
    fireEvent.change(value, { target: { value: '4,000' } });
    fireEvent.click(submit);
    expect(within(dialog).getByText(t('refused.whole'))).toBeTruthy();
    expect(sent).toEqual([]);

    fireEvent.change(value, { target: { value: '4.000' } });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(sent.map((one) => (one.body as { value: string }).value)).toEqual(['4000']),
    );
  });

  it('offers a feature as On, with nothing to type', async () => {
    answering(() => json({}, 500));
    const card = await overridesCard();

    fireEvent.click(within(card).getByRole('button', { name: 'Add override…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'What' }), {
      target: { value: 'feature:audit_log' },
    });

    expect(within(dialog).queryByRole('textbox', { name: 'New value' })).toBeNull();
    expect(
      within(dialog).getByText('The plan has it Off. An override only turns a feature on.'),
    ).toBeTruthy();
  });

  it('ends an override now once a reason is given', async () => {
    const done = {
      ...LIVE_EVENTS,
      ended: { by: 'Ana Lima', at: '2026-12-11T10:42:00+00:00', reason: 'Wedding moved' },
    };
    const sent = answering(() => json(done));
    const card = await overridesCard();

    fireEvent.click(within(card).getByRole('button', { name: 'End now: Live events…' }));
    const ask = await screen.findByRole('alertdialog', {
      name: 'End the Live events override now?',
    });
    fireEvent.click(within(ask).getByRole('button', { name: 'End it now' }));
    expect(within(ask).getByText('Enter the reason.')).toBeTruthy();
    expect(sent).toEqual([]);

    fireEvent.change(within(ask).getByLabelText('Reason'), { target: { value: 'Wedding moved' } });
    fireEvent.click(within(ask).getByRole('button', { name: 'End it now' }));

    expect(
      await within(card).findByText(
        'Override ended. The plan’s value applies again within a minute.',
      ),
    ).toBeTruthy();
    expect(sent).toEqual([{ path: '/overrides/o4/end', body: { reason: 'Wedding moved' } }]);
    await waitFor(() => expect(within(card).getByText('No active override.')).toBeTruthy());
  });
});
