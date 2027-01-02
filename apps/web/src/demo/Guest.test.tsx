import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import {
  ANSWER,
  FOLLOW_UPS,
  GUEST_PAGES,
  HOLD_MS,
  LONG_NOTE,
  MESSAGES,
  MINE,
  SEND_MS,
  THANK_YOU,
} from './guest.ts';
import { GUEST_ASK_PAGES } from './guestAskStates.ts';
import { GUEST_CARD_PAGES } from './guestCard.ts';
import { GUEST_COVER_PAGES } from './guestCover.ts';
import { GUEST_DATES_ASK_PAGES } from './guestDatesAsk.ts';
import { GUEST_DAY_PAGES } from './guestDay.ts';
import { GUEST_PROGRAMME_PAGES } from './guestProgramme.ts';
import { GUEST_TABLE_PAGES } from './guestTable.ts';
import { WALLET_PAGES } from './wallet.ts';
import { GUEST_KITCHEN_PAGES } from './guestKitchen.ts';
import { GUEST_NOTE_PAGES } from './guestNote.ts';
import { GUEST_DATES_PAGES } from './guestDates.ts';
import { GUEST_CHANGE_PAGES } from './guestChange.ts';
import { GUEST_PARTY_PAGES } from './guestCompanions.ts';
import { GUEST_HOUSEHOLD_PAGES } from './guestHouseholdAnswer.ts';
import { GUEST_LINK_PAGES } from './guestLink.ts';

const SLOW = { timeout: 15000 };

const tested = config();
const NAME = 'Maria Fernanda Albuquerque Santos';
const plain = window.matchMedia;

/** The four width queries the page asks, answered for one window width. */
function widthIs(width: number): void {
  window.matchMedia = (query: string) => {
    const found = /\(width (<=|<|>=) ([\d.]+)rem\)/u.exec(query);
    const edge = Number(found?.[2] ?? 0) * 16;
    const matches =
      found == null
        ? false
        : found[1] === '<'
          ? width < edge
          : found[1] === '<='
            ? width <= edge
            : width >= edge;

    return { matches, media: query, addEventListener() {}, removeEventListener() {} } as never;
  };
}

async function guest(state?: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [state == null ? '/demo/guest' : `/demo/guest?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('banner');

  return router;
}

function page(): HTMLElement {
  return document.querySelector('.gp') as HTMLElement;
}

async function wait(ms = 1000): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  __setConfig(tested);
  window.matchMedia = plain;
  vi.useRealTimers();
});

describe('the guest’s own page, A · The cover card (sc-31306)', () => {
  it('is linked from the demo home, every state once, in a Guest’s page group', SLOW, async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/demo'] });
    render(<RouterProvider router={router} />);
    fireEvent.click(
      await screen.findByRole('button', { name: '29 · Today · where signing in lands' }, SLOW),
    );
    const head = screen.getByRole('heading', { level: 3, name: /^Guest’s page/u });

    expect(head.textContent).toBe('Guest’s page in A · The cover card · phone, tablet and desk');
    const hrefs = screen.getAllByRole('link').map((one) => one.getAttribute('href'));
    const kitchen = new Set(
      [
        ...GUEST_KITCHEN_PAGES,
        ...GUEST_PARTY_PAGES,
        ...GUEST_HOUSEHOLD_PAGES,
        ...GUEST_LINK_PAGES,
        ...GUEST_ASK_PAGES,
        ...GUEST_CARD_PAGES,
        ...GUEST_COVER_PAGES,
        ...GUEST_DATES_ASK_PAGES,
        ...GUEST_DAY_PAGES,
        ...GUEST_PROGRAMME_PAGES,
        ...GUEST_NOTE_PAGES,
        ...GUEST_DATES_PAGES,
        ...GUEST_CHANGE_PAGES,
        ...GUEST_TABLE_PAGES,
        ...WALLET_PAGES,
      ]
        .flatMap((one) => one.states)
        .map((one) => one.to),
    );
    const guestLinks = hrefs.filter(
      (href) => href?.startsWith('/demo/guest?') && !kitchen.has(href),
    );

    expect(guestLinks).toEqual(GUEST_PAGES.flatMap((one) => one.states).map((one) => one.to));
    expect(guestLinks).toHaveLength(107);
  });

  it('opens on the cover card: the invitation, the guest, the event, when and where', async () => {
    await guest();

    expect(screen.getByRole('heading', { level: 1, name: 'You are invited' })).toBeDefined();
    expect(screen.getByText(NAME)).toBeDefined();
    expect(screen.getByText('Adaeze & Tunde’s wedding')).toBeDefined();
    expect(document.querySelector('.gp-cover-line')?.textContent).toMatch(
      /^Thu, Nov 5\s–\sSat, Nov 7\s· 18:00\s· The Landmark$/u,
    );
    expect(screen.getByRole('img', { name: 'Soirely' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Language: English' })).toBeDefined();
    expect(screen.queryByText('Create an account')).toBeNull();
    expect(screen.getByText('© 2026 Soirely')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open in maps' }).getAttribute('target')).toBe(
      '_blank',
    );
    expect(screen.getByText('You do not need an account to answer.')).toBeDefined();
  });

  it('keeps the foot but drops the account line once answers have closed (#44255)', async () => {
    await guest('closed');

    expect(screen.getByText('© 2026 Soirely')).toBeDefined();
    expect(screen.queryByText('You do not need an account to answer.')).toBeNull();
  });

  it('answers as three full-width rows, Yes leading on', async () => {
    await guest();
    const rows = within(screen.getByRole('heading', { name: 'Your answer' }).closest('section')!)
      .getAllByRole('button')
      .map((row) => row.querySelector('.gp-answer-words')?.textContent);

    expect(rows).toEqual(['Yes, I’ll be there', 'Sorry, I can’t', 'I’m not sure yet']);
  });
});

const WHATSAPP = 'Send me updates on WhatsApp';
const HINT = 'Soirely sends them on behalf of Ire Events. Reply STOP at any time to end them.';

const UPDATES =
  'Soirely sends updates on WhatsApp on behalf of Ire Events. Reply STOP at any time to end them.';
const TURNED_ON = 'WhatsApp messages from Ire Events are on.';
const OFF = 'WhatsApp messages from Ire Events are off.';
const STOP = 'Stop emails from Ire Events';
const STOPPED = 'You won’t get emails from Ire Events any more.';
const ON_AGAIN = 'Emails from Ire Events are on again.';
const EMAILS_OFF = 'Emails from Ire Events are off.';
const TEXTS_OFF = 'Texts from Ire Events are off.';
const STOP_TEXTS = 'Stop texts from Ire Events';
const TEXTS_STOPPED = 'You won’t get texts from Ire Events any more.';
const TEXTS_ON_AGAIN = 'Texts from Ire Events are on again.';
const BROKEN_TEXT_BODY =
  'Nothing has changed. Open the link again from the most recent text you were sent.';
const FAILED = 'Saving did not work. Nothing has changed.';
const NO_EMAIL = 'Ire Events has no email address for you.';
const NO_PHONE = 'Ire Events has no phone number for you.';
const BROKEN = 'This link does not work';
const BROKEN_BODY =
  'Nothing has changed. Open the link again from the most recent email you were sent.';
const WAY_IN = 'Choose how Ire Events can reach you';

const email = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Email' });
const sms = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Text messages' });
const said = () => document.querySelector('.gp-yours [role="status"][aria-live="polite"]');

const SAYS: [string, () => void][] = [
  ['open', () => screen.getByText(/^Please answer by Friday, October 30\./u)],
  ['openNoDate', () => expect(screen.queryByText(/^Please answer by/u)).toBeNull()],
  [
    'check',
    () => {
      screen.getByText('Nothing is sent until you select Send my answer.');
      expect(screen.queryByRole('checkbox')).toBeNull();
    },
  ],
  [
    'checkWhatsApp',
    () => expect(screen.getByRole('checkbox', { name: WHATSAPP })).toHaveProperty('checked', false),
  ],
  [
    'checkWhatsAppTicked',
    () => expect(screen.getByRole('checkbox', { name: WHATSAPP })).toHaveProperty('checked', true),
  ],
  [
    'sending',
    () =>
      expect(screen.getByRole('button', { name: 'Send my answer' }).getAttribute('aria-busy')).toBe(
        'true',
      ),
  ],
  ['notSent', () => screen.getByRole('alert', { name: '' })],
  [
    'sendingTap',
    () =>
      expect(screen.getByRole('button', { name: 'Sorry, I can’t' }).getAttribute('aria-busy')).toBe(
        'true',
      ),
  ],
  ['notSentTap', () => screen.getByText(/Check your connection and choose it again\.$/u)],
  ['coming', () => screen.getByRole('heading', { name: `See you there, ${NAME}.` })],
  ['comingWhatsApp', () => screen.getByRole('heading', { name: `See you there, ${NAME}.` })],
  ['comingAlone', () => screen.getByText('A screenshot works too.')],
  ['notComing', () => screen.getByRole('heading', { name: `We’ll miss you, ${NAME}.` })],
  ['notSure', () => screen.getByText('Your companions are on hold until you decide.')],
  [
    'hostRecorded',
    () =>
      screen.getByText(
        'Folake Adeyemi recorded this answer for you on Tuesday, October 20. If it isn’t right, change it here.',
      ),
  ],
  [
    'hostRecordedMaybe',
    () => screen.getByRole('heading', { name: 'Your answer is Not sure yet.' }),
  ],
  ['changing', () => screen.getByRole('heading', { name: 'Your new answer' })],
  ['sameAnswer', () => screen.getByText('You’re already down as Coming. Nothing has changed.')],
  ['unsentReturn', () => screen.getByRole('status', { name: '' })],
  [
    'replyByClosed',
    () => screen.getByRole('button', { name: 'Update what the kitchen should know' }),
  ],
  ['replyByClosedNotSure', () => screen.getByText(/if you can still come\.$/u)],
  [
    'replyByClosedNotComing',
    () => screen.getByRole('heading', { name: 'You answered Not coming on Tuesday, October 27.' }),
  ],
  [
    'replyByClosedNever',
    () =>
      screen.getByText(
        'Answers closed on Friday, October 30. Contact your host if you can still come.',
      ),
  ],
  ['replyByClosedRecorded', () => screen.getByRole('heading', { name: 'Your answer is Coming.' })],
  ['replyByClosedKitchen', () => screen.getByRole('button', { name: 'Save' })],
  [
    'replyByClosedNotSaved',
    () => screen.getByText('Not saved. Check your connection and try again.'),
  ],
  ['replyByClosedSaved', () => screen.getByText('Saved. The kitchen will see this.')],
  ['closedRefused', () => screen.getByText(/^Answers closed before this was sent\./u)],
  [
    'closed',
    () => screen.getByText('Answers have closed. Contact your host if something has changed.'),
  ],
  ['closedSaved', () => expect(screen.queryByText('Saved. The kitchen will see this.')).toBeNull()],
  ['closedNever', () => screen.getByRole('heading', { name: 'You didn’t answer.' })],
  ['paused', () => screen.getByText(/^This event is paused\./u)],
  ['pausedNever', () => screen.getByRole('heading', { name: 'You didn’t answer.' })],
  ['pausedAfterStart', () => expect(screen.queryByText('Change my answer')).toBeNull()],
  ['zone', () => expect(screen.getAllByText(/18:00 Europe\/London/u)).toHaveLength(2)],
  ['calledOff', () => screen.getByRole('heading', { level: 1, name: 'Adaeze & Tunde’s wedding' })],
  ['over', () => expect(screen.queryByText(THANK_YOU)).toBeNull()],
  ['overNever', () => screen.getByText('You didn’t answer.')],
  ['finished', () => screen.getByText(THANK_YOU)],
  [
    'gone',
    () => screen.getByRole('heading', { level: 1, name: 'This invitation link does not work' }),
  ],
  ['unreachable', () => screen.getByRole('heading', { level: 1, name: 'Cannot reach Soirely' })],
  ['loading', () => screen.getByText('Loading…')],
  ['french', () => screen.getByRole('menu', { name: 'Langue' })],
  ['photo', () => expect(document.querySelector('.gp-cover.is-photo')).not.toBeNull()],
  ['tellUs', () => screen.getByRole('button', { name: 'Go back' })],
  ['tellUsFailed', () => screen.getByText('Not sent. Check your connection and try again.')],
  ['tellUsLimited', () => screen.getByText('Too many tries from this link. Try again later.')],
  [
    'tellUsThanks',
    () => screen.getByText(/^Thank you\. Adaeze Obi and Tunde Bakare have been told/u),
  ],
  ['en', () => screen.getByRole('heading', { level: 1, name: 'You are invited' })],
  ['menuOpen', () => screen.getByRole('menu', { name: 'Language' })],
  ['switched', () => screen.getByText('[Cette page est maintenant en français.]')],
  ['fr', () => screen.getByRole('heading', { level: 1, name: 'Vous avez une invitation' })],
  ['pt', () => screen.getByRole('heading', { level: 1, name: 'Tem um convite' })],
  ['es', () => screen.getByRole('heading', { level: 1, name: 'Tiene una invitación' })],
  ['notSaved', () => screen.getByRole('alert')],
  ['message', () => expect(screen.getAllByRole('article')).toHaveLength(1)],
  ['messages', () => expect(screen.getAllByRole('article')).toHaveLength(3)],
  ['messageArrival', () => expect(Element.prototype.scrollIntoView).toHaveBeenCalled()],
  [
    'replyWriting',
    () =>
      expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toHaveProperty(
        'value',
        'Thank you! Is there a cloakroom at The Landmark?',
      ),
  ],
  ['messageLong', () => screen.getByText('950 of 1,000 characters')],
  ['messageTooLong', () => screen.getByText('1,042 of 1,000 characters')],
  ['replySending', () => screen.getByText('Sending…')],
  ['replySent', () => screen.getByText(/^Sent · Tue, Nov 3 · 09:41$/u)],
  ['replyFailed', () => screen.getByText(/^Your message wasn’t sent\./u)],
  ['calledOffMessages', () => expect(screen.getAllByRole('article')).toHaveLength(3)],
  ['finishedMessages', () => screen.getByText(THANK_YOU)],
  ['noBox', () => expect(screen.queryByRole('textbox')).toBeNull()],
  ['noBoxOpen', () => screen.getByText(/^Your message wasn’t sent\./u)],
  ['followUps', () => screen.getByText(/^The side door on Dorset Square/u)],
  ['writeFirst', () => screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')],
  ['writeFirstSent', () => screen.getByText(/^Sent · Tue, Nov 3 · 09:41$/u)],
  ['writeFirstAnswered', () => screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')],
  ['noteNoBox', () => expect(screen.queryByRole('textbox')).toBeNull()],
  ['historyAnswered', () => screen.getByText(/^Yes, there is a cloakroom/u)],
  ['historyFollowUps', () => screen.getByText(/^The side door on Dorset Square/u)],
  ['historyNoBox', () => screen.getByText(/^Sent · Tue, Nov 3 · 09:41$/u)],
  ['noteInvitation', () => screen.getByText(/^We would love you there with us\./u)],
  ['noteAmongMessages', () => screen.getByText(/^We would love you there with us\./u)],
  [
    'noteLong',
    () =>
      expect(
        screen
          .getAllByRole('article')
          .map((entry) => entry.querySelector('.gp-bubble')?.textContent),
      ).toContain(LONG_NOTE.words),
  ],
  [
    'messagesWhatsAppOff',
    () => expect(screen.getByRole('switch', { name: 'WhatsApp' })).toHaveProperty('checked', false),
  ],
  ['messagesWhatsAppTurnedOn', () => screen.getByText(TURNED_ON, { selector: 'span' })],
  [
    'messagesWhatsAppOn',
    () => expect(screen.getByRole('switch', { name: 'WhatsApp' })).toHaveProperty('checked', true),
  ],
  ['messagesWhatsAppTurnedOff', () => screen.getByText(OFF, { selector: 'span' })],
  [
    'messagesNoMobile',
    () => expect(screen.getAllByText('Ire Events has no phone number for you.')).toHaveLength(2),
  ],
  ['messagesTextsOff', () => screen.getByText(TEXTS_OFF, { selector: 'span' })],
  ['messagesSwitchSaving', () => expect(sms().getAttribute('aria-busy')).toBe('true')],
  ['messagesSwitchFailed', () => expect(screen.getByRole('alert').textContent).toBe(FAILED)],
  [
    'messagesTwoOff',
    () =>
      expect(screen.getAllByRole<HTMLInputElement>('switch').map((one) => one.checked)).toEqual([
        false,
        false,
        true,
      ]),
  ],
  ['messagesNoEmail', () => screen.getByText(NO_EMAIL)],
  ['messagesNothing', () => expect(screen.queryAllByRole('switch')).toHaveLength(0)],
  ['messagesFromEmail', () => screen.getByRole('button', { name: STOP })],
  [
    'messagesStopSaving',
    () => expect(screen.getByRole('button', { name: STOP }).getAttribute('aria-busy')).toBe('true'),
  ],
  ['messagesStopFailed', () => expect(screen.getByRole('alert').textContent).toContain(FAILED)],
  ['messagesStopped', () => screen.getByText(STOPPED)],
  [
    'messagesUndoSaving',
    () =>
      expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('aria-busy')).toBe('true'),
  ],
  ['messagesUndoFailed', () => expect(screen.getByRole('alert').textContent).toContain(FAILED)],
  ['messagesUndone', () => screen.getByText(ON_AGAIN)],
  ['messagesEmailOff', () => expect(email().checked).toBe(false)],
  [
    'messagesLoading',
    () => expect(document.querySelector('.gp-yours [aria-busy="true"]')).not.toBeNull(),
  ],
  ['messagesLinkBroken', () => screen.getByRole('heading', { level: 1, name: BROKEN })],
  ['messagesFromText', () => screen.getByRole('button', { name: STOP_TEXTS })],
  ['messagesTextStopFailed', () => expect(screen.getByRole('alert').textContent).toContain(FAILED)],
  ['messagesTextsStopped', () => screen.getByText(TEXTS_STOPPED)],
  ['messagesTextsUndone', () => screen.getByText(TEXTS_ON_AGAIN)],
  ['messagesTextsAlreadyOff', () => expect(sms().checked).toBe(false)],
  ['messagesTextLinkBroken', () => screen.getByText(BROKEN_TEXT_BODY)],
  ['messagesTextsNoMobile', () => expect(screen.getAllByText(NO_PHONE)).toHaveLength(2)],
];

describe('every state, deep-linked by ?state=', () => {
  it('covers every state the home links', () => {
    expect(SAYS.map(([state]) => state)).toEqual(
      GUEST_PAGES.flatMap((one) => one.states).map((one) => /state=(\w+)/u.exec(one.to)?.[1]),
    );
  });

  it.each(SAYS)('%s', async (state, says) => {
    await guest(state);

    says();
  });
});

describe('WhatsApp updates on Check and send (sc-3950)', () => {
  it('draws no box for a guest with no mobile number, and keeps Coming as it was', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('check');

    expect(screen.queryByText(WHATSAPP)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    await wait();
    expect(screen.getByRole('heading', { name: `See you there, ${NAME}.` })).toBeDefined();
    expect(screen.queryByText(/WhatsApp/u)).toBeNull();
  });

  it('is a real checkbox, unticked, its line as its description, the whole row its label', async () => {
    await guest('checkWhatsApp');
    const box = screen.getByRole('checkbox', { name: WHATSAPP });

    expect(box).toHaveProperty('checked', false);
    expect(box.getAttribute('aria-describedby')).toBe('gp-wa-hint');
    expect(document.getElementById('gp-wa-hint')?.textContent).toBe(HINT);
    expect(box.closest('label')?.classList.contains('gp-wa')).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Check and send' }));
    expect(
      document
        .querySelector('.gp-wa')
        ?.compareDocumentPosition(screen.getByRole('button', { name: 'Send my answer' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('toggles from the box and from its words', async () => {
    await guest('checkWhatsApp');
    const box = screen.getByRole('checkbox', { name: WHATSAPP });

    fireEvent.click(box);
    expect(box).toHaveProperty('checked', true);
    expect(document.querySelector('.gp-wa-tick')).not.toBeNull();
    fireEvent.click(screen.getByText(HINT));
    expect(box).toHaveProperty('checked', false);
    expect(document.querySelector('.gp-wa-tick')).toBeNull();
  });

  it('is never required: Send unticked records Coming, nothing about WhatsApp', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('checkWhatsApp');

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(screen.queryByRole('alert')).toBeNull();
    await wait();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: `See you there, ${NAME}.` }),
    );
    expect(screen.queryByText(/WhatsApp/u)).toBeNull();
  });

  it('ticked, then Send: the box keeps its tick while sending, then Coming as drawn', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('checkWhatsApp');
    const box = screen.getByRole('checkbox', { name: WHATSAPP });

    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(box).toHaveProperty('checked', true);
    fireEvent.click(box);
    expect(box).toHaveProperty('checked', true);
    await wait();

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: `See you there, ${NAME}.` }),
    );
    expect(screen.getByText('You answered Coming on Tuesday, October 27.')).toBeDefined();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/WhatsApp/u)).toBeNull();
  });

  it('comingWhatsApp: Coming as drawn, no line of its own, focus on the greeting', async () => {
    await guest('comingWhatsApp');

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: `See you there, ${NAME}.` }),
    );
    expect(screen.queryByText(/WhatsApp/u)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Show this at the door' })).toBeDefined();
  });
});

describe('Your messages, opened from the guest’s page (sc-3969, sc-3950)', () => {
  it('draws Back, the title, the intro, the three switches in order, and the footnote', async () => {
    await guest('messagesWhatsAppOff');

    expect(screen.getByRole('button', { name: 'Back' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Your messages' })).toBeDefined();
    expect(
      screen.getByText(
        'Choose how Ire Events can reach you. This changes nothing for anyone else who uses Soirely.',
      ),
    ).toBeDefined();
    expect(screen.getAllByRole('switch').map((one) => one.getAttribute('aria-labelledby'))).toEqual(
      ['gp-email-name', 'gp-sms-name', 'gp-whatsApp-name'],
    );
    expect(
      screen.getAllByRole('switch', { name: /^(Email|Text messages|WhatsApp)$/u }),
    ).toHaveLength(3);
    expect(
      screen.getByText(
        'Only you can turn these back on. Ire Events can see which you have turned off, and when.',
      ),
    ).toBeDefined();
    expect(document.querySelector('.gp-cover')).toBeNull();
  });

  it('describes WhatsApp’s switch by its line, on or off, and says each change politely', async () => {
    await guest('messagesWhatsAppOff');
    const whatsApp = screen.getByRole('switch', { name: 'WhatsApp' });
    const live = document.querySelector('.gp-yours [aria-live="polite"]');

    expect(whatsApp).toHaveProperty('checked', false);
    expect(
      document.getElementById(whatsApp.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe(UPDATES);
    expect(live?.textContent).toBe('');

    fireEvent.click(whatsApp);
    expect(whatsApp).toHaveProperty('checked', true);
    expect(whatsApp.getAttribute('aria-describedby')).toBe('gp-whatsApp-line gp-whatsApp-saved');
    expect(live?.textContent).toBe(TURNED_ON);
    expect(screen.getByText(UPDATES)).toBeDefined();

    fireEvent.click(whatsApp);
    expect(whatsApp).toHaveProperty('checked', false);
    expect(live?.textContent).toBe(OFF);
    expect(screen.getByText(UPDATES)).toBeDefined();
  });

  it('turned on: focus on WhatsApp’s switch, the saved line with its Violet tick', async () => {
    await guest('messagesWhatsAppTurnedOn');
    const whatsApp = screen.getByRole('switch', { name: 'WhatsApp' });

    expect(document.activeElement).toBe(whatsApp);
    expect(document.getElementById('gp-whatsApp-saved')?.querySelector('svg')).not.toBeNull();
  });

  it('no mobile number: only Email has a switch, and there is no WhatsApp line', async () => {
    await guest('messagesNoMobile');

    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(screen.queryByText(UPDATES)).toBeNull();
  });

  it('Back returns to the guest’s page, its heading focused', async () => {
    await guest('messagesWhatsAppOn');

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'You are invited' }),
    );
  });
});

/** A control as a person presses it: focused first, as a click or a key leaves it. */
function press(control: HTMLElement): HTMLElement {
  control.focus();
  fireEvent.click(control);

  return control;
}

const content = () => document.getElementById('content') as HTMLElement;

describe('Your messages from a text’s stop link: ux’s proposal (sc-3946)', () => {
  it('leads with Stop texts in the email button’s place, with no Back, and Email untouched', async () => {
    await guest('messagesFromText');

    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.queryByRole('button', { name: STOP })).toBeNull();
    expect(screen.getByRole('button', { name: STOP_TEXTS }).className).toBe('gp-filled is-wraps');
    expect(sms().checked).toBe(true);
    expect(email().checked).toBe(true);
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
  });

  it('turns texts off on a press, then Undo turns them on again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesFromText');

    fireEvent.click(screen.getByRole('button', { name: STOP_TEXTS }));
    await wait(SEND_MS);
    expect(document.activeElement).toBe(screen.getByText(TEXTS_STOPPED));
    expect(sms().checked).toBe(false);
    expect(email().checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await wait(SEND_MS);
    expect(screen.getByText(TEXTS_ON_AGAIN)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(sms().checked).toBe(true);
  });

  it('shows the Text messages switch off and no button when texts are already off', async () => {
    await guest('messagesTextsAlreadyOff');

    expect(screen.queryByRole('button', { name: STOP_TEXTS })).toBeNull();
    expect(sms().checked).toBe(false);
  });

  it('shows the no-phone line and no button when the guest has no mobile number any more', async () => {
    await guest('messagesTextsNoMobile');

    expect(screen.queryByRole('button', { name: STOP_TEXTS })).toBeNull();
    expect(screen.getAllByText(NO_PHONE)).toHaveLength(2);
  });
});

describe('Your messages from an email’s link: the button and Undo (sc-3969)', () => {
  it('leads with the button between the intro and the rows, with no Back', async () => {
    await guest('messagesFromEmail');
    const parts = [...document.querySelectorAll('.gp-yours > *:not(.visually-hidden)')];

    expect(parts.map((part) => part.className)).toEqual([
      'gp-yours-title',
      'gp-sub',
      'gp-yours-lead',
      'gp-yours-rows',
      'gp-small',
    ]);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('button', { name: STOP }).className).toBe('gp-filled is-wraps');
    expect(email().checked).toBe(true);
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
    expect(document.head.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer',
    );
  });

  it('saves on a press with its words, width and colour kept, then puts the words in its place', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesFromEmail');

    const button = press(screen.getByRole('button', { name: STOP }));
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.hasAttribute('data-off')).toBe(false);
    expect(button.textContent).toBe(STOP);
    expect(button.querySelector('.gp-spin')?.getAttribute('aria-hidden')).toBe('true');
    expect(said()?.textContent).toBe('Saving…');
    expect(email().checked).toBe(true);
    expect(document.activeElement).toBe(button);

    fireEvent.click(button);
    await wait(SEND_MS);

    const words = screen.getByText(STOPPED);
    expect(document.activeElement).toBe(words);
    expect(words.hasAttribute('role')).toBe(false);
    expect(screen.queryByRole('button', { name: STOP })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined();
    expect(email().checked).toBe(false);
    expect(document.querySelector('.gp-yours-row .is-saved')).toBeNull();
    expect(said()?.textContent).toBe('');
  });

  it('Undo saves the same way and turns emails back on, with no Undo after it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesStopped');

    expect(document.activeElement).toBe(screen.getByText(STOPPED));
    const undo = press(screen.getByRole('button', { name: 'Undo' }));
    expect(undo.getAttribute('aria-busy')).toBe('true');
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    expect(undo.className).toBe('gp-text');
    expect(undo.textContent).toBe('Undo');
    expect(said()?.textContent).toBe('Saving…');
    expect(screen.getByText(STOPPED)).toBeDefined();
    expect(email().checked).toBe(false);

    await wait(SEND_MS);
    const again = screen.getByText(ON_AGAIN);
    expect(document.activeElement).toBe(again);
    expect(again.closest('[role="status"]')).toBeNull();
    expect(said()?.textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(email().checked).toBe(true);
  });

  it('a failed press shows no words, keeps Email on and focus on the button; Try again sends it again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesStopFailed');
    const button = screen.getByRole('button', { name: STOP });
    const alert = screen.getByRole('alert');

    expect(document.activeElement).toBe(button);
    expect(alert.textContent).toBe(`${FAILED}Try again`);
    expect(alert.className).toBe('gp-notice is-broken gp-yours-alert');
    expect(button.nextElementSibling).toBe(alert);
    expect(screen.queryByText(STOPPED)).toBeNull();
    expect(email().checked).toBe(true);

    const retry = press(within(alert).getByRole('button', { name: 'Try again' }));
    expect(retry.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('false');
    expect(said()?.textContent).toBe('Saving…');

    await wait(SEND_MS);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(screen.getByText(STOPPED));
    expect(email().checked).toBe(false);
  });

  it('a failed Undo keeps its words and Email off, the alert under them; Try again sends Undo again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesUndoFailed');
    const undo = screen.getByRole('button', { name: 'Undo' });

    expect(document.activeElement).toBe(undo);
    expect(screen.getByText(STOPPED)).toBeDefined();
    expect(email().checked).toBe(false);
    expect(document.querySelector('.gp-yours-done + .gp-yours-alert')).not.toBeNull();

    press(screen.getByRole('button', { name: 'Try again' }));
    await wait(SEND_MS);
    expect(document.activeElement).toBe(screen.getByText(ON_AGAIN));
    expect(email().checked).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opened mid-save, holds the button busy, then lands', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesStopSaving');
    const button = screen.getByRole('button', { name: STOP });

    expect(document.activeElement).toBe(button);
    expect(said()?.textContent).toBe('Saving…');
    expect(email().checked).toBe(true);
    await wait(HOLD_MS);
    expect(document.activeElement).toBe(screen.getByText(STOPPED));
  });

  it('turning Email by hand removes the button, or the words, and the row’s line takes over', async () => {
    await guest('messagesFromEmail');

    fireEvent.click(email());
    expect(screen.queryByRole('button', { name: STOP })).toBeNull();
    expect(screen.getByText(EMAILS_OFF, { selector: 'span' })).toBeDefined();
    fireEvent.click(email());
    expect(screen.queryByRole('button', { name: STOP })).toBeNull();
    expect(screen.getByText(ON_AGAIN, { selector: 'span' })).toBeDefined();
  });

  it('from the words, Email by hand removes them and Undo with them', async () => {
    await guest('messagesStopped');

    fireEvent.click(email());
    expect(screen.queryByText(STOPPED)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(email().checked).toBe(true);
  });

  it('opened while emails are already off: the Email switch off, no button and no words', async () => {
    await guest('messagesEmailOff');

    expect(email().checked).toBe(false);
    expect(document.querySelector('.gp-yours-lead')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });
});

describe('Your messages: a switch saving and failing, and nothing on record (sc-3969)', () => {
  it('holds a switch where it was pressed, at full colour, Saving… in its word, and ignores a second press', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesSwitchSaving');
    const switchSms = sms();
    const label = switchSms.closest('label') as HTMLElement;

    expect(document.activeElement).toBe(switchSms);
    expect(switchSms.checked).toBe(false);
    expect(switchSms.getAttribute('aria-busy')).toBe('true');
    expect(switchSms.hasAttribute('disabled')).toBe(false);
    expect(switchSms.hasAttribute('aria-disabled')).toBe(false);
    expect(label.querySelector('.gp-switch-say.is-shown')?.textContent).toBe('Saving…');
    expect([...label.querySelectorAll('.gp-switch-say')].map((one) => one.textContent)).toEqual([
      'On',
      'Off',
      'Saving…',
    ]);
    expect(label.querySelector('.gp-switch-knob.is-saving .gp-spin')).not.toBeNull();

    fireEvent.click(switchSms);
    expect(switchSms.checked).toBe(false);
    expect(screen.queryByText(TEXTS_OFF)).toBeNull();

    await wait(HOLD_MS);
    expect(switchSms.checked).toBe(false);
    expect(switchSms.hasAttribute('aria-busy')).toBe(false);
    expect(screen.getByText(TEXTS_OFF, { selector: 'span' })).toBeDefined();
    expect(label.querySelector('.gp-switch-say.is-shown')?.textContent).toBe('Off');
  });

  it('a switch that did not save is back where it was, the line under its name; Try again sends the same change', async () => {
    await guest('messagesSwitchFailed');
    const switchSms = sms();
    const line = screen.getByRole('alert');

    expect(document.activeElement).toBe(switchSms);
    expect(switchSms.checked).toBe(true);
    expect(line.textContent).toBe(FAILED);
    expect(line.id).toBe('gp-sms-failed');
    expect(switchSms.getAttribute('aria-describedby')).toBe('gp-sms-failed');
    expect(line.previousElementSibling?.textContent).toBe('Text messages');

    press(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(switchSms.checked).toBe(false);
    expect(document.activeElement).toBe(switchSms);
    expect(said()?.textContent).toBe(TEXTS_OFF);
  });

  it('any other change removes the failed line', async () => {
    await guest('messagesSwitchFailed');

    fireEvent.click(email());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sms().checked).toBe(true);
  });

  it('a switch saved: its line under the channel, the only line on the page', async () => {
    await guest('messagesTextsOff');

    expect(sms().checked).toBe(false);
    expect(document.querySelectorAll('.gp-yours-line.is-saved')).toHaveLength(1);
    fireEvent.click(screen.getByRole('switch', { name: 'WhatsApp' }));
    expect(screen.queryByText(TEXTS_OFF)).toBeNull();
    expect(document.querySelectorAll('.gp-yours-line.is-saved')).toHaveLength(1);
  });

  it('the three rows sit in one group, each switch’s word before its track', async () => {
    await guest('messagesTextsOff');
    const group = screen.getByRole('group', { name: 'Your messages' });
    const labels = [...group.querySelectorAll('label.gp-switch')];

    expect(document.querySelectorAll('.gp-yours-rows')).toHaveLength(1);
    expect([...group.children].map((row) => row.className)).toEqual([
      'gp-yours-row',
      'gp-yours-row',
      'gp-yours-row',
    ]);
    expect(labels).toHaveLength(3);
    for (const label of labels) {
      expect([...label.children].map((part) => part.className)).toEqual([
        'gp-switch-word',
        'gp-switch-track',
      ]);
    }
  });

  it('no email address: Email keeps its row with no switch and says so', async () => {
    await guest('messagesNoEmail');

    expect(screen.queryByRole('switch', { name: 'Email' })).toBeNull();
    expect(screen.getAllByRole('switch')).toHaveLength(2);
    expect(screen.getByText(NO_EMAIL).closest('.gp-yours-words')?.textContent).toBe(
      `Email${NO_EMAIL}`,
    );
  });

  it('nothing on record: three rows, three lines, no switch', async () => {
    await guest('messagesNothing');

    expect(document.querySelectorAll('.gp-yours-row')).toHaveLength(3);
    expect(screen.getByText(NO_EMAIL)).toBeDefined();
    expect(screen.getAllByText(NO_PHONE)).toHaveLength(2);
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Back' })).toBeDefined();
  });
});

describe('Your messages loading, and its bad link (sc-3969)', () => {
  it('shows the title at once; the intro, the rows and the footnote wait as shapes, the group busy', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messagesLoading');

    expect(screen.getByRole('heading', { level: 1, name: 'Your messages' })).toBeDefined();
    expect(screen.getByRole('group', { name: 'Your messages' }).getAttribute('aria-busy')).toBe(
      'true',
    );
    expect(document.querySelectorAll('.gp-yours-rows > .gp-yours-row.is-waiting')).toHaveLength(3);
    expect(content().textContent).toBe('Your messagesLoading…');
    expect(screen.queryByRole('switch')).toBeNull();

    await wait(HOLD_MS);
    expect(screen.getByRole('button', { name: STOP })).toBeDefined();
    expect(screen.getAllByRole('switch')).toHaveLength(3);
  });

  it('a link that does not work: the heading and the body, and nothing else', async () => {
    await guest('messagesLinkBroken');
    const alert = screen.getByRole('alert');

    expect(within(alert).getByRole('heading', { level: 1, name: BROKEN })).toBeDefined();
    expect(within(alert).getByText(BROKEN_BODY)).toBeDefined();
    expect(content().textContent).toBe(`${BROKEN}${BROKEN_BODY}`);
    expect(within(content()).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
  });

  it.each(
    GUEST_PAGES.flatMap((one) => one.states)
      .map((one) => /state=(messages[A-Z]\w+)/u.exec(one.to)?.[1])
      .filter((state) => state != null),
  )('%s never shows a name, an address, a number, a date or a count', async (state) => {
    await guest(state);

    expect(content().textContent).not.toContain(NAME);
    expect(content().textContent).not.toMatch(/[@\d]/u);
  });
});

describe('the way in to Your messages, on the guest’s page (sc-3969)', () => {
  it('sits after the account line and before the rule and the closing line, in a 44 target', async () => {
    await guest('coming');
    const link = screen.getByRole('link', { name: WAY_IN });
    const foot = link.closest('.gp-foot') as HTMLElement;

    expect([...foot.children].map((one) => one.tagName)).toEqual(['P', 'A', 'HR', 'P', 'BUTTON']);
    expect(link.previousElementSibling?.textContent).toBe('You do not need an account to answer.');
    expect(link.className).toBe('gp-text');
    expect(link.getAttribute('href')).toBe('/demo/guest?state=messagesNoMobile');
  });

  it('opens Your messages with the switches alone, and Back returns to the page as it was', async () => {
    await guest('coming');

    press(screen.getByRole('link', { name: WAY_IN }));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'Your messages' }),
    );
    expect(screen.getByRole('button', { name: 'Back' })).toBeDefined();
    expect(document.querySelector('.gp-yours-lead')).toBeNull();
    expect(document.querySelector('.gp-cover')).toBeNull();

    fireEvent.click(email());
    expect(screen.getByText(EMAILS_OFF, { selector: 'span' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'You are invited' }),
    );
    expect(screen.getByText(`See you there, ${NAME}.`)).toBeDefined();

    press(screen.getByRole('link', { name: WAY_IN }));
    expect(email().checked).toBe(false);
    expect(screen.queryByText(EMAILS_OFF)).toBeNull();
  });

  it('is on the page before an answer and on the event’s day, and not where the foot has no account line', async () => {
    await guest('open');
    expect(screen.getByRole('link', { name: WAY_IN })).toBeDefined();
    cleanup();

    await guest('onTheDay');
    expect(screen.getByRole('link', { name: WAY_IN })).toBeDefined();
    cleanup();

    await guest('closed');
    expect(screen.queryByRole('link', { name: WAY_IN })).toBeNull();
  });
});

describe('a reply a host recorded (sc-3787)', () => {
  it('reads as the guest’s own, names only the recorder, and drops it once they answer themselves', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('hostRecordedMaybe');
    const said =
      'Folake Adeyemi recorded this answer for you on Tuesday, October 20. If it isn’t right, change it here.';

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Your answer is Not sure yet.' }),
    );
    expect(screen.getByText(said)).toBeDefined();
    expect(screen.queryByText(/^You answered/u)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));
    expect(screen.getByText('Your answer is Not sure yet.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /^I’m not sure yet/u }));
    await wait();

    expect(
      screen.getByRole('heading', { name: `Thanks for letting us know, ${NAME}.` }),
    ).toBeDefined();
    expect(screen.getByText('You answered Not sure yet on Tuesday, October 27.')).toBeDefined();
    expect(screen.queryByText(said)).toBeNull();
    expect(screen.queryByText(/already down as/u)).toBeNull();
  });

  it('keeps the door code and Add to calendar for a recorded Coming', async () => {
    await guest('hostRecorded');

    expect(screen.getByRole('heading', { name: 'Your answer is Coming.' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Show this at the door' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Add to calendar' })).toBeDefined();
  });
});

describe('after the date to answer by, an answer a host recorded (sc-3780, ux 8 Nov)', () => {
  it('keeps “Your answer is Coming.” with who recorded it, never “You answered”', async () => {
    await guest('replyByClosedRecorded');

    expect(screen.getByRole('heading', { name: 'Your answer is Coming.' })).toBeDefined();
    expect(
      screen.getByText('Folake Adeyemi recorded this answer for you on Tuesday, October 20.'),
    ).toBeDefined();
    expect(screen.queryByText(/^You answered/u)).toBeNull();
    expect(
      screen.getByText(
        'Answers closed on Friday, October 30. Contact your host if something has changed.',
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Update what the kitchen should know' }),
    ).toBeDefined();
  });
});

describe('after the date to answer by, every answer (sc-3780)', () => {
  it.each([
    [
      'replyByClosedNotComing',
      'You answered Not coming on Tuesday, October 27.',
      'Answers closed on Friday, October 30. Contact your host if something has changed.',
    ],
    [
      'replyByClosedNever',
      'You didn’t answer.',
      'Answers closed on Friday, October 30. Contact your host if you can still come.',
    ],
  ])('%s: the heading and its line, no answer, no kitchen, no code', async (state, head, line) => {
    await guest(state);

    expect(screen.getByRole('heading', { name: head })).toBeDefined();
    expect(screen.getByText(line)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Update what the kitchen should know' }),
    ).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Show this at the door' })).toBeNull();
  });
});

describe('closed at the start, the kitchen needs saved (sc-24381, Invitation.tsx’s kitchenAfter)', () => {
  it('drops the kitchen’s saved note and the pencil once the event has started', async () => {
    await guest('closedSaved');
    const closed = screen
      .getByRole('heading', { name: /^You answered Coming on /u })
      .closest('section')!;

    expect(within(closed).queryByText('Saved. The kitchen will see this.')).toBeNull();
    expect(
      within(closed).queryByRole('button', { name: 'Update what the kitchen should know' }),
    ).toBeNull();
  });
});

describe('the breakpoints', () => {
  it.each([
    [320, 'is-small', 'is-one'],
    [402, 'is-phone', 'is-one'],
    [834, 'is-upright', 'is-one'],
    [1194, 'is-side', 'is-two'],
    [1280, 'is-desk', 'is-two'],
  ] as const)('%i wide lays out %s in %s', async (width, layout, columns) => {
    widthIs(width);
    await guest('paused');

    expect(page().classList.contains(layout)).toBe(true);
    expect(document.querySelector('main')?.classList.contains(columns)).toBe(true);
  });

  it.each([402, 834, 1194, 1280])(
    'reads the notice, the cover, the answer, the details and the foot in that order at %i',
    async (width) => {
      widthIs(width);
      await guest('paused');
      const order = [...document.querySelectorAll('.gp-columns > *')].map(
        (one) => one.className.split(' ')[0],
      );

      expect(order).toEqual(['gp-phase', 'gp-cover', 'gp-under', 'gp-details', 'gp-foot']);
    },
  );

  it('meets the keyboard in the same order at a phone and at a desk', async () => {
    const stops = () =>
      [...document.querySelectorAll<HTMLElement>('.gp :is(a, button, textarea)')]
        .filter((one) => one.tabIndex >= 0)
        .map((one) => one.getAttribute('aria-label') ?? one.textContent);

    widthIs(402);
    await guest('coming&wallet=desktop');
    const phone = stops();
    cleanup();
    widthIs(1280);
    await guest('coming&wallet=desktop');

    expect(stops()).toEqual(phone);
    expect(phone.slice(0, 4)).toEqual([
      'Language: English',
      'Change my answer',
      'Apple / Outlook',
      'Google Calendar',
    ]);
    expect(phone.indexOf('Open in maps')).toBeLessThan(phone.indexOf(`Not ${NAME}? Tell us`));
  });

  it('places the cover and the details in the left column on two, by CSS', async () => {
    widthIs(1280);
    await guest('paused');

    expect(document.querySelector('.gp-columns > .gp-cover')?.classList.contains('gp-left')).toBe(
      true,
    );
    expect(
      document.querySelector('.gp-columns > .gp-details')?.classList.contains('gp-left-after'),
    ).toBe(true);
  });
});

describe('answering, by keyboard and pointer, on sample data', () => {
  it('Yes goes to the kitchen step (sc-3778) with its heading focused; Back returns to Yes', async () => {
    await guest();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, I’ll be there' }));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Anything the kitchen must know?' }),
    );
    expect(screen.queryByText('Hosted by')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Yes, I’ll be there' }));
  });

  it('sends: the button keeps its words while busy, a second press does nothing, then the greeting has focus', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetching = vi.spyOn(globalThis, 'fetch');
    await guest('check');
    const send = screen.getByRole('button', { name: 'Send my answer' });

    fireEvent.click(send);
    expect(send.getAttribute('aria-busy')).toBe('true');
    expect(send.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(send);
    await wait();

    const greeting = screen.getByRole('heading', { name: `See you there, ${NAME}.` });
    expect(document.activeElement).toBe(greeting);
    expect(screen.getByText('You answered Coming on Tuesday, October 27.')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Show this at the door' })).toBeDefined();
    expect(
      screen.getByRole('img', { name: 'Your code for the door. It holds no name.' }),
    ).toBeDefined();
    expect(document.querySelector('.gp-tag')?.textContent).toBe('Coming');
    expect(
      fetching.mock.calls.filter(([url]) => String(url).startsWith('http://api.test')),
    ).toEqual([]);
  });

  it('a failed send keeps everything and focuses Send my answer, which sends again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('notSent');
    const send = screen.getByRole('button', { name: 'Send my answer' });

    expect(screen.getByRole('alert').textContent).toBe(
      'Your answer was not sent. Everything you chose is still here. Try again.',
    );
    expect(document.activeElement).toBe(send);
    fireEvent.click(send);
    expect(screen.queryByRole('alert')).toBeNull();
    await wait();
    expect(screen.getByRole('heading', { name: `See you there, ${NAME}.` })).toBeDefined();
  });

  it('records Sorry, I can’t in one tap, with the turning mark on the row', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest();
    const no = screen.getByRole('button', { name: 'Sorry, I can’t' });

    no.focus();
    fireEvent.click(no);
    expect(no.getAttribute('aria-busy')).toBe('true');
    expect(no.querySelector('.gp-spin')).not.toBeNull();
    await wait();

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: `We’ll miss you, ${NAME}.` }),
    );
    expect(screen.queryByRole('heading', { name: 'Show this at the door' })).toBeNull();
  });

  it('changes the answer: Coming lit and pressed, Keep my answer returns focus to Change my answer', async () => {
    await guest('coming');

    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your new answer' }));
    const yes = screen.getByRole('button', { name: /^Yes, I’ll be there/u });
    expect(yes.getAttribute('aria-pressed')).toBe('true');
    expect(yes.textContent).toContain('Your answer now');
    expect(
      screen.getByRole('button', { name: 'Sorry, I can’t' }).getAttribute('aria-pressed'),
    ).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change my answer' }));
  });

  it('sending the same answer again says nothing has changed and keeps its date', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('changing');

    fireEvent.click(screen.getByRole('button', { name: /^Yes, I’ll be there/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave it as it is' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    await wait();

    expect(screen.getByText('You answered Coming on Tuesday, October 20.')).toBeDefined();
    expect(screen.getByText('You’re already down as Coming. Nothing has changed.')).toBeDefined();
  });

  it('while paused, Change my answer stays in the tab order, off, described by its reason', async () => {
    await guest('paused');
    const change = screen.getByRole('button', { name: 'Change my answer' });

    expect(change.getAttribute('aria-disabled')).toBe('true');
    expect(change.hasAttribute('disabled')).toBe(false);
    expect(
      document.getElementById(change.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Answers are closed while the event is paused. Anything you sent is kept.');
    fireEvent.click(change);
    expect(screen.queryByRole('heading', { name: 'Your new answer' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Show this at the door' })).toBeNull();
  });
});

describe('over, never answered', () => {
  it('keeps the keepsake with “You didn’t answer.” in place of the answer', async () => {
    await guest('overNever');

    expect(screen.getByRole('status').textContent).toContain('This event has taken place.');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Adaeze & Tunde’s wedding' }),
    ).toBeDefined();
    expect(screen.getByText('You didn’t answer.')).toBeDefined();
    expect(screen.queryByText(/^You answered/u)).toBeNull();
    expect(document.querySelector('.gp-tag')).toBeNull();
    expect(screen.getByText('Hosted by')).toBeDefined();
  });
});

describe('the door code’s two lines (sc-1301, pm #31418)', () => {
  it('names the companions only when one counts as coming', async () => {
    await guest('coming');
    expect(
      screen.getByText('It lets you and anyone coming with you in. A screenshot works too.'),
    ).toBeDefined();
    cleanup();

    await guest('comingAlone');
    expect(screen.getByText('A screenshot works too.')).toBeDefined();
    expect(screen.queryByText(/anyone coming with you in/u)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Show this at the door' })).toBeDefined();
    expect(
      screen.getByText('Your calendar updates by itself if the date, time or place changes.'),
    ).toBeDefined();
  });
});

describe('the hosts’ notes, entries in Messages (pm, 13 Nov, on ux’s #44753)', () => {
  function metas(): string[] {
    return screen
      .getAllByRole('article')
      .map((one) => one.querySelector('.gp-meta')?.textContent?.replace(/\s/gu, ' ') ?? '');
  }

  it('the invitation’s note opens Messages before an answer, headed A note from the hosts', async () => {
    await guest('noteInvitation');

    expect(metas()).toEqual(['A note from Adaeze Obi and Tunde Bakare · Tue, Oct 20 · 10:00']);
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toBeDefined();
  });

  it('before the hosts write, Messages holds the box alone, and the guest writes first (ux, on dev3’s #182255)', async () => {
    await guest('writeFirst');

    expect(screen.getByRole('heading', { name: 'Messages' })).toBeDefined();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toBeDefined();
  });

  it('after the guest answers, the box still stands alone before the hosts write (pm, #182781)', async () => {
    await guest('writeFirstAnswered');

    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toBeDefined();
  });

  it('with writing off, the invitation’s note opens Messages without a box (pm, #182781)', async () => {
    await guest('noteNoBox');

    expect(screen.getByRole('heading', { name: 'Messages' })).toBeDefined();
    expect(screen.getByText(/^We would love you there with us\./u)).toBeDefined();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('the invitation’s note sits by time among the hosts’ messages, under the same kind of header', async () => {
    await guest('noteAmongMessages');

    expect(metas()).toEqual([
      'A note from Adaeze Obi and Tunde Bakare · Tue, Oct 20 · 10:00',
      'Adaeze Obi and Tunde Bakare · Sat, Oct 31 · 10:05',
      'Adaeze Obi and Tunde Bakare · Mon, Nov 2 · 21:14',
      'Adaeze Obi and Tunde Bakare · Tue, Nov 3 · 08:30',
    ]);
  });

  it('a follow-up sits under the message it follows, the group placed by its newest (sc-3978)', async () => {
    await guest('followUps');

    expect(metas()).toEqual([
      'Adaeze Obi and Tunde Bakare · Mon, Nov 2 · 21:14',
      'Adaeze Obi and Tunde Bakare · Tue, Nov 3 · 08:30',
      'Adaeze Obi and Tunde Bakare · Sat, Oct 31 · 10:05',
      'Adaeze Obi and Tunde Bakare · Tue, Nov 3 · 17:40',
      'Adaeze Obi and Tunde Bakare · Wed, Nov 4 · 09:10',
    ]);
    expect(screen.queryByText(/follow-up/iu)).toBeNull();
  });

  it('a page with no notes and no messages has no Messages', async () => {
    await guest();

    expect(document.querySelector('.gp-messages')).toBeNull();
  });
});

describe('the hosts’ messages in an ended phase (Settled, 7 Nov (pm))', () => {
  it('called off: the messages and the box sit under the greyed cover, with no answer and no hosts row', async () => {
    await guest('calledOffMessages');
    const under = [...document.querySelectorAll('.gp-under > *')].map(
      (one) => one.className.split(' ')[0],
    );

    expect(under).toEqual(['gp-messages']);
    expect(document.querySelector('.gp-cover.is-grey')).not.toBeNull();
    expect(screen.queryByText('Hosted by')).toBeNull();
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toBeDefined();
    expect(screen.getByRole('status').textContent).toContain('This event has been called off.');
  });

  it('finished: the thank-you and the answer, then the messages and the box', async () => {
    await guest('finishedMessages');
    const under = [...document.querySelectorAll('.gp-under > *')].map(
      (one) => one.className.split(' ')[0],
    );

    expect(under).toEqual(['gp-ended', 'gp-messages']);
    expect(screen.queryByRole('heading', { name: 'Show this at the door' })).toBeNull();
  });
});

describe('announcements', () => {
  it('says the phase notice as a polite status, and keeps the thank-you outside it', async () => {
    await guest('finished');
    const notice = screen.getByRole('status');

    expect(notice.getAttribute('aria-live')).toBe('polite');
    expect(notice.getAttribute('aria-atomic')).toBe('true');
    expect(notice.textContent).toBe(
      'FinishedThis event has taken place. This page stays here as a keepsake.',
    );
    expect(notice.textContent).not.toContain(THANK_YOU);
    expect(screen.getByText(THANK_YOU).closest('blockquote')?.getAttribute('dir')).toBe('auto');
    expect(screen.getByText(THANK_YOU).closest('figure')?.textContent).toContain(
      'Adaeze Obi and Tunde Bakare',
    );
  });

  it('says a link that does not work as an alert', async () => {
    await guest('gone');

    expect(screen.getByRole('alert').textContent).toContain(
      'If you think it should work, ask whoever invited you.',
    );
    expect(document.querySelector('.gp-cover')).toBeNull();
  });

  it('holds the page while it loads, said once', async () => {
    await guest('loading');

    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Loading…');
  });

  it('focuses Cannot reach Soirely, and Try again loads the page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('unreachable');

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Cannot reach Soirely' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('button', { name: 'Trying again…' })).toBeDefined();
    await wait();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'You are invited' }),
    );
  });
});

describe('Not {full name}? Tell us', () => {
  it('asks in place of everything under the cover, and Go back returns focus to Tell us', async () => {
    await guest();

    fireEvent.click(screen.getByRole('button', { name: `Not ${NAME}? Tell us` }));
    const question = screen.getByRole('heading', {
      name: 'Tell Adaeze Obi and Tunde Bakare this link reached the wrong person?',
    });
    expect(document.activeElement).toBe(question);
    expect(screen.queryByText('Hosted by')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Your answer' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: `Not ${NAME}? Tell us` }),
    );
    expect(screen.getByRole('heading', { name: 'Your answer' })).toBeDefined();
  });

  it('Tell them thanks politely and takes focus; a 429 is an alert with no time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('tellUsLimited');

    expect(screen.getByRole('alert').textContent).toBe(
      'Too many tries from this link. Try again later.',
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tell them' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tell them' }));
    await wait();

    const thanks = screen.getByRole('status');
    expect(thanks.getAttribute('aria-live')).toBe('polite');
    expect(document.activeElement).toBe(within(thanks).getByText(/^Thank you\./u));
  });
});

describe('the language menu in the header (sc-3790)', () => {
  it('opens on French with the current language checked and focused, each in its own lang', async () => {
    await guest('french');
    const items = screen.getAllByRole('menuitemradio');

    expect(items.map((one) => one.getAttribute('lang'))).toEqual(['en', 'es', 'fr', 'pt']);
    expect(items[2]?.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(items[2]);
    expect(page().getAttribute('lang')).toBe('fr');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Vous avez une invitation' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Oui, je serai là' })).toBeDefined();
  });

  it('moves with the arrows, closes on Escape, and switches at once on a choice, focus back on the button', async () => {
    await guest('french');
    const items = screen.getAllByRole('menuitemradio');

    fireEvent.keyDown(items[2]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[3]);
    fireEvent.keyDown(items[3]!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /^Langue\s:\sFrançais$/u }),
    );

    fireEvent.click(screen.getByRole('button', { name: /^Langue\s:\sFrançais$/u }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Language: English' }));
    expect(screen.getByRole('heading', { level: 1, name: 'You are invited' })).toBeDefined();
  });
});

describe('the page in the guest’s own language (sc-3790)', () => {
  function said(): string {
    return (
      document.querySelector('.gp [aria-live="polite"][aria-atomic="true"]')?.textContent ?? ''
    );
  }

  it('opens in Portuguese with its own words, dates and lang; names stay as typed', async () => {
    await guest('pt');

    expect(document.documentElement.lang).toBe('pt');
    expect(page().getAttribute('lang')).toBe('pt');
    expect(screen.getByRole('heading', { level: 1, name: 'Tem um convite' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Idioma: Português' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Sim, lá estarei' })).toBeDefined();
    expect(document.querySelector('.gp-details .gp-row')?.textContent).toMatch(
      /^quinta, 05\/11\/2026\s–\ssábado, 07\/11\/2026/u,
    );
    expect(screen.getByText(NAME)).toBeDefined();
    expect(screen.getByText('Adaeze & Tunde’s wedding')).toBeDefined();
  });

  it('keeps English as today when nothing is chosen', async () => {
    await guest('en');

    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('heading', { level: 1, name: 'You are invited' })).toBeDefined();
    expect(said()).toBe('');
  });

  it('switches at once, says so in the new language, and gives focus back to the button', async () => {
    await guest('menuOpen');

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Français' }));

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.documentElement.lang).toBe('fr');
    expect(said()).toBe('[Cette page est maintenant en français.]');
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /^Langue\s:\sFrançais$/u }),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Vous avez une invitation' }),
    ).toBeDefined();
  });

  it('closes on Escape without changing the language', async () => {
    await guest('menuOpen');

    fireEvent.keyDown(screen.getByRole('menuitemradio', { name: 'English' }), { key: 'Escape' });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(said()).toBe('');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Language: English' }));
  });

  it('opens switched with the switch said and focus on the button', async () => {
    await guest('switched');

    expect(said()).toBe('[Cette page est maintenant en français.]');
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /^Langue\s:\sFrançais$/u }),
    );
  });

  it('says a choice that was not saved, in the new language, and tries again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('notSaved');
    const notice = screen.getByRole('alert');
    const switchSaid = document.querySelector('.gp [aria-live="polite"][aria-atomic="true"] span');

    expect(notice.textContent).toContain('[Votre langue n’a pas été enregistrée.');
    fireEvent.click(within(notice).getByRole('button', { name: 'Réessayer' }));
    await wait();

    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.gp [aria-live="polite"][aria-atomic="true"] span')).toBe(
      switchSaid,
    );
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /^Langue\s:\sFrançais$/u }),
    );
  });
});

describe('the hosts’ messages and the guest’s own (§4a)', () => {
  it('shows the hosts’ words newest last, signed as the hosts, as plain text', async () => {
    await guest('messages');
    const articles = screen.getAllByRole('article');

    expect(
      articles.map((one) => one.querySelector('.gp-meta')?.textContent?.replace(/\s/gu, ' ')),
    ).toEqual([
      'Adaeze Obi and Tunde Bakare · Sat, Oct 31 · 10:05',
      'Adaeze Obi and Tunde Bakare · Mon, Nov 2 · 21:14',
      'Adaeze Obi and Tunde Bakare · Tue, Nov 3 · 08:30',
    ]);
    expect(articles.every((one) => one.querySelector('a') == null)).toBe(true);
    expect(screen.getByRole('button', { name: 'Send' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('writes back: Sending… said politely, then Sent, the box empty again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messages');
    const box = screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare');
    const send = screen.getByRole('button', { name: 'Send' });

    fireEvent.change(box, { target: { value: 'See you Thursday!' } });
    expect(send.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(send);

    expect(box).toHaveProperty('value', '');
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Sending…');
    expect(screen.getByText('See you Thursday!')).toBeDefined();
    await wait();
    expect(screen.getByRole('status').textContent?.replace(/\s/gu, ' ')).toBe(
      'Sent · Tue, Nov 3 · 09:41',
    );
  });

  it('a failed send keeps the words in the box, says so as an alert and focuses Send, which sends again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('replyFailed');
    const send = screen.getByRole('button', { name: 'Send' });

    expect(screen.getByRole('alert').textContent).toBe(
      'Your message wasn’t sent. Your words are still here. Try again.',
    );
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toHaveProperty(
      'value',
      'Thank you! Is there a cloakroom at The Landmark?',
    );
    expect(document.activeElement).toBe(send);
    fireEvent.click(send);
    expect(screen.queryByRole('alert')).toBeNull();
    await wait();
    expect(screen.getByRole('status').textContent).toMatch(/^Sent · /u);
  });

  it('counts from 900 characters, and over 1,000 sends nothing and says so on the box', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('messages');
    const box = screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare');

    fireEvent.change(box, { target: { value: 'a'.repeat(899) } });
    expect(screen.queryByText(/characters$/u)).toBeNull();
    fireEvent.change(box, { target: { value: 'a'.repeat(950) } });
    expect(screen.getByText('950 of 1,000 characters').id).toBe(
      box.getAttribute('aria-describedby'),
    );

    fireEvent.change(box, { target: { value: 'a'.repeat(1001) } });
    expect(box.getAttribute('aria-invalid')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.queryByText('Sending…')).toBeNull();
    expect(box).toHaveProperty('value', 'a'.repeat(1001));
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(
      (box.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent),
    ).toEqual(['Shorten your message to 1,000 characters or fewer.', '1,001 of 1,000 characters']);
    expect(document.activeElement).toBe(box);

    fireEvent.change(box, { target: { value: 'a'.repeat(1000) } });
    expect(box.getAttribute('aria-invalid')).toBe('false');
    expect(screen.getByText('1,000 of 1,000 characters')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText('Sending…')).toBeDefined();
  });

  it('messageLong: the count is the box’s description, never live, focus in the box', async () => {
    await guest('messageLong');
    const box = screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare');
    const count = screen.getByText('950 of 1,000 characters');

    expect(document.activeElement).toBe(box);
    expect(box.getAttribute('aria-describedby')).toBe(count.id);
    expect(count.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    expect(box.getAttribute('aria-invalid')).toBe('false');
  });

  it('messageTooLong: nothing sent, the words kept, the refused field, the count red with its mark', async () => {
    await guest('messageTooLong');
    const box = screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare');
    const count = screen.getByText('1,042 of 1,000 characters');

    expect(document.activeElement).toBe(box);
    expect((box as HTMLTextAreaElement).value).toHaveLength(1042);
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.closest('.gp-compose-row')?.classList.contains('is-wrong')).toBe(true);
    expect(count.classList.contains('is-over')).toBe(true);
    expect(count.querySelector('svg')).not.toBeNull();
    expect(box.getAttribute('aria-describedby')).toBe('gp-box-error gp-box-count');
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  function entries(): string[] {
    return within(screen.getByRole('region', { name: 'Messages' }))
      .getAllByRole('article')
      .map((one) => one.querySelector('.gp-bubble')?.textContent ?? '');
  }

  it('historyAnswered: the guest’s saved question, then the hosts’ answer, once each (pm, 17 Dec)', async () => {
    await guest('historyAnswered');

    expect(entries()).toEqual([...MESSAGES.map((one) => one.words), MINE, ANSWER.words]);
    expect(screen.getAllByText(MINE)).toHaveLength(1);
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toBeDefined();
  });

  it('historyAnswered: a new send reads last, after the hosts’ answer', async () => {
    await guest('historyAnswered');
    fireEvent.change(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare'), {
      target: { value: 'Thank you!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(entries().at(-1)).toBe('Thank you!');
    expect(entries().at(-2)).toBe(ANSWER.words);
  });

  it('historyFollowUps: a message and its follow-ups stay together, placed by the newest (pm, 17 Dec)', async () => {
    await guest('historyFollowUps');
    const [first, ...rest] = MESSAGES;

    expect(entries()).toEqual([
      ...rest.map((one) => one.words),
      MINE,
      first?.words,
      ...FOLLOW_UPS.map((one) => one.words),
    ]);
  });

  it('historyNoBox: the guest’s own message keeps Messages on the page, without a box (pm, 17 Dec)', async () => {
    await guest('historyNoBox');
    const messages = screen.getByRole('region', { name: 'Messages' });

    expect(entries()).toEqual([MINE]);
    expect(within(messages).queryByRole('textbox')).toBeNull();
    expect(within(messages).queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.queryByText(/^Write to /u)).toBeNull();
  });

  it('noBox: the hosts’ messages newest last, and no label, box or Send, nothing said', async () => {
    await guest('noBox');
    const messages = screen.getByRole('region', { name: 'Messages' });

    expect(within(messages).getAllByRole('article')).toHaveLength(3);
    expect(within(messages).queryByRole('textbox')).toBeNull();
    expect(within(messages).queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.queryByText(/^Write to /u)).toBeNull();
    expect(within(messages).queryByRole('alert')).toBeNull();
    expect(within(messages).queryByRole('status')).toBeNull();
  });

  it('noBoxOpen: the words kept with the failed send, and Send fails again the same way', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('noBoxOpen');
    const send = screen.getByRole('button', { name: 'Send' });
    const failed = 'Your message wasn’t sent. Your words are still here. Try again.';

    expect(screen.getByRole('alert').textContent).toBe(failed);
    fireEvent.click(send);
    expect(screen.queryByRole('alert')).toBeNull();
    await wait();
    expect(screen.getByRole('alert').textContent).toBe(failed);
    expect(screen.getByLabelText('Write to Adaeze Obi and Tunde Bakare')).toHaveProperty(
      'value',
      'Thank you! Is there a cloakroom at The Landmark?',
    );
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send' }));
  });

  it('sits under the answer and above the door code', async () => {
    await guest('message');
    const order = [...document.querySelectorAll('.gp-under > *')].map(
      (one) => one.className.split(' ')[0],
    );

    expect(order).toEqual(['gp-recorded', 'gp-messages', 'gp-block', 'gp-block']);
  });
});
