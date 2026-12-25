import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { type MessagesState, NEW_MESSAGE, plainOf, resetInbox } from './messages.ts';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';
import { NOTE } from './messagesInvite.ts';
import { ANSWER_MS } from './Messages.tsx';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const ONE_OF_FOUR = 'SMS reaches 1 of 4 · 3 in countries we can’t text';
const RYAN = 'Ryan Cole · SMS unavailable (United States)';
const FAILED = 'We could not check who this message can reach.';
const SEND = 'Send to 4 people';
const NOBODY_MATCHES = 'Nobody matches these conditions, so there is no one to send it to.';
const NO_INVITATION =
  'None of the 4 guests can be reached. Add an email address for them in Guests.';

async function open(state: MessagesState, locale?: string): Promise<HTMLElement> {
  const search = `?state=${state}${locale == null ? '' : `&locale=${locale}`}`;

  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/messages${search}`],
      })}
    />,
  );

  const check = await screen.findByRole('alertdialog', {}, WAIT);

  await waitFor(() => expect(document.activeElement).toBe(heading()), WAIT);

  return check;
}

const heading = () => document.querySelector('[data-focus="check"]');
const inCheck = (name: string) =>
  within(screen.getByRole('alertdialog')).getByRole('checkbox', { name });
const inHead = (name: string) =>
  screen.getAllByRole('checkbox', { name }).find((one) => one.closest('header') != null)!;
const pillsOf = (check: HTMLElement) =>
  [...check.querySelectorAll('.mg-pills > li')].map((pill) => pill.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function tick(name: string): void {
  inCheck(name).focus();
  fireEvent.click(inCheck(name));
}

function pickTo(name: RegExp): void {
  if (screen.queryByRole('radio', { name }) == null)
    fireEvent.click(document.querySelector('[data-focus="to-chip"]')!);
  fireEvent.click(screen.getByRole('radio', { name }));
}

function draftField(): string {
  const field = document.querySelector<HTMLElement>('[data-focus="body"]');

  return field instanceof HTMLTextAreaElement ? field.value : (field?.textContent ?? '');
}

/** Without the demo's own note of the hour it is read at. */
function wordsOf(part: Element): string {
  const own = part.cloneNode(true) as HTMLElement;

  own.querySelector('.mg-sms-clock')?.remove();

  return own.textContent;
}

const FLOWS = [
  {
    flow: 'a new message',
    prefix: 'messageRecheck',
    actions: [SEND, 'Later…'],
    reached: 4,
    draft: plainOf(NEW_MESSAGE.body),
  },
  { flow: 'an invitation', prefix: 'inviteRecheck', actions: [SEND], reached: 3, draft: NOTE },
] as const;

type Opening =
  '' | 'Held' | 'HeldFails' | 'Zero' | 'Failed' | 'FailedAgain' | 'TimedOut' | 'TimedOutAgain';

describe.each(FLOWS)(
  'The send check of $flow (sc-204340)',
  ({ prefix, actions, reached, draft }) => {
    const reachedSend = `Send to ${reached} people`;
    const reachedActions = actions.map((name) => (name === SEND ? reachedSend : name));
    const send = () => screen.getByRole('button', { name: reachedSend });
    const openAt = (opening: Opening, locale?: string) => open(`${prefix}${opening}`, locale);

    function expectNothingKnown(check: HTMLElement): void {
      const card = within(check);

      expect(wordsOf(check)).not.toMatch(/reache[sd]|credits?|waits|can’t be|(Email|SMS) · /u);
      expect(document.querySelector('.mg-to-head')?.textContent).not.toContain('SMS reaches');
      expect(card.queryByRole('button', { name: /^See all|without/u })).toBeNull();
      expect(card.getByText('Sending to 4 people cannot be undone.')).toBeDefined();
      for (const name of actions)
        expect(card.getByRole('button', { name }).getAttribute('aria-disabled')).toBe('true');
    }

    function expectActionsRefuse(check: HTMLElement, why: string): void {
      for (const name of actions) {
        const button = within(check).getByRole('button', { name });
        const reason = document.getElementById(button.getAttribute('aria-describedby') ?? '');

        expect(reason?.textContent).toContain(why);
        button.focus();
        expect(document.activeElement).toBe(button);
        fireEvent.click(button);
        expect(screen.getByRole('alertdialog')).toBe(check);
        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
        expect(screen.queryByRole('dialog', { name: 'When it goes' })).toBeNull();
      }
    }

    function expectOneOfFour(check: HTMLElement): void {
      expect(check.textContent).toContain(ONE_OF_FOUR);
      expect(check.textContent).toContain(RYAN);
      expect(within(check).getByText(/^Texts use \d+ credits?\./u)).toBeDefined();
      expect(
        within(check).getByText('The text to 1 person waits until 09:00, their time.'),
      ).toBeDefined();
      expect(document.querySelector('.mg-to-head')?.textContent).toContain(ONE_OF_FOUR);
      expect(
        within(check).getByText(`Sending to ${reached} people cannot be undone.`),
      ).toBeDefined();
      expect(within(check).queryByText('Checking…')).toBeNull();
      for (const name of reachedActions)
        expect(within(check).getByRole('button', { name }).getAttribute('aria-disabled')).toBe(
          'false',
        );
    }

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      __setConfig({ ...tested, environment: 'development' });
      resetSample();
      resetInbox();
    });

    afterEach(() => {
      cleanup();
      vi.useRealTimers();
    });

    it(
      'hides what the last check said, and refuses to send, until this one answers',
      SLOW,
      async () => {
        const check = await openAt('Held');

        expect(check.textContent).toContain('Sade Okafor');
        tick('SMS');
        expect(document.activeElement).toBe(inCheck('SMS'));
        expect(inCheck('Email').getAttribute('aria-checked')).toBe('true');
        expect(within(check).getByText('Checking…').closest('[role="status"]')).not.toBeNull();
        expectNothingKnown(check);
        expectActionsRefuse(check, 'Checking…');
        await pass(3000);
        expectNothingKnown(check);

        inCheck('SMS').focus();
        press('Let check 1 through');
        expectOneOfFour(check);
        expect(document.activeElement).toBe(inCheck('SMS'));
      },
    );

    it('checks again from the channels above the draft too', SLOW, async () => {
      const check = await openAt('Held');

      fireEvent.click(inHead('SMS'));
      expectNothingKnown(check);
      press('Let check 1 through');
      expectOneOfFour(check);
    });

    it('keeps the check pending when Send is pressed from the held draft', SLOW, async () => {
      const check = await openAt('Held');

      tick('SMS');
      fireEvent.keyDown(document.querySelector('[data-focus="body"]')!, {
        key: 'Enter',
        metaKey: true,
      });
      expectNothingKnown(check);
      expect(within(check).getByText('Checking…')).toBeDefined();
    });

    it('opens a new check after Change it, whatever the last one still owes', SLOW, async () => {
      await openAt('TimedOut');
      tick('SMS');
      press('Change it');
      press('Send');

      const check = await screen.findByRole('alertdialog', {}, WAIT);

      expectOneOfFour(check);
      await pass(COUNT_TIMES_OUT_MS + 100);
      expectOneOfFour(check);
      expect(within(check).queryByRole('alert')).toBeNull();
    });

    it.each(['Held', 'HeldFails'] as const)(
      'ignores an earlier answer in both orders, in %s',
      SLOW,
      async (opening) => {
        const check = await openAt(opening);

        tick('SMS');
        tick('SMS');
        press('Let check 1 through');
        expectNothingKnown(check);
        expect(within(check).getByText('Checking…')).toBeDefined();
        expect(within(check).queryByRole('alert')).toBeNull();
        press('Let check 2 through');
        expect(check.textContent).not.toContain('SMS reaches');
        expect(send().getAttribute('aria-disabled')).toBe('false');

        cleanup();
        resetInbox();

        const again = await openAt(opening);

        tick('SMS');
        tick('SMS');
        press('Let check 2 through');
        const said = again.textContent;

        press('Let check 1 through');
        expect(again.textContent).toBe(said);
        expect(within(again).queryByRole('alert')).toBeNull();
        expect(send().getAttribute('aria-disabled')).toBe('false');
      },
    );

    it.each([
      ['Failed', 1, COUNTING_MS],
      ['FailedAgain', 2, COUNTING_MS],
      ['TimedOut', 1, COUNT_TIMES_OUT_MS],
      ['TimedOutAgain', 2, COUNT_TIMES_OUT_MS],
    ] as const)(
      'says the check was lost, and Try again keeps the draft and focus, in %s',
      SLOW,
      async (opening, times, ms) => {
        const check = await openAt(opening);

        tick('SMS');
        await pass(ms - 100);
        expect(within(check).queryByRole('alert')).toBeNull();
        await pass(200);
        expect(document.activeElement).toBe(inCheck('SMS'));

        for (let lost = 1; lost <= times; lost += 1) {
          expect(within(check).getByRole('alert').textContent).toContain(FAILED);
          expect(within(check).queryByText('Checking…')).toBeNull();
          expectNothingKnown(check);
          expectActionsRefuse(check, FAILED);

          const again = within(check).getByRole('button', { name: 'Try again' });

          again.focus();
          fireEvent.click(again);
          expect(within(check).queryByRole('alert')).toBeNull();
          expect(within(check).getByText('Checking…')).toBeDefined();
          await waitFor(() => expect(document.activeElement).toBe(heading()), WAIT);
          if (lost < times) await pass(ms + 100);
        }

        await pass(COUNTING_MS + 100);
        expectOneOfFour(check);
        expect(document.activeElement).toBe(heading());
        expect(draftField()).toBe(draft);
      },
    );

    it(
      'ignores the timed-out check’s own answer, and clears the error for new channels',
      SLOW,
      async () => {
        const check = await openAt('TimedOut');

        tick('SMS');
        await pass(COUNT_TIMES_OUT_MS + 100);
        press('Let check 1 through');
        expect(within(check).getByRole('alert').textContent).toContain(FAILED);
        expectNothingKnown(check);

        tick('SMS');
        expect(within(check).queryByRole('alert')).toBeNull();
        await pass(COUNTING_MS + 100);
        expect(check.textContent).not.toContain('SMS reaches');
        expect(send().getAttribute('aria-disabled')).toBe('false');
      },
    );

    it('checks again for the guests left when To changes while one is pending', SLOW, async () => {
      const check = await openAt('Held');

      tick('SMS');
      press('Remove Grace Mensah');
      press('Let check 1 through');
      expect(within(check).getByText('Checking…')).toBeDefined();
      press('Let check 2 through');
      expect(check.textContent).not.toContain('SMS reaches 1 of 4');
      expect(
        within(check).getByRole('button', { name: `Send to ${reached - 1} people` }),
      ).toBeDefined();
    });

    it.each([
      ['Failed', COUNTING_MS],
      ['TimedOut', COUNT_TIMES_OUT_MS],
    ] as const)(
      'stays open without a number for new guests in To, until they are counted, in %s',
      SLOW,
      async (opening, ms) => {
        const check = await openAt(opening);
        const card = within(check);
        const uncounted = actions.map((name) => (name === SEND ? 'Send' : name));
        const expectNoNumber = (why: string) => {
          expect(card.getByText('Sending cannot be undone.')).toBeDefined();
          expect(wordsOf(check)).not.toMatch(/\d/u);
          for (const name of uncounted) {
            const action = card.getByRole('button', { name });
            const reason = document.getElementById(action.getAttribute('aria-describedby') ?? '');

            expect(action.getAttribute('aria-disabled')).toBe('true');
            expect(reason?.textContent).toContain(why);
          }
        };

        pickTo(/^Hasn’t replied/u);
        expectNoNumber('Checking…');
        await pass(ms + 100);
        expect(card.getByRole('alert').textContent).toContain(FAILED);
        if (prefix === 'inviteRecheck') expectNoNumber(FAILED);
        else expect(card.getByRole('button', { name: /^Send to \d/u })).toBeDefined();

        press('Try again');
        await pass(COUNTING_MS + 100);
        expect(card.queryByRole('alert')).toBeNull();
        expect(card.getByText(/^Sending to \d+ people cannot be undone\.$/u)).toBeDefined();
        expect(
          card.getByRole('button', { name: /^Send to \d+ people$/u }).getAttribute('aria-disabled'),
        ).toBe('false');
      },
    );

    it.each(['', 'Held', 'Failed'] as const)(
      'closes and keeps the draft when nobody is left in To, in "%s"',
      SLOW,
      async (opening) => {
        await openAt(opening);
        tick('SMS');
        await pass(COUNTING_MS + 100);
        pickTo(/^Hasn’t replied/u);
        pickTo(/^Choose guests/u);
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(draftField()).toBe(draft);
      },
    );

    it.each(['', 'Held', 'Failed', 'TimedOut'] as const)(
      'closes, says why and keeps the draft when the conditions in To match nobody, in "%s"',
      SLOW,
      async (opening) => {
        await openAt(opening);
        pickTo(/^Hasn’t replied/u);
        press('Add a condition');
        press('Has replied');
        await pass(COUNTING_MS + 100);
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.getByText(NOBODY_MATCHES).closest('[role="alert"]')).not.toBeNull();
        expect(screen.queryByRole('button', { name: /^Send to/u })).toBeNull();
        expect(draftField()).toBe(draft);
        await pass(COUNT_TIMES_OUT_MS + 100);
        expect(screen.queryByRole('alertdialog')).toBeNull();
        press('Send');
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.getByText(NOBODY_MATCHES)).toBeDefined();
      },
    );

    it(
      'stays open when Send is pressed by keyboard before the new To is counted',
      SLOW,
      async () => {
        const check = await openAt('Held');
        const pressSend = () =>
          fireEvent.keyDown(document.querySelector('[data-focus="body"]')!, {
            key: 'Enter',
            ctrlKey: true,
          });

        pickTo(/^Hasn’t replied/u);
        pressSend();
        expect(screen.getByRole('alertdialog')).toBe(check);
        expect(within(check).getByText('Checking…')).toBeDefined();
        for (const name of actions.map((one) => (one === SEND ? 'Send' : one)))
          expect(within(check).getByRole('button', { name })).toBeDefined();

        pickTo(/^All guests/u);
        await pass(COUNTING_MS + 100);
        press('Let check 1 through');
        expect(within(check).getByText('Checking…')).toBeDefined();
        press('Let check 2 through');
        expect(within(check).queryByText('Checking…')).toBeNull();
        expect(screen.getByRole('alertdialog')).toBe(check);
      },
    );

    it('checks nothing again when To keeps the same guests under a name', SLOW, async () => {
      const check = await openAt('Held');

      pickTo(/^Hasn’t replied/u);
      press('Let check 1 through');
      await pass(COUNTING_MS + 100);

      const said = wordsOf(check);

      expect(said).toMatch(/Sending to \d+ people cannot be undone\./u);
      press('Save this audience');
      fireEvent.change(screen.getByRole('textbox', { name: 'Name this audience' }), {
        target: { value: 'Still to reply' },
      });
      press('Save audience');
      expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Still to reply' }).checked).toBe(
        true,
      );
      expect(wordsOf(check)).toBe(said);
      press('More actions for Still to reply');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }));
      press('Delete saved audience');
      expect(screen.queryByRole('radio', { name: 'Still to reply' })).toBeNull();
      expect(wordsOf(check)).toBe(said);
      expect(screen.queryByRole('button', { name: 'Let check 2 through' })).toBeNull();
    });

    it('sends once after a mixed check', SLOW, async () => {
      const check = await openAt('');

      tick('SMS');
      await pass(COUNTING_MS + 100);
      expectOneOfFour(check);
      press(reachedSend);
      expect(await screen.findAllByRole('button', { name: 'Cancel' }, WAIT)).toHaveLength(1);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it.each([
      ['es', 'Comprobando…', 'No se ha podido comprobar a quién puede llegar este mensaje.'],
      ['fr', 'Vérification…', 'Impossible de vérifier qui peut recevoir ce message.'],
      ['pt', 'A verificar…', 'Não foi possível verificar a quem pode chegar esta mensagem.'],
    ])('says both in %s', SLOW, async (locale, checking, failed) => {
      const check = await openAt('Failed', locale);

      tick('SMS');
      expect(within(check).getByText(checking).closest('[lang]')?.getAttribute('lang')).toBe(
        locale,
      );
      await pass(COUNTING_MS + 100);
      expect(within(check).getByRole('alert').textContent).toContain(failed);
    });

    if (prefix === 'messageRecheck') {
      it('keeps To as it was until a send on its way is answered', SLOW, async () => {
        const check = await openAt('');
        const chip = document.querySelector<HTMLElement>('[data-focus="to-chip"]')!;
        const remove = screen.getByRole('button', { name: 'Remove Grace Mensah' });

        fireEvent.click(chip);
        expect(screen.getByRole('dialog', { name: 'To' })).toBeDefined();
        press(SEND);
        expect(screen.queryByRole('dialog', { name: 'To' })).toBeNull();
        for (const control of [chip, remove]) {
          expect(control.getAttribute('aria-disabled')).toBe('true');
          control.focus();
          expect(document.activeElement).toBe(control);
          fireEvent.click(control);
        }
        expect(screen.queryByRole('dialog', { name: 'To' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Remove Grace Mensah' })).toBe(remove);
        expect(within(check).queryByText('Checking…')).toBeNull();
        expect(within(check).getByText('Sending to 4 people cannot be undone.')).toBeDefined();
        await pass(ANSWER_MS + 100);
        expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.queryByRole('button', { name: /^Send to/u })).toBeNull();
      });

      it('still sends when a text reaches nobody', SLOW, async () => {
        const check = await openAt('Zero');

        expect(check.textContent).toContain('SMS reaches 0 of 4 · 4 in countries we can’t text');
        expect(check.querySelector('.mg-pills')).toBeNull();
        tick('Email');
        expectNothingKnown(check);
        tick('Email');
        await pass(COUNTING_MS + 100);
        expect(check.textContent).toContain(RYAN);
        press(SEND);
        expect(await screen.findByRole('button', { name: 'Cancel' }, WAIT)).toBeDefined();
      });

      it('takes Send without SMS away with the figures it came from', SLOW, async () => {
        const check = await open('messageRecheckNoCredits');

        tick('SMS');
        expectNothingKnown(check);
        await pass(COUNTING_MS + 100);
        expect(within(check).getByRole('button', { name: /without/u })).toBeDefined();
      });

      it('schedules once from Later… after a mixed check', SLOW, async () => {
        await openAt('');
        tick('SMS');
        await pass(COUNTING_MS + 100);
        press('Later…');

        const when = await screen.findByRole('dialog', { name: 'When it goes' }, WAIT);

        fireEvent.click(within(when).getByRole('button', { name: 'Schedule' }));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), WAIT);
        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
      });
    } else {
      it(
        'refuses when a text reaches nobody, keeping the focus and the way back',
        SLOW,
        async () => {
          const check = await openAt('Zero');

          expect(check.textContent).toContain(NO_INVITATION);
          expect(within(check).queryByRole('button', { name: /^Send to/u })).toBeNull();
          tick('Email');
          expect(document.activeElement).toBe(inCheck('Email'));
          expectNothingKnown(check);
          await pass(COUNTING_MS + 100);
          expect(pillsOf(check)).toEqual(['Email · 3']);
          tick('Email');
          screen.getByRole('button', { name: SEND }).focus();
          await pass(COUNTING_MS + 100);
          expect(within(check).getByRole('alert').textContent).toBe(NO_INVITATION);
          expect(check.textContent).toContain(RYAN);
          expect(within(check).queryByRole('button', { name: /^Send to/u })).toBeNull();
          await waitFor(() => expect(document.activeElement).toBe(heading()), WAIT);
        },
      );

      it('keeps who already has theirs, and the choice, while it checks', SLOW, async () => {
        const check = await open('inviteCheckSome');

        tick('SMS');
        expect(within(check).getByText('Checking…')).toBeDefined();
        expect(within(check).getByText('87 already have their invitation')).toBeDefined();
        fireEvent.click(within(check).getByRole('radio', { name: 'Send again' }));
        expect(within(check).getByText('Checking…')).toBeDefined();
        expect(within(check).queryByText(/credits/u)).toBeNull();
        await pass(COUNTING_MS + 100);
        expect(within(check).getByText('Email uses no credits.')).toBeDefined();
      });

      it('gives no country reason while SMS is not ticked', SLOW, async () => {
        const check = await openAt('');

        expect(within(check).getByText('Sade Okafor · No email address')).toBeDefined();
        expect(within(check).getByText('Sending to 3 people cannot be undone.')).toBeDefined();
      });

      it('gives everyone a reason when no channel is ticked', SLOW, async () => {
        const check = await openAt('');

        tick('Email');
        await pass(COUNTING_MS + 100);
        expect(within(check).getByRole('alert').textContent).toBe(
          'None of the 4 guests can be reached. Add an email address or a mobile number for them in Guests.',
        );
        expect(within(check).getByText('Ryan Cole · SMS is off')).toBeDefined();
        expect(within(check).getByText('Tola Bakare · SMS is off')).toBeDefined();
        expect(within(check).queryByText(/SMS unavailable/u)).toBeNull();
      });

      it('has no Later…', SLOW, async () => {
        await openAt('');
        expect(screen.queryByRole('button', { name: 'Later…' })).toBeNull();
      });
    }
  },
);

describe('An invitation’s send check with guests already invited (sc-204340)', () => {
  const reasonOf = (send: HTMLElement) =>
    document.getElementById(send.getAttribute('aria-describedby') ?? '')?.textContent;
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it.each([
    ['Leave them out', 14, 'inviteRecheckAllFailed', COUNTING_MS],
    ['Send again', 101, 'inviteRecheckAllFailed', COUNTING_MS],
    ['Leave them out', 14, 'inviteRecheckAllTimedOut', COUNT_TIMES_OUT_MS],
    ['Send again', 101, 'inviteRecheckAllTimedOut', COUNT_TIMES_OUT_MS],
  ] as const)(
    'with %s, counts %i whatever the check says, in %s',
    SLOW,
    async (choice, count, state, ms) => {
      const check = await open(state);
      const expectCount = (off: 'true' | 'false') => {
        const send = within(check).getByRole('button', { name: `Send to ${count} people` });

        expect(
          within(check).getByText(`Sending to ${count} people cannot be undone.`),
        ).toBeDefined();
        expect(send.getAttribute('aria-disabled')).toBe(off);
        expect(document.querySelector('.mg-to-head')?.textContent).toContain('All guests · 101');
      };

      fireEvent.click(within(check).getByRole('radio', { name: choice }));
      expectCount('false');
      tick('SMS');
      expect(within(check).getByText('Checking…')).toBeDefined();
      expectCount('true');
      await pass(ms + 100);
      expect(within(check).getByRole('alert').textContent).toContain(FAILED);
      expectCount('true');
      press('Try again');
      expectCount('true');
      await pass(COUNTING_MS + 100);
      expect(within(check).queryByText('Checking…')).toBeNull();
      expectCount('false');
    },
  );

  it('says nothing of who already has theirs once To is for other guests', SLOW, async () => {
    const check = await open('inviteRecheckAllHeld');
    const card = within(check);

    press('See all 87');
    pickTo(/^Hasn’t replied/u);
    expect(card.queryByRole('button', { name: 'Back to the check' })).toBeNull();
    expect(card.queryByText(/already ha/u)).toBeNull();
    expect(card.getByText('Sending cannot be undone.')).toBeDefined();
    tick('SMS');
    expect(card.getByText('Sending cannot be undone.')).toBeDefined();
    press('Let check 1 through');
    expect(card.getByText('Sending cannot be undone.')).toBeDefined();
    press('Let check 2 through');
    expect(card.getByText(/^Sending to \d+ (person|people) cannot be undone\.$/u)).toBeDefined();
  });

  it('asks again who gets another one once To has changed', SLOW, async () => {
    const check = await open('inviteRecheckAll');
    const choice = (name: string) => within(check).getByRole<HTMLInputElement>('radio', { name });

    fireEvent.click(choice('Send again'));
    expect(within(check).getByText('Sending to 101 people cannot be undone.')).toBeDefined();
    pickTo(/^Hasn’t replied/u);
    pickTo(/^All guests/u);
    expect(within(check).queryByRole('radio')).toBeNull();
    await pass(COUNTING_MS + 100);
    expect(choice('Leave them out').checked).toBe(true);
    expect(within(check).getByText('Sending to 14 people cannot be undone.')).toBeDefined();
  });

  it.each([
    ['inviteRecheckAllFailed', COUNTING_MS],
    ['inviteRecheckAllTimedOut', COUNT_TIMES_OUT_MS],
  ] as const)(
    'keeps the check’s status and its way on while See all is open, in %s',
    SLOW,
    async (state, ms) => {
      const check = await open(state);
      const card = within(check);
      const send = card.getByRole('button', { name: 'Send to 14 people' });

      tick('SMS');
      const status = card.getByText('Checking…').closest('[role="status"]');

      press('See all 87');
      expect(card.getByRole('button', { name: 'Back to the check' })).toBeDefined();
      expect(card.getByText('Checking…').closest('[role="status"]')).toBe(status);
      expect(send.getAttribute('aria-disabled')).toBe('true');
      expect(reasonOf(send)).toContain('Checking…');

      await pass(ms + 100);
      expect(card.getByRole('alert').textContent).toContain(FAILED);
      expect(reasonOf(send)).toContain(FAILED);

      card.getByRole('button', { name: 'Try again' }).focus();
      press('Try again');
      expect(card.getByText('Checking…')).toBeDefined();
      await waitFor(() => expect(document.activeElement).toBe(heading()), WAIT);
      await pass(COUNTING_MS + 100);
      expect(send.getAttribute('aria-disabled')).toBe('false');
      expect(card.getByRole('button', { name: 'Back to the check' })).toBeDefined();
    },
  );
});
