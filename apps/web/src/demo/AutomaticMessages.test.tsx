import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { ONE_PANE } from '../phoneWidth.ts';
import { routes } from '../routes/index.tsx';
import { resetInbox } from './messages.ts';

const tested = config();

beforeEach(() => {
  resetInbox();
  __setConfig({ ...tested, environment: 'development' });
});
afterEach(() => {
  vi.restoreAllMocks();
  __setConfig(tested);
});

async function open(state: string): Promise<void> {
  await at(`/demo/automatic-messages?state=${state}`);
}

async function at(path: string): Promise<ReturnType<typeof createMemoryRouter>> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, { timeout: 8000 });

  return router;
}

const MESSAGES = '/demo/events/evt-wed-4/messages';
const DRAFT = 'On when the event goes live.';
const autoRow = () => screen.getByRole('link', { name: /^Automatic messages, / });
const conversation = (name: RegExp) =>
  within(document.querySelector<HTMLElement>('.mg-list-body') as HTMLElement).getByRole('link', {
    name,
  });
const pane = () => screen.getByRole('region', { name: 'Automatic messages' });

const toggle = (name: string) => screen.getByRole('switch', { name });

describe('/demo/automatic-messages (sc-3974)', () => {
  it('lists both messages on, each with its next date and count, and one footer', async () => {
    await open('live');
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('true');
    expect(toggle('Before you come').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Next on Friday 4 Dec, to 63 guests as things stand.')).toBeTruthy();
    expect(screen.getByText('Next on Friday 18 Dec, to 9 guests as things stand.')).toBeTruthy();
    expect(
      screen.getAllByText(
        /SMS and WhatsApp are used only when enabled for that message\. Email can be used as a fallback\./,
      ),
    ).toHaveLength(1);
  });

  it('asks before turning off with sends waiting, and Keep it on leaves it on', async () => {
    await open('live');
    fireEvent.click(toggle('Reminders to answer'));
    const asked = screen.getByRole('dialog', { name: 'Turn off reminders to answer?' });
    expect(within(asked).getByText('The 129 messages waiting to go are cancelled.')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Keep it on');
    fireEvent.click(within(asked).getByRole('button', { name: 'Keep it on' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('true');
  });

  it('turns off on Turn off, hides the next line, and brings it back when switched on', async () => {
    await open('live');
    fireEvent.click(toggle('Reminders to answer'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }));
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(/Next on Friday 4 Dec/)).toBeNull();
    expect(screen.getByText('Reminders to answer is off.')).toBeTruthy();
    fireEvent.click(toggle('Reminders to answer'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Next on Friday 4 Dec, to 63 guests as things stand.')).toBeTruthy();
  });

  it('turns off at once with nothing waiting', async () => {
    await open('nextNone');
    expect(screen.getByText('Next on Friday 4 Dec, to nobody as things stand.')).toBeTruthy();
    fireEvent.click(toggle('Reminders to answer'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('false');
  });

  it('keeps both off in a draft with one reason, and Make live switches them on', async () => {
    await open('draft');
    expect(within(pane()).getAllByText(DRAFT)).toHaveLength(1);
    fireEvent.click(toggle('Reminders to answer'));
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Make live' }));
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(DRAFT)).toBeNull();
  });

  it('calls the event Draft beside the card until Make live, and Live after it (sc-190495)', async () => {
    const side = () => screen.getByRole('navigation', { name: /Wedding|Ire|Ada/ }).textContent;
    await open('draft');
    expect(side()).toContain('Draft');
    expect(side()).not.toContain('Live');
    fireEvent.click(screen.getByRole('button', { name: 'Make live' }));
    expect(side()).toContain('Live');
    expect(side()).not.toContain('Draft');
    expect(screen.queryByTestId('messages-closed')).toBeNull();
  });

  it.each([
    ['a draft before Make live', false],
    ['live after Make live', true],
  ])('goes back from the card to Messages as %s, in one pane (sc-190495)', async (_as, live) => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query === ONE_PANE,
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as never,
    );
    const router = await at(`${MESSAGES}/automatic?state=draft`);
    if (live) fireEvent.click(screen.getByRole('button', { name: 'Make live' }));
    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(MESSAGES));
    const side = screen.getByRole('navigation', { name: /Wedding|Ire|Ada/ }).textContent;
    expect(side).toContain(live ? 'Live' : 'Draft');
    expect(side).not.toContain(live ? 'Draft' : 'Live');
    expect(screen.getByRole('button', { name: 'New' }).getAttribute('aria-disabled')).toBe(
      live ? 'false' : 'true',
    );
  });

  it('stays a draft, Off and closed to New, through the sidebar’s Messages and back (sc-190495)', async () => {
    const side = () => screen.getByRole('navigation', { name: /Wedding|Ire|Ada/ });
    const router = await at(`${MESSAGES}/automatic?state=draft`);
    fireEvent.click(within(side()).getByRole('link', { name: /^Messages/ }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'New' }).getAttribute('aria-disabled')).toBe(
        'true',
      ),
    );
    expect(side().textContent).toContain('Draft');
    expect(autoRow().getAttribute('aria-label') ?? autoRow().textContent).toContain(DRAFT);

    fireEvent.click(within(side()).getByRole('link', { name: 'Overview' }));
    await waitFor(() => expect(router.state.location.pathname).not.toContain('messages'));
    expect(side().textContent).toContain('Draft');
    fireEvent.click(within(side()).getByRole('link', { name: /^Messages/ }));
    await screen.findByRole('heading', { level: 1, name: 'Messages' });
    expect(side().textContent).toContain('Draft');

    fireEvent.click(autoRow());
    await waitFor(() =>
      expect(toggle('Before you come').getAttribute('aria-checked')).toBe('false'),
    );
  });

  it('stays live and On after Make live, through Messages, Overview and Back (sc-190495)', async () => {
    const side = () => screen.getByRole('navigation', { name: /Wedding|Ire|Ada/ });
    const router = await at(`${MESSAGES}/automatic?state=draft`);
    fireEvent.click(screen.getByRole('button', { name: 'Make live' }));

    fireEvent.click(within(side()).getByRole('link', { name: /^Messages/ }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'New' }).getAttribute('aria-disabled')).toBe(
        'false',
      ),
    );
    expect(side().textContent).toContain('Live');

    fireEvent.click(within(side()).getByRole('link', { name: 'Overview' }));
    await waitFor(() => expect(router.state.location.pathname).not.toContain('messages'));
    expect(side().textContent).toContain('Live');

    await act(() => router.navigate(-2));
    await waitFor(() => expect(router.state.location.search).toBe('?state=draft'));
    await waitFor(() =>
      expect(toggle('Before you come').getAttribute('aria-checked')).toBe('true'),
    );
    expect(side().textContent).toContain('Live');

    await act(() => router.navigate(`${MESSAGES}/automatic?state=draft`));
    await waitFor(() =>
      expect(toggle('Before you come').getAttribute('aria-checked')).toBe('false'),
    );
    expect(side().textContent).toContain('Draft');
  });

  it.each(['the sidebar', 'the card’s own way back'])(
    'keeps a late draft’s timing through Messages by %s (sc-190495)',
    async (by) => {
      const sidebar = by === 'the sidebar';
      if (!sidebar)
        vi.spyOn(window, 'matchMedia').mockImplementation(
          (query) =>
            ({
              matches: query === ONE_PANE,
              media: query,
              addEventListener() {},
              removeEventListener() {},
            }) as never,
        );
      await open('publishLate');
      if (sidebar) {
        const side = screen.getByRole('navigation', { name: /Wedding|Ire|Ada/ });
        fireEvent.click(within(side).getByRole('link', { name: /^Messages/ }));
      } else fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Automatic messages' })).toBeNull(),
      );

      fireEvent.click(autoRow());
      fireEvent.click(await screen.findByRole('button', { name: 'Make live' }));
      expect(screen.getByText('Next on Tuesday 8 Dec, to 3 guests as things stand.')).toBeTruthy();
    },
  );

  it('opens a guest’s conversation from the card of a draft left and come back to (sc-190495)', async () => {
    const router = await at(`${MESSAGES}?state=closedDraftAnswer`);
    const side = screen.getByRole('navigation', { name: /Wedding|Ire|Ada/ });
    const rows = () =>
      document.querySelectorAll<HTMLElement>('.mg-list-body a:not([data-auto-row])');
    fireEvent.click(within(side).getByRole('link', { name: /^Messages/ }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(rows().length).toBeGreaterThan(0);

    fireEvent.click(autoRow());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${MESSAGES}/automatic`));
    fireEvent.click(rows()[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe(MESSAGES));
    await waitFor(() => expect(rows()[0]?.getAttribute('aria-current')).toBe('true'));
    expect(autoRow().textContent).toContain(DRAFT);
  });

  it('skips the 7-day reminder when made live 4 days before replies close', async () => {
    await open('publishLate');
    fireEvent.click(screen.getByRole('button', { name: 'Make live' }));
    expect(screen.getByText('Next on Tuesday 8 Dec, to 3 guests as things stand.')).toBeTruthy();
  });

  it('keeps Reminders to answer on without a reply-by date while the Not sure yet ask is ahead', async () => {
    await open('noReplyBy');
    expect(toggle('Reminders to answer').getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByText('Next on Saturday 5 Dec, to 3 guests as things stand.')).toBeTruthy();
  });

  it('shows Reminders to answer unavailable once neither date is set and the 14-days ask has passed, with the way to set one', async () => {
    await open('unavailable');
    expect(toggle('Reminders to answer').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('link', { name: 'Set a reply-by date to use this.' })).toBeTruthy();
  });

  it('opens each confirm as a state', async () => {
    await open('confirmBeforeOne');
    const asked = screen.getByRole('dialog', { name: 'Turn off Before you come?' });
    expect(within(asked).getByText('1 guest who is coming will not get it.')).toBeTruthy();
  });

  it('loads with bones, busy', async () => {
    await open('loading');
    expect(screen.getByText('Loading automatic messages')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

describe('The way in from the Messages list (sc-3974, #107681)', () => {
  it('pins the row above every conversation, with the two switches as its line and no time', async () => {
    await at(MESSAGES);
    const row = autoRow();
    expect(row.getAttribute('aria-label')).toBe(
      'Automatic messages, Reminders to answer · On · Before you come · On',
    );
    const links = screen.getAllByRole('link').filter((one) => one.closest('.mg-list-body'));
    expect(links[0]).toBe(row);
    expect(row.querySelector('.mg-when')).toBeNull();
    expect(row.getAttribute('aria-current')).toBeNull();
  });

  it('opens the card in the pane with the row lit, keeping the list', async () => {
    await at(MESSAGES);
    fireEvent.click(autoRow());
    expect(autoRow().getAttribute('aria-current')).toBe('true');
    expect(within(pane()).getByRole('switch', { name: 'Reminders to answer' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
  });

  it('opens at /messages/automatic, and Back closes the card keeping what was switched', async () => {
    const router = await at(MESSAGES);
    fireEvent.click(autoRow());
    expect(router.state.location.pathname).toBe(`${MESSAGES}/automatic`);
    fireEvent.click(toggle('Before you come'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe(MESSAGES);
    expect(screen.queryByRole('region', { name: 'Automatic messages' })).toBeNull();
    expect(autoRow().getAttribute('aria-current')).toBeNull();
    expect(autoRow().getAttribute('aria-label')).toBe(
      'Automatic messages, Reminders to answer · On · Before you come · Off',
    );
  });

  it('opens the view-only card at its own state, so a reload keeps it', async () => {
    const router = await at(`${MESSAGES}?state=noManage`);
    fireEvent.click(autoRow());
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
      `${MESSAGES}/automatic?state=viewOnly`,
    );
    await screen.findByRole('region', { name: 'Automatic messages' });
    expect(toggle('Reminders to answer').getAttribute('aria-disabled')).toBe('true');
  });

  it('follows the switches: turned off in the pane, the row says Off', async () => {
    await open('live');
    fireEvent.click(toggle('Before you come'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }));
    expect(autoRow().getAttribute('aria-label')).toBe(
      'Automatic messages, Reminders to answer · On · Before you come · Off',
    );
  });

  it('reads one switch off as the row’s line', async () => {
    await open('oneOff');
    expect(autoRow().textContent).toContain('Reminders to answer · Off · Before you come · On');
  });

  it('gives back the conversation pane when a conversation is opened', async () => {
    const router = await at(`${MESSAGES}?state=inUse`);
    fireEvent.click(autoRow());
    fireEvent.click(conversation(/^Inês Duarte/));
    expect(router.state.location.pathname).toBe(MESSAGES);
    expect(screen.queryByRole('region', { name: 'Automatic messages' })).toBeNull();
    expect(autoRow().getAttribute('aria-current')).toBeNull();
    expect(conversation(/^Inês Duarte/).getAttribute('aria-current')).toBe('true');
  });

  it('is skipped by J and K, which move between conversations only', async () => {
    await at(`${MESSAGES}?state=inUse`);
    autoRow().focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'j' });
    await vi.waitFor(() => expect(document.activeElement).toBe(conversation(/^Inês Duarte/)));
    expect(autoRow().getAttribute('aria-current')).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'k' });
    await new Promise((done) => setTimeout(done, 50));
    expect(document.activeElement).not.toBe(autoRow());
  });

  it('stays with no conversations yet', async () => {
    await at(`${MESSAGES}?state=first`);
    expect(screen.getByText('No conversations yet')).toBeTruthy();
    expect(autoRow()).toBeTruthy();
  });

  it('stays when the list did not load, beside Try again', async () => {
    await at(`${MESSAGES}?state=notLoaded`);
    expect(screen.getByRole('alert').textContent).toContain('The messages did not load.');
    expect(autoRow()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Messages' }),
      ),
    );
  });

  it('shows the card that did not load, and Try again brings its switches back', async () => {
    await open('notLoaded');
    expect(within(pane()).getByRole('alert').textContent).toContain('The messages did not load.');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('link', { name: 'Automatic messages' })).toBeTruthy();
    fireEvent.click(within(pane()).getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(autoRow()).toBeTruthy();
    expect(toggle('Reminders to answer')).toBeTruthy();
    expect(document.activeElement?.id).toBe('am-auto');
  });

  it.each([
    ['es', 'Los mensajes no se han cargado.', 'Reintentar'],
    ['fr', 'Les messages ne se sont pas chargés.', 'Réessayer'],
    ['pt', 'As mensagens não carregaram.', 'Tentar novamente'],
  ])('says both failures in %s with ?locale=', async (locale, words, again) => {
    for (const path of [MESSAGES, `${MESSAGES}/automatic`]) {
      await at(`${path}?state=notLoaded&locale=${locale}`);
      const alert = screen.getByRole('alert');
      expect(within(alert).getByText(words)).toBeTruthy();
      expect(within(alert).getByRole('button', { name: again })).toBeTruthy();
      cleanup();
    }
  });

  it('reads the card’s draft line while the event is a draft', async () => {
    await at(`${MESSAGES}?state=closedDraft`);
    expect(autoRow().textContent).toContain(DRAFT);
  });

  it('shows On or Off without messages.manage, not pressable, with the card’s own reason', async () => {
    await open('viewOnly');
    const reason = 'Only someone who can change Messages can turn these on or off.';
    expect(within(pane()).getByText(reason)).toBeTruthy();
    const reminders = toggle('Reminders to answer');
    expect(reminders.getAttribute('aria-checked')).toBe('true');
    expect(reminders.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(reminders);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(reminders.getAttribute('aria-checked')).toBe('true');
    const sms = toggle('Also by SMS');
    expect(sms.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(sms);
    expect(sms.getAttribute('aria-checked')).toBe('false');
  });
});

describe('An automatic send in the Messages list (sc-3974, #108088)', () => {
  const sendRow = () => conversation(/^Automatic · Reminders to answer/);
  const section = (name: string) =>
    screen.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) })
      .parentElement as HTMLElement;

  it('lands in Done as its own row, Automatic · its name, with its reach and no tag', async () => {
    await at(`${MESSAGES}?state=automaticSent`);
    const row = within(section('Done')).getByRole('link', {
      name: /^Automatic · Reminders to answer/,
    });
    expect(row.textContent).toContain('Email · Reached 58 of 61');
    expect(row.textContent).toContain('Oct 29');
    expect(
      within(section('Needs you')).queryByRole('link', { name: /^Automatic · Reminders/ }),
    ).toBeNull();
  });

  it('opens in the pane with who it reached and why not, and no body or composer', async () => {
    await at(`${MESSAGES}?state=automaticSent`);
    fireEvent.click(sendRow());
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Automatic · Reminders to answer' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Reached 58 of 61' })).toBeTruthy();
    expect(
      screen.getByText('A reminder to each guest of what they still owed that day.'),
    ).toBeTruthy();
    expect(document.querySelector('.mg-reached-line .am-pill')).toBeNull();
    expect(screen.getByText('Joaquín Ruiz')).toBeTruthy();
    expect(screen.getByText(/No email address/)).toBeTruthy();
    expect(screen.getByText('Lars Johansson')).toBeTruthy();
    expect(screen.getByText('Tomás Ferreira')).toBeTruthy();
    expect(sendRow().getAttribute('aria-current')).toBe('true');
    expect(document.querySelector('.mg-pane textarea, .mg-pane [role="textbox"]')).toBeNull();
  });

  it('lists every guest it reached by name, none folded into a count', async () => {
    await at(`${MESSAGES}?state=automaticSentOpen`);
    const reached = screen.getByRole('region', { name: 'Reached · 58' });
    const names = within(reached)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.mg-person-name')?.textContent)
      .filter((name): name is string => name != null);
    expect(names).toHaveLength(58);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
    expect(screen.queryByText(/ more$/)).toBeNull();
  });

  it('shows the head and its line at once, and quiet shapes while the deliveries load', async () => {
    await at(`${MESSAGES}?state=automaticSentLoading`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Automatic · Reminders to answer' }),
    ).toBeTruthy();
    expect(
      screen.getByText(/A reminder to each guest of what they still owed that day/),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: 'Reached 58 of 61' })).toBeNull();
    expect(document.querySelector('.am-sent-bones')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('names both channels and draws each guest’s text beside their email when it went by email and SMS (sc-112821)', async () => {
    await at(`${MESSAGES}?state=automaticSentBoth`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Automatic · Reminders to answer' }),
    ).toBeTruthy();
    expect(screen.getByText('Email and SMS · Thu, Oct 29, 10:00')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Reached 59 of 64' })).toBeTruthy();
    expect(sendRow().textContent).toContain('Email and SMS · Reached 59 of 64');
    const linesOf = (name: string) =>
      Array.from(
        within(document.querySelector('.mg-reached-body') as HTMLElement)
          .getByText(name)
          .closest('.mg-person')
          ?.querySelectorAll('.mg-person-lines li') ?? [],
      ).map((line) => line.textContent);
    expect(linesOf('Kwame Mensah')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Delivered · 10:01',
    ]);
    expect(linesOf('Lucía Ortega')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Held: waiting for credits',
    ]);
    expect(linesOf('Pedro Santos')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Not sent: too late',
    ]);
    expect(linesOf('Camille Dubois')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Not sent: stopped after 24 hours',
    ]);
    expect(linesOf('Bruno Alves')[1]).toBe('SMS · Not sent · Stopped texts');
    expect(linesOf('Hana Sato')[1]).toMatch(/^SMS · Waiting until 09:00/);
    expect(linesOf('Chidi Okeke')[1]).toMatch(/^SMS · Failed · /);
    expect(linesOf('Gabriel Mendes')).toEqual(['SMS · Delivered · 10:01']);
    expect(linesOf('Lars Johansson')).toEqual([
      'Email · Not sent · Unsubscribed',
      'SMS · Delivered · 10:01',
    ]);
    expect(screen.getByRole('region', { name: /^Held · 1/ })).toBeTruthy();
    expect(linesOf('Mei Lin Chen')).toEqual(['SMS · Not sent: too late']);
  });

  it('words a held and a lapsed WhatsApp reminder with the existing delivery lines, never the 24-hour one (sc-181859)', async () => {
    await at(`${MESSAGES}?state=automaticSentWhatsApp`);
    expect(screen.getByText('Email, SMS and WhatsApp · Thu 29 Oct, 10:00')).toBeTruthy();
    const linesOf = (name: string) =>
      Array.from(
        within(document.querySelector('.mg-reached-body') as HTMLElement)
          .getByText(name)
          .closest('.mg-person')
          ?.querySelectorAll('.mg-person-lines li') ?? [],
      ).map((line) => line.textContent);
    expect(linesOf('Ana Pereira')).toEqual(['WhatsApp · Held: waiting for credits']);
    expect(linesOf('Mei Lin Chen')).toEqual(['WhatsApp · Not sent: too late']);
    expect(linesOf('Lucía Ortega')).toEqual([
      'Email · Delivered · 10:00',
      'WhatsApp · Held: waiting for credits',
    ]);
    expect(linesOf('Pedro Santos')).toEqual([
      'Email · Delivered · 10:00',
      'WhatsApp · Not sent: too late',
    ]);
    expect(linesOf('Kwame Mensah')).toEqual([
      'Email · Delivered · 10:00',
      'WhatsApp · Delivered · 10:01',
    ]);
    expect(
      Array.from(document.querySelectorAll('.mg-person-lines li')).some((line) =>
        line.textContent?.startsWith('WhatsApp · Not sent: stopped after 24 hours'),
      ),
    ).toBe(false);
  });

  it('keeps Email alone in the head when the send went by email only', async () => {
    await at(`${MESSAGES}?state=automaticSentOpen`);
    expect(await screen.findByText('Email · Thu, Oct 29, 10:00')).toBeTruthy();
  });

  it('is a row J and K land on', async () => {
    await at(`${MESSAGES}?state=automaticSent`);
    conversation(/^Invitation/).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'k' });
    await vi.waitFor(() => expect(document.activeElement).toBe(sendRow()));
  });
});

describe('Before you come’s Also by SMS and WhatsApp (sc-4329)', () => {
  const paid = () => toggle('Also by SMS and WhatsApp');
  const NOTE =
    'Before you come and its SMS and WhatsApp setting are AC, not yet built: the API’s automatic messages have Reminders to answer only (sc-4329, sc-5937).';

  it('shows the second switch off, by email only, with what turning it on would add as its description', async () => {
    await open('bycEmailOnly');
    expect(paid().getAttribute('aria-checked')).toBe('false');
    expect(paid().textContent).toContain('Off');
    const figure = document.getElementById(paid().getAttribute('aria-describedby') ?? '');
    expect(figure?.textContent).toBe('About 56 credits');
    expect(screen.getByText('Next on Friday 18 Dec, to 9 guests as things stand.')).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it('turns on and off without asking, keeps focus, says it, and counts the guests it now reaches', async () => {
    await open('bycEmailOnly');
    paid().focus();
    fireEvent.click(paid());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(paid().getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(paid());
    expect(screen.getByText('Also by SMS and WhatsApp is on.')).toBeTruthy();
    expect(screen.getByText('Next on Friday 18 Dec, to 12 guests as things stand.')).toBeTruthy();
    expect(screen.getByText('About 56 credits')).toBeTruthy();
    fireEvent.click(paid());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(paid().getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Also by SMS and WhatsApp is off.')).toBeTruthy();
    expect(screen.getByText('Next on Friday 18 Dec, to 9 guests as things stand.')).toBeTruthy();
  });

  it('asks for the 12 it reaches when on, hides the inset once off, and remembers it when back on', async () => {
    await open('bycPaidOn');
    expect(paid().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle('Before you come'));
    const asked = screen.getByRole('dialog', { name: 'Turn off Before you come?' });
    expect(within(asked).getByText('12 guests who are coming will not get it.')).toBeTruthy();
    fireEvent.click(within(asked).getByRole('button', { name: 'Turn off' }));
    expect(screen.queryByRole('switch', { name: 'Also by SMS and WhatsApp' })).toBeNull();
    fireEvent.click(toggle('Before you come'));
    expect(paid().getAttribute('aria-checked')).toBe('true');
  });

  it('says when the day’s message went in place of the next, with what texting the guests with no email would take, and turns off at once', async () => {
    await open('alreadyGone');
    expect(screen.getByText('Sent on Friday 18 Dec, to 10 guests.')).toBeTruthy();
    expect(screen.queryByText(/^Next on Friday 18 Dec/)).toBeNull();
    const figure = document.getElementById(paid().getAttribute('aria-describedby') ?? '');
    expect(figure?.textContent).toBe('About 34 credits');
    fireEvent.click(toggle('Before you come'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle('Before you come').getAttribute('aria-checked')).toBe('false');
  });

  it('once sent by SMS and WhatsApp too, says it went to 13 with nothing left to add', async () => {
    await open('alreadyGonePaid');
    expect(screen.getByText('Sent on Friday 18 Dec, to 13 guests.')).toBeTruthy();
    expect(paid().getAttribute('aria-checked')).toBe('true');
    expect(paid().getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText(/^About \d+ credits?$/)).toBeNull();
  });

  it('goes to nobody while the coming have a phone only, and turns off at once', async () => {
    await open('beforeNobody');
    expect(screen.getByText('Next on Friday 18 Dec, to nobody as things stand.')).toBeTruthy();
    expect(screen.getByText('About 12 credits')).toBeTruthy();
    fireEvent.click(toggle('Before you come'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle('Before you come').getAttribute('aria-checked')).toBe('false');
  });

  it('shows its word and figure without messages.manage, and cannot be pressed', async () => {
    await open('viewOnly');
    expect(paid().getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('About 56 credits')).toBeTruthy();
    fireEvent.click(paid());
    expect(paid().getAttribute('aria-checked')).toBe('false');
  });

  it('is not shown in a draft, and appears off once live', async () => {
    await open('draft');
    expect(screen.queryByRole('switch', { name: 'Also by SMS and WhatsApp' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Make live' }));
    expect(paid().getAttribute('aria-checked')).toBe('false');
  });
});

describe('A day’s Before you come, sent (sc-4329)', () => {
  const body = () => document.querySelector('.mg-reached-body') as HTMLElement;
  const linesOf = (name: string) =>
    Array.from(
      within(body())
        .getByText(name)
        .closest('.mg-person')
        ?.querySelectorAll('.mg-person-lines li') ?? [],
    ).map((line) => line.textContent);
  const HELD = 'No credits left. It goes once you add credits, if that is before the event starts.';
  const LATE = 'No credits left when the event started. It was not charged.';
  const WHEN =
    /^The scheduled send is the day before the event at 10:00, in the event’s time zone\..+it expires\.$/u;

  async function sent(state: string): Promise<void> {
    await at(`${MESSAGES}?state=${state}`);
    await screen.findByRole('heading', { level: 2, name: 'Automatic · Before you come' });
  }

  it('lands in Done with its channels and reach, and opens with its own When line', async () => {
    await sent('beforeSentHeld');
    const row = conversation(/^Automatic · Before you come/);
    expect(row.textContent).toContain('Email, SMS and WhatsApp · Reached 9 of 12');
    expect(row.textContent).toContain('Dec 18');
    expect(screen.getByText('Email, SMS and WhatsApp · Fri, Dec 18, 10:00')).toBeTruthy();
    expect(screen.getByText(WHEN)).toBeTruthy();
    expect(
      screen.queryByText('A reminder to each guest of what they still owed that day.'),
    ).toBeNull();
  });

  it('holds the texts with no credits: 3 held, each line saying why, and Add credits', async () => {
    await sent('beforeSentHeld');
    expect(
      screen.getByRole('heading', { level: 3, name: 'Reached 9 of 12 · 3 held' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Held · 3' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Reached · 9' })).toBeTruthy();
    expect(linesOf('Kwame Mensah')).toEqual(['Email · Delivered · 10:01', `SMS · Held${HELD}`]);
    expect(linesOf('Lucía Ortega')).toEqual([
      'Email · Delivered · 10:01',
      `WhatsApp · Held${HELD}`,
    ]);
    expect(linesOf('Joaquín Ruiz')).toEqual([`SMS · Held${HELD}`]);
    expect(linesOf('Chidi Okeke')).toEqual([`WhatsApp · Held${HELD}`]);
    expect(linesOf('Abena Mensah')).toEqual(['Email · Delivered · 10:00']);
    const inset = body().querySelector('.am-sent-held') as HTMLElement;
    expect(inset.textContent).toContain(`Held${HELD}`);
    expect(within(inset).getByRole('link', { name: 'Add credits' }).getAttribute('href')).toBe(
      '/demo/settings/plan-and-billing',
    );
  });

  it('never sends them once the event has started: 3 not sent, not charged, no action', async () => {
    await sent('beforeSentTooLate');
    expect(
      screen.getByRole('heading', { level: 3, name: 'Reached 9 of 12 · 3 not sent: too late' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Not sent: too late · 3' })).toBeTruthy();
    expect(linesOf('Mei Lin Chen')).toEqual([`SMS · Not sent: too late${LATE}`]);
    expect(linesOf('Kwame Mensah')[1]).toBe(`SMS · Not sent: too late${LATE}`);
    const inset = body().querySelector('.am-sent-held') as HTMLElement;
    expect(inset.textContent).toContain(`Not sent: too late${LATE}`);
    expect(within(inset).queryByRole('link')).toBeNull();
  });

  it('goes by email only: no SMS or WhatsApp line, and the three with no email not reached', async () => {
    await sent('beforeSentEmailOnly');
    expect(screen.getByText('Email · Fri, Dec 18, 10:00')).toBeTruthy();
    expect(conversation(/^Automatic · Before you come/).textContent).toContain(
      'Email · Reached 9 of 12',
    );
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Reached 9 of 12 · 3 with no email address',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'No email address · 3' })).toBeTruthy();
    expect(linesOf('Joaquín Ruiz')).toEqual(['Not reached · No email address']);
    expect(linesOf('Kwame Mensah')).toEqual(['Email · Delivered · 10:01']);
    expect(
      Array.from(body().querySelectorAll('.mg-person-lines'), (lines) => lines.textContent).join(),
    ).not.toMatch(/SMS|WhatsApp/);
    expect(body().querySelector('.am-sent-held')).toBeNull();
  });

  it('spends 34 credits on the guests with no email first, and holds the rest: all 12 reached', async () => {
    await sent('beforeSentPartial');
    expect(screen.getByRole('heading', { level: 3, name: 'Reached 12 of 12' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Reached · 12' })).toBeTruthy();
    expect(linesOf('Joaquín Ruiz')).toEqual(['SMS · Delivered · 10:01']);
    expect(linesOf('Chidi Okeke')).toEqual(['WhatsApp · Delivered · 10:01']);
    expect(linesOf('Mei Lin Chen')).toEqual(['SMS · Delivered · 10:01']);
    expect(linesOf('Kwame Mensah')).toEqual(['Email · Delivered · 10:01', `SMS · Held${HELD}`]);
    expect(linesOf('Lucía Ortega')).toEqual([
      'Email · Delivered · 10:01',
      `WhatsApp · Held${HELD}`,
    ]);
    expect(
      within(body().querySelector('.am-sent-held') as HTMLElement).getByRole('link', {
        name: 'Add credits',
      }),
    ).toBeTruthy();
  });
});

describe('Reminders to answer’s Also by SMS and its figure (sc-5937, sc-163997)', () => {
  const words = () => document.getElementById('am-reminders-when');
  const sms = () => toggle('Also by SMS');

  it('shows the second switch off, with what turning it on would add beside it, not under the description', async () => {
    await open('live');
    expect(sms().getAttribute('aria-checked')).toBe('false');
    expect(words()?.textContent).not.toContain('credits');
    const figure = document.getElementById(
      (sms().getAttribute('aria-describedby') ?? '').split(' ')[0] ?? '',
    );
    expect(figure?.textContent).toBe('About 256 credits');
  });

  it('turns on and off without asking, keeps focus, and says it', async () => {
    await open('live');
    sms().focus();
    fireEvent.click(sms());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sms().getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(sms());
    expect(screen.getByText('Also by SMS is on.')).toBeTruthy();
    fireEvent.click(sms());
    expect(screen.getByText('Also by SMS is off.')).toBeTruthy();
  });

  it('shows the figure on, and none at 0 with the switch still there', async () => {
    await open('remindersSmsOn');
    expect(sms().getAttribute('aria-checked')).toBe('true');
    expect(document.getElementById('am-reminders-paid-credits')?.textContent).toBe(
      'About 256 credits',
    );
    cleanup();
    await open('remindersSmsNone');
    expect(sms().getAttribute('aria-checked')).toBe('true');
    expect(document.getElementById('am-reminders-paid-credits')).toBeNull();
  });

  it('has no second switch once Reminders to answer is off', async () => {
    await open('oneOff');
    expect(screen.queryByRole('switch', { name: 'Also by SMS' })).toBeNull();
  });
});

describe('Reminders to answer by WhatsApp (sc-181859)', () => {
  const whatsApp = () => screen.getByRole('switch', { name: 'Also by WhatsApp' });
  const figure = () => document.getElementById('am-reminders-whatsapp-credits')?.textContent;

  it('sits under Also by SMS, off, with its own figure, and turns on without asking', async () => {
    await open('live');
    expect(whatsApp().getAttribute('aria-checked')).toBe('false');
    expect(figure()).toBe('About 12 credits');
    fireEvent.click(whatsApp());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(whatsApp().getAttribute('aria-checked')).toBe('true');
    expect(toggle('Also by SMS').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Also by WhatsApp is on.')).toBeTruthy();
  });

  it('draws a figure it cannot give in secondary ink with no coin, as the product does', async () => {
    const shown = () => document.getElementById('am-reminders-whatsapp-credits');
    for (const state of ['remindersWhatsAppUnavailable', 'remindersWhatsAppLoading']) {
      await open(state);
      expect(shown()?.classList.contains('am-paid-note')).toBe(true);
      expect(shown()?.querySelector('svg')).toBeNull();
      cleanup();
    }
    await open('live');
    expect(shown()?.classList.contains('am-paid-note')).toBe(false);
    expect(shown()?.querySelector('svg')).not.toBeNull();
  });

  it('cannot be turned on while its figure cannot be worked out, and can be turned off', async () => {
    await open('remindersWhatsAppUnavailable');
    expect(figure()).toBe('Credit estimate unavailable.');
    fireEvent.click(whatsApp());
    expect(whatsApp().getAttribute('aria-checked')).toBe('false');
    cleanup();
    await open('remindersWhatsAppUnavailableOn');
    fireEvent.click(whatsApp());
    expect(whatsApp().getAttribute('aria-checked')).toBe('false');
  });

  it('stays with Reminders to answer off while a saved ask is due, so it can be withdrawn', async () => {
    await open('remindersFollowUp');
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('switch', { name: 'Also by SMS' })).toBeNull();
    expect(
      screen.getByText('The reminder requested by 1 guest is still scheduled for Saturday 5 Dec.'),
    ).toBeTruthy();
    expect(figure()).toBe('About 2 credits');
    fireEvent.click(whatsApp());
    expect(whatsApp().getAttribute('aria-checked')).toBe('false');
  });

  it('is read-only without messages.manage', async () => {
    await open('remindersFollowUpViewOnly');
    fireEvent.click(whatsApp());
    expect(whatsApp().getAttribute('aria-checked')).toBe('true');
  });
});
