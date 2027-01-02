import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function field(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement;
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

function send(): void {
  fireEvent.keyDown(field(), { key: 'Enter', metaKey: true });
}

function list(): HTMLElement {
  return screen.getByRole('region', { name: 'Messages' });
}

describe('a guest’s conversation at a desk (sc-3976)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it(
    'turns the answer line over when WhatsApp is refused, and offers Email and SMS',
    SLOW,
    async () => {
      await messages('noticeNoConsent');
      const log = screen.getByRole('log', { name: 'Kwame Mensah' });

      expect(within(log).getByText('Sun, Nov 1')).toBeDefined();
      expect(within(log).getByText('What is the dress code?')).toBeDefined();
      expect(within(log).queryByText(/This came by SMS/)).toBeNull();
      expect(field().value).toBe('Formal: suits and long dresses are welcome.');
      expect(
        screen.getByText(
          'Your answer goes on Kwame Mensah’s page. Soirely cannot tell them by WhatsApp.',
        ),
      ).toBeDefined();
      expect(screen.getByText('Has not agreed to WhatsApp')).toBeDefined();
      expect(screen.getByText('Tell them now by:')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Tell them now by email' })).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: 'Tell them now by SMS' }));

      expect(
        screen.getByText('Your answer goes on Kwame Mensah’s page. Soirely tells them by SMS.'),
      ).toBeDefined();
      expect(
        screen.getByText('This text uses 9 credits. Credits after sending: 1,491.'),
      ).toBeDefined();
      expect(screen.queryByText('Has not agreed to WhatsApp')).toBeNull();
      expect(document.activeElement).toBe(field());
    },
  );

  it('puts the answer on their page as Not sent when sent without a channel', SLOW, async () => {
    await messages('noticeBouncing');
    const log = screen.getByRole('log', { name: 'Inês Duarte' });

    expect(within(log).getByText('Email · Bounced')).toBeDefined();
    expect(
      screen.getByText(
        'No other channel can tell them now. They see your answer when they next open their page.',
      ),
    ).toBeDefined();

    send();

    expect(within(log).getByText('Email · Not sent · Address is bouncing')).toBeDefined();
    await vi.waitFor(() =>
      expect(said()).toContain(
        'Your answer to Inês Duarte: Email · Not sent · Address is bouncing.',
      ),
    );
    expect(field().value).toBe('');
    expect(screen.getByText('Address is bouncing')).toBeDefined();
  });

  it('says a WhatsApp message unavailable in their language after Send', SLOW, async () => {
    await messages('noticeNoTemplate');

    expect(
      screen.getByText('Soirely’s WhatsApp message cannot be sent in Spanish at the moment.'),
    ).toBeDefined();
    send();

    expect(
      within(screen.getByRole('log', { name: 'Lucía Ortega' })).getByText(
        'WhatsApp · Not sent · WhatsApp message unavailable in Spanish',
      ),
    ).toBeDefined();
  });

  it(
    'offers SMS when their email is unsubscribed and their number never stopped',
    SLOW,
    async () => {
      await messages('noticeUnsubscribedSms');

      expect(
        screen.getByText(
          'Your answer goes on Kwame Mensah’s page. Soirely cannot tell them by email.',
        ),
      ).toBeDefined();
      expect(screen.getByText('Unsubscribed')).toBeDefined();
      expect(screen.queryByText(/No other channel can tell them now/)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Tell them now by SMS' }));

      expect(
        screen.getByText('Your answer goes on Kwame Mensah’s page. Soirely tells them by SMS.'),
      ).toBeDefined();
      expect(
        screen.getByText('This text uses 9 credits. Credits after sending: 1,491.'),
      ).toBeDefined();
    },
  );

  it(
    'names no channel until the check answers, then the refusal, then SMS (QA #194570)',
    SLOW,
    async () => {
      await messages('noticeChecking');

      expect(screen.getByText('Your answer goes on Kwame Mensah’s page.')).toBeDefined();
      expect(screen.queryByText(/Soirely tells them by/)).toBeNull();
      expect(screen.queryByText(/Soirely cannot tell them/)).toBeNull();
      expect(screen.queryByText('Tell them now by:')).toBeNull();
      expect(screen.queryByText(/No other channel can tell them now/)).toBeNull();

      await screen.findByText(
        'Your answer goes on Kwame Mensah’s page. Soirely cannot tell them by email.',
        {},
        WAIT,
      );
      expect(screen.getByText('Unsubscribed')).toBeDefined();
      expect(screen.queryByText('Tell them now by:')).toBeNull();
      expect(screen.queryByText(/No other channel can tell them now/)).toBeNull();
      await waitFor(() =>
        expect(said()).toContain(
          'Your answer goes on Kwame Mensah’s page. Soirely cannot tell them by email. Unsubscribed',
        ),
      );

      await screen.findByRole('button', { name: 'Tell them now by SMS' }, WAIT);
      expect(screen.getByText('Tell them now by:')).toBeDefined();
    },
  );

  it('records Not sent when Send is pressed before the check answers', SLOW, async () => {
    await messages('noticeChecking');

    send();
    const log = screen.getByRole('log', { name: 'Kwame Mensah' });

    expect(await within(log).findByText('Email · Not sent · Unsubscribed', {}, WAIT)).toBeDefined();
  });

  it('marks a stop with its time, and a stopped number’s reason by Intl', SLOW, async () => {
    await messages('noticeStopped');
    const log = screen.getByRole('log', { name: 'Kwame Mensah' });

    expect(within(log).getByText('Kwame Mensah stopped receiving SMS')).toBeDefined();
    expect(within(log).queryByText(/This came by SMS/)).toBeNull();
    expect(
      screen.getByText('Texted STOP on Mon, Nov 2 at 21:40. Texting START brings texts back.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Tell them now by SMS' })).toBeNull();
    expect(
      within(list()).getByRole('link', { name: /SMS · What is the dress code\?/ }),
    ).toBeDefined();
  });

  it(
    'says nothing was sent when the 24 hours ran out, and Send goes as the template',
    SLOW,
    async () => {
      await messages('noticeWindowClosed');
      const alert = screen.getByRole('alert');

      expect(alert.textContent).toContain(
        'Nothing was sent. The 24 hours after their last WhatsApp message ran out while you were writing.',
      );
      expect(alert.textContent).toContain(
        'Send again to tell them with Soirely’s approved WhatsApp message.',
      );
      expect(
        screen.getByText('This WhatsApp message uses 4 credits. Credits after sending: 1,496.'),
      ).toBeDefined();
      expect(
        within(list()).getByRole('link', { name: /WhatsApp · Is there parking at The Landmark\?/ }),
      ).toBeDefined();

      send();

      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        await within(screen.getByRole('log', { name: 'Lucía Ortega' })).findByText(
          'Told by WhatsApp',
          {},
          SLOW,
        ),
      ).toBeDefined();
    },
  );

  it('follows the alert with the refusal when the template can’t go', SLOW, async () => {
    await messages('noticeWindowRefused');

    expect(screen.getByRole('alert').textContent).not.toContain('Send again');
    expect(screen.getByRole('button', { name: 'Tell them now by SMS' })).toBeDefined();
    expect(screen.queryByText(/Credits after sending/)).toBeNull();
  });

  it('lets a notice wait for quiet hours, and says so on the answer', SLOW, async () => {
    await messages('noticeQuiet');

    expect(screen.getByText('This WhatsApp message waits until 09:00, their time.')).toBeDefined();
    expect(
      screen.getByText('This WhatsApp message uses 2 credits. Credits after sending: 1,498.'),
    ).toBeDefined();

    send();

    expect(
      within(screen.getByRole('log', { name: 'Valentina Restrepo' })).getByText(
        'WhatsApp · Waiting until 09:00, their time',
      ),
    ).toBeDefined();
    expect(
      screen.getByText('This WhatsApp message uses 2 credits. Credits after sending: 1,496.'),
    ).toBeDefined();
    expect(screen.getByText('This WhatsApp message waits until 09:00, their time.')).toBeDefined();
  });

  it(
    'past the hourly limit says when, and a press still past it says when again (sc-171229)',
    SLOW,
    async () => {
      await messages('noticeAskLimited');
      const line = screen.getByRole('alert').textContent ?? '';

      expect(line).toMatch(/^Not sent\. Try again at \d\d:\d\d\.$/u);
      fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
      expect(screen.queryByRole('alert')).toBeNull();
      expect((await screen.findByRole('alert')).textContent).toBe(line);
    },
  );

  it(
    'with two credits warnings, past the hourly limit shows the line under the banner pressed only (sc-171229)',
    SLOW,
    async () => {
      await messages('creditsWarningTwoAskLimited');
      const line = screen.getByRole('alert');

      expect(line.textContent).toMatch(/^Not sent\. Try again at \d\d:\d\d\.$/u);
      expect(line.closest('[data-cw]')?.getAttribute('data-cw')).toBe('before');
      expect(screen.getAllByRole('button', { name: 'Ask an owner' })).toHaveLength(2);
    },
  );

  it('asks an owner in place of Add credits, for a member without billing', SLOW, async () => {
    await messages('noticeAskFailed');

    expect(screen.queryByRole('button', { name: 'Add credits' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Not sent. Try again in a moment.');
    expect(screen.getByLabelText('Bisi Okafor, Admin')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      await screen.findByText('The owners have been sent the link to Plan and billing.'),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Tell them now by email' }));
    send();
    expect(
      within(screen.getByRole('log', { name: 'Lucía Ortega' })).getByText('Bisi Okafor · 09:41'),
    ).toBeDefined();
  });

  it('marks texts back on after START, with the usual SMS composer', SLOW, async () => {
    await messages('textsBackOn');
    const log = screen.getByRole('log', { name: 'Kwame Mensah' });

    expect(within(log).getByText('Kwame Mensah started receiving SMS again')).toBeDefined();
    expect(
      screen.getByText('This text uses 9 credits. Credits after sending: 1,491.'),
    ).toBeDefined();
    expect(field().value).toBe('');
  });

  it('says how many attachments a later email had that it did not keep', SLOW, async () => {
    await messages('attachmentsNotKept');
    const log = screen.getByRole('log', { name: 'Camille Dubois' });

    expect(within(log).getByText('2 attachments not kept')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Change guest' })).toBeDefined();
  });

  it('names a number two guests share, and lets the host change the guest', SLOW, async () => {
    await messages('sharedNumber');

    expect(screen.getByText('+44 7700 900412 · shared by 2 guests')).toBeDefined();
    expect(
      screen.getByText(
        '2 guests share this number. Soirely matched it to Kwame Mensah, the one it last messaged there.',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
    const dialog = screen.getByRole('dialog', { name: 'Who is this?' });

    expect(dialog.querySelector('.mg-pick-sender')?.textContent).toBe('+44 7700 900412');
  });

  it(
    'keeps a long name, its address and both French actions in the header, which wraps (QA #184371)',
    SLOW,
    async () => {
      await messages('longNames');
      const head = screen
        .getByRole('heading', {
          level: 2,
          name: 'Marie-Christine Delacroix-Beaumont de Saint-Exupéry',
        })
        .closest('.mg-head') as HTMLElement;

      expect(
        within(head).getByText(
          'marie-christine.delacroix-beaumont@cabinet-saintexupery-avocats.fr',
        ),
      ).toBeDefined();
      const acts = head.querySelector('.mg-head-acts') as HTMLElement;

      expect(within(acts).getByRole('button', { name: 'Changer d’invité' })).toBeDefined();
      expect(within(acts).getByRole('button', { name: 'Marquer comme terminée' })).toBeDefined();
      expect(field()).toBeDefined();
    },
  );

  it('asks which sender Change guest moves when two can be moved', SLOW, async () => {
    await messages('severalSenders');

    expect(screen.getByText('2 senders matched by hand or shared')).toBeDefined();
    expect(
      screen.getByText(
        'Matched to Kwame Mensah by Folake Adeyemi. Later emails from kwame.mensah@outlook.com land here.',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
    const picker = screen.getByRole('dialog', { name: 'Who is this?' });

    const which = within(picker).getByRole('group', { name: 'Which sender?' });

    expect(
      (within(which).getByRole('radio', { name: /kwame\.mensah@outlook\.com/ }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.click(within(which).getByRole('radio', { name: /\+44 7700 900412/ }));

    expect(
      within(picker).getByText(
        'Existing and future messages from +44 7700 900412 will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
      ),
    ).toBeDefined();
  });

  it('names the senders by channel when the member lacks guests.manage', SLOW, async () => {
    await messages('severalSendersNoAddresses');

    expect(screen.getByText('2 senders matched by hand or shared')).toBeDefined();
    expect(
      screen.getByText(
        'Matched to Kwame Mensah by Folake Adeyemi. Later emails from this sender land here.',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
    const picker = screen.getByRole('dialog', { name: 'Who is this?' });
    const which = within(picker).getByRole('group', { name: 'Which sender?' });

    expect(
      (within(which).getByRole('radio', { name: /Email address/ }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      within(picker).getByText(
        'Existing and future messages from this email address will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
      ),
    ).toBeDefined();
    fireEvent.click(within(which).getByRole('radio', { name: /Phone number/ }));

    expect(
      within(picker).getByText(
        'Existing and future messages from this phone number will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
      ),
    ).toBeDefined();
    expect(document.body.textContent).not.toMatch(/kwame\.mensah@outlook\.com|\+44 7700 900412/);
  });

  it('tells alike senders apart by number and last message, without addresses', SLOW, async () => {
    await messages('severalSendersAlike');
    fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
    const which = within(screen.getByRole('dialog', { name: 'Who is this?' })).getByRole('group', {
      name: 'Which sender?',
    });

    const radios = within(which).getAllByRole('radio');

    expect(within(which).getByText('Email address 1')).toBeDefined();
    expect(
      within(which).getByText('Email · matched by hand · last message at 08:52'),
    ).toBeDefined();
    expect(within(which).getByText('Email address 2')).toBeDefined();
    expect(
      within(which).getByText('Email · matched by hand · last message at 09:14'),
    ).toBeDefined();
    expect(radios.map((one) => (one as HTMLInputElement).checked)).toEqual([false, true]);
    expect(document.body.textContent).not.toMatch(/kwame\.mensah@outlook\.com/);
  });

  it(
    'times neither the email nor the SMS sender, told apart by channel, without addresses',
    SLOW,
    async () => {
      await messages('severalSendersTimed');
      fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
      const which = within(screen.getByRole('dialog', { name: 'Who is this?' })).getByRole(
        'group',
        { name: 'Which sender?' },
      );

      expect(within(which).getByText('Email address')).toBeDefined();
      expect(within(which).getByText('Email · matched by hand')).toBeDefined();
      expect(within(which).getByText('Phone number')).toBeDefined();
      expect(within(which).getByText('SMS · shared by 2 guests')).toBeDefined();
      expect(which.textContent).not.toMatch(/last message at/);
      expect(document.body.textContent).not.toMatch(/kwame\.mensah@outlook\.com|\+44 7700 900412/);
    },
  );

  it(
    'numbers alike SMS senders and times only the one with a last message, without addresses',
    SLOW,
    async () => {
      await messages('severalSendersAlikeUntimed');
      fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
      const which = within(screen.getByRole('dialog', { name: 'Who is this?' })).getByRole(
        'group',
        { name: 'Which sender?' },
      );

      expect(within(which).getByText('Phone number 1')).toBeDefined();
      expect(
        within(which).getByText('SMS · shared by 2 guests · last message at 09:14'),
      ).toBeDefined();
      expect(within(which).getByText('Phone number 2')).toBeDefined();
      expect(within(which).getByText('SMS · shared by 2 guests')).toBeDefined();
      expect(document.body.textContent).not.toMatch(/\+44 7700 900412/);
    },
  );

  it(
    'matches the unknown sender without showing an address to a member without guests.manage',
    SLOW,
    async () => {
      await messages('severalSendersNoAddresses');
      fireEvent.click(within(list()).getByRole('link', { name: /^Unknown sender/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Choose the guest' }));
      const picker = await screen.findByRole('dialog', { name: 'Who is this?' });

      expect(within(picker).getAllByRole('radio')).toHaveLength(3);
      expect(
        within(picker).getByText(
          'Future emails from this sender will go to Camille Dubois’s conversation in this event. The guest’s contact details stay the same.',
        ),
      ).toBeDefined();
      expect(picker.textContent).not.toMatch(/@|\+234|No email/u);
      fireEvent.click(within(picker).getByRole('button', { name: 'This is Camille Dubois' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Camille Dubois' }),
      ).toBeDefined();
      expect(screen.getByText('Email · matched by hand')).toBeDefined();
      expect(
        screen.getByText(
          'Matched to Camille Dubois by Tunde Bakare. Later emails from this sender land here.',
        ),
      ).toBeDefined();
      expect(document.body.textContent).not.toMatch(
        /m\.dubois@orange\.fr|camille\.dubois@orange\.fr|\+234 802 555 0199/u,
      );
    },
  );

  it('gives a Read-only member no answer box, no addresses and no New', SLOW, async () => {
    await messages('readOnly');

    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull();
    expect(screen.getByText('Only someone who can change Messages can write here.')).toBeDefined();
    expect(screen.queryByText('ines.duarte@sapo.pt')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as done' })).toBeNull();
    expect(within(list()).getByRole('link', { name: /^Unknown sender/ })).toBeDefined();
    expect(screen.getByLabelText('Kofi Mensah, Read-only')).toBeDefined();
  });

  it('tells a guest no channel can reach that only their page holds the answer', SLOW, async () => {
    await messages('noChannel');
    const log = screen.getByRole('log', { name: 'Marta Silva' });

    expect(screen.getByText('Your answer goes on Marta Silva’s page.')).toBeDefined();
    expect(
      screen.getByText(
        'No channel can tell them. They see your answer when they next open their page.',
      ),
    ).toBeDefined();
    expect(screen.queryByText('Tell them now by:')).toBeNull();
    expect(screen.queryByText('marta.silva@gmail.com')).toBeNull();

    send();

    expect(within(log).getByText('You are welcome, Marta. See you on Thursday.')).toBeDefined();
    expect(within(log).queryByText(/Told by|Not sent/)).toBeNull();
    expect(within(log).getByText(/Not seen yet/)).toBeDefined();
    await vi.waitFor(() =>
      expect(said()).toContain('Your answer to Marta Silva: On the guest’s page.'),
    );
  });

  it('reads Seen under an answer no channel told once they have looked', SLOW, async () => {
    await messages('noChannelSeen');
    const seen = screen.getByRole('log', { name: 'Marta Silva' });

    expect(within(seen).getByText(/Seen 09:31/)).toBeDefined();
    expect(within(seen).queryByText(/Told by|Not sent|Not seen yet/)).toBeNull();
  });

  it('reads Not seen yet under an answer no channel told before a first look', SLOW, async () => {
    await messages('noChannelNotSeen');
    const notSeen = screen.getByRole('log', { name: 'Marta Silva' });

    expect(within(notSeen).getByText(/Not seen yet/)).toBeDefined();
    expect(within(notSeen).queryByText(/Told by|Not sent|Seen 09/)).toBeNull();
  });

  it.each(['noChannelNotSeen', 'noChannelSeen'] as const)(
    'names the guest’s page and offers no triage action once %s is answered',
    SLOW,
    async (state) => {
      await messages(state);
      const log = screen.getByRole('log', { name: 'Marta Silva' });

      expect(within(log).getAllByText('On the guest’s page')).toHaveLength(2);
      expect(screen.queryByRole('button', { name: 'Mark as waiting' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Mark as done' })).toBeNull();
      expect(screen.getByRole('button', { name: 'More actions' })).toBeDefined();
    },
  );

  it('names a guest with no name Unnamed guest, and their page as theirs', SLOW, async () => {
    await messages('unnamedGuest');

    expect(screen.getByRole('log', { name: 'Unnamed guest' })).toBeDefined();
    expect(within(list()).getByRole('link', { name: /^Unnamed guest/ })).toBeDefined();
    expect(
      screen.getByText('Your answer goes on their page. Soirely tells them by WhatsApp.'),
    ).toBeDefined();
    expect(screen.queryByText('Valentina Restrepo')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(
      await screen.findByRole('menuitem', {
        name: 'Stop Unnamed guest writing from their page…',
      }),
    ).toBeDefined();
    expect(screen.queryByText(/Valentina Restrepo/)).toBeNull();
  });
  it(
    'tells a guest with no name and no channel that only their page holds the answer',
    SLOW,
    async () => {
      await messages('unnamedNoChannel');
      const log = screen.getByRole('log', { name: 'Unnamed guest' });

      expect(screen.getByText('Your answer goes on their page.')).toBeDefined();
      expect(
        screen.getByText(
          'No channel can tell them. They see your answer when they next open their page.',
        ),
      ).toBeDefined();
      expect(screen.queryByText(/Marta Silva/)).toBeNull();
      expect(screen.queryByText('Tell them now by:')).toBeNull();

      send();

      expect(within(log).queryByText(/Told by|Not sent/)).toBeNull();
      expect(within(log).getByText(/Not seen yet/)).toBeDefined();
      await vi.waitFor(() =>
        expect(said()).toContain('Your answer to Unnamed guest: On the guest’s page.'),
      );
    },
  );

  it(
    'refuses the notice to a guest with no name in the their-page form, then offers email',
    SLOW,
    async () => {
      await messages('unnamedRefused');

      expect(
        screen.getByText('Your answer goes on their page. Soirely cannot tell them by WhatsApp.'),
      ).toBeDefined();
      expect(screen.getByText('Has not agreed to WhatsApp')).toBeDefined();
      expect(screen.getByText('Tell them now by:')).toBeDefined();
      expect(screen.queryByText(/Valentina Restrepo/)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Tell them now by email' }));

      expect(
        screen.getByText('Your answer goes on their page. Soirely tells them by email.'),
      ).toBeDefined();
      expect(screen.queryByText('Has not agreed to WhatsApp')).toBeNull();
    },
  );

  it('heads a guest’s conversation with their one contact (QA #187747)', SLOW, async () => {
    await messages('conversation');

    for (const [name, contact] of [
      ['Lucía Ortega', 'lucia.ortega@gmail.com'],
      ['Kwame Mensah', '+44 7700 900412'],
    ] as const) {
      fireEvent.click(within(list()).getByRole('link', { name: new RegExp(`^${name}`) }));
      const heading = await screen.findByRole('heading', { level: 2, name }, WAIT);
      const head = heading.closest('.mg-head') as HTMLElement;

      expect(head.querySelector('.mg-head-words p')?.textContent).toBe(contact);
    }
  });

  it.each([
    ['noticeUnsubscribedSms', 'Kwame Mensah', 'kwame.mensah@gmail.com'],
    ['unnamedRefused', 'Unnamed guest', 'valentina.r@gmail.com'],
  ] as const)(
    'heads the %s state with the guest’s one contact (QA #187747)',
    async (state, name, contact) => {
      await messages(state);
      const heading = await screen.findByRole('heading', { level: 2, name }, WAIT);
      const head = heading.closest('.mg-head') as HTMLElement;

      expect(head.querySelector('.mg-head-words p')?.textContent).toBe(contact);
    },
    SLOW.timeout,
  );
});
