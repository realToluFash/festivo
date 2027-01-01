import { init } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';

import { type SampleEvent, EVENTS } from './EventsSample.ts';
import {
  MAKE_LIVE_EVENT,
  type MakeLiveState,
  creditsOf,
  liveAlertOf,
  makeLiveStart,
  reachOf,
  reduceMakeLive,
  routesIn,
  seededEvent,
} from './MakeLive.ts';
import { offerMissedOf, offerRemindersOf } from './MakeLiveReminders.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

function eventIn(state: MakeLiveState): SampleEvent {
  const event = EVENTS.find((one) => one.id === MAKE_LIVE_EVENT);
  if (event == null) throw new Error('no event');

  return seededEvent(event, state);
}

function openedIn(state: MakeLiveState) {
  const event = eventIn(state);
  const reach = reachOf(state, event);
  const { turn } = makeLiveStart(state);

  return { event, reach, turn, routes: routesIn(turn, reach) };
}

const LATER = 'You can send the invitations later from Guests in Soirely on the web.';
const RYAN = 'Ryan Cole · SMS unavailable (United States)';
const TOLA = 'Tola Bakare · SMS unavailable (Nigeria)';

describe('Make live with guests in countries we can’t text (sc-201616)', () => {
  it('offers the send, names both, and counts only the text that goes', () => {
    const { event, reach, turn, routes } = openedIn('makeLiveCannotText');

    expect(liveAlertOf(turn, reach, event.name)).toMatchObject({
      title: 'Send invitations to 3 guests now?',
      reason: null,
    });
    expect(routes).toMatchObject({
      line: 'SMS reaches 1 of 3 · 2 in countries we can’t text',
      names: [RYAN, TOLA],
      more: null,
    });
    expect(creditsOf(reach).line).toBe('Texts use 18 credits. Credits after sending: 232.');
    expect(offerRemindersOf('makeLiveCannotText', event)).toBe(36);
    expect(offerMissedOf('makeLiveCannotText', event)).toBe(0);
  });

  it('still offers one guest’s invitation by email, with no credit line', () => {
    const { reach, turn, routes } = openedIn('makeLiveCannotTextOne');

    expect(turn.at).toBe('offer');
    expect(reach.unreachable).toBe(0);
    expect(routes).toMatchObject({
      line: 'SMS reaches 0 of 1 · 1 in a country we can’t text',
      names: [TOLA],
    });
    expect(creditsOf(reach).line).toBeNull();
  });

  it('asks only for an email address when every guest’s country is closed', () => {
    const { event, reach, turn, routes } = openedIn('makeLiveCannotTextNobody');

    expect(liveAlertOf(turn, reach, event.name)).toMatchObject({
      title: 'The invitations cannot be sent yet.',
      reason: 'None of the 3 guests can be reached. Add an email address for them in Guests.',
      later: LATER,
      keep: { label: 'Close' },
      confirm: null,
    });
    expect(routes).toMatchObject({ names: [RYAN, TOLA], more: 'and 1 more' });
  });

  it('asks for either, with every reason beside each name, when one has no mobile number', () => {
    const { event, reach, turn, routes } = openedIn('makeLiveCannotTextMixed');

    expect(liveAlertOf(turn, reach, event.name)?.reason).toBe(
      'None of the 3 guests can be reached. Add an email address or a mobile number for them in Guests.',
    );
    expect(routes).toMatchObject({
      line: 'SMS reaches 0 of 3 · 1 has no mobile number and 2 in countries we can’t text',
      names: [
        'Joaquín Ruiz · No email address · No phone number',
        'Ryan Cole · No email address · SMS unavailable (United States)',
      ],
      more: 'and 1 more',
    });
  });

  it('is refused when the last country closes after Send them, and queues nothing', () => {
    const state = 'makeLiveCannotTextCloses';
    const { event, reach, routes } = openedIn(state);
    const pressed = reduceMakeLive(makeLiveStart(state), { type: 'send' }, reach);
    const answered = reduceMakeLive(pressed, { type: 'sent' }, reach);

    expect(routes?.line).toBe('SMS reaches 1 of 3 · 2 in countries we can’t text');
    expect(offerMissedOf(state, event)).toBe(1);
    expect(answered).toMatchObject({
      live: true,
      toast: null,
      turn: { at: 'stopped', why: 'nobody' },
    });
    expect(liveAlertOf(answered.turn, reach, event.name)?.reason).toBe(
      'None of the 3 guests can be reached. Add an email address for them in Guests.',
    );
    expect(routesIn(answered.turn, reach)?.line).toBe(
      'SMS reaches 0 of 3 · 3 in countries we can’t text',
    );
  });

  it('says nothing of countries in any other state', () => {
    const { reach, routes } = openedIn('makeLiveOfferNobody');

    expect(reach.routes).toBeUndefined();
    expect(routes).toBeNull();
  });
});
