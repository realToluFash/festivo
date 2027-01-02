import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { checkOf, resetInbox } from './messages.ts';
import { MEAL_WORDS } from './messagesMeal.ts';
import { FAMILY_SEATS, SEAT_CONDITIONS, SEAT_WORDS } from './messagesSeats.ts';
import { GROUPS } from './messagesTo.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const { needsSeat: SEATLESS, refused: REFUSED } = SEAT_WORDS.en;

async function messages(state: string, more = '') {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}${more}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const popover = () => screen.getByRole('dialog', { name: 'To' });
const count = () => popover().querySelector('.mg-pop-count [role=status]')?.textContent ?? '';
const button = (name: string | RegExp) => within(popover()).getByRole('button', { name });
const noButton = (name: string) =>
  expect(within(popover()).queryByRole('button', { name })).toBeNull();
const counted = (words: string) => vi.waitFor(() => expect(count()).toBe(words), WAIT);
const send = () => screen.getByRole('button', { name: 'Send' });
const openTo = () => {
  if (screen.queryByRole('dialog', { name: 'To' }) == null)
    fireEvent.click(document.querySelector('[data-focus="to-chip"]')!);
};
const refusedWithNoCheck = () => {
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe(REFUSED);
};
const draft = () => screen.getByRole('textbox', { name: 'Message' }).textContent;

describe('To: guests whose party still needs a seat, at a desk (sc-216615)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('offers it between the meal condition and Is in group, by its name alone', SLOW, async () => {
    await messages('seatOption');
    const words = [...popover().querySelectorAll('.mgt-add-item')].map((one) => one.textContent);
    const at = words.indexOf(SEATLESS);

    expect(words[at - 2]).toMatch(/^Not sure yet/u);
    expect(words[at - 1]).toBe(MEAL_WORDS.en.option);
    expect(words[at + 1]).toMatch(/^Is in group/u);

    fireEvent.click(button(SEATLESS));
    expect(button(`Remove condition: ${SEATLESS}`)).toBeDefined();
    await counted('6 guests');
  });

  it('names each party once, by who replied for it', SLOW, async () => {
    await messages('seatPicked');

    expect(
      within(within(popover()).getByRole('list', { name: 'See who' }))
        .getAllByRole('listitem')
        .map((one) => one.textContent?.split(' · ')[0]),
    ).toEqual([
      'Camille Dubois',
      'Carmen Alves',
      'Hana Diallo',
      'Kemi Bankole',
      'Lucía Ortega',
      'Uche Okafor',
    ]);
  });

  it('counts only those guests on each channel, before the check and in it', SLOW, async () => {
    await messages('seatPicked');
    const to = { kind: 'who', pick: 'who', conditions: SEAT_CONDITIONS } as const;
    const on = { email: true, sms: true, whatsApp: true };
    const line = 'SMS reaches 5 of 6 · 1 has no mobile number';

    expect(document.querySelector('.mg-to-head')?.textContent).toContain(line);
    expect(checkOf(to, on, GROUPS)).toMatchObject({
      count: 6,
      sms: line,
      whatsApp: 'WhatsApp reaches 0 of 6 · 1 has no mobile number and 5 haven’t agreed to WhatsApp',
      cantTell: 0,
      pills: [
        { channel: 'email', count: 6 },
        { channel: 'sms', count: 5 },
        { channel: 'whatsApp', count: 0 },
      ],
    });
    expect(
      checkOf({ ...to, conditions: FAMILY_SEATS.conditions }, { ...on, email: false }, GROUPS),
    ).toMatchObject({ count: 2 });
  });

  it('narrows with a group, from a saved audience', SLOW, async () => {
    await messages('seatSaved');

    expect(count()).toBe('2 guests');
    expect(
      within(popover()).getByText('From your saved audience “Family still to seat”'),
    ).toBeDefined();
  });

  it.each(['seatNobody', 'seatNoPlan'])(
    'matches nobody, Save still offered (%s)',
    async (state) => {
      await messages(state);

      expect(count()).toBe('Nobody matches');
      noButton('See who');
      expect(button('Save this audience')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(screen.getByRole('alert').textContent).toBe(
        'Nobody matches these conditions, so there is no one to send it to.',
      );
    },
  );

  it('leaves it and its saved audience out without seating access', SLOW, async () => {
    await messages('seatNoAccess');

    noButton(SEATLESS);
    expect(button('Not sure yet')).toBeDefined();
    expect(within(popover()).queryByRole('radio', { name: 'Family still to seat' })).toBeNull();
  });

  it('refuses in place of the count once access is lost, and keeps the draft', SLOW, async () => {
    await messages('seatLost');
    const written = draft();

    expect(count()).toBe(REFUSED);
    noButton('See who');
    expect(screen.getByRole('button', { name: 'Guests who…' })).toBeDefined();
    fireEvent.click(button('Save this audience'));
    expect(within(popover()).queryByRole('textbox')).toBeNull();
    expect(count()).toBe(REFUSED);

    fireEvent.click(button(`Remove condition: ${SEATLESS}`));
    await counted('18 guests');
    fireEvent.click(button('Add a condition'));
    noButton(SEATLESS);
    expect(draft()).toBe(written);
  });

  it('finds access gone at the next change to To', SLOW, async () => {
    await messages('seatLosing');
    expect(count()).toBe('2 guests');

    fireEvent.click(button('Remove condition: Is in group: Family'));
    await counted(REFUSED);
    expect(button(`Remove condition: ${SEATLESS}`)).toBeDefined();
  });

  it('finds access gone at Send, and opens no check', SLOW, async () => {
    await messages('seatLosing');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByRole('alert').textContent).toBe(REFUSED);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('closes the open check when the condition comes back without access', SLOW, async () => {
    await messages('seatLosing');
    fireEvent.click(button(`Remove condition: ${SEATLESS}`));
    await counted('18 guests');
    fireEvent.click(send());
    await screen.findByRole('alertdialog', undefined, WAIT);

    openTo();
    fireEvent.click(button('Add a condition'));
    fireEvent.click(button(SEATLESS));
    refusedWithNoCheck();
    await counted(REFUSED);
    fireEvent.click(send());
    refusedWithNoCheck();
  });

  it('closes the open check when Guests who… brings the condition back', SLOW, async () => {
    await messages('seatLost');
    fireEvent.click(within(popover()).getByRole('radio', { name: /^All guests/u }));
    fireEvent.click(send());
    await screen.findByRole('alertdialog', undefined, WAIT);

    openTo();
    fireEvent.click(within(popover()).getByRole('radio', { name: /^Guests who…/u }));
    refusedWithNoCheck();
    await counted(REFUSED);
  });

  it('saves nothing when access goes with the name form open', SLOW, async () => {
    await messages('seatLosing');
    fireEvent.click(button(`Remove condition: ${SEATLESS}`));
    await counted('18 guests');
    fireEvent.click(button('Save this audience'));
    fireEvent.click(button('Add a condition'));
    fireEvent.click(button(SEATLESS));
    await counted(REFUSED);

    const name = within(popover()).getByRole('textbox');
    fireEvent.change(name, { target: { value: 'Mine' } });
    fireEvent.submit(name.closest('form')!);

    expect(within(popover()).queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(button('Save this audience'));
    expect(count()).toBe(REFUSED);
    await act(() => new Promise((done) => setTimeout(done, 100)));
    expect(screen.queryByText(/^Saved as/u)).toBeNull();
  });

  it('opens on the refused Send, Preview off and no reach lines', SLOW, async () => {
    await messages('seatLostSend');

    expect(screen.getByRole('alert').textContent).toBe(REFUSED);
    expect(screen.getByRole('button', { name: 'Preview' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(document.querySelector('.mg-to-head')?.textContent).not.toMatch(/\d/u);
  });

  it.each(['es', 'fr', 'pt'] as const)('says it in the page’s language (%s)', async (lang) => {
    await messages('seatLost', `&locale=${lang}`);

    expect(count()).toBe(SEAT_WORDS[lang].refused);
    expect(popover().querySelector('.mg-cond.is-gone')?.textContent).toBe(
      SEAT_WORDS[lang].needsSeat,
    );
  });

  it.each([
    ['seatNobodyDue', ['Your table']],
    ['seatPicked', []],
  ])('opens %s with these rows brought into view: %j', SLOW, async (state, titles) => {
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      if (this.closest('.mg-list-body') != null) shown.push(this);
    };

    try {
      await messages(state);

      expect(shown).toHaveLength(titles.length);
      titles.forEach((title, at) => expect(shown[at]?.textContent).toContain(title));
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('keeps a message nobody matched when it was due in Done', SLOW, async () => {
    await messages('seatNobodyDue');
    await act(() => Promise.resolve());

    expect(screen.getByText(`To Guests who… ${SEATLESS}`)).toBeDefined();
    expect(
      screen.getByText('At 12:00 no guest matched its conditions, so it sent nothing.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /Who it reached/u })).toBeNull();
  });
});
