import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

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
const DRAFT = 'These are off while the event is a draft, and turn on when you publish it.';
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
    expect(screen.getByText('Next on Friday, Dec 4, to 63 guests as things stand.')).toBeTruthy();
    expect(screen.getByText('Next on Friday, Dec 18, to 12 guests as things stand.')).toBeTruthy();
    expect(
      screen.getAllByText(
        /by email, text or both, as their invitation went, and by email if it went another way\./,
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
    expect(screen.queryByText(/Next on Friday, Dec 4/)).toBeNull();
    expect(screen.getByText('Reminders to answer is off.')).toBeTruthy();
    fireEvent.click(toggle('Reminders to answer'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Next on Friday, Dec 4, to 63 guests as things stand.')).toBeTruthy();
  });

  it('turns off at once with nothing waiting', async () => {
    await open('nextNone');
    expect(screen.getByText('Next on Friday, Dec 4, to nobody as things stand.')).toBeTruthy();
    fireEvent.click(toggle('Reminders to answer'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('false');
  });

  it('keeps both off in a draft with one reason, and publishing switches them on', async () => {
    await open('draft');
    expect(within(pane()).getAllByText(DRAFT)).toHaveLength(1);
    fireEvent.click(toggle('Reminders to answer'));
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Publish the event' }));
    expect(toggle('Reminders to answer').getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(/while the event is a draft/)).toBeNull();
  });

  it('skips the 7-day reminder when published 4 days before replies close', async () => {
    await open('publishLate');
    fireEvent.click(screen.getByRole('button', { name: 'Publish the event' }));
    expect(screen.getByText('Next on Tuesday, Dec 8, to 3 guests as things stand.')).toBeTruthy();
  });

  it('keeps Reminders to answer on without a reply-by date while the Not sure yet ask is ahead', async () => {
    await open('noReplyBy');
    expect(toggle('Reminders to answer').getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByText('Next on Saturday, Dec 5, to 3 guests as things stand.')).toBeTruthy();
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
