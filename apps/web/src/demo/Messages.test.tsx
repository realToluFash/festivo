import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { lastLooked, resetLooked } from './changedSince.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const ENDED =
  'This event finished more than 30 days ago, so you can no longer write to its guests.';

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

async function messages(state: string | null) {
  const router = open(state == null ? AT : `${AT}?state=${state}`);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);

  return router;
}

function list(): HTMLElement {
  return screen.getByRole('region', { name: 'Messages' });
}

/** The list's conversations, without the Automatic messages row pinned above them (sc-3974). */
function conversations(): HTMLElement[] {
  return within(list())
    .queryAllByRole('link')
    .filter((one) => !one.hasAttribute('data-auto-row'));
}

function row(name: RegExp): HTMLElement {
  return within(list()).getByRole('link', { name });
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

function press(key: string, options: Partial<KeyboardEventInit> = {}): void {
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...options });
}

async function seconds(count: number): Promise<void> {
  for (let second = 0; second < count; second += 1) await act(() => vi.advanceTimersByTime(1000));
}

describe('Messages in B · Conversations at a desk (sc-31371)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('links every state from the demo home, in a Messages group', SLOW, async () => {
    open('/demo');
    fireEvent.click(
      await screen.findByRole('button', { name: '36 · Messaging · Messages on an event' }, WAIT),
    );
    const group = screen.getByRole('heading', { level: 4, name: 'Messages' })
      .parentElement as HTMLElement;
    const links = within(group).getAllByRole('link');

    expect(links).toHaveLength(168);
    expect(links[0]?.getAttribute('href')).toBe(`${AT}?state=first`);
    expect(links[8]?.getAttribute('href')).toBe(`${AT}?state=noticeCost`);
    expect(links.some((one) => one.getAttribute('href') === `${AT}?state=bell`)).toBe(false);
    expect(links[57]?.getAttribute('href')).toBe(`${AT}?state=tellPlace`);
    expect(links[60]?.getAttribute('href')).toBe(`${AT}?state=closedEnded`);
    expect(links[85]?.getAttribute('href')).toBe(`${AT}?state=nobodyDue`);
  });

  it('is the event’s own Messages entry, with the count under it', SLOW, async () => {
    const router = open('/demo/events/evt-wed-4');
    const side = await screen.findByRole('navigation', { name: 'Adaeze & Tunde’s wedding' }, WAIT);
    const entry = within(side).getByRole('link', { name: 'Messages, 3 waiting, 1 not matched' });

    expect(entry.textContent).toContain('3 waiting · 1 not matched');
    fireEvent.click(entry);

    expect(await screen.findByRole('heading', { level: 1, name: 'Messages' })).toBeDefined();
    expect(router.state.location.pathname).toBe(AT);
    expect(
      within(screen.getByRole('navigation', { name: 'Adaeze & Tunde’s wedding' })).getByRole(
        'link',
        { current: 'page' },
      ).textContent,
    ).toContain('Messages');
  });

  it(
    'sends ?area=messages to the Messages page, and keeps other events’ Messages coming',
    SLOW,
    async () => {
      const router = open('/demo/events/evt-wed-4?area=messages');

      await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
      expect(router.state.location.pathname).toBe(AT);
    },
  );

  it(
    'sorts the list into Needs you, Scheduled and Done, and waits with the composer',
    SLOW,
    async () => {
      await messages('inUse');

      expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();
      expect(within(list()).getByRole('heading', { name: 'Scheduled · 1' })).toBeDefined();
      expect(within(list()).getByRole('heading', { name: 'Done' })).toBeDefined();
      expect(
        row(
          /^Inês Duarte, On the guest’s page · Can we bring our son\? Our sitter cancelled for Thursday\., 08:12$/,
        ),
      ).toBeDefined();
      expect(row(/^Parking at The Landmark, .*, Not reached · 11$/)).toBeDefined();
      expect(screen.getByText('Pick a conversation, or write to your guests below.')).toBeDefined();
      expect(screen.getByRole('button', { name: /All guests · 142/ })).toBeDefined();
    },
  );

  it('starts with no conversations, and the line says where the words go', SLOW, async () => {
    await messages('first');

    expect(screen.getByRole('heading', { name: 'No conversations yet' })).toBeDefined();
    expect(
      screen.getAllByText(
        'What you write appears on each guest’s own page. Each guest who answers gets a conversation here.',
      ),
    ).toHaveLength(2);
  });

  it('says Loading messages… once, as a status', SLOW, async () => {
    await messages('loading');

    expect(screen.getByText('Loading messages…').closest('[role=status]')).not.toBeNull();
  });

  it('opens a conversation on its heading, its row lit', SLOW, async () => {
    await messages('conversation');

    expect(row(/^Inês Duarte/).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('log', { name: 'Inês Duarte' })).toBeDefined();
    expect(
      screen.getByText('Your answer goes on Inês Duarte’s page. Soirely tells them by email.'),
    ).toBeDefined();

    fireEvent.click(row(/^Lucía Ortega/));

    expect(await screen.findByRole('heading', { level: 2, name: 'Lucía Ortega' })).toBe(
      document.activeElement,
    );
    expect(row(/^Lucía Ortega/).getAttribute('aria-current')).toBe('true');
    expect(
      screen.getByText('Your answer goes on Lucía Ortega’s page. Soirely tells them by WhatsApp.'),
    ).toBeDefined();
  });

  it(
    'Mark as done moves it to Done, says Done. and takes focus to the next row',
    SLOW,
    async () => {
      await messages('conversation');

      fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));

      expect(await screen.findByText('Done.', {}, WAIT)).toBeDefined();
      expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();
      expect(row(/^Lucía Ortega/)).toBe(document.activeElement);
      expect(
        screen.getByText(
          'Done by Folake Adeyemi at 09:41. It comes back to Needs you if they write again.',
        ),
      ).toBeDefined();
      expect(
        screen.getByRole('link', { name: 'Messages, 2 waiting, 1 not matched' }),
      ).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: 'Mark as waiting' }));

      expect(within(list()).getByRole('heading', { name: 'Needs you · 5' })).toBeDefined();
    },
  );

  it('puts an answer on their page, Sending… then Told by email', SLOW, async () => {
    await messages('conversation');
    const field = screen.getByRole('textbox', { name: 'Your answer' });

    fireEvent.change(field, { target: { value: 'Of course, bring him.' } });
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true });

    const log = screen.getByRole('log', { name: 'Inês Duarte' });

    expect(within(log).getByText('Of course, bring him.')).toBeDefined();
    expect(within(log).getByText('Sending…')).toBeDefined();
    expect(await within(log).findByText('Not seen yet', {}, WAIT)).toBeDefined();
    expect(within(log).getAllByText('Told by email')).toHaveLength(2);
    expect(within(log).queryByText('Sending…')).toBeNull();
    expect((field as HTMLTextAreaElement).value).toBe('');
  });

  it('says an answer once as it goes and once when told, the stream silent', SLOW, async () => {
    await messages('conversation');
    const field = screen.getByRole('textbox', { name: 'Your answer' });

    fireEvent.change(field, { target: { value: 'Of course, bring him.' } });
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true });

    const log = screen.getByRole('log', { name: 'Inês Duarte' });

    expect(log.getAttribute('aria-live')).toBe('off');
    await vi.waitFor(() => expect(said()).toContain('Sending your answer to Inês Duarte.'), WAIT);
    await vi.waitFor(
      () => expect(said()).toContain('Your answer to Inês Duarte: Told by email.'),
      WAIT,
    );
    expect(said()).not.toContain('Sending your answer');
  });

  it('keeps a reply that came by SMS, with its answer typed', SLOW, async () => {
    await messages('channelReply');

    expect(
      screen.getByText(
        'This came by SMS, in answer to the text. Your answer goes on their page, and Soirely texts them that it is there.',
      ),
    ).toBeDefined();
    expect(
      (screen.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement).value,
    ).toBe('Formal: suits and long dresses are welcome.');
  });

  it('says what a WhatsApp notice costs before Send, and takes it', SLOW, async () => {
    await messages('noticeCost');
    const field = screen.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement;

    expect(field.value).toBe('Yes: free parking under the hotel, entrance on Calle Mayor.');
    expect(
      screen.getByText('Your answer goes on Lucía Ortega’s page. Soirely tells them by WhatsApp.'),
    ).toBeDefined();
    expect(
      screen.getByText('This WhatsApp message uses 4 credits. Credits after sending: 1,496.'),
    ).toBeDefined();

    fireEvent.keyDown(field, { key: 'Enter', metaKey: true });
    const log = screen.getByRole('log', { name: 'Lucía Ortega' });

    expect(await within(log).findByText('Told by WhatsApp', {}, SLOW)).toBeDefined();
    expect(
      screen.getByText('This WhatsApp message uses 4 credits. Credits after sending: 1,492.'),
    ).toBeDefined();
  });

  it('shows no cost on an email notice', SLOW, async () => {
    await messages('conversation');

    expect(screen.queryByText(/credits?\. Credits after sending/)).toBeNull();
  });

  it('says the text’s cost on an SMS notice', SLOW, async () => {
    await messages('channelReply');

    expect(
      screen.getByText('This text uses 9 credits. Credits after sending: 1,491.'),
    ).toBeDefined();
  });

  it(
    'says a notice the credits won’t cover will wait, and holds it when sent anyway',
    SLOW,
    async () => {
      await messages('noticeWaits');

      expect(screen.getByText('1 WhatsApp message will wait for credits.')).toBeDefined();
      expect(screen.queryByText(/Credits after sending/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Add credits' })).toBeDefined();
      expect(screen.getByText('Or tell them now by:')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Tell them now by email' })).toBeDefined();

      fireEvent.keyDown(screen.getByRole('textbox', { name: 'Your answer' }), {
        key: 'Enter',
        metaKey: true,
      });
      const log = screen.getByRole('log', { name: 'Lucía Ortega' });

      expect(
        within(log).getByText('Yes: free parking under the hotel, entrance on Calle Mayor.'),
      ).toBeDefined();
      expect(
        await within(log).findByText('WhatsApp · Held: waiting for credits', {}, SLOW),
      ).toBeDefined();
      await vi.waitFor(() =>
        expect(said()).toContain(
          'Your answer to Lucía Ortega: WhatsApp · Held: waiting for credits.',
        ),
      );
    },
  );

  it('tells them by email instead when Email is chosen, at no cost', SLOW, async () => {
    await messages('noticeWaits');

    fireEvent.click(screen.getByRole('button', { name: 'Tell them now by email' }));

    expect(
      screen.getByText('Your answer goes on Lucía Ortega’s page. Soirely tells them by email.'),
    ).toBeDefined();
    expect(screen.queryByText('1 WhatsApp message will wait for credits.')).toBeNull();
    expect(screen.queryByText(/Credits after sending/)).toBeNull();
    const field = screen.getByRole('textbox', { name: 'Your answer' });

    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true });
    const log = screen.getByRole('log', { name: 'Lucía Ortega' });

    expect(await within(log).findByText('Told by email', {}, SLOW)).toBeDefined();
  });

  it('records a notice that waited and could not go as Not sent: too late', SLOW, async () => {
    await messages('noticeNotSent');
    const log = screen.getByRole('log', { name: 'Lucía Ortega' });

    expect(within(log).getByText('Sun, Nov 1')).toBeDefined();
    expect(within(log).getByText('Is there a vegetarian menu?')).toBeDefined();
    expect(within(log).getByText('WhatsApp · Not sent: too late')).toBeDefined();
    expect(within(log).getByText('Is there parking at The Landmark?')).toBeDefined();
    expect(screen.getByText('1 WhatsApp message will wait for credits.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Tell them now by SMS' })).toBeNull();
    expect(within(list()).getByRole('link', { name: /^Lucía Ortega/ })).toBeDefined();
  });

  it('puts a reply that arrives first, washed, and says it, and keeps it first', SLOW, async () => {
    await messages('replyArrived');

    expect(within(list()).queryByRole('link', { name: /^Lucía Ortega/ })).toBeNull();
    expect(await screen.findByText('Lucía Ortega answered on their page.', {}, WAIT)).toBeDefined();
    expect(conversations()[0]?.getAttribute('aria-label')).toMatch(/^Lucía Ortega, .*, now$/);
    await vi.waitFor(
      () =>
        expect(conversations()[0]?.getAttribute('aria-label')).toMatch(/^Lucía Ortega, .*, 09:41$/),
      WAIT,
    );

    fireEvent.click(row(/^Lucía Ortega/));
    const log = await screen.findByRole('log', { name: 'Lucía Ortega' }, WAIT);
    expect(within(log).getByText('09:41')).toBeDefined();
    expect(within(log).queryByText('07:58')).toBeNull();
  });

  it(
    'moves with J and K, marks done with E, answers with R and writes with C, never from a field',
    SLOW,
    async () => {
      await messages('inUse');

      row(/^Inês Duarte/).focus();
      press('j');
      expect(row(/^Lucía Ortega/).getAttribute('aria-current')).toBe('true');
      expect(await screen.findByRole('heading', { level: 2, name: 'Lucía Ortega' })).toBeDefined();
      await vi.waitFor(() => expect(document.activeElement).toBe(row(/^Lucía Ortega/)));
      press('j');
      await vi.waitFor(() => expect(document.activeElement).toBe(row(/^Kwame Mensah/)));
      press('k');
      await vi.waitFor(() => expect(document.activeElement).toBe(row(/^Lucía Ortega/)));
      expect(row(/^Lucía Ortega/).getAttribute('aria-current')).toBe('true');

      press('e');
      expect(await screen.findByText('Done.', {}, WAIT)).toBeDefined();
      expect(within(list()).getByRole('heading', { name: 'Needs you · 4' })).toBeDefined();

      press('r');
      const answer = await screen.findByRole('textbox', { name: 'Your answer' });

      await vi.waitFor(() => expect(document.activeElement).toBe(answer));
      press('c');
      expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();

      screen.getByRole('heading', { level: 1, name: 'Messages' }).focus();
      press('c');
      expect(await screen.findByRole('textbox', { name: 'Subject' })).toBeDefined();
    },
  );

  it('turns the single keys off and on, saying so; ⌘ keys stay', SLOW, async () => {
    await messages('inUse');

    fireEvent.click(screen.getByRole('button', { name: 'Turn off single-key shortcuts' }));
    expect(
      screen.getByText('Single-key shortcuts are off.', { selector: 'p:not([role])' }),
    ).toBeDefined();

    row(/^Inês Duarte/).focus();
    press('j');
    expect(row(/^Inês Duarte/).getAttribute('aria-current')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'New' }).getAttribute('aria-keyshortcuts'),
    ).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Turn on single-key shortcuts' }));
    press('j');
    expect(row(/^Lucía Ortega/).getAttribute('aria-current')).toBe('true');
  });

  it(
    'picks who gets it: Coming chosen, conditions removed and added, Escape back to To',
    SLOW,
    async () => {
      await messages('to');
      const to = screen.getByRole('dialog', { name: 'To' });

      expect(within(to).getByRole('radio', { name: 'Coming 96' })).toHaveProperty('checked', true);
      expect(within(to).getByText('96 guests')).toBeDefined();

      fireEvent.click(within(to).getByRole('button', { name: 'Remove condition: Is coming' }));
      expect(screen.getByRole('button', { name: /^Guests who…/ }).textContent).toBe('Guests who…');

      fireEvent.click(within(to).getByRole('button', { name: 'Add a condition' }));
      fireEvent.click(within(to).getByRole('button', { name: 'Hasn’t replied' }));
      expect(await within(to).findByText('25 guests', {}, WAIT)).toBeDefined();

      fireEvent.click(within(to).getByRole('button', { name: 'Add a condition' }));
      fireEvent.click(within(to).getByRole('button', { name: 'Is coming' }));
      expect(await within(to).findByText('Nobody matches', {}, WAIT)).toBeDefined();

      fireEvent.click(within(to).getByRole('radio', { name: /All guests/ }));
      press('Escape');

      const chip = screen.getByRole('button', { name: 'All guests · 142' });

      expect(screen.queryByRole('dialog', { name: 'To' })).toBeNull();
      await vi.waitFor(() => expect(document.activeElement).toBe(chip));
    },
  );

  it('refuses Guests who… with nobody, beside Send', SLOW, async () => {
    await messages('to');
    const to = screen.getByRole('dialog', { name: 'To' });

    fireEvent.click(within(to).getByRole('button', { name: 'Remove condition: Is coming' }));
    press('Escape');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Add a condition first. With none, Guests who… matches nobody, so there is nothing to send or save.',
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it(
    'opens the check in the conversation; Escape and Change it give the focus back to Send',
    SLOW,
    async () => {
      await messages('write');
      const body = screen.getByRole('textbox', { name: 'Message' });

      fireEvent.keyDown(body, { key: 'Enter', metaKey: true });

      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

      await vi.waitFor(() =>
        expect(document.activeElement?.textContent).toBe('Sending to 96 people cannot be undone.'),
      );
      expect(
        within(check).getByText('2 can’t be told · it is on their page if they open it'),
      ).toBeDefined();
      expect(
        within(check).getByText('Texts use 31 credits. Credits after sending: 1,469.'),
      ).toBeDefined();

      press('Escape');
      expect(screen.queryByRole('alertdialog')).toBeNull();
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send' })),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Change it' }));
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send' })),
      );
    },
  );

  it(
    'counts ten seconds on the message, said at 10 and 5, and ⌘ Z puts the words back',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('check');

      fireEvent.click(screen.getByRole('button', { name: 'Send to 96 people' }));
      expect(screen.queryByText(/Sending in/)).toBeNull();
      await seconds(2);
      expect(screen.getByText('Sending in 10…', { selector: '.mg-countdown-words' })).toBeDefined();
      expect(said()).toContain('Sending in 10…');
      expect(conversations()[0]?.getAttribute('aria-label')).toContain('Sending in 10…');

      await seconds(4);
      expect(screen.getByText('Sending in 6…', { selector: '.mg-countdown-words' })).toBeDefined();
      expect(said()).toContain('Sending in 10…');
      await seconds(1);
      expect(said()).toContain('Sending in 5…');

      press('z', { metaKey: true });
      await seconds(2);

      expect(
        screen.getByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeDefined();
      expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe(
        'Parking and the dress code',
      );
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toContain(
        'a few things before Thursday.',
      );
    },
  );

  it('greys the check while Soirely answers, then counts from 10 (sc-134137)', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('checkWaiting');

    const check = screen.getByRole('alertdialog');
    for (const name of ['Send to 96 people', 'Later…', 'Change it'])
      expect(within(check).getByRole('button', { name }).getAttribute('aria-disabled')).toBe(
        'true',
      );
    fireEvent.click(within(check).getByRole('button', { name: 'Change it' }));
    expect(screen.getByRole('alertdialog')).toBe(check);

    await seconds(2);
    expect(screen.getByText('Sending in 10…', { selector: '.mg-countdown-words' })).toBeDefined();
  });

  it.each([
    ['checkOffline', 'Not sent. Check your connection and try again.'],
    ['checkRefused', 'Not sent. Try again in a moment.'],
  ] as const)(
    'keeps the check on %s, with its line under the buttons and no countdown',
    SLOW,
    async (state, line) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages(state);

      const check = screen.getByRole('alertdialog');
      expect(within(check).getByRole('alert').textContent).toContain(line);
      expect(screen.queryByText(/Sending in/)).toBeNull();

      fireEvent.click(within(check).getByRole('button', { name: 'Send to 96 people' }));
      expect(within(check).queryByRole('alert')).toBeNull();
      await seconds(2);
      expect(screen.getByText('Sending in 10…', { selector: '.mg-countdown-words' })).toBeDefined();
    },
  );

  it(
    'drops a not-sent line once the check closes, so the next check opens clean',
    SLOW,
    async () => {
      await messages('checkOffline');

      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Change it' }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      const check = await screen.findByRole('alertdialog');
      expect(within(check).queryByRole('alert')).toBeNull();
    },
  );

  it(
    'holds the countdown while a Cancel is on its way, never reading Sending… (sc-134137)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('countdown');

      await seconds(9);
      expect(screen.getByText('Sending in 1…', { selector: '.mg-countdown-words' })).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await act(() => vi.advanceTimersByTime(1500));
      expect(screen.getByText('Sending in 1…', { selector: '.mg-countdown-words' })).toBeDefined();
      expect(screen.queryByText(/^Sending…/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      await act(() => vi.advanceTimersByTime(600));
      expect(
        screen.getByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeDefined();
      expect(screen.queryByText(/^Sending…/)).toBeNull();
    },
  );

  it('after ten seconds says it is queued, once, then who it reached', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('countdown');

    await seconds(10);
    expect(said()).toContain('Message queued. Sending to 96 people now.');
    const queued = screen.getByText('Message queued. Sending to 96 people now.', {
      selector: '.mg-status p',
    });
    expect(queued.closest('[role="log"]')?.getAttribute('aria-live')).toBe('off');
    expect(screen.getByText(/Reached 38 of 96 so far/, { selector: '.mg-sending' })).toBeDefined();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        document.querySelector('.mg-sending')?.closest('li')?.querySelector('.mg-bubble'),
      ),
    );

    await seconds(3);
    expect(said()).toContain('Reached 38 of 96');
    expect(screen.getByText('Reached 38 of 96 · seen by 3 on their page')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Who it reached' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Reached 38 of 96' }),
    ).toBeDefined();
    expect(screen.getByRole('heading', { level: 3, name: 'Everyone · 96' })).toBeDefined();
  });

  it.each(['Write a follow-up', 'Write to your guests'])(
    'keeps typing in order when the first letter in %s opens the composer',
    SLOW,
    async (name) => {
      await messages(name === 'Write a follow-up' ? 'sent' : 'inUse');

      fireEvent.change(screen.getByRole('textbox', { name }), { target: { value: 'H' } });
      const field = await screen.findByRole('textbox', { name: 'Message' });

      await vi.waitFor(() => expect(document.activeElement).toBe(field));
      const caret = window.getSelection()!.getRangeAt(0);

      expect(caret.collapsed).toBe(true);
      caret.insertNode(document.createTextNode('ello there'));
      expect(field.textContent).toBe('Hello there');
    },
  );

  it('keeps the sent message and adds a follow-up after it', SLOW, async () => {
    const goes = 'A follow-up goes to the same 96 guests, under the first message on their page.';

    await messages('sent');

    const mini = screen.getByRole('textbox', { name: 'Write a follow-up' }).closest('.mg-mini')!;

    expect(within(mini as HTMLElement).getByText(goes)).toBeDefined();
    expect(within(mini as HTMLElement).queryByRole('button', { name: /Everyone/ })).toBeNull();

    fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'One more thing.' },
    });

    const thread = await screen.findByRole('log', { name: 'Write a follow-up' });

    expect(within(thread).getByText('Parking and the dress code')).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('One more thing.');
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    expect(screen.queryByText('To')).toBeNull();
    expect(
      within(screen.getByRole('textbox', { name: 'Message' }).closest('form')!).getByText(goes),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send to 96 people' }));

    const log = await screen.findByRole('log', { name: 'Parking and the dress code' });

    expect(within(log).getByText('One more thing.')).toBeDefined();
    expect(within(log).getByText(goes)).toBeDefined();
    expect(conversations()[0]?.getAttribute('aria-label')).toMatch(
      /^Parking and the dress code, Follow-up · Sending in 10…/,
    );
  });

  it('follows Parking at The Landmark with no To and no Subject', SLOW, async () => {
    const goes = 'A follow-up goes to the same 142 guests, under the first message on their page.';

    await messages(null);
    fireEvent.click(row(/^Parking at The Landmark/));

    const mini = screen.getByRole('textbox', { name: 'Write a follow-up' }).closest('.mg-mini')!;

    expect(within(mini as HTMLElement).getByText(goes)).toBeDefined();
    expect(mini.querySelector('.mg-to-chip')).toBeNull();

    fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'One more thing.' },
    });

    const field = await screen.findByRole('textbox', { name: 'Message' });

    expect(field.textContent).toBe('One more thing.');
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    expect(screen.queryByText('To')).toBeNull();
    expect(within(field.closest('form')!).getByText(goes)).toBeDefined();
  });

  it(
    'writes a follow-up under its conversation’s head, through the check (sc-131925)',
    SLOW,
    async () => {
      await messages(null);
      fireEvent.click(row(/^Parking at The Landmark/));

      const head = screen.getByRole('heading', { level: 2, name: /^Parking at The Landmark/ });
      const line = head.nextElementSibling?.textContent;

      fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
        target: { value: 'One more thing.' },
      });
      await screen.findByRole('textbox', { name: 'Message' });

      const kept = () =>
        screen.getByRole('heading', { level: 2, name: /^Parking at The Landmark/ });

      expect(kept().nextElementSibling?.textContent).toBe(line);
      expect(screen.queryByRole('heading', { name: 'New message' })).toBeNull();
      expect(kept().closest('.mg-head')!.querySelector('.mg-bell-at')).not.toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
      await screen.findByRole('button', { name: 'Edit' });

      expect(kept().nextElementSibling?.textContent).toBe(line);
      expect(screen.queryByRole('heading', { name: 'New message' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      await screen.findByRole('textbox', { name: 'Message' });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await screen.findByRole('button', { name: 'Send to 142 people' });

      expect(kept().nextElementSibling?.textContent).toBe(line);
    },
  );

  it(
    'writes a follow-up to a message sent to conditions under that message’s head (sc-131925)',
    SLOW,
    async () => {
      await messages('resolvedRow');
      fireEvent.click(row(/^Please reply by Friday/));

      const kept = () => screen.getByRole('heading', { level: 2, name: 'Please reply by Friday' });
      const line = kept().nextElementSibling?.textContent;

      fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
        target: { value: 'One more thing.' },
      });
      await screen.findByRole('textbox', { name: 'Message' });

      expect(kept().nextElementSibling?.textContent).toBe(line);
      expect(screen.queryByRole('heading', { name: 'New message' })).toBeNull();
    },
  );

  it('offers a follow-up its channels only in the check (qa2 on #202820)', SLOW, async () => {
    const by = () => screen.queryAllByRole('group', { name: 'Let them know by' });

    await messages('newCancelledInFollowUp');

    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).not.toBe('');
    expect(by()).toHaveLength(0);
    expect(screen.queryByText(/^SMS reaches/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

    expect(by()).toHaveLength(1);
    expect(check.contains(by()[0]!)).toBe(true);
  });

  it('gives a cancelled follow-up back as a follow-up (lead on #8111)', SLOW, async () => {
    const goes = 'A follow-up goes to the same 142 guests, under the first message on their page.';
    const field = () => screen.getByRole('textbox', { name: 'Message' });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('newCancelledInFollowUp');
    const words = field().textContent;
    const head = screen.getByRole('heading', { level: 2, name: 'Dinner starts at seven' });
    const line = head.nextElementSibling?.textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send to 142 people' }));
    await seconds(2);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await seconds(3);

    expect(
      screen.getByText('Cancelled. Nothing was sent; your message is back in the box.'),
    ).toBeDefined();
    expect(field().textContent).toBe(words);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Dinner starts at seven' }).nextElementSibling
        ?.textContent,
    ).toBe(line);
    expect(screen.queryByRole('heading', { name: 'New message' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Let them know by' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    expect(screen.queryByText('To')).toBeNull();
    expect(within(field().closest('form')!).getByText(goes)).toBeDefined();
  });

  it('gives a cancelled New message back with its To, channels and Subject', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('countdown');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await seconds(3);

    expect(screen.getByRole('heading', { level: 2, name: 'New message' })).toBeDefined();
    expect(screen.getByRole('group', { name: 'Let them know by' })).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Subject' })).toBeDefined();
    expect(screen.queryByText(/^A follow-up goes to/)).toBeNull();
  });

  it.each(['cancelThenSendFailed', 'cancelThenNewFailed', 'cancelBesideNone'])(
    'opens %s on a follow-up, with no channels and no Subject',
    SLOW,
    async (state) => {
      await messages(state);

      expect(screen.queryByRole('heading', { name: 'New message' })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Let them know by' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
      expect(
        within(screen.getByRole('textbox', { name: 'Message' }).closest('form')!).getByText(
          /^A follow-up goes to the same 96 guests/,
        ),
      ).toBeDefined();
    },
  );

  it('names a message with no Subject by its first line, shortened', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await messages('inUse');

    fireEvent.change(screen.getByRole('textbox', { name: 'Write to your guests' }), {
      target: { value: 'Bring a coat, it will be cold by the river.' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send to 142 people' }));

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Bring a coat, it will be cold by the…',
      }),
    ).toBeDefined();
    expect(row(/^Bring a coat, it will be cold by the…, Sending in 10…/)).toBeDefined();
  });

  it(
    'checks All guests with the board’s figures: nine can’t be told, two named',
    SLOW,
    async () => {
      await messages('checkAll');
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      expect(screen.getByRole('button', { name: 'All guests · 142' })).toBeDefined();
      expect(within(check).getByText('Sending to 142 people cannot be undone.')).toBeDefined();
      expect(
        within(check).getByText('9 can’t be told · it is on their page if they open it'),
      ).toBeDefined();
      expect(
        within(check).getByText('Sophie Laurent · Unsubscribed · Stopped texts'),
      ).toBeDefined();
      expect(within(check).getByRole('button', { name: 'See all 9' })).toBeDefined();
      expect(
        within(check).getByText('Texts use 39 credits. Credits after sending: 1,461.'),
      ).toBeDefined();
    },
  );

  it(
    'shows the message as their page shows it, and only Soirely’s notice by each channel',
    SLOW,
    async () => {
      await messages('preview');

      expect(screen.getByRole('heading', { name: 'As Kwame Mensah will see it' })).toBeDefined();
      expect(
        screen.getByRole('button', { name: 'Preview as Kwame Mensah · English' }),
      ).toBeDefined();
      const sends = screen.getByRole('region', { name: 'What Soirely sends' });

      expect(
        within(sends).getByText(/Adaeze Obi and Tunde Bakare sent you a message about/),
      ).toBeDefined();
      expect(within(sends).queryByText(/Marylebone Road/)).toBeNull();
      expect(screen.getByText(/^Kwame Mensah, a few things before Thursday/)).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      expect(await screen.findByRole('textbox', { name: 'Message' })).toBeDefined();
    },
  );

  it('says a failed send as an alert, with the focus on Try again, which sends', SLOW, async () => {
    await messages('failed');

    expect(screen.getByRole('alert').textContent).toContain(
      'Nothing was sent. There is no connection; your message is still here.',
    );
    const again = screen.getByRole('button', { name: 'Try again' });

    await vi.waitFor(() => expect(document.activeElement).toBe(again));
    expect(row(/^Parking and the dress code, Nothing was sent, 09:41, Not sent$/)).toBeDefined();

    fireEvent.click(again);
    expect(
      await screen.findByText(/Reached 38 of 96 so far/, { selector: '.mg-sending' }),
    ).toBeDefined();
  });

  it('lists who it reached per person, grouped, and fixes an address in place', SLOW, async () => {
    await messages('reached');

    expect(screen.getByRole('heading', { level: 2, name: 'Reached 131 of 142' })).toBeDefined();
    for (const group of [
      'Bounced · 3',
      'Not confirmed · 2',
      'Opted out · 4',
      'No email or phone · 2',
    ])
      expect(screen.getByRole('region', { name: group })).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Opted out · 4' })).getByText(
        'Fatima Zahra El Idrissi',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getAllByRole('button', { name: 'Fix email address' })[0] as HTMLElement);

    const field = await screen.findByRole('textbox', { name: 'Email address' });

    expect((field as HTMLInputElement).value).toBe('tomas.ferreira@gmial.com');
    expect(screen.getByText('Was tomas.ferreira@gmial.com, which bounced.')).toBeDefined();

    fireEvent.change(field, { target: { value: 'tomas.ferreira' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      screen.getByText('That does not look like an email address. Check it has an @ and a domain.'),
    ).toBeDefined();

    fireEvent.change(field, { target: { value: 'tomas.ferreira@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const again = await screen.findByRole('button', { name: 'Send to Tomás Ferreira again' });

    const tomas = within(screen.getByText('Tomás Ferreira').closest('li') as HTMLElement);

    expect(tomas.getByText('Email · Bounced')).toBeDefined();
    expect(tomas.getByText('Updated · not sent yet')).toBeDefined();
    expect(
      tomas.getByText('Their email address has changed since. Nothing has been sent to it yet.'),
    ).toBeDefined();
    expect(screen.queryByText('Email · Updated · not sent yet')).toBeNull();
    expect(screen.getByRole('region', { name: 'Bounced · 3' })).toBeDefined();
    await vi.waitFor(() => expect(document.activeElement).toBe(again));
    fireEvent.click(again);

    expect(await screen.findByRole('region', { name: 'In progress · 1' })).toBeDefined();
    expect(screen.getByText('Email · Sent · 09:44')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Resend to the 10 not reached' })).toBeDefined();
    expect(said()).toContain('Sent to Tomás Ferreira.');
  });

  it('counts a guest told in person as reached', SLOW, async () => {
    await messages('reached');

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Mark as told in person' })[0] as HTMLElement,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Reached 132 of 142' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 3, name: 'Not reached · 10' })).toBeDefined();
    expect(row(/^Parking at The Landmark, .*, Not reached · 10$/)).toBeDefined();
  });

  it('checks a resend first, then says it is queued', SLOW, async () => {
    await messages('resend');
    const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

    expect(within(check).getByText('Sending to 3 people cannot be undone.')).toBeDefined();
    expect(within(check).getByText('Still can’t be told · 8')).toBeDefined();

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 3 people' }));
    expect(await screen.findByText('Message queued. Sending to 3 people now.')).toBeDefined();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it(
    'checks a resend that left some out with the ticks it opens on, its texts waiting for credits',
    SLOW,
    async () => {
      await messages('resendLeftOut');
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      expect(within(check).getByText('Sending to 3 people cannot be undone.')).toBeDefined();
      expect(
        within(check).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        within(check).getByRole('checkbox', { name: 'SMS' }).getAttribute('aria-checked'),
      ).toBe('true');
      expect(within(check).getByText('Still can’t be told · 4')).toBeDefined();
      expect(within(check).getByText('3 SMS messages will wait for credits.')).toBeDefined();
      expect(within(check).queryByText(/^Credits after sending/u)).toBeNull();
      expect(within(check).getByRole('button', { name: 'Send to 3 people' })).toBeDefined();
    },
  );

  it(
    'offers a resend short of credits the role’s way past and no Send without (pm, 14 Dec)',
    SLOW,
    async () => {
      for (const [state, way, notWay] of [
        ['resendLeftOut', 'Add credits', 'Ask an owner'],
        ['resendShortAsk', 'Ask an owner', 'Add credits'],
      ] as const) {
        await messages(state);
        const check = () => screen.getByRole('alertdialog', { name: 'Check it before it goes' });
        const sms = within(check()).getByRole('checkbox', { name: 'SMS' });
        const order = [
          within(check()).getByText('3 SMS messages will wait for credits.'),
          within(check()).getByRole('button', { name: way }),
          within(check()).getByRole('button', { name: 'Send to 3 people' }),
        ];

        for (const [before, after] of [order.slice(0, 2), order.slice(1)]) {
          expect(before?.compareDocumentPosition(after as Node) ?? 0, state).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
          );
        }
        expect(within(check()).queryByRole('button', { name: notWay }), state).toBeNull();
        expect(
          within(check()).queryByRole('button', { name: /^Send (without|by email)/u }),
        ).toBeNull();

        fireEvent.click(sms);
        expect(within(check()).queryByText(/will wait for credits/u)).toBeNull();
        expect(within(check()).queryByRole('button', { name: way })).toBeNull();
        expect(within(check()).getByRole('checkbox', { name: 'SMS' })).toBe(sms);
        cleanup();
      }
    },
  );

  it(
    'gives a member without billing.manage Ask an owner on Try SMS instead too (lead, #6751)',
    SLOW,
    async () => {
      await messages('resendShortAsk');
      fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
      fireEvent.click(screen.getAllByRole('button', { name: 'Try SMS instead' })[0] as HTMLElement);
      const card = () => {
        const one = document.querySelector('.mg-try-sms');
        if (!(one instanceof HTMLElement)) throw new Error('no Try SMS instead card');
        return within(one);
      };

      expect(card().getByText('1 SMS message will wait for credits.')).toBeDefined();
      expect(card().queryByRole('button', { name: 'Add credits' })).toBeNull();
      fireEvent.click(card().getByRole('button', { name: 'Ask an owner' }));
      expect(
        await card().findByText('The owners have been sent the link to Plan and billing.'),
      ).toBeDefined();
    },
  );

  it(
    'keeps the owners asked when SMS is unticked and ticked again (lead, #6751)',
    SLOW,
    async () => {
      await messages('resendShortAsk');
      const check = () => screen.getByRole('alertdialog', { name: 'Check it before it goes' });
      const sent = 'The owners have been sent the link to Plan and billing.';

      fireEvent.click(within(check()).getByRole('button', { name: 'Ask an owner' }));
      expect(await within(check()).findByText(sent)).toBeDefined();
      fireEvent.click(within(check()).getByRole('checkbox', { name: 'SMS' }));
      fireEvent.click(within(check()).getByRole('checkbox', { name: 'SMS' }));
      expect(within(check()).getByText(sent)).toBeDefined();
      expect(within(check()).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    },
  );

  it(
    'keeps the resend check’s ticks when only an unticked channel would reach them, and counts again',
    SLOW,
    async () => {
      await messages('resendLeftOut');
      const check = () => screen.getByRole('alertdialog', { name: 'Check it before it goes' });
      const tick = (name: string) => within(check()).getByRole('checkbox', { name });

      fireEvent.click(tick('SMS'));
      expect(within(check()).getByText('None of the 7 can be told yet')).toBeDefined();
      expect(
        within(check()).getByText(
          'Add an email address or a phone number first, or mark them as told in person.',
        ),
      ).toBeDefined();
      expect(tick('Email').getAttribute('aria-checked')).toBe('true');
      expect(tick('SMS').getAttribute('aria-checked')).toBe('false');
      expect(
        within(check()).getByText('Leaves out one guest whose delivery is still in progress.'),
      ).toBeDefined();
      expect(within(check()).getByText('Still can’t be told · 7')).toBeDefined();
      expect(within(check()).queryByRole('button', { name: /^Send to/u })).toBeNull();
      expect(within(check()).queryByText(/will wait for credits/u)).toBeNull();
      expect(within(check()).getByRole('button', { name: 'Back to Who it reached' })).toBeDefined();

      fireEvent.click(tick('SMS'));
      expect(within(check()).getByRole('button', { name: 'Send to 3 people' })).toBeDefined();

      fireEvent.click(tick('WhatsApp'));
      expect(within(check()).getByText('2 SMS messages will wait for credits.')).toBeDefined();
      expect(within(check()).getByText('1 WhatsApp message will wait for credits.')).toBeDefined();

      fireEvent.click(tick('SMS'));
      expect(within(check()).getByText('Sending to 1 person cannot be undone.')).toBeDefined();
      expect(within(check()).getByText('Still can’t be told · 6')).toBeDefined();
      expect(within(check()).queryByText(/SMS messages? will wait/u)).toBeNull();
      expect(within(check()).getByText('1 WhatsApp message will wait for credits.')).toBeDefined();
      expect(within(check()).getByRole('button', { name: 'Send to 1 person' })).toBeDefined();
    },
  );

  it(
    'counts the resend’s credits for every text, and for WhatsApp in place of a text',
    SLOW,
    async () => {
      await messages('reasons');
      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 9 not reached' }));
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));
      expect(
        within(check).getByText('Texts use 151 credits. Credits after sending: 1,349.'),
      ).toBeDefined();
      fireEvent.click(within(check).getByRole('checkbox', { name: 'WhatsApp' }));
      expect(
        within(check).getByText(
          'Texts and WhatsApp messages use 143 credits. Credits after sending: 1,357.',
        ),
      ).toBeDefined();
    },
  );

  it('opens the resend check on the channels the message went on', SLOW, async () => {
    await messages('reasons');
    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 9 not reached' }));
    expect(screen.getAllByText(/told by Email$/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(/told by Email and SMS/u)).toBeNull();
    const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });
    const ticked = (name: string) =>
      within(check).getByRole('checkbox', { name }).getAttribute('aria-checked');

    expect(within(check).getByText('None of the 9 can be told yet')).toBeDefined();
    expect([ticked('Email'), ticked('SMS'), ticked('WhatsApp')]).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect(within(check).queryByText(/credits/u)).toBeNull();

    fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));
    expect(within(check).getByText('Sending to 5 people cannot be undone.')).toBeDefined();
    expect(within(check).getByRole('button', { name: 'Send to 5 people' })).toBeDefined();
  });

  it('keeps the resend check’s ticks when no channel would reach them', SLOW, async () => {
    await messages('resendSent');
    const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

    expect(within(check).getByText('None of the 2 can be told yet')).toBeDefined();
    expect(
      within(check).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(within(check).getByRole('checkbox', { name: 'SMS' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(within(check).getByRole('checkbox', { name: 'WhatsApp' }));
    expect(within(check).getByText('None of the 2 can be told yet')).toBeDefined();
    expect(within(check).queryByRole('button', { name: /^Send to/u })).toBeNull();
  });

  it('opens each of Who it reached’s states as it is named', SLOW, async () => {
    const opens: [string, () => HTMLElement][] = [
      ['addedPhone', () => screen.getByRole('button', { name: 'Send to Lars Johansson again' })],
      ['notNow', () => screen.getByText(/^Their email address has changed since/u)],
      ['told', () => screen.getByRole('region', { name: 'Marked as told · 1' })],
      ['filterMenu', () => screen.getByRole('menu', { name: 'Filter' })],
      ['filtered', () => screen.getByRole('heading', { level: 3, name: 'Bounced · 3' })],
      ['resendInvited', () => screen.getByText('None of the 2 can be told yet')],
      ['resendSent', () => screen.getByText('None of the 2 can be told yet')],
      [
        'resendSent',
        () => screen.getByText('Leaves out 56 guests whose delivery is still in progress.'),
      ],
      [
        'resendLeftOut',
        () => screen.getByText('Leaves out one guest whose delivery is still in progress.'),
      ],
      [
        'resendLeftOut',
        () => screen.getByText('Leaves out one guest whose delivery is held for credits.'),
      ],
    ];

    for (const [state, shown] of opens) {
      await messages(state);
      expect(shown(), state).toBeDefined();
      cleanup();
      resetInbox();
    }
    await messages('notNow');
    expect(screen.queryByRole('button', { name: 'Send to Tomás Ferreira again' })).toBeNull();
  });

  it('adds an email address in place, then offers to send it, its line kept', SLOW, async () => {
    await messages('reached');
    const joaquin = () => within(screen.getByText('Joaquín Ruiz').closest('li') as HTMLElement);

    fireEvent.click(joaquin().getByRole('button', { name: 'Add an email address' }));
    const field = await screen.findByRole('textbox', { name: 'Email address' });

    expect((field as HTMLInputElement).value).toBe('');
    fireEvent.change(field, { target: { value: 'joaquin.ruiz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      screen.getByText('That does not look like an email address. Check it has an @ and a domain.'),
    ).toBeDefined();

    fireEvent.change(field, { target: { value: 'joaquin.ruiz@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const again = await screen.findByRole('button', { name: 'Send to Joaquín Ruiz again' });

    expect(joaquin().getByText('No email address')).toBeDefined();
    expect(joaquin().getByText('Updated · not sent yet')).toBeDefined();
    expect(
      joaquin().getByText(
        'An email address has been added since. Nothing has been sent to it yet.',
      ),
    ).toBeDefined();
    expect(joaquin().getByRole('button', { name: 'Not now' })).toBeDefined();
    await vi.waitFor(() => expect(document.activeElement).toBe(again));
  });

  it('adds a phone number, refusing one without the country code', SLOW, async () => {
    await messages('reached');
    const lars = () => within(screen.getByText('Lars Johansson').closest('li') as HTMLElement);

    fireEvent.click(lars().getByRole('button', { name: 'Add a phone number' }));
    const field = await screen.findByRole('textbox', { name: 'Mobile number' });

    expect(field.getAttribute('inputmode')).toBe('tel');
    fireEvent.change(field, { target: { value: '070 123 45 67' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      screen.getByText(
        'That does not look like a phone number. Start with + and the country code.',
      ),
    ).toBeDefined();

    fireEvent.change(field, { target: { value: '+46 70 123 45 67' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'A phone number has been added since. Nothing has been sent to it yet.',
      ),
    ).toBeDefined();
    expect(lars().getByText('SMS')).toBeDefined();
    expect(lars().getByRole('button', { name: 'Send to Lars Johansson again' })).toBeDefined();
  });

  it(
    'after Not now keeps the line, gives the other fixes back, and counts them in a resend',
    SLOW,
    async () => {
      await messages('added');
      const joaquin = () => within(screen.getByText('Joaquín Ruiz').closest('li') as HTMLElement);

      fireEvent.click(joaquin().getByRole('button', { name: 'Not now' }));

      expect(screen.queryByRole('button', { name: 'Send to Joaquín Ruiz again' })).toBeNull();
      expect(joaquin().getByText('Updated · not sent yet')).toBeDefined();
      expect(joaquin().queryByRole('button', { name: 'Add an email address' })).toBeNull();
      expect(joaquin().getByRole('button', { name: 'Add a phone number' })).toBeDefined();
      expect(joaquin().getByRole('button', { name: 'Mark as told in person' })).toBeDefined();
      expect(screen.getByRole('region', { name: 'No email or phone · 2' })).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 11 not reached' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

      expect(within(check).getByText('Sending to 4 people cannot be undone.')).toBeDefined();
      expect(within(check).getByText('Still can’t be told · 7')).toBeDefined();
      expect(
        within(check).getByRole('group', {
          name: 'The message is already on their page. Soirely tells them again by:',
        }),
      ).toBeDefined();
    },
  );

  it('opens each added state on the row’s own group', SLOW, async () => {
    await messages('added');
    expect(screen.getByRole('heading', { level: 3, name: 'No email or phone · 2' })).toBeDefined();
    cleanup();
    resetInbox();

    await messages('addedPhone');
    expect(screen.getByRole('heading', { level: 3, name: 'Opted out · 4' })).toBeDefined();
  });

  it(
    'sends an added address again: the Filter kept, then Sent on its line under In progress',
    SLOW,
    async () => {
      await messages('added');

      fireEvent.click(screen.getByRole('button', { name: 'Send to Joaquín Ruiz again' }));

      const heading = screen.getByRole('heading', { level: 3, name: 'No email or phone · 1' });

      expect(screen.queryByText('Joaquín Ruiz')).toBeNull();
      expect(said()).toContain('Sent to Joaquín Ruiz.');
      await vi.waitFor(() => expect(document.activeElement).toBe(heading));

      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Not reached · 11' }));
      const progress = screen.getByRole('region', { name: 'In progress · 1' });

      expect(within(progress).getByText('Joaquín Ruiz')).toBeDefined();
      expect(within(progress).getByText('Email · Sent · 09:44')).toBeDefined();
      expect(within(progress).getByText(/joaquin\.ruiz@gmail\.com/u)).toBeDefined();
      expect(within(progress).queryByText('Updated · not sent yet')).toBeNull();
      expect(
        within(progress).getByRole('button', { name: 'Mark as told in person' }),
      ).toBeDefined();
    },
  );

  it(
    'keeps the Filter while the group shown has someone, then gives way to Not reached',
    SLOW,
    async () => {
      await messages('reached');
      const tell = (name: string) =>
        fireEvent.click(
          within(screen.getByText(name).closest('li') as HTMLElement).getByRole('button', {
            name: 'Mark as told in person',
          }),
        );

      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Not confirmed · 2' }));
      tell('Amaka Eze');

      const one = screen.getByRole('heading', { level: 3, name: 'Not confirmed · 1' });

      await vi.waitFor(() => expect(document.activeElement).toBe(one));
      tell('Priyanka Nair');
      expect(screen.getByRole('heading', { level: 3, name: 'Not reached · 9' })).toBeDefined();
      expect(screen.getByRole('region', { name: 'Bounced · 3' })).toBeDefined();
      expect(screen.queryByText(/^Nobody/u)).toBeNull();
    },
  );

  it('offers Mark as told in person on a Bounced row', SLOW, async () => {
    await messages('filtered');

    fireEvent.click(
      within(screen.getByText('Yuki Tanaka').closest('li') as HTMLElement).getByRole('button', {
        name: 'Mark as told in person',
      }),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Reached 132 of 142' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 3, name: 'Bounced · 2' })).toBeDefined();
    expect(said()).toContain('Yuki Tanaka is marked as told.');
  });

  it('counts a saved address in the resend before Send again or Not now', SLOW, async () => {
    await messages('fixed');

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 11 not reached' }));
    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

    expect(within(check).getByText('Still can’t be told · 7')).toBeDefined();
  });

  it('gives an invitation’s Who it reached the Filter, its Reached drawn', SLOW, async () => {
    await messages('invitedReached');

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Reached · 140' }));
    const all = screen.getByRole('region', { name: 'Reached · 140' });

    expect(within(all).getByText('Inês Duarte')).toBeDefined();
    expect(within(all).getByText('Kwame Mensah')).toBeDefined();
    expect(
      within(all).getByText('and 138 more, filling in as their deliveries come back'),
    ).toBeDefined();
  });

  it(
    'marks a guest as told in person, lists them as Marked as told, and Undo puts them back',
    SLOW,
    async () => {
      await messages('reached');
      const amaka = () => within(screen.getByText('Amaka Eze').closest('li') as HTMLElement);

      fireEvent.click(amaka().getByRole('button', { name: 'Mark as told in person' }));

      expect(screen.getByRole('heading', { level: 2, name: 'Reached 132 of 142' })).toBeDefined();
      expect(screen.queryByText('Amaka Eze')).toBeNull();
      expect(said()).toContain('Amaka Eze is marked as told.');

      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Marked as told · 1' }));

      const told = screen.getByRole('region', { name: 'Marked as told · 1' });

      expect(screen.getByRole('heading', { level: 3, name: 'Marked as told · 1' })).toBeDefined();
      expect(within(told).getByText('Marked as told by Folake Adeyemi · 09:44')).toBeDefined();

      fireEvent.click(within(told).getByRole('button', { name: 'Undo' }));
      expect(screen.getByRole('heading', { level: 2, name: 'Reached 131 of 142' })).toBeDefined();
      expect(said()).toContain('Amaka Eze is no longer marked as told.');

      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Not reached · 11' }));
      expect(
        within(screen.getByRole('region', { name: 'Not confirmed · 2' })).getByText('Amaka Eze'),
      ).toBeDefined();
      expect(amaka().getByText('SMS · Sent')).toBeDefined();
    },
  );

  it(
    'filters by group from a menu that the keys move through and Escape closes',
    SLOW,
    async () => {
      await messages('reached');
      const filter = screen.getByRole('button', { name: 'Filter' });

      fireEvent.click(filter);
      const menu = screen.getByRole('menu', { name: 'Filter' });
      const items = within(menu).getAllByRole('menuitemradio');

      expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
        'Everyone · 142',
        'Not reached · 11',
        'Bounced · 3',
        'Not confirmed · 2',
        'Opted out · 4',
        'No email or phone · 2',
        'Reached · 131',
        'Marked as told · 0',
      ]);
      expect(items[1]?.getAttribute('aria-checked')).toBe('true');
      expect(document.activeElement).toBe(items[1]);
      press('ArrowDown');
      expect(document.activeElement).toBe(items[2]);
      press('Escape');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(filter);

      fireEvent.click(filter);
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Bounced · 3' }));

      expect(screen.getByRole('heading', { level: 3, name: 'Bounced · 3' })).toBeDefined();
      expect(screen.getByRole('region', { name: 'Bounced · 3' })).toBeDefined();
      expect(screen.queryByRole('region', { name: 'Opted out · 4' })).toBeNull();
      expect(screen.queryByText('Amaka Eze')).toBeNull();

      fireEvent.click(filter);
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Reached · 131' }));
      const all = screen.getByRole('region', { name: 'Reached · 131' });

      expect(within(all).getByText('Inês Duarte')).toBeDefined();
      expect(within(all).getByText('Kwame Mensah')).toBeDefined();
      expect(
        within(all).getByText('and 129 more, filling in as their deliveries come back'),
      ).toBeDefined();
    },
  );

  it('says nobody is marked as told yet, and shows the not reached again', SLOW, async () => {
    await messages('reached');

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Marked as told · 0' }));
    expect(screen.getByText('No notices recorded yet.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Show not reached' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Not reached · 11' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'Bounced · 3' })).toBeDefined();
  });

  it('checks a resend of an invitation with nobody to tell yet, and goes back', SLOW, async () => {
    await messages('invitedReached');

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

    expect(within(check).getByText('None of the 2 can be told yet')).toBeDefined();
    expect(
      within(check).getByText(
        'Add an email address or a phone number first, or mark them as told in person.',
      ),
    ).toBeDefined();
    expect(within(check).getByText('Still can’t be told · 2')).toBeDefined();
    expect(
      within(check).getByText('Mei Lin Chen · No email address · No phone number'),
    ).toBeDefined();
    expect(within(check).queryByRole('button', { name: /^Send to/u })).toBeNull();
    expect(within(check).queryByText(/credit/u)).toBeNull();

    fireEvent.click(within(check).getByRole('button', { name: 'Back to Who it reached' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Reached 140 of 142' }),
    ).toBeDefined();
  });

  it(
    'checks a resend of a message just sent with nobody to tell yet, and goes back',
    SLOW,
    async () => {
      await messages('sentReached');

      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

      expect(within(check).getByText('None of the 2 can be told yet')).toBeDefined();
      expect(
        within(check).getByText('Tomás Ferreira · Address is bouncing · No phone number'),
      ).toBeDefined();

      fireEvent.click(within(check).getByRole('button', { name: 'Back to Who it reached' }));
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Reached 38 of 96 so far' }),
      ).toBeDefined();
    },
  );

  describe('a message sent on their page only (sc-3966, pm 14 Dec)', () => {
    const region = (name: string) => screen.getByRole('region', { name });
    const rowOf = (name: string) => {
      const item = screen.getByText(name, { selector: '.mg-person-name' }).closest('li');
      if (!(item instanceof HTMLElement)) throw new Error(`no row for ${name}`);
      return within(item);
    };
    const linesOf = (name: string) =>
      rowOf(name)
        .getAllByRole('listitem')
        .map((line) => line.textContent);

    it('groups all 96 on their page only, last, with one line and no fix', SLOW, async () => {
      await messages('sentPageOnly');

      expect(screen.getByRole('heading', { level: 2, name: 'Reached 0 of 96' })).toBeDefined();
      expect(screen.getByText('96 on their page only')).toBeDefined();
      expect(screen.queryByText(/seen by/iu)).toBeNull();
      const group = region('On their page only · 96');
      expect(
        within(group)
          .getAllByText(/./u, { selector: '.mg-person-name' })
          .map((name) => name.textContent),
      ).toEqual(['Kwame Mensah', 'Marta Silva', 'Tomás Ferreira', 'Joaquín Ruiz']);
      expect(within(group).getByText('and 92 more')).toBeDefined();
      expect(screen.queryByRole('region', { name: /^Reached/u })).toBeNull();
      for (const name of ['Kwame Mensah', 'Marta Silva', 'Tomás Ferreira', 'Joaquín Ruiz']) {
        expect(linesOf(name)).toEqual(['On their page only']);
        expect(rowOf(name).queryByRole('button', { name: /^(Fix|Add)/u })).toBeNull();
        expect(rowOf(name).getByRole('button', { name: 'Mark as told in person' })).toBeDefined();
      }
      expect(rowOf('Kwame Mensah').getByRole('button', { name: 'Try SMS instead' })).toBeDefined();
      expect(rowOf('Marta Silva').queryByRole('button', { name: 'Try SMS instead' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      expect(screen.getByRole('menuitemradio', { name: 'On their page only · 96' })).toBeDefined();
      expect(
        screen.getByRole('menuitemradio', { name: 'Everyone · 96' }).getAttribute('aria-checked'),
      ).toBe('true');
    });

    it('resends by email to 94, and leaves 2 on their page only', SLOW, async () => {
      await messages('sentPageOnly');

      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 96 not reached' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

      expect(
        within(check).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        within(check).getByRole('checkbox', { name: 'SMS' }).getAttribute('aria-checked'),
      ).toBe('false');
      expect(
        within(check).getByRole('group', {
          name: 'The message is already on their page. Soirely tells them by:',
        }),
      ).toBeDefined();
      expect(within(check).queryByText(/tells them again/u)).toBeNull();
      expect(within(check).getByText('Tomás Ferreira · Address is bouncing')).toBeDefined();
      expect(within(check).getByText('Joaquín Ruiz · No email address')).toBeDefined();
      fireEvent.click(within(check).getByRole('checkbox', { name: 'Email' }));
      fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));
      expect(within(check).getByRole('button', { name: 'Send to 1 person' })).toBeDefined();
      fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));
      fireEvent.click(within(check).getByRole('checkbox', { name: 'Email' }));
      fireEvent.click(within(check).getByRole('button', { name: 'Send to 94 people' }));

      expect(
        await screen.findByText('Reached 0 of 96 · 94 in progress · 2 on their page only'),
      ).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Who it reached' }));
      await screen.findByRole('heading', { level: 2, name: 'Reached 0 of 96 so far' });
      expect(screen.getByText('94 in progress · 2 on their page only')).toBeDefined();
      expect(within(region('In progress · 94')).getAllByText('Email')).toHaveLength(2);
      expect(linesOf('Kwame Mensah')).toEqual(['Email · Sending…']);
      expect(linesOf('Marta Silva')).toEqual(['Email · Sending…']);
      expect(linesOf('Tomás Ferreira')).toEqual(['On their page only']);
      expect(region('On their page only · 2')).toBeDefined();
    });

    it('opens on their page only from a send with nothing ticked', SLOW, async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('channelsNone');

      fireEvent.click(screen.getByRole('button', { name: 'Send to 96 people' }));
      await seconds(16);
      expect(screen.getByText('Reached 0 of 96 · 96 on their page only')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Who it reached' }));
      await screen.findByRole('heading', { level: 2, name: 'Reached 0 of 96' });
      expect(region('On their page only · 96')).toBeDefined();
    });

    it('opens its own reach for a follow-up sent with nothing ticked', SLOW, async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('channelsNone');

      fireEvent.click(screen.getByRole('button', { name: 'Send to 96 people' }));
      await seconds(16);
      fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
        target: { value: 'One more thing.' },
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
      for (const name of ['Email', 'SMS', 'WhatsApp']) {
        const box = within(check).queryByRole('checkbox', { name });
        if (box?.getAttribute('aria-checked') === 'true') fireEvent.click(box);
      }
      fireEvent.click(within(check).getByRole('button', { name: 'Send to 96 people' }));
      await seconds(16);

      expect(screen.getByText('Reached 0 of 96 · 96 on their page only')).toBeDefined();
      expect(screen.queryByText(/seen by/u)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Who it reached' }));
      await screen.findByRole('heading', { level: 2, name: 'Reached 0 of 96' });
      expect(region('On their page only · 96')).toBeDefined();
    });

    it(
      'opens its own reach for a follow-up under Parking sent with nothing ticked',
      SLOW,
      async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        await messages(null);
        fireEvent.click(row(/^Parking at The Landmark/));
        fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
          target: { value: 'One more thing.' },
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
        const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
        for (const name of ['Email', 'SMS', 'WhatsApp']) {
          const box = within(check).queryByRole('checkbox', { name });
          if (box?.getAttribute('aria-checked') === 'true') fireEvent.click(box);
        }
        await seconds(1);
        fireEvent.click(within(check).getByRole('button', { name: /^Send to 142/u }));
        await seconds(16);

        expect(screen.getByText('Reached 0 of 142 · 142 on their page only')).toBeDefined();
        const whos = screen.getAllByRole('button', { name: 'Who it reached' });
        fireEvent.click(whos.at(-1)!);
        await screen.findByRole('heading', { level: 2, name: 'Reached 0 of 142' });
        expect(region('On their page only · 142')).toBeDefined();
      },
    );

    it('opens the resent state as the live resend leaves it', SLOW, async () => {
      await messages('sentPageOnlyResent');

      expect(screen.getByText('94 in progress · 2 on their page only')).toBeDefined();
      expect(region('In progress · 94')).toBeDefined();
      expect(region('On their page only · 2')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Resend to the 2 not reached' })).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });

      expect(within(check).queryByText(/tells them again/u)).toBeNull();
    });

    it('texts Kwame by Try SMS instead, and marks Marta as told with an Undo', SLOW, async () => {
      await messages('sentPageOnly');

      fireEvent.click(rowOf('Kwame Mensah').getByRole('button', { name: 'Try SMS instead' }));
      fireEvent.click(rowOf('Kwame Mensah').getByRole('button', { name: 'Send by SMS' }));
      expect(linesOf('Kwame Mensah')).toEqual(['SMS · Sent · 09:41']);
      expect(region('In progress · 1')).toBeDefined();
      expect(region('On their page only · 95')).toBeDefined();

      fireEvent.click(rowOf('Marta Silva').getByRole('button', { name: 'Mark as told in person' }));
      expect(region('Marked as told · 1')).toBeDefined();
      expect(linesOf('Marta Silva')).toHaveLength(1);
      expect(linesOf('Marta Silva')[0]).toMatch(/^Marked as told by/u);
      fireEvent.click(rowOf('Marta Silva').getByRole('button', { name: 'Undo' }));
      expect(linesOf('Marta Silva')).toEqual(['On their page only']);
      expect(region('On their page only · 95')).toBeDefined();
    });
  });

  it(
    'tells guests over Overview; Not now leaves the banner on Messages, and Dismiss takes it away',
    SLOW,
    async () => {
      open(`${AT}?state=tell`);
      const dialog = await screen.findByRole('dialog', { name: 'Tell 130 guests?' }, WAIT);

      expect(within(dialog).getByText('The start time is now 17:30 (was 18:00).')).toBeDefined();
      expect(within(dialog).getByText('Note for your guests')).toBeDefined();
      expect(
        within(dialog).getByText(
          'Shown on each guest’s page, in Messages. Never sent by email, text or WhatsApp.',
        ),
      ).toBeDefined();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Not now' }));

      fireEvent.click(screen.getByRole('link', { name: 'Messages, 3 waiting, 1 not matched' }));
      const banner = await screen.findByRole('region', { name: 'Guests have not been told yet' });

      expect(within(banner).getByText('New start time')).toBeDefined();
      fireEvent.click(within(banner).getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByRole('region', { name: 'Guests have not been told yet' })).toBeNull();
    },
  );

  it('edits, sends now and cancels a scheduled message, asking first', SLOW, async () => {
    await messages('scheduled');

    expect(
      screen.getByText(
        'Goes Thu, Nov 5, 09:00 London time. Who gets it and the credits are worked out again when it goes.',
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(
      screen.getByText('Editing. It still goes Thu, Nov 5 at 09:00 unless you change when.'),
    ).toBeDefined();
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), {
      target: { value: 'On the day: the doors' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.', {}, WAIT)).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'On the day: the doors' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(
      screen.getByText('It was scheduled for Thu, Nov 5 at 09:00. It goes now instead.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it scheduled' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Cancel “On the day: the doors”?' });

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Keep it' })),
    );
    press('Escape');
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel message' }));
    expect(
      screen.getByText('Cancelled by Folake Adeyemi at 09:46. It was not sent.'),
    ).toBeDefined();
    expect(within(list()).queryByRole('heading', { name: /^Scheduled/ })).toBeNull();
    expect(
      row(/^On the day: the doors, Cancelled by Folake Adeyemi at 09:46, 09:46, Cancelled$/),
    ).toBeDefined();
  });

  it('matches a sender Soirely could not match to a guest, then answers them', SLOW, async () => {
    await messages('notMatched');

    expect(
      screen.getByText(
        'Soirely could not match m.dubois@orange.fr to a guest. Choose the guest to answer them.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Choose the guest' }));
    const picker = await screen.findByRole('dialog', { name: 'Who is this?' });
    const search = within(picker).getByRole('searchbox', { name: 'Search guests' });

    await vi.waitFor(() => expect(document.activeElement).toBe(search));
    expect(search.closest('label')?.className).toBe('mg-search');
    fireEvent.change(search, { target: { value: 'claude' } });
    expect(within(picker).getAllByRole('radio')).toHaveLength(1);
    fireEvent.change(search, { target: { value: 'Dubois' } });
    expect(within(picker).getAllByRole('radio')).toHaveLength(3);
    fireEvent.click(within(picker).getByRole('button', { name: 'This is Camille Dubois' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Camille Dubois' })).toBeDefined();
    expect(await screen.findByText('Matched to Camille Dubois.', {}, WAIT)).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Your answer' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Messages, 4 waiting' })).toBeDefined();
  });

  it('keeps the dialogs’ Cancel in the demo’s English in a French browser', SLOW, async () => {
    await i18next.changeLanguage('fr');
    try {
      await messages('later');
      const when = await screen.findByRole('dialog', { name: 'When it goes' });
      expect(within(when).getByRole('button', { name: 'Cancel' })).toBeDefined();
      fireEvent.click(within(when).getByRole('button', { name: 'Cancel' }));
      cleanup();

      await messages('notMatched');
      fireEvent.click(screen.getByRole('button', { name: 'Choose the guest' }));
      const picker = await screen.findByRole('dialog', { name: 'Who is this?' });
      expect(within(picker).getByRole('button', { name: 'Cancel' })).toBeDefined();
    } finally {
      await i18next.changeLanguage('en');
    }
  });

  it('opens Tell guests when Overview’s start time is saved', SLOW, async () => {
    open('/demo/events/evt-wed-4?state=dates');
    const start = await screen.findByLabelText('Starts, Time', {}, WAIT);

    fireEvent.change(start, { target: { value: '17:30' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0] as HTMLElement);

    const dialog = await screen.findByRole('dialog', { name: 'Tell 130 guests?' });

    expect(within(dialog).getByText('The start time is now 17:30 (was 18:00).')).toBeDefined();
  });

  it(
    'draws an item of each of the six kinds in the bell, the security one with no More',
    SLOW,
    async () => {
      await messages('bell');
      const bell = screen.getByRole('dialog', { name: 'Notifications' });

      for (const title of [
        'Ana Souza paused the event',
        'Ana Souza changed the event',
        '1 payment overdue on Adaeze & Tunde’s wedding',
        'New sign-in to Soirely',
      ])
        expect(within(bell).getByText(title)).toBeDefined();
      expect(within(bell).queryByRole('button', { name: /^More for New sign-in/u })).toBeNull();
      expect(within(bell).getByRole('link', { name: 'Notification settings' })).toBeDefined();
    },
  );

  it('asks to turn on push, and Not now takes the ask away', SLOW, async () => {
    await messages('bellPush');
    const bell = screen.getByRole('dialog', { name: 'Notifications' });

    expect(within(bell).getByRole('heading', { name: 'Turn on push?' })).toBeDefined();
    fireEvent.click(within(bell).getByRole('button', { name: 'Not now' }));
    expect(within(bell).queryByRole('heading', { name: 'Turn on push?' })).toBeNull();
  });

  it('says the bell did not load, and Try again loads it', SLOW, async () => {
    await messages('bellFailed');
    const bell = screen.getByRole('dialog', { name: 'Notifications' });

    expect(within(bell).getByText('Your notifications did not load.')).toBeDefined();
    fireEvent.click(within(bell).getByRole('button', { name: 'Try again' }));
    expect(within(bell).getByRole('list', { name: 'Loading notifications' })).toBeDefined();
    await within(bell).findByText('New sign-in to Soirely', {}, WAIT);
  });

  it('draws the empty bell in its words', SLOW, async () => {
    await messages('bellEmpty');

    expect(
      screen.getByText('Nothing yet. Replies, changes and reminders for your events show up here.'),
    ).toBeDefined();
  });

  it('shows two older notifications under Show more, or says they did not load', SLOW, async () => {
    await messages('bellMore');
    let bell = screen.getByRole('dialog', { name: 'Notifications' });

    fireEvent.click(within(bell).getByRole('button', { name: 'Show more' }));
    await within(bell).findByText('Ana Souza made the event live', {}, WAIT);
    expect(within(bell).queryByRole('button', { name: 'Show more' })).toBeNull();

    cleanup();
    await messages('bellMoreFailed');
    bell = screen.getByRole('dialog', { name: 'Notifications' });
    expect(
      within(bell).getByText('More notifications did not load. Try again in a moment.'),
    ).toBeDefined();
  });

  it('mutes the event from an item’s More, and marks no item already shown', SLOW, async () => {
    await messages('bellMute');
    let bell = screen.getByRole('dialog', { name: 'Notifications' });

    expect(within(bell).queryByText('Muted')).toBeNull();
    const mute = within(bell).getByRole('switch', { name: 'Mute this event' });
    mute.focus();
    fireEvent.click(mute);
    expect(mute.getAttribute('aria-checked')).toBe('true');
    expect(within(bell).queryByText('Muted')).toBeNull();
    expect(document.activeElement).toBe(mute);

    cleanup();
    await messages('bellMuted');
    bell = screen.getByRole('dialog', { name: 'Notifications' });
    expect(within(bell).getAllByText('Muted').length).toBe(1);
  });

  it(
    'shows an item of a category it does not know, with Unread and Muted (sc-84143)',
    SLOW,
    async () => {
      await messages('bellUnknown');
      const bell = screen.getByRole('dialog', { name: 'Notifications' });
      const item = within(bell).getByRole('button', {
        name: /^Ana Souza added a note to the event/u,
      });

      expect(item.querySelector('.bell-glyph svg')).not.toBeNull();
      expect(within(item).getByText('Unread')).toBeDefined();
      expect(within(item).getByText('Muted')).toBeDefined();
      expect(
        within(bell).getByRole('button', {
          name: /^More for Ana Souza added a note to the event/u,
        }),
      ).toBeDefined();
      fireEvent.click(within(bell).getByRole('button', { name: 'Mark all read' }));
      expect(within(item).queryByText('Unread')).toBeNull();
    },
  );

  it('says an event has gone, and keeps the offline band with Refreshing…', SLOW, async () => {
    await messages('bellGone');
    expect(screen.getByText('This event is no longer available.')).toBeDefined();

    cleanup();
    await messages('bellRefreshing');
    const bell = screen.getByRole('dialog', { name: 'Notifications' });

    expect(within(bell).getByText('Refreshing…')).toBeDefined();
    expect(
      within(bell).getByText('Offline · as of 09:40', { selector: '.offline-band-words span' }),
    ).toBeDefined();
  });

  it('opens the bell with the batched replies and a message that missed people', SLOW, async () => {
    await messages('bell');
    const bell = screen.getByRole('dialog', { name: 'Notifications' });

    expect(within(bell).getByText('3 coming, 1 not coming, 1 changed their reply')).toBeDefined();
    fireEvent.click(within(bell).getByRole('button', { name: 'Mark all read' }));
    expect(within(bell).queryByText('Unread')).toBeNull();

    fireEvent.click(
      within(bell).getByRole('button', { name: /^Parking[^,]*: 11 people didn’t get it/u }),
    );
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Reached 131 of 142' }),
    ).toBeDefined();
  });

  it('opens the guest list on Changed since you looked from the bell (sc-4331)', SLOW, async () => {
    resetLooked();
    const router = await messages('bell');
    const bell = screen.getByRole('dialog', { name: 'Notifications' });

    fireEvent.click(
      within(bell).getByRole('button', { name: /^3 coming, 1 not coming, 1 changed their reply/u }),
    );

    expect(
      await screen.findByRole('button', { name: 'Changed since you looked · 5' }, WAIT),
    ).toBeDefined();
    expect(router.state.location.search).toBe('?filter=changed');
    expect(lastLooked()).toBe('2026-11-03T09:41:00.000Z');
  });

  it(
    'reads the replies item once it is opened, and the missed one stays unread (sc-4331)',
    SLOW,
    async () => {
      const router = await messages('bell');
      const replies = /^3 coming, 1 not coming, 1 changed their reply/u;

      fireEvent.click(
        within(screen.getByRole('dialog', { name: 'Notifications' })).getByRole('button', {
          name: replies,
        }),
      );
      await screen.findByRole('button', { name: 'Changed since you looked · 5' }, WAIT);

      await act(() => router.navigate(AT));
      await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
      fireEvent.click(screen.getByRole('button', { name: /^Notifications/u }));
      const bell = screen.getByRole('dialog', { name: 'Notifications' });

      expect(within(bell).getByRole('button', { name: replies }).textContent).not.toContain(
        'Unread',
      );
      expect(
        within(bell).getByRole('button', { name: /^Parking[^,]*: 11 people didn’t get it/u })
          .textContent,
      ).toContain('Unread');
    },
  );

  it(
    'shows invitations as Soirely’s own card, its reach and who is now Invited',
    SLOW,
    async () => {
      await messages('invited');

      expect(
        screen.getByText(
          'Adaeze & Tunde’s wedding: an invitation from Adaeze Obi and Tunde Bakare',
        ),
      ).toBeDefined();
      expect(screen.getByText('Reached 140 of 142 · seen by 121 on their page')).toBeDefined();
      expect(screen.getByText('140 guests are now Invited, by Soirely’s message.')).toBeDefined();
    },
  );

  it('sends nothing to the API', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetched = vi.spyOn(globalThis, 'fetch');

    await messages('check');
    fireEvent.click(screen.getByRole('button', { name: 'Send to 96 people' }));
    await seconds(16);

    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it(
    'schedules for later, refusing a time too soon, never with a disabled Schedule',
    SLOW,
    async () => {
      await messages('later');
      const when = await screen.findByRole('dialog', { name: 'When it goes' });

      await vi.waitFor(() =>
        expect(document.activeElement).toBe(within(when).getByRole('radio', { name: 'Later' })),
      );
      fireEvent.change(within(when).getByLabelText('Date'), { target: { value: '2026-11-03' } });
      fireEvent.change(within(when).getByLabelText('Time'), { target: { value: '09:42' } });
      fireEvent.click(within(when).getByRole('button', { name: 'Schedule' }));

      expect(within(when).getByRole('alert').textContent).toContain(
        'At least 5 minutes from now, and before the event ends on Sat, Nov 7 at 15:00.',
      );
      expect(within(when).getByLabelText('Time').getAttribute('aria-invalid')).toBe('true');

      fireEvent.change(within(when).getByLabelText('Date'), { target: { value: '2026-11-05' } });
      fireEvent.change(within(when).getByLabelText('Time'), { target: { value: '09:00' } });
      fireEvent.click(within(when).getByRole('button', { name: 'Schedule' }));

      expect(await screen.findByText('Scheduled for Thu, Nov 5 at 09:00.', {}, WAIT)).toBeDefined();
      expect(within(list()).getByRole('heading', { name: 'Scheduled · 2' })).toBeDefined();
    },
  );

  it('counts the check again in place when SMS is unticked in it', SLOW, async () => {
    await messages('check');
    const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

    fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));

    expect(await within(check).findByText('SMS is off, so 2 more can’t be told.')).toBeDefined();
    expect(
      within(check).getByText('4 can’t be told · it is on their page if they open it'),
    ).toBeDefined();
    expect(within(check).getByText('Amaka Eze · No email address · SMS is off')).toBeDefined();
    expect(within(check).getByText('Email uses no credits.')).toBeDefined();
  });

  it('checks Hasn’t replied with its own figures', SLOW, async () => {
    await messages('checkNotReplied');
    const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

    expect(screen.getByRole('button', { name: 'Hasn’t replied · 25' })).toBeDefined();
    expect(within(check).getByText('Sending to 25 people cannot be undone.')).toBeDefined();
    expect(
      within(check).getByText('Mei Lin Chen · No email address · No phone number'),
    ).toBeDefined();
    expect(
      within(check).getByText('Texts use 9 credits. Credits after sending: 1,491.'),
    ).toBeDefined();
  });

  it(
    'shows who an invitation reached, and who a message just sent reached so far',
    SLOW,
    async () => {
      await messages('invitedReached');

      expect(screen.getByRole('heading', { level: 2, name: 'Reached 140 of 142' })).toBeDefined();
      expect(screen.getByText('2 no email or phone')).toBeDefined();
      expect(screen.queryByText(/now Invited ·/u)).toBeNull();
      expect(screen.queryByText(/seen by/iu)).toBeNull();
      expect(screen.getAllByRole('button', { name: 'Copy their link' })).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Invitation' }));
      expect(await screen.findByRole('heading', { level: 2, name: 'Invitation' })).toBeDefined();
    },
  );

  it(
    'counts no one seen in a message still sending, only who it reached (sc-3978)',
    SLOW,
    async () => {
      await messages('sentReached');

      expect(await screen.findByText(/^\d+ in progress/u)).toBeDefined();
      expect(screen.queryByText(/seen by/iu)).toBeNull();
    },
  );

  it(
    'reads so far in the bubble and the row once Who it reached closes mid-send (lead, PR #7832)',
    SLOW,
    async () => {
      await messages('sentReached');

      const sending = row(/Reached 38 of 96 so far/u);
      fireEvent.click(sending);

      expect(await screen.findByText('Sending… · Reached 38 of 96 so far', {}, WAIT)).toBeDefined();
      expect(row(/Reached 38 of 96 so far/u)).toBeDefined();
      expect(screen.queryByText(/Reached 94 of 96/u)).toBeNull();
    },
  );

  it(
    'keeps sentReached mid-send: its row and heading hold one count, so far (qa #195698)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('sentReached');
      await seconds(5);

      expect(row(/Reached 38 of 96 so far/u)).toBeDefined();
      expect(
        screen.getByRole('heading', { level: 2, name: 'Reached 38 of 96 so far' }),
      ).toBeDefined();
      expect(screen.queryByText(/Reached 94 of 96/u)).toBeNull();
    },
  );

  it(
    'drops so far from the heading and the row together once a send hands off, the count kept (pm 19 Dec, qa #195698)',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('sending');
      fireEvent.click(await screen.findByRole('button', { name: 'Who it reached' }));
      await screen.findByRole('heading', { level: 2, name: 'Reached 38 of 96 so far' });
      await seconds(5);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Reached 38 of 96' }, WAIT),
      ).toBeDefined();
      expect(row(/Reached 38 of 96(?! so far)/u)).toBeDefined();
      expect(screen.queryByText(/so far|Reached 94/u)).toBeNull();
    },
  );

  it('opens Who it reached from under Sending…, so far (sc-3966, pm 19 Dec)', SLOW, async () => {
    await messages('sending');

    expect(await screen.findByText('Sending… · Reached 38 of 96 so far')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Who it reached' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Reached 38 of 96 so far' }),
    ).toBeDefined();
  });

  it(
    'counts no one seen once a scheduled message has gone, nobody left to tell (sc-3978)',
    SLOW,
    async () => {
      await messages('editSent');
      fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Reload' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Who it reached' }));
      await screen.findByRole('heading', { level: 2, name: 'Reached 94 of 96' });

      expect(screen.getByText('2 can’t be told')).toBeDefined();
      expect(screen.queryByText(/seen by/iu)).toBeNull();
      for (const name of ['Tomás Ferreira', 'Joaquín Ruiz'])
        fireEvent.click(
          within(screen.getByText(name).closest('li') as HTMLElement).getByRole('button', {
            name: 'Mark as told in person',
          }),
        );
      expect(screen.getByRole('heading', { level: 2, name: 'Reached 96 of 96' })).toBeDefined();
      expect(screen.queryByText(/can’t be told|in progress/u)).toBeNull();
      expect(screen.queryByText(/seen by/iu)).toBeNull();
    },
  );

  it('tells guests a new place, with the address line, over Overview', SLOW, async () => {
    open(`${AT}?state=tellPlace`);
    const dialog = await screen.findByRole('dialog', { name: 'Tell 130 guests?' }, WAIT);

    expect(
      within(dialog).getByText('The venue is now Rosewood London (was The Landmark).'),
    ).toBeDefined();
    expect(
      within(dialog).getByText('The email adds the new address, with Open in maps.'),
    ).toBeDefined();
  });

  it(
    'marks the Subject Optional, as the boards draw it, and says so once it is typed',
    SLOW,
    async () => {
      await messages('inUse');

      fireEvent.click(screen.getByRole('button', { name: 'New' }));

      const subject = await screen.findByRole('textbox', { name: 'Subject' });
      const optional = () =>
        document.getElementById(subject.getAttribute('aria-describedby') ?? '');

      expect(optional()?.textContent).toBe('Optional');
      expect(optional()?.className).toBe('mg-optional');
      expect(optional()?.parentElement?.className).toBe('mg-subject-hint');

      fireEvent.change(subject, { target: { value: 'Parking' } });
      expect(optional()?.textContent).toBe('Optional');
      expect(optional()?.parentElement?.className).toBe('desk-unseen');
    },
  );

  it.each([
    ['closedDraft', 'This event is a draft. Make it live to write to your guests.'],
    ['closedEnded', ENDED],
  ])(
    'keeps New unavailable on %s, its one reason beside it, and C opens nothing (sc-3942)',
    SLOW,
    async (state, reason) => {
      await messages(state);

      const shown = screen.getByTestId('messages-closed');
      expect(shown.textContent).toBe(reason);
      const add = within(list()).getByRole('button', { name: 'New' });
      expect(add.getAttribute('aria-disabled')).toBe('true');
      expect(add.getAttribute('aria-keyshortcuts')).toBeNull();
      expect(document.getElementById(add.getAttribute('aria-describedby')!)).toBe(shown);

      fireEvent.click(add);
      press('c');
      expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
      const field = screen.getByRole('textbox', { name: 'Write to your guests' });
      expect((field as HTMLInputElement).disabled).toBe(true);
      expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toBe(
        reason,
      );
    },
  );

  it(
    'starts a draft empty: it has never been live, so nobody has answered it (sc-3942)',
    SLOW,
    async () => {
      await messages('closedDraft');

      expect(conversations()).toHaveLength(0);
      expect(
        screen.getAllByText(/Each guest who answers gets a conversation here/),
      ).not.toHaveLength(0);
      expect(screen.queryByText(/^Pick a conversation/)).toBeNull();
    },
  );

  it(
    'holds only a conversation the guest started on a draft: nothing was ever sent from it (sc-3976, 14 Dec point 4)',
    SLOW,
    async () => {
      await messages('closedDraftAnswer');

      expect(conversations()).toHaveLength(1);
      expect(row(/^Valentina/)).toBeTruthy();
    },
  );

  it.each([
    [
      'closedDraftAnswer',
      /^Valentina/,
      'This event is a draft. Make it live to write to your guests.',
    ],
    ['closedEnded', /^Inês/, ENDED],
    ['closedEnded', /^Kwame/, ENDED],
  ])(
    'on %s, %s’s answer shows the reason as its description, and no page or delivery hint (pm, 19 Dec)',
    SLOW,
    async (state, name, reason) => {
      await messages(state);
      fireEvent.click(row(name));

      const shown = screen.getByTestId('messages-answer-closed');
      expect(shown.textContent).toBe(reason);
      const field = screen.getByRole('textbox', { name: 'Your answer' }) as HTMLInputElement;
      expect(field.disabled).toBe(true);
      expect(document.getElementById(field.getAttribute('aria-describedby')!)).toBe(shown);
      expect(
        document.getElementById(
          screen.getByRole('button', { name: 'Send' }).getAttribute('aria-describedby')!,
        ),
      ).toBe(shown);
      expect(screen.queryByText(/goes on .*page|Soirely tells them|Soirely texts them/)).toBeNull();
    },
  );

  function expectOff(control: HTMLElement): void {
    expect(control.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(control.getAttribute('aria-describedby')!)?.textContent).toBe(
      ENDED,
    );
  }

  function expectFieldOff(name: string): void {
    const field = screen.getByRole('textbox', { name }) as HTMLInputElement;

    expect(field.disabled).toBe(true);
    expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toBe(
      ENDED,
    );
  }

  it.each([
    [/^Parking at The Landmark/, 'Write a follow-up'],
    [/^Invitation/, 'Write to them'],
  ])(
    'turns off the composer under a sent message on closedEnded: %s',
    SLOW,
    async (name, field) => {
      await messages('closedEnded');
      fireEvent.click(row(name));

      expectFieldOff(field);
      expectOff(screen.getByRole('button', { name: 'Send' }));
      expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
      expect(screen.getAllByTestId('messages-closed')).toHaveLength(1);
    },
  );

  it('turns off the invitation’s To on closedEnded', SLOW, async () => {
    await messages('closedEnded');
    fireEvent.click(row(/^Invitation/));

    const to = document.querySelector<HTMLElement>('.mg-to-chip') as HTMLElement;
    expectOff(to);
    fireEvent.click(to);
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
  });

  it('turns off a guest’s answer on closedEnded, and offers no R', SLOW, async () => {
    await messages('closedEnded');
    fireEvent.click(row(/^Inês/));

    expectFieldOff('Your answer');
    expectOff(screen.getByRole('button', { name: 'Send' }));
    expect(
      screen.getByRole('textbox', { name: 'Your answer' }).getAttribute('aria-keyshortcuts'),
    ).toBeNull();
  });

  it('prices no answer that cannot go on closedEnded', SLOW, async () => {
    await messages('closedEnded');
    fireEvent.click(row(/^Lucía/));

    expectFieldOff('Your answer');
    expect(screen.queryByText(/uses \d+ credit/)).toBeNull();
  });

  it(
    'turns off Resend and Send again on closedEnded; the fix itself still saves',
    SLOW,
    async () => {
      await messages('closedEnded');
      fireEvent.click(row(/^Parking at The Landmark/));
      fireEvent.click(screen.getByRole('button', { name: 'Who it reached' }));

      const resend = screen.getByRole('button', { name: /^Resend to the / });
      expectOff(resend);
      fireEvent.click(resend);
      expect(screen.queryByRole('alertdialog')).toBeNull();

      fireEvent.click(
        screen.getAllByRole('button', { name: 'Fix email address' })[0] as HTMLElement,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      const again = await screen.findByRole('button', { name: /^Send to .* again$/ }, WAIT);
      expectOff(again);
      fireEvent.click(again);
      expect(screen.getByRole('button', { name: /^Send to .* again$/ })).toBe(again);
    },
  );

  it(
    'keeps no waiting scheduled message on closedEnded: sc-3963 cancels it when the event finishes',
    SLOW,
    async () => {
      open(`${AT}?state=closedEnded&c=sched`);
      await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);

      expect(within(list()).queryByRole('link', { name: /On the day/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
    },
  );

  it('asks only for a conversation in the empty pane on closedEnded (sc-3942)', SLOW, async () => {
    await messages('closedEnded');

    expect(screen.getByText('Pick a conversation.')).toBeTruthy();
    expect(screen.queryByText(/write to your guests below/)).toBeNull();
  });

  it('still marks and matches on closedEnded: they send nothing (sc-3976)', SLOW, async () => {
    await messages('closedEnded');
    fireEvent.click(row(/^Lucía/));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as waiting' }, WAIT));
    await screen.findByRole('button', { name: 'Mark as done' }, WAIT);

    fireEvent.click(row(/m\.dubois@orange\.fr/));
    expect(screen.getByRole('button', { name: 'Choose the guest' })).toBeTruthy();
  });

  it('shows no reason on an event that can send', SLOW, async () => {
    await messages('inUse');

    expect(screen.queryByTestId('messages-closed')).toBeNull();
    expect(within(list()).getByRole('button', { name: 'New' }).getAttribute('aria-disabled')).toBe(
      'false',
    );

    fireEvent.click(row(/^Inês/));
    expect(screen.queryByTestId('messages-answer-closed')).toBeNull();
    expect(
      screen.getByText('Your answer goes on Inês Duarte’s page. Soirely tells them by email.'),
    ).toBeTruthy();
  });

  it('says who WhatsApp reaches under the ticks whenever it is ticked', SLOW, async () => {
    await messages('whatsAppLine');
    const line =
      'WhatsApp reaches 4 of 142 · 102 have no mobile number, 2 stopped WhatsApp and 34 haven’t agreed to WhatsApp';

    expect(screen.getByRole('checkbox', { name: 'WhatsApp' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByText(line)).toBeDefined();

    fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
    expect(screen.queryByText(line)).toBeNull();
  });

  it(
    'previews WhatsApp’s approved template for a guest WhatsApp reaches, never the hosts’ words',
    SLOW,
    async () => {
      await messages('whatsAppLine');

      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
      const sends = await screen.findByRole('region', { name: 'What Soirely sends' }, WAIT);
      const bubble = sends.querySelector('.mg-notice-bubble.is-wa');

      expect(within(sends).getByText('WhatsApp · the approved template')).toBeDefined();
      expect(bubble?.textContent).toMatch(/sent you a message about/u);
      expect(bubble?.textContent).toContain('Read it on your page');
      expect(bubble?.textContent).not.toContain('Marylebone Road');
    },
  );

  it(
    'checks with WhatsApp: its reach beside who can’t be told, its credits by country',
    SLOW,
    async () => {
      await messages('checkWhatsApp');
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      expect(within(check).getByText('WhatsApp · 4')).toBeDefined();
      expect(
        within(check).getByText(
          'WhatsApp reaches 4 of 142 · 102 have no mobile number, 2 stopped WhatsApp and 34 haven’t agreed to WhatsApp',
        ),
      ).toBeDefined();
      expect(
        within(check).getByText('9 can’t be told · it is on their page if they open it'),
      ).toBeDefined();
      expect(
        within(check).getByText(
          'Texts and WhatsApp messages use 48 credits. Credits after sending: 1,452.',
        ),
      ).toBeDefined();

      fireEvent.click(within(check).getByRole('checkbox', { name: 'WhatsApp' }));
      expect(within(check).queryByText(/^WhatsApp reaches/)).toBeNull();
      expect(
        await within(check).findByText('Texts use 39 credits. Credits after sending: 1,461.'),
      ).toBeDefined();
    },
  );

  it('says under the ticks how many WhatsApp tells instead of SMS (sc-3954)', SLOW, async () => {
    await messages('channelsWrite');
    const head = screen.getByRole('group', { name: 'Let them know by' })
      .parentElement as HTMLElement;

    expect(within(head).getByText(/^WhatsApp reaches 3 of 96/)).toBeDefined();
    expect(within(head).getByText('3 by WhatsApp instead of SMS')).toBeDefined();

    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    expect(screen.queryByText('3 by WhatsApp instead of SMS')).toBeNull();
    expect(within(head).getByText(/^WhatsApp reaches 3 of 96/)).toBeDefined();
  });

  it(
    'checks SMS and WhatsApp: the SMS count leaves WhatsApp’s out, the credits count each once',
    SLOW,
    async () => {
      await messages('channelsCheck');
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      expect(document.activeElement?.textContent).toBe('Sending to 96 people cannot be undone.');
      for (const pill of ['Email · 92', 'SMS · 28', 'WhatsApp · 3'])
        expect(within(check).getByText(pill)).toBeDefined();
      expect(within(check).getByText('3 by WhatsApp instead of SMS')).toBeDefined();
      expect(
        within(check).getByText(
          'Texts and WhatsApp messages use 39 credits. Credits after sending: 1,461.',
        ),
      ).toBeDefined();
    },
  );

  it(
    'says nobody is told with nothing ticked, and a tick brings the figures back (sc-3954)',
    SLOW,
    async () => {
      await messages('channelsNone');
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      expect(
        within(check).getByText(
          'Your message goes on their page. Soirely tells nobody it is there. Guests see it only if they open their page.',
        ),
      ).toBeDefined();
      expect(within(check).queryByRole('list')).toBeNull();
      expect(within(check).queryByText(/can’t be told/)).toBeNull();
      expect(within(check).queryByText(/credits/)).toBeNull();
      expect(within(check).getByRole('button', { name: 'Send to 96 people' })).toBeDefined();

      fireEvent.click(within(check).getByRole('checkbox', { name: 'Email' }));
      expect(
        await within(check).findByText(
          'Your message goes on their page. Soirely tells them it is there by email.',
        ),
      ).toBeDefined();
      expect(within(check).getByText('Email · 92')).toBeDefined();
      expect(
        within(check).getByText('4 can’t be told · it is on their page if they open it'),
      ).toBeDefined();
      expect(within(check).getByText('Email uses no credits.')).toBeDefined();
    },
  );

  it(
    'opens See all in the check, by name with why, and Escape or Back returns to it',
    SLOW,
    async () => {
      await messages('channelsCant');
      const check = screen.getByRole('alertdialog', { name: 'Check it before it goes' });

      expect(
        within(check).getByText('Tomás Ferreira · Address is bouncing · No phone number'),
      ).toBeDefined();
      fireEvent.click(within(check).getByRole('button', { name: 'See all 9' }));
      const all = within(check).getByRole('list', {
        name: '9 can’t be told · it is on their page if they open it',
      });

      await vi.waitFor(() =>
        expect(document.activeElement?.textContent).toBe(
          '9 can’t be told · it is on their page if they open it',
        ),
      );
      expect(
        within(all)
          .getAllByRole('listitem')
          .map((one) => one.firstChild?.textContent),
      ).toEqual([
        'Diego Herrera',
        'Fatima Zahra El Idrissi',
        'Joaquín Ruiz',
        'Lars Johansson',
        'Mei Lin Chen',
        'Oluwaseun Adebayo',
        'Sophie Laurent',
        'Tomás Ferreira',
        'Yuki Tanaka',
      ]);
      expect(within(check).queryByRole('checkbox', { name: 'Email' })).toBeNull();
      expect(within(check).getByRole('button', { name: 'Send to 142 people' })).toBeDefined();

      press('Escape');
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(
          within(check).getByRole('button', { name: 'See all 9' }),
        ),
      );
      expect(screen.getByRole('alertdialog', { name: 'Check it before it goes' })).toBe(check);

      fireEvent.click(within(check).getByRole('button', { name: 'See all 9' }));
      fireEvent.click(within(check).getByRole('button', { name: 'Back to the check' }));
      expect(within(check).getByRole('checkbox', { name: 'Email' })).toBeDefined();
    },
  );

  it('reads See all at 93 names: WhatsApp alone, each why', SLOW, async () => {
    await messages('channelsMany');
    const all = screen.getByRole('list', {
      name: '93 can’t be told · it is on their page if they open it',
    });
    const whys = within(all)
      .getAllByRole('listitem')
      .map((one) => one.lastChild?.textContent);

    expect(whys).toHaveLength(93);
    expect(whys.filter((why) => why === 'No phone number')).toHaveLength(65);
    expect(whys.filter((why) => why === 'Stopped WhatsApp · SMS is off')).toHaveLength(1);
    expect(whys.filter((why) => why === 'Has not agreed to WhatsApp · SMS is off')).toHaveLength(
      27,
    );
  });

  it(
    'shows WhatsApp’s receipts: Sent, Delivered, Read with its time, Failed, and Not sent with its reason',
    SLOW,
    async () => {
      await messages('whatsAppRead');
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Reached 124 of 142' }),
      ).toBeDefined();
      const four = screen.getByRole('region', { name: 'WhatsApp · 4' });

      expect(within(four).getAllByText('Email · Delivered')).toHaveLength(4);
      expect(within(four).getByText('WhatsApp · Sent')).toBeDefined();
      expect(within(four).getByText('WhatsApp · Delivered')).toBeDefined();
      expect(within(four).getByText('WhatsApp · Read')).toBeDefined();
      expect(within(four).getByText('WhatsApp · Failed')).toBeDefined();
      expect(four.textContent).toContain('WhatsApp · Sent · 18:20');
      expect(four.textContent).toContain('WhatsApp · Delivered · 18:21');
      expect(four.textContent).toContain('WhatsApp · Read · 18:24');
      expect(screen.queryByText(/waiting for credits/)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Send without WhatsApp' })).toBeNull();
      const cant = screen.getByRole('region', { name: 'Can’t be told · 18' });

      expect(cant.textContent).toContain('WhatsApp · Not sent · Has not agreed to WhatsApp');
      expect(cant.textContent).toContain('WhatsApp · Not sent · Stopped WhatsApp');
      expect(row(/^Parking at The Landmark, .*Not reached · 18$/)).toBeDefined();
    },
  );
});
