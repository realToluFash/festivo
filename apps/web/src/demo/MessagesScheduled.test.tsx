import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const KEPT = 'Your text is still here. Reload to see the message as it is now.';
const SUBJECT = 'On the day: where to find us';

async function messages(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function list(): HTMLElement {
  return screen.getByRole('region', { name: 'Messages' });
}

function pane(): HTMLElement {
  return document.querySelector<HTMLElement>('.mg-pane') as HTMLElement;
}

/** The refused save as each state opens it: the alert focused, the typed text kept, Save refused again. */
async function refused(state: string, first: string): Promise<HTMLElement> {
  await messages(state);
  const alert = screen.getByRole('alert');

  expect(alert.textContent).toBe(`${first}${KEPT}Reload`);
  await vi.waitFor(() => expect(document.activeElement).toBe(alert));
  expect(screen.queryByText(/^Editing\. It still goes/u)).toBeNull();
  expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe(
    SUBJECT,
  );
  expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toContain(
    'The doors open at 17:15.',
  );

  screen.getByRole('textbox', { name: 'Subject' }).focus();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await vi.waitFor(() => expect(document.activeElement).toBe(alert));
  expect(screen.queryByText('Saved.')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toContain(
    'The doors open at 17:15.',
  );

  fireEvent.click(within(alert).getByRole('button', { name: 'Reload' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
  const heading = screen.getByRole('heading', { level: 2, name: SUBJECT });

  await vi.waitFor(() => expect(document.activeElement).toBe(heading));

  return heading;
}

function noActions(): void {
  for (const name of ['Edit', 'Send now', 'Cancel…'])
    expect(within(pane()).queryByRole('button', { name })).toBeNull();
}

describe('A scheduled message’s refused save (sc-3963)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  it('names who changed it, and Reload shows their version, still Scheduled', SLOW, async () => {
    await refused('editConflict', 'Not saved. Bisi Okafor changed this message.');

    expect(within(pane()).getByText(/The doors open at 17:00\.$/u)).toBeDefined();
    expect(within(pane()).queryByText(/17:15/u)).toBeNull();
    for (const name of ['Edit', 'Send now', 'Cancel…'])
      expect(within(pane()).getByRole('button', { name })).toBeDefined();

    fireEvent.click(within(pane()).getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toContain(
      'The doors open at 17:00.',
    );
  });

  it('says it has already been sent, and Reload shows it as sent', SLOW, async () => {
    await refused('editSent', 'Not saved. This message has already been sent.');

    noActions();
    expect(within(pane()).getByText('On their page')).toBeDefined();
    expect(within(pane()).getByText('Folake Adeyemi · 09:00')).toBeDefined();
    expect(within(list()).queryByRole('heading', { name: /^Scheduled/u })).toBeNull();
    expect(
      within(list()).getByRole('link', {
        name: `${SUBJECT}, To Guests who… Is coming · Folake Adeyemi · Email and SMS · Reached 94 of 96, 09:00, Not reached · 2`,
      }),
    ).toBeDefined();
  });

  it('says it has been cancelled, and Reload shows who cancelled it', SLOW, async () => {
    await refused('editCancelled', 'Not saved. This message has been cancelled.');

    noActions();
    expect(
      within(pane()).getByText('Cancelled by Bisi Okafor at 09:46. It was not sent.'),
    ).toBeDefined();
    expect(
      within(list()).getByRole('link', {
        name: `${SUBJECT}, Cancelled by Bisi Okafor at 09:46, 09:46, Cancelled`,
      }),
    ).toBeDefined();
  });

  it('says it was too late to send, and Reload shows Not sent: too late', SLOW, async () => {
    await refused('editTooLate', 'Not saved. This message was too late to send.');

    noActions();
    expect(within(pane()).getByText('Not sent: too late')).toBeDefined();
    expect(
      within(pane()).getByText(
        'The event was not resumed or restored within 48 hours of this message’s time.',
      ),
    ).toBeDefined();
    expect(
      within(list()).getByRole('link', {
        name: `${SUBJECT}, To Guests who… Is coming · Thu, Nov 5, 09:00, Not sent: too late`,
      }),
    ).toBeDefined();
  });
});

const PAUSED =
  'This message is waiting while the event is paused. If the event is live again by this message’s time, it goes then. If not, it goes soon after the event is live again, unless that is more than 48 hours late.';

function section(name: string): HTMLElement {
  const head = within(list()).getByRole('heading', { level: 2, name: new RegExp(`^${name}`, 'u') });

  return head.closest('.mg-section') as HTMLElement;
}

describe('A scheduled message while its event is paused, finished, or too late (sc-3963)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  it.each([
    ['scheduledPaused', 'Thu, Nov 5', '09:00'],
    ['scheduledPausedLate', 'Tue, Nov 3', '08:00'],
  ])(
    '%s: the paused line where Goes… was, the time kept under it',
    SLOW,
    async (state, day, time) => {
      await messages(state);

      expect(within(pane()).getByText(PAUSED)).toBeDefined();
      expect(within(pane()).queryByText(/^Goes /u)).toBeNull();
      expect(within(pane()).getByText(`${day}, ${time} London time`)).toBeDefined();
      for (const name of ['Edit', 'Send now', 'Cancel…'])
        expect(within(pane()).getByRole('button', { name })).toBeDefined();
      expect(
        within(section('Scheduled')).getByRole('link', {
          name: `${SUBJECT}, To Guests who… Is coming · ${day}, ${time}, Scheduled`,
        }),
      ).toBeDefined();
    },
  );

  it(
    'reads Editing. with no time while paused, keeps the paused line and the time, and focuses the message',
    SLOW,
    async () => {
      await messages('scheduledPausedEdit');

      expect(within(pane()).getByText('Editing.')).toBeDefined();
      expect(within(pane()).queryByText(/^Editing\. It still goes/u)).toBeNull();
      expect(within(pane()).getByText(PAUSED)).toBeDefined();
      expect(within(pane()).getByText('Thu, Nov 5, 09:00 London time')).toBeDefined();
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(document.querySelector('[data-focus="body"]')),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(within(pane()).getByText(PAUSED)).toBeDefined();
      expect(within(pane()).queryByText(/^Goes /u)).toBeNull();
    },
  );

  it('reads Cancelled by Soirely with the reason, no actions, in Done', SLOW, async () => {
    await messages('scheduledFinished');

    noActions();
    expect(
      within(pane()).getByText(/^Cancelled by Soirely at 09:30\. It was not sent\./u),
    ).toBeDefined();
    expect(
      within(pane()).getByText('The event finished before this message was due.'),
    ).toBeDefined();
    expect(within(list()).queryByRole('heading', { name: /^Scheduled/u })).toBeNull();
    expect(
      within(section('Done')).getByRole('link', {
        name: `${SUBJECT}, Cancelled by Soirely at 09:30, 09:30, Cancelled`,
      }),
    ).toBeDefined();
  });

  it.each([
    ['scheduledPaused', /Paused/u],
    ['scheduledPausedLate', /Paused/u],
    ['scheduledPausedEdit', /Paused/u],
    ['scheduledTooLate', /Paused/u],
    ['scheduledFinished', /Called off$/u],
  ])('%s: the event beside it reads %s in the sidebar', SLOW, async (state, reads) => {
    await messages(state);

    expect(document.querySelector('.ev-side-event')?.textContent).toMatch(reads);
  });

  it('a scheduled message with its event live: the sidebar reads neither', SLOW, async () => {
    await messages('scheduled');

    expect(document.querySelector('.ev-side-event')?.textContent).not.toMatch(/Paused|Called off/u);
  });

  it('reads Not sent: too late with the reason, no actions, in Done', SLOW, async () => {
    await messages('scheduledTooLate');

    noActions();
    expect(within(pane()).getAllByText('Not sent: too late').length).toBeGreaterThan(0);
    expect(
      within(pane()).getByText(
        'The event was not resumed or restored within 48 hours of this message’s time.',
      ),
    ).toBeDefined();
    expect(
      within(section('Done')).getByRole('link', {
        name: `${SUBJECT}, To Guests who… Is coming · Sat, Oct 31, 09:00, Not sent: too late`,
      }),
    ).toBeDefined();
  });
});

describe('A scheduled message that went opens onto who it reached (sc-166191)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  const ROW = `${SUBJECT}, To Guests who… Is coming · Folake Adeyemi · Email and SMS`;

  function row(reached: number, tag: string | null): HTMLElement {
    return within(list()).getByRole('link', {
      name: `${ROW} · Reached ${reached} of 96, 09:00${tag == null ? '' : `, ${tag}`}`,
    });
  }

  function person(name: string) {
    return within(screen.getByText(name).closest('li') as HTMLElement);
  }

  async function whoItReached(): Promise<void> {
    await refused('editSent', 'Not saved. This message has already been sent.');

    expect(within(pane()).getByText('Folake Adeyemi · 09:00')).toBeDefined();
    expect(within(pane()).getByText('Reached 94 of 96 · seen by 3 on their page')).toBeDefined();
    fireEvent.click(within(pane()).getByRole('button', { name: 'Who it reached' }));
    await screen.findByRole('heading', { level: 2, name: 'Reached 94 of 96' });
  }

  it('draws the receipt under it, and Who it reached names the two it missed', SLOW, async () => {
    await whoItReached();

    const cant = screen.getByRole('region', { name: 'Can’t be told · 2' });

    expect([...cant.querySelectorAll('.mg-people > li')].map((one) => one.textContent)).toEqual([
      'TFTomás FerreiraEmail · Not sent · Address is bouncingSMS · No phone numberTheir page · Not seen yetFix email addressAdd a phone numberMark as told in person',
      'JRJoaquín RuizNo email addressNo phone numberTheir page · Not seen yetAdd an email addressAdd a phone numberMark as told in person',
    ]);
    for (const name of ['Fix email address', 'Add a phone number', 'Mark as told in person'])
      expect(person('Tomás Ferreira').getByRole('button', { name })).toBeDefined();
    for (const name of ['Add an email address', 'Add a phone number', 'Mark as told in person'])
      expect(person('Joaquín Ruiz').getByRole('button', { name })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    expect(
      within(screen.getByRole('menu', { name: 'Filter' }))
        .getAllByRole('menuitemradio')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual([
      'Everyone · 96',
      'Not reached · 2',
      'Can’t be told · 2',
      'Reached · 94',
      'Marked as told · 0',
    ]);
    expect(row(94, 'Not reached · 2')).toBeDefined();
  });

  it('keeps a guest sent again under In progress, still not reached', SLOW, async () => {
    await whoItReached();

    fireEvent.click(person('Tomás Ferreira').getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Email address' }), {
      target: { value: 'tomas.ferreira@gmail.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Tomás Ferreira again' }));

    const progress = await screen.findByRole('region', { name: 'In progress · 1' });

    expect(within(progress).getByText('Tomás Ferreira')).toBeDefined();
    expect(within(progress).getByRole('button', { name: 'Mark as told in person' })).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Can’t be told · 1' })).getByText('Joaquín Ruiz'),
    ).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'Reached 94 of 96' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    expect(
      within(screen.getByRole('menu', { name: 'Filter' }))
        .getAllByRole('menuitemradio')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual([
      'Everyone · 96',
      'Not reached · 2',
      'In progress · 1',
      'Can’t be told · 1',
      'Reached · 94',
      'Marked as told · 0',
    ]);
    expect(row(94, 'Not reached · 2')).toBeDefined();
  });

  it('keeps the row and the receipt agreeing through a mark and its Undo', SLOW, async () => {
    await whoItReached();

    fireEvent.click(
      person('Tomás Ferreira').getByRole('button', { name: 'Mark as told in person' }),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Reached 95 of 96' })).toBeDefined();
    expect(row(95, 'Not reached · 1')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Marked as told · 1' }));
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Marked as told · 1' })).getByRole('button', {
        name: 'Undo',
      }),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Reached 94 of 96' })).toBeDefined();
    expect(row(94, 'Not reached · 2')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Not reached · 2' }));
    fireEvent.click(
      person('Tomás Ferreira').getByRole('button', { name: 'Mark as told in person' }),
    );
    fireEvent.click(person('Joaquín Ruiz').getByRole('button', { name: 'Mark as told in person' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Reached 96 of 96' })).toBeDefined();
    expect(row(96, null)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: SUBJECT }));
    await screen.findByRole('heading', { level: 2, name: SUBJECT });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(pane()).getByText('Reached 96 of 96 · seen by 3 on their page')).toBeDefined();
  });
});
