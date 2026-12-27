import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import en from '../i18n/locales/en.json';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Billing' }, FIRST_LOAD);
}

function card(name: string) {
  const section = screen.getByRole('heading', { level: 2, name }).closest('section');
  if (section == null) throw new Error(`no ${name} card`);

  return within(section);
}

const cancellations = () => card('Cancellations');

function type(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

describe('Immediate cancellations on Billing in the support console (sc-202823)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('records one sent to Soirely, open until it is passed on, acknowledged, ended and refunded', async () => {
    await open('cancelEmpty');

    expect(cancellations().getByText('No cancellations recorded.')).toBeDefined();
    fireEvent.click(cancellations().getByRole('button', { name: 'Record a cancellation…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Soirely Support/u }));
    type(dialog, 'Purchase', 'xp');
    type(dialog, 'Date sent', '2026-12-10');
    type(dialog, 'Time sent', '08:40');
    type(dialog, 'Time zone', 'Europe/London');
    type(dialog, 'Date Soirely received it', '2026-12-10');
    type(dialog, 'Time, in UTC', '08:41');
    type(dialog, 'Where the message is kept', 'Support ticket 4311');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));

    const held = cancellations();
    expect(held.getByText('Soirely Support')).toBeDefined();
    expect(held.getByText('10 Dec 2026, 08:40 London time')).toBeDefined();
    expect(held.getByText('24 Dec 2026')).toBeDefined();
    expect(held.getByText('Open')).toBeDefined();
    expect(
      held.getByText('Not passed to Paddle yet. Pass it on the day it arrives.'),
    ).toBeDefined();
  });

  it('settles one sent to Paddle once acknowledged, and opens it again on a date that conflicts', async () => {
    await open('cancelPaddle');

    expect(cancellations().getByText('Open')).toBeDefined();
    fireEvent.click(cancellations().getByRole('button', { name: 'Record the acknowledgement…' }));
    const said = await screen.findByRole('dialog', { name: 'Record the acknowledgement' });
    fireEvent.click(within(said).getByRole('radio', { name: 'Paddle' }));
    type(said, 'Date', '2026-12-10');
    type(said, 'Time, in UTC', '09:30');
    type(said, 'How it was sent', 'email');
    type(said, 'Cancellation date it states', '2026-12-09');
    fireEvent.click(within(said).getByRole('button', { name: 'Save' }));
    expect(cancellations().getByText('Settled')).toBeDefined();
    expect(cancellations().getByText('Not known')).toBeDefined();

    fireEvent.click(cancellations().getByRole('button', { name: 'Record when it was sent…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record when it was sent' });
    type(dialog, 'Date sent', '2026-12-08');
    type(dialog, 'Time zone', 'Europe/London');
    type(dialog, 'Where the evidence is kept', 'Paddle email, ticket 4322');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText('8 Dec 2026, time not known, London time')).toBeDefined();
    expect(cancellations().getByText('22 Dec 2026')).toBeDefined();
    expect(
      cancellations().getByText(
        'The acknowledgement states 9 Dec 2026, not the effective date, 8 Dec 2026.',
      ),
    ).toBeDefined();
  });

  it('closes a late request with its decision, and opens it again on new evidence', async () => {
    await open('cancelClose');

    const dialog = await screen.findByRole('dialog', { name: 'Close without a refund' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Refused as late/u }));
    type(dialog, 'Last day the buyer could cancel', '2026-11-25');
    type(dialog, 'Reason', 'Sent 15 days after the last day');
    type(dialog, 'Where the decision is kept', 'Support ticket 4311');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close case' }));

    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
    expect(cancellations().getByText(/^Last day to cancel 25 Nov 2026/u)).toBeDefined();
    expect(cancellations().queryByText('Still open because')).toBeNull();

    fireEvent.click(cancellations().getByRole('button', { name: 'Reopen on new evidence…' }));
    const again = await screen.findByRole('dialog', { name: 'Reopen on new evidence' });
    type(again, 'What the evidence shows', 'Legal corrected its review');
    fireEvent.click(within(again).getByRole('button', { name: 'Reopen' }));
    expect(within(again).getByText('Enter where it is kept.')).toBeDefined();
    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
    type(again, 'Where it is kept', 'Legal review, ticket 4331');
    fireEvent.click(within(again).getByRole('button', { name: 'Reopen' }));

    expect(cancellations().getByText('Open')).toBeDefined();
    expect(
      cancellations().getByText(
        /^Open again: Legal corrected its review · Legal review, ticket 4331/u,
      ),
    ).toBeDefined();
  });

  it('keeps a case open without notice evidence outside the UK, the EU and the EEA', async () => {
    await open('cancelCloseNoNotice');

    const dialog = await screen.findByRole('dialog', { name: 'Close without a refund' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close case' }));
    expect(within(dialog).getByText(/^Nothing proves the notice arrived\. For a/u)).toBeDefined();
    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText(/^Nothing proves the notice arrived, so the/u)).toBeDefined();
    expect(
      cancellations().getByText('No verified notice, so the last day is not known'),
    ).toBeDefined();
  });

  it('closes a late request from Canada only once Legal’s review confirms the last day', async () => {
    await open('cancelCloseNoReview');

    const dialog = await screen.findByRole('dialog', { name: 'Close without a refund' });
    expect(within(dialog).getByText(/^Needed for a purchase in Canada/u)).toBeDefined();
    const close = () => fireEvent.click(within(dialog).getByRole('button', { name: 'Close case' }));
    close();
    expect(within(dialog).getByText(/^Enter where Legal’s review is kept\./u)).toBeDefined();
    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText('Notice received on time')).toBeDefined();

    type(dialog, 'Where Legal’s review is kept', 'Legal review, ticket 4331');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'It leaves the last day open' }));
    close();
    expect(within(dialog).getByText(/^Legal has to confirm the last day/u)).toBeDefined();
    expect(cancellations().getByText('Open')).toBeDefined();

    fireEvent.click(within(dialog).getByRole('radio', { name: /^It confirms the last day/u }));
    close();
    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
    expect(cancellations().getByText(/Legal’s review: Legal review, ticket 4331/u)).toBeDefined();
  });

  it('corrects the sending date of a late refusal, which opens it again and keeps the first date', async () => {
    await open('cancelSentCorrect');

    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
    const dialog = await screen.findByRole('dialog', { name: 'Correct when it was sent' });
    expect(within(dialog).getByText(/^10 Dec 2026, time not known, London time/u)).toBeDefined();
    type(dialog, 'Date sent', '2026-11-20');
    type(dialog, 'Time zone', 'Europe/London');
    type(dialog, 'Where the evidence is kept', 'Paddle email, ticket 4333');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Enter why it changes.')).toBeDefined();
    type(dialog, 'Why it changes', '10 Dec was the day Paddle told Soirely');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    const held = cancellations();
    expect(held.getByText('Open')).toBeDefined();
    expect(held.getByText('4 Dec 2026')).toBeDefined();
    expect(held.getByText(/^Open again: The buyer sent it on 20 Nov 2026/u)).toBeDefined();
    expect(held.getByText(/was 10 Dec 2026, time not known, London time/u)).toBeDefined();
    expect(held.getByRole('status').textContent).toContain('The case is open again.');
  });

  it.each([
    ['Refunded it', /^Open again: Paddle refunded £39 for this case/u],
    ['Declined it', /^Open again: Paddle declined a refund of £39 for this case/u],
  ])('opens a mistake closure again when Support matches: %s', async (did, history) => {
    await open('cancelClosedMistake');

    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
    fireEvent.click(cancellations().getByRole('button', { name: 'Match a Paddle refund…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Match a Paddle refund' });
    fireEvent.click(within(dialog).getByRole('radio', { name: did }));
    type(dialog, 'Paddle adjustment', 'adj_01jet9m2p4r6t8v1x3z5b7d9f2');
    type(dialog, 'Amount of the refund', '39');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText('Closed before')).toBeDefined();
    expect(cancellations().getByText(history)).toBeDefined();
    expect(cancellations().getByText(/The case is open again\.$/u)).toBeDefined();
  });

  it.each([
    ['cancelReopened', /^Open again: Legal corrected its review/u],
    ['cancelReopenedInTime', /^Open again: The buyer sent it on 10 Dec 2026/u],
    [
      'cancelReopenedNotice',
      /^Open again: .+ last day was 24 Nov 2027 · Paddle email, ticket 4332/u,
    ],
    [
      'cancelReopenedNoNotice',
      /^Open again: Nothing proves the notice arrived now.+Paddle email, ticket 4332/u,
    ],
    ['cancelReopenedSent', /^Open again: The buyer sent it on 20 Nov 2026/u],
    ['cancelReopenedEnded', /^Open again: Paddle ended the plan/u],
    ['cancelReopenedDeclined', /^Open again: Paddle declined a refund/u],
    ['cancelReopenedRefunded', /^Open again: Paddle refunded/u],
  ])('shows the closure and why it opened again: %s', async (state, history) => {
    await open(state);

    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText('Closed before')).toBeDefined();
    expect(cancellations().getByText(history)).toBeDefined();
  });

  it('labels what the notice evidence shows in the product’s words (sc-207349)', async () => {
    await open('cancelReopenedNotice');

    const { reads } = en.support.billing.cancellation.notice;
    expect(card('Payments and invoices').getAllByText(reads)).not.toHaveLength(0);
  });

  it('asks what a refund is for, so one for something else does not stop a mistake closure', async () => {
    await open('cancelSoirely');

    fireEvent.click(
      card('Payments and invoices').getByRole('button', { name: 'Refund invoice 2026-11-0533…' }),
    );
    const refund = await screen.findByRole('dialog', { name: 'Refund invoice 2026-11-0533' });
    type(refund, 'Reason', 'Goodwill, ticket 4302');
    fireEvent.click(within(refund).getByRole('button', { name: 'Refund' }));
    expect(within(refund).getByText('Choose what it is for.')).toBeDefined();
    fireEvent.click(within(refund).getByRole('radio', { name: /^Something else/u }));
    fireEvent.click(within(refund).getByRole('button', { name: 'Refund' }));

    fireEvent.click(cancellations().getByRole('button', { name: 'Close without a refund…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close without a refund' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Recorded by mistake/u }));
    expect(
      within(dialog).getByText(/refund not matched to this case: £39 requested/u),
    ).toBeDefined();
    type(dialog, 'Reason', 'The buyer did not cancel');
    type(dialog, 'Where the decision is kept', 'Support ticket 4311');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close case' }));
    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
  });

  it('refuses to close while a refund is still owed', async () => {
    await open('cancelCloseRefused');

    const dialog = await screen.findByRole('dialog', { name: 'Close without a refund' });
    expect(within(dialog).getByText(/^Paddle has acted on this request/u)).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close case' }));
    expect(screen.getByRole('dialog', { name: 'Close without a refund' })).toBeDefined();
  });

  it('shows what Paddle kept as still owed while Legal waits for its confirmation', async () => {
    await open('cancelKept');

    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText(/£14\.30 is still owed\. Take it back/u)).toBeDefined();
    expect(cancellations().getByText(/^The refund is in full: Legal has not/u)).toBeDefined();
    expect(cancellations().queryByRole('button', { name: /proof for a share/u })).toBeNull();
  });

  it('settles a pending refund only when Paddle confirms it', async () => {
    await open('cancelPending');

    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText('24 Dec 2026')).toBeDefined();
    fireEvent.click(
      card('Payments and invoices').getByRole('button', { name: 'Paddle confirms it' }),
    );
    expect(cancellations().getByText('Settled')).toBeDefined();
    expect(cancellations().getByText(/^Paddle adjustment: adj_/u)).toBeDefined();
  });

  it('keeps a declined refund open, with the money still owed', async () => {
    await open('cancelDeclined');

    expect(
      cancellations().getByText(
        'The purchase: Paddle declined the refund of £39, and £39 is still owed. Take it back to Paddle and tell Legal.',
      ),
    ).toBeDefined();
    expect(cancellations().getByText(/^Told Legal · Ana Lima/u)).toBeDefined();
  });

  it('matches a refund Paddle made itself, without asking for a second', async () => {
    await open('cancelLater');

    fireEvent.click(cancellations().getByRole('button', { name: 'Match a Paddle refund…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Match a Paddle refund' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Refunded it' }));
    type(dialog, 'Paddle adjustment', 'adj_01jev3q5s7u9w2y4a6c8e1g3j5');
    type(dialog, 'Amount of the refund', '39');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(cancellations().getByText('Settled')).toBeDefined();
    expect(card('Payments and invoices').queryByText(/^Refund requested/u)).toBeNull();
  });

  it('matches a refund on a settled case, which stays settled', async () => {
    await open('cancelLater');

    fireEvent.click(
      card('Payments and invoices').getByRole('button', { name: 'Refund invoice 2026-12-0207…' }),
    );
    const refund = await screen.findByRole('dialog', { name: 'Refund invoice 2026-12-0207' });
    type(refund, 'Reason', 'Asked for in Paddle, ticket 4302');
    fireEvent.click(within(refund).getByRole('radio', { name: /^Something else/u }));
    fireEvent.click(within(refund).getByRole('button', { name: 'Refund' }));
    fireEvent.click(
      card('Payments and invoices').getByRole('button', { name: 'Paddle confirms it' }),
    );
    expect(cancellations().getByText('Settled')).toBeDefined();
    expect(cancellations().getByText(/Not matched to this case: £39 refunded/u)).toBeDefined();

    fireEvent.click(cancellations().getByRole('button', { name: 'Match a Paddle refund…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Match a Paddle refund' });
    const listed = within(dialog).getByRole('option', { name: /^£39 refunded/u });
    type(dialog, 'Refund', (listed as HTMLOptionElement).value);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(cancellations().getByText('Settled')).toBeDefined();
    expect(cancellations().queryByText(/Not matched to this case/u)).toBeNull();
    expect(cancellations().queryByRole('button', { name: 'Match a Paddle refund…' })).toBeNull();
  });

  it('offers no match on a settled case with nothing unmatched', async () => {
    await open('cancelSettled');

    expect(cancellations().getByText('Settled')).toBeDefined();
    expect(cancellations().queryByRole('button', { name: 'Match a Paddle refund…' })).toBeNull();
  });

  it('adds a repeat to the case it belongs to, and keeps the first sending time', async () => {
    await open('cancelRepeat');

    expect(cancellations().getAllByRole('heading', { level: 3 })).toHaveLength(1);
    expect(cancellations().getByText('10 Dec 2026, 08:40 London time')).toBeDefined();
    expect(cancellations().getByText(/ticket 4316$/u)).toBeDefined();
  });

  const record = async (purchase: string, given: { date: string; time: string; kept: string }) => {
    fireEvent.click(cancellations().getByRole('button', { name: 'Record a cancellation…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Soirely Support/u }));
    type(dialog, 'Purchase', purchase);
    type(dialog, 'Date sent', given.date);
    type(dialog, 'Time sent', given.time);
    type(dialog, 'Time zone', 'Europe/London');
    type(dialog, 'Date Soirely received it', given.date);
    type(dialog, 'Time, in UTC', '23:00');
    type(dialog, 'Where the message is kept', given.kept);

    return {
      dialog,
      save: () => fireEvent.click(within(dialog).getByRole('button', { name: 'Record' })),
    };
  };
  const cases = () => cancellations().getAllByRole('heading', { level: 3 });
  const REPEATED = { date: '2026-12-10', time: '08:40', kept: 'Support ticket 4311' };
  const SECOND = { date: '2026-12-10', time: '18:20', kept: 'Support ticket 4316' };

  it.each([/^The cancellation of invoice 2026-11-0302/u, /^A separate cancellation/u])(
    'finds a message already recorded when it comes again about a later charge: %s',
    async (answer) => {
      await open('cancelLater');

      const { dialog, save } = await record('xr', REPEATED);
      fireEvent.click(within(dialog).getByRole('radio', { name: answer }));
      save();

      expect(cases()).toHaveLength(1);
      expect(cancellations().getByRole('status').textContent).toBe(
        'This message is already on the cancellation of invoice 2026-11-0302, so nothing changed.',
      );
    },
  );

  it('asks which cancellation another message about a later charge is for, and adds it there', async () => {
    await open('cancelLater');

    const { dialog, save } = await record('xr', SECOND);
    save();
    expect(within(dialog).getByText('Choose which cancellation it is for.')).toBeDefined();
    fireEvent.click(
      within(dialog).getByRole('radio', { name: /^The cancellation of invoice 2026-11-0302/u }),
    );
    save();

    expect(cases()).toHaveLength(1);
    expect(cancellations().getByText(/ticket 4316$/u)).toBeDefined();
    expect(cancellations().getByRole('status').textContent).toBe(
      'Added to the cancellation already recorded for invoice 2026-11-0302. The first sending time is 10 Dec 2026, 08:40 London time.',
    );
  });

  const answer = (dialog: HTMLElement, name: RegExp) =>
    fireEvent.click(within(dialog).getByRole('radio', { name }));
  const SEPARATE = 'Where the evidence of a separate cancellation is kept';
  const recordSeparate = async (given: typeof SECOND) => {
    const { dialog, save } = await record('xr', given);
    answer(dialog, /^A separate cancellation/u);
    type(dialog, SEPARATE, 'Reply to the renewal notice, ticket 4319');
    save();
  };
  const caseOf = (number: string) => {
    const found = cancellations()
      .getByRole('heading', { level: 3, name: new RegExp(number, 'u') })
      .closest('article');
    if (found == null) throw new Error(`no case on ${number}`);

    return within(found);
  };
  const status = () => cancellations().getByRole('status').textContent;
  const startYearly = async () => {
    await open('cancelNewSeparate');
    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  };
  const closeAsMistake = async (number: string) => {
    fireEvent.click(caseOf(number).getByRole('button', { name: 'Close without a refund…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close without a refund' });
    expect(within(dialog).getByText(/use Correct the purchase… instead/u)).toBeDefined();
    answer(dialog, /^Recorded by mistake/u);
    type(dialog, 'Reason', 'It was about the first purchase');
    type(dialog, 'Where the decision is kept', 'Support ticket 4316');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close case' }));
  };
  const correctPurchase = async (number: string, to: string) => {
    fireEvent.click(caseOf(number).getByRole('button', { name: 'Correct the purchase…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct the purchase' });
    const save = () => fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    type(dialog, 'The purchase the message is for', to);
    type(dialog, 'What the evidence shows', 'The message names the first invoice');
    save();
    expect(within(dialog).getByText(/does not change without it\.$/u)).toBeDefined();
    type(dialog, 'Where the evidence is kept', 'Support ticket 4330');
    save();
  };

  it('refuses a separate cancellation of a monthly renewal, and saves nothing', async () => {
    await open('cancelLater');

    const { dialog, save } = await record('xr', SECOND);
    answer(dialog, /^A separate cancellation/u);
    save();
    expect(within(dialog).getByText(/^Invoice 2026-12-0207 is a monthly renewal/u)).toBeDefined();
    expect(within(dialog).queryByLabelText(SEPARATE)).toBeNull();
    expect(cases()).toHaveLength(1);
  });

  it('saves nothing while Support cannot tell, and names the missing evidence', async () => {
    await open('cancelLater');

    const { dialog, save } = await record('xr', SECOND);
    answer(dialog, /^We cannot tell yet/u);
    save();
    expect(within(dialog).getByText(/^Nothing is saved yet\. Missing: evidence of/u)).toBeDefined();
    expect(cases()).toHaveLength(1);
    expect(cancellations().queryByText(/ticket 4316$/u)).toBeNull();
    expect(
      cancellations().getByText(/^The later charge of 10 Dec 2026: £39 is owed/u),
    ).toBeDefined();
  });

  it('records a separate cancellation on evidence: one balance, both cases open, the earlier date', async () => {
    await startYearly();

    const { dialog, save } = await record('xr', { ...SECOND, date: '2026-12-10' });
    answer(dialog, /^A separate cancellation/u);
    save();
    expect(within(dialog).getByText('Enter where the evidence is kept.')).toBeDefined();
    expect(cases()).toHaveLength(1);
    type(dialog, SEPARATE, 'Reply to the renewal notice, ticket 4319');
    save();

    expect(cases()).toHaveLength(2);
    expect(cancellations().queryByText('Settled')).toBeNull();
    expect(cancellations().getAllByText('Open')).toHaveLength(2);
    expect(cancellations().getAllByText(/£390 is owed/u)).toHaveLength(1);
    expect(caseOf('2026-12-0207').getByText(/^The purchase: £390 is owed/u)).toBeDefined();
    expect(
      caseOf('2025-12-0188').getByText(/invoice 2026-12-0207 shows the balance, and this case/u),
    ).toBeDefined();
  });

  it('shows the balance by the first cancellation’s refund date when the separate one came later', async () => {
    await open('cancelSeparate');

    const held = caseOf('2026-12-0207');
    expect(held.getByText('11 Dec 2026, 07:55 London time')).toBeDefined();
    expect(held.getByText(/^24 Dec 2026/u)).toBeDefined();
    expect(held.queryByText(/25 Dec 2026/u)).toBeNull();
    expect(held.getByText(/^The cancellation of invoice 2025-12-0188 came first/u)).toBeDefined();
    expect(caseOf('2025-12-0188').getByText('Open')).toBeDefined();
  });

  it('asks again about a new message once a separate case is closed as a mistake', async () => {
    await startYearly();
    await recordSeparate(SECOND);
    await closeAsMistake('2026-12-0207');
    expect(caseOf('2025-12-0188').getByText(/£390 is owed/u)).toBeDefined();

    const next = { ...SECOND, kept: 'Support ticket 4340' };
    const { dialog, save } = await record('xr', next);
    save();
    expect(within(dialog).getByText('Choose which cancellation it is for.')).toBeDefined();
    expect(
      within(dialog).getByRole('radio', { name: /invoice 2026-12-0207.+Closed without a refund/u }),
    ).toBeDefined();
    answer(dialog, /^The cancellation of invoice 2025-12-0188/u);
    save();

    expect(caseOf('2025-12-0188').getByText(/ticket 4340$/u)).toBeDefined();
    expect(caseOf('2026-12-0207').queryByText(/ticket 4340$/u)).toBeNull();
  });

  it('says a closed case stays closed when a new message is added to it', async () => {
    await open('cancelClosedMistake');

    const { save } = await record('xp', { ...SECOND, kept: 'Support ticket 4340' });
    save();
    expect(cancellations().getByText('Closed without a refund')).toBeDefined();
    expect(status()).toContain('The case is still closed. If this message shows');
  });

  it('moves a message closed on the wrong purchase to the right cancellation', async () => {
    await startYearly();
    await recordSeparate(SECOND);
    await closeAsMistake('2026-12-0207');

    const { save } = await record('xp', SECOND);
    save();
    expect(status()).toBe(
      'This message is already on the cancellation of invoice 2026-12-0207, so nothing changed. If it is for invoice 2025-12-0188, use Correct the purchase… on that case.',
    );

    await correctPurchase('2026-12-0207', 'xp');
    expect(status()).toBe('Moved the message to the cancellation of invoice 2025-12-0188.');
    expect(cases()).toHaveLength(2);
    expect(caseOf('2025-12-0188').getByText('Open')).toBeDefined();
    expect(caseOf('2025-12-0188').getByText(/ticket 4316$/u)).toBeDefined();
    expect(caseOf('2026-12-0207').getByText('Moved')).toBeDefined();
    expect(caseOf('2026-12-0207').getByText(/^Recorded by mistake/u)).toBeDefined();
    expect(
      caseOf('2026-12-0207').queryByRole('button', { name: 'Reopen on new evidence…' }),
    ).toBeNull();
  });

  it.each([
    ['xp', 'This message is already on the case, so nothing changed.'],
    [
      'xr',
      'This message is already on the cancellation of invoice 2026-11-0302, so nothing changed.',
    ],
  ])(
    'finds a moved message on the case that holds it when it is recorded again on %s',
    async (purchase, said) => {
      await open('cancelJoined');

      const { dialog, save } = await record(purchase, SECOND);
      const choice = within(dialog).queryByRole('radio', { name: /^The cancellation of invoice/u });
      if (choice != null) fireEvent.click(choice);
      save();

      expect(status()).toContain(said);
      expect(cases()).toHaveLength(2);
    },
  );

  it('refuses to correct a purchase to one paid for after the buyer wrote', async () => {
    await open('cancelSeparate');

    await correctPurchase('2025-12-0188', 'xr');
    const dialog = screen.getByRole('dialog', { name: 'Correct the purchase' });
    expect(within(dialog).getByText(/so it is a later charge and not the purchase/u)).toBeDefined();
    expect(cancellations().queryByText('Moved')).toBeNull();
  });

  const EARLIER = { date: '2026-12-09', time: '16:05', kept: 'Support ticket 4298' };

  it('refuses a payment taken after the message until the earlier purchase is chosen', async () => {
    await open('cancelNewBefore');

    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    const save = () => fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    save();
    expect(within(dialog).getByText(/so it is a later charge and not the purchase/u)).toBeDefined();
    expect(cancellations().getByText('No cancellations recorded.')).toBeDefined();

    type(dialog, 'Purchase', 'xp');
    save();
    expect(cases()).toHaveLength(1);
    expect(caseOf('2026-11-0302').getByText(/^The purchase: £39 is owed/u)).toBeDefined();
  });

  it('refuses to add an earlier message to a case on a payment taken after it', async () => {
    await open('cancelNewEarlier');
    const opened = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(opened).getByRole('button', { name: 'Cancel' }));

    const { dialog, save } = await record('xr', EARLIER);
    save();
    expect(within(dialog).getByText(/so it is a later charge and not the purchase/u)).toBeDefined();
    expect(cancellations().getByText('Settled')).toBeDefined();
  });

  it('opens a settled case on a sending time before its payment, until the purchase is corrected', async () => {
    await open('cancelNewEarlier');
    const opened = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(opened).getByRole('button', { name: 'Cancel' }));
    expect(cancellations().getByText('Settled')).toBeDefined();

    fireEvent.click(cancellations().getByRole('button', { name: 'Correct when it was sent…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct when it was sent' });
    type(dialog, 'Date sent', '2026-12-09');
    type(dialog, 'Time sent', '16:05');
    type(dialog, 'Time zone', 'Europe/London');
    type(dialog, 'Where the evidence is kept', 'Buyer’s email header, ticket 4330');
    type(dialog, 'Why it changes', '10 Dec was the day Support read it');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(cancellations().getByText('Open')).toBeDefined();
    expect(cancellations().getByText(/Use Correct the purchase… on this case\.$/u)).toBeDefined();
    expect(status()).toBe(
      'Corrected when it was sent, from 10 Dec 2026, 18:20 London time to 9 Dec 2026, 16:05 London time. The case is open again.',
    );

    await correctPurchase('2026-12-0207', 'xp');
    const held = caseOf('2026-11-0302');
    expect(held.queryByText(/Use Correct the purchase… on this case\.$/u)).toBeNull();
    expect(held.getByText(/^The purchase: £39 is owed/u)).toBeDefined();
  });

  it('moves a case on a later message, and keeps the first one and its dates', async () => {
    await open('cancelSentBefore');

    const { dialog, save } = await record('xp', {
      date: '2026-12-10',
      time: '09:00',
      kept: 'Support ticket 4340',
    });
    answer(dialog, /The first message is already on it\. The case moves to invoice 2026-11-0302/u);
    expect(within(dialog).getByText(/^It has to show that this message repeated/u)).toBeDefined();
    type(
      dialog,
      'Where the evidence that links the two messages is kept',
      'Buyer’s reply, ticket 4330',
    );
    save();

    expect(cases()).toHaveLength(1);
    const held = caseOf('2026-11-0302');
    expect(held.getByText('9 Dec 2026, 16:05 London time')).toBeDefined();
    expect(held.getByText(/^23 Dec 2026/u)).toBeDefined();
    expect(held.queryByText(/^The acknowledgement states/u)).toBeNull();
    expect(held.getByText(/10 Dec 2026, 09:00 London time.+ticket 4340$/u)).toBeDefined();
    expect(held.getByText(/A repeat message showed which purchase the case is for/u)).toBeDefined();
    expect(status()).toBe(
      'Added as a repeat message on the cancellation of invoice 2026-12-0207. The case is on invoice 2026-11-0302 now, and the first sending time is 9 Dec 2026, 16:05 London time.',
    );
  });

  const PADDLE_DAY = 'Paddle email, ticket 4318';

  function sentToPaddle(dialog: HTMLElement) {
    answer(dialog, /^Paddle/u);
    answer(dialog, /^The date and time are known/u);
    type(dialog, 'Date sent', '2026-12-10');
    type(dialog, 'Time sent', '');
    type(dialog, 'Date Paddle told Soirely', '2026-12-11');
    type(dialog, 'Time, in UTC', '08:30');
  }

  it('keeps the first sending time when Paddle gives only that day', async () => {
    await open('cancelNewBefore');
    const opened = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(opened).getByRole('button', { name: 'Cancel' }));
    const first = await record('xp', { date: '2026-12-10', time: '18:20', kept: 'Ticket 4298' });
    first.save();

    const { dialog, save } = await record('xp', {
      date: '2026-12-10',
      time: '',
      kept: PADDLE_DAY,
    });
    sentToPaddle(dialog);
    save();

    expect(cases()).toHaveLength(1);
    const held = caseOf('2026-11-0302');
    expect(held.getByText('10 Dec 2026, 18:20 London time')).toBeDefined();
    expect(held.getByText('Not yet')).toBeDefined();
    expect(held.queryByText(/^The later charge/u)).toBeNull();
    expect(status()).toContain('The first sending time is 10 Dec 2026, 18:20 London time.');
  });

  it('keeps a settled case where it is when Paddle gives only the day of its message', async () => {
    await open('cancelNewEarlier');

    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    sentToPaddle(dialog);
    type(dialog, 'Where the message is kept', PADDLE_DAY);
    answer(dialog, /It is on a later payment, and stays there/u);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));

    expect(cases()).toHaveLength(1);
    const held = caseOf('2026-12-0207');
    expect(held.getByText('Settled')).toBeDefined();
    expect(held.getByText('10 Dec 2026, 18:20 London time')).toBeDefined();
  });

  it('moves a settled case to a purchase with no case yet, and opens it again', async () => {
    await open('cancelNewEarlier');
    const opened = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(opened).getByRole('button', { name: 'Cancel' }));

    await correctPurchase('2026-12-0207', 'xp');
    expect(cases()).toHaveLength(1);
    expect(status()).toBe(
      'Corrected the purchase from invoice 2026-12-0207 to invoice 2026-11-0302. The case is open again.',
    );
    expect(caseOf('2026-11-0302').getByText(/^The purchase: £39 is owed/u)).toBeDefined();
    expect(caseOf('2026-11-0302').getByText(/^Was invoice 2026-12-0207/u)).toBeDefined();
  });

  it('moves a settled case to the earlier purchase its message repeated, and opens it again', async () => {
    await open('cancelNewEarlier');

    expect(cancellations().getByText('Settled')).toBeDefined();
    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    const save = () => fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    type(dialog, 'Where the evidence that links the two messages is kept', '');
    save();
    expect(within(dialog).getByText(/The case does not move without it\.$/u)).toBeDefined();
    expect(cancellations().getByText('Settled')).toBeDefined();
    type(
      dialog,
      'Where the evidence that links the two messages is kept',
      'Buyer’s reply, ticket 4330',
    );
    save();

    expect(cases()).toHaveLength(1);
    const held = caseOf('2026-11-0302');
    expect(held.getByText('Open')).toBeDefined();
    expect(held.getByText('9 Dec 2026, 16:05 London time')).toBeDefined();
    expect(held.getByText(/^23 Dec 2026/u)).toBeDefined();
    expect(held.getByText(/^The acknowledgement states 10 Dec 2026, not/u)).toBeDefined();
    expect(held.getByText(/invoice 2026-12-0207 · Refunded$/u)).toBeDefined();
    expect(held.getByText(/ticket 4316$/u)).toBeDefined();
    expect(held.getByText(/^Was invoice 2026-12-0207.+ticket 4330 · Ana Lima/u)).toBeDefined();
    expect(status()).toContain('The case is open again.');
  });

  it('keeps two cases when an earlier message is a cancellation of its own', async () => {
    await open('cancelNewEarlier');

    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    answer(dialog, /^A separate cancellation/u);
    type(dialog, SEPARATE, 'Buyer’s reply, ticket 4330');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));

    expect(cases()).toHaveLength(2);
    expect(cancellations().getAllByText(/£39 is owed/u)).toHaveLength(1);
    expect(caseOf('2026-12-0207').getByText('Settled')).toBeDefined();
  });

  it('adds a repeat on the same purchase without asking which cancellation it is for', async () => {
    await open('cancelLater');

    const { dialog, save } = await record('xp', SECOND);
    expect(within(dialog).queryByText('Which cancellation is it for?')).toBeNull();
    save();

    expect(cases()).toHaveLength(1);
    expect(cancellations().getByRole('status').textContent).toMatch(
      /recorded for this purchase\./u,
    );
  });

  it.each([
    [{ date: '2026-11-20', time: '09:00', kept: 'Support ticket 4200' }, 'Open', true],
    [SECOND, 'Closed without a refund', false],
  ])('says when a repeat opens a late refusal again: %o', async (given, now, isOpenAgain) => {
    await open('cancelClosed');

    const { save } = await record('xp', given);
    save();

    expect(cancellations().getByText(now)).toBeDefined();
    const said = cancellations().getByRole('status').textContent;
    expect(said).toContain('Added to the cancellation already recorded for this purchase.');
    expect(said?.endsWith('The case is open again.')).toBe(isOpenAgain);
  });

  it('moves the plan to Free when Paddle ends it', async () => {
    await open('cancelSoirely');

    expect(card('Subscription').getAllByText('Solo').length).toBeGreaterThan(0);
    fireEvent.click(cancellations().getByRole('button', { name: 'Paddle ends the plan' }));
    expect(card('Subscription').getByText('Free', { selector: 'dd' })).toBeDefined();
    expect(
      cancellations().queryByText('Paddle has not confirmed that the plan has ended.'),
    ).toBeNull();
  });

  it('saves nothing with answers missing, and puts the focus on the first', async () => {
    await open('cancelNew');

    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    expect(within(dialog).getByText('Choose where the buyer sent it.')).toBeDefined();
    expect(document.activeElement).toBe(
      within(dialog).getByRole('radio', { name: /^Soirely Support/u }),
    );
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Paddle/u }));
    expect(within(dialog).queryByText('Choose where the buyer sent it.')).toBeNull();
  });

  it('saves nothing against a purchase that is not on the organisation', async () => {
    await open('cancelUnmatched');

    const dialog = await screen.findByRole('dialog', { name: 'Record a cancellation' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    expect(within(dialog).getByText(/^This purchase is not on this organisation/u)).toBeDefined();
    expect(cancellations().getByText('No cancellations recorded.')).toBeDefined();
  });

  it('records notice evidence on a payment with no cancellation', async () => {
    await open('cancelNotice');

    const name = 'Notice evidence for invoice 2026-11-0533';
    const dialog = await screen.findByRole('dialog', { name });
    type(dialog, 'What it shows', 'late');
    type(dialog, 'Date the buyer received it', '2026-11-30');
    type(dialog, 'Who it is from, and where it is kept', 'Paddle email, ticket 4288');
    type(dialog, 'Date of the evidence', '2026-12-01');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(
      card('Payments and invoices').getByText(/Notice received late, on 30 Nov 2026/u),
    ).toBeDefined();
    expect(cancellations().getByText('No cancellations recorded.')).toBeDefined();
  });

  it('settles a share Paddle kept once the proof is on the case', async () => {
    await open('cancelCoveredNoProof');

    expect(cancellations().getByText('Open')).toBeDefined();
    fireEvent.click(cancellations().getByRole('button', { name: 'Record the proof for a share…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record the proof for a share' });
    type(dialog, 'Where the cancellation information the buyer got is kept', 'Ticket 4326');
    type(dialog, 'Where the buyer’s request to start at once is kept', 'Ticket 4326');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(cancellations().getByText('Settled')).toBeDefined();
  });

  it('corrects a notice entry, keeps it as superseded, and applies the longest limit', async () => {
    await open('cancelNoticeCorrect');

    const dialog = await screen.findByRole('dialog', { name: 'Correct notice evidence' });
    type(dialog, 'What it shows', 'notProven');
    type(dialog, 'Who it is from, and where it is kept', 'Paddle email, ticket 4325');
    type(dialog, 'Date of the evidence', '2026-12-11');
    type(dialog, 'Why the entry is wrong', 'It was about another transaction');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    const payments = card('Payments and invoices');
    expect(payments.getByText('Superseded')).toBeDefined();
    expect(payments.getByText(/^Notice received on time · Paddle email/u)).toBeDefined();
    expect(payments.getByText(/^Corrects “Notice received on time”/u)).toBeDefined();
    expect(
      payments.getByText('No verified notice, so the longest limit applies', { exact: false }),
    ).toBeDefined();
    expect(payments.getAllByRole('button', { name: /^Correct…/u })).toHaveLength(1);
  });

  it('offers Try again when the section does not load', async () => {
    await open('cancelSectionFailed');

    expect(cancellations().getByRole('alert').textContent).toContain('Cancellations did not load.');
    fireEvent.click(cancellations().getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No cancellations recorded.')).toBeDefined();
  });
});
