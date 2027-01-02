import { describe, expect, it } from 'vitest';

import { LANGUAGES, speechIn } from '../writeToGuests/writeWords.ts';
import { WATER, plateOf } from './nextEvening.ts';
import { type Pressed, landsOn, placeOf, wordsAfter } from './nextLanding.ts';
import {
  type Now,
  allServed,
  answer,
  askKey,
  bringAfter,
  carryOn,
  check,
  closeAsk,
  declineRequest,
  goOn,
  loses,
  mark,
  openAsk,
  pause,
  sendBack,
  setDown,
  start,
  startDecline,
  takeRequest,
  takeToTable,
  tick,
  turns,
  undo,
  viewNow,
} from './nextNow.ts';
import { type StateKey, startOf } from './nextStates.ts';

const [HALIMA, MUSA, AISHA] = [plateOf('halima'), plateOf('musa'), plateOf('aisha')];
const en = speechIn('en');
const state = (key: StateKey) => startOf(key).now;
const firstAsk = (now: Now) => {
  const [ask] = viewNow(now).asks;
  if (ask == null) throw new Error('nothing to ask');

  return ask;
};

describe('where a screen reader goes after a press', () => {
  const lands: [string, StateKey, (now: Now) => Now, Pressed, string | null][] = [
    ['Start the tray, to its title', 'start', start, { on: 'start' }, 'tray'],
    [
      'On, nowhere: the answer still stands',
      'in-hand',
      (now) => mark(now, HALIMA, 'jollof', 'on'),
      { on: 'mark', plate: HALIMA, item: 'jollof' },
      null,
    ],
    [
      'the last answer, to its folded stop',
      'in-hand',
      (now) => bringAfter(now, AISHA, 'plantain'),
      { on: 'bringAfter', plate: AISHA, item: 'plantain' },
      'stop.hot',
    ],
    ['Check with one left, to that dish', 'in-hand', check, { on: 'check' }, `${AISHA}.plantain`],
    ['Check with none left, to what it says now', 'settled', check, { on: 'check' }, 'checked'],
    ['Take to the table, to the tray’s place', 'checked', takeToTable, { on: 'take' }, 'leg'],
    ['Tray set down, to where it stands', 'on-its-way', setDown, { on: 'setDown' }, 'at'],
    [
      'All served, to the guest still to tick',
      'one-served',
      allServed,
      { on: 'allServed' },
      `plate.${MUSA}`,
    ],
    [
      'the last tick, to who still waits',
      'last-plate',
      (now) => tick(now, MUSA),
      { on: 'tick' },
      'still',
    ],
    ['Undo of it, to the same box', 'after', undo, { on: 'undo' }, `plate.${MUSA}`],
    ['Next tray, to the title when there is none', 'undo-gone', goOn, { on: 'goOn' }, 'title'],
    ['Carry on at the table, to All served', 'paused', carryOn, { on: 'carryOn' }, 'foot'],
    ['Pause, to the line that says so', 'settled', pause, { on: 'pause' }, 'leg'],
    [
      'I’ll do it, to the request',
      'start',
      (now) => takeRequest(now, WATER.id),
      { on: 'takeRequest', request: WATER.id },
      `request.${WATER.id}`,
    ],
    [
      'one somebody else has, to its lines',
      'request-taken',
      (now) => takeRequest(now, WATER.id),
      { on: 'takeRequest', request: WATER.id },
      `lines.${WATER.id}`,
    ],
  ];

  it.each(lands)('%s', (_, key, act, pressed, to) => {
    const was = state(key);

    expect(landsOn(was, act(was), pressed)).toBe(to);
  });

  it('opens a question on its heading, and Close goes back to its card', () => {
    const was = state('on-its-way');
    const asking = openAsk(was, firstAsk(was));

    expect(landsOn(was, asking, { on: 'openAsk' })).toBe('ask');
    expect(landsOn(asking, closeAsk(asking), { on: 'closeAsk' })).toBe(
      `ask.${askKey(firstAsk(was))}`,
    );
  });

  it('closes a question that has cleared to the tray, or to Next with none in hand', () => {
    const was = state('last-answer');
    expect(was.ask).not.toBeNull();
    expect(viewNow(was).asks).toEqual([]);
    expect(landsOn(was, closeAsk(was), { on: 'closeAsk' })).toBe('tray');

    const alone = state('ask-alone');
    const cleared = (alone.ask?.guests ?? []).reduce(
      (now, guest) => turns(now, { kind: 'leadChose', guest, item: 'suya', with: 'jollof' }),
      alone,
    );
    expect(viewNow(cleared).asks).toEqual([]);
    expect(viewNow(cleared).tray).toBeNull();
    expect(landsOn(cleared, closeAsk(cleared), { on: 'closeAsk' })).toBe('title');
  });

  it('goes from one guest to the next, and stays with one the floor lead chose for', () => {
    const asking = state('ask');
    expect(
      landsOn(asking, answer(asking, 'kunle', 'jollof'), { on: 'answer', guest: 'kunle' }),
    ).toBe('guest.remi');

    const late = state('lead-chose');
    expect(late.ask?.late.kunle).toBeDefined();
    const last = state('last-answer');
    expect(landsOn(last, answer(last, 'remi', null), { on: 'answer', guest: 'remi' })).toBe('told');
  });

  it('leaves a question closed by an ordinary answer without saying an earlier refusal again', () => {
    const late = answer(state('lead-chose'), 'remi', null);
    const pressed: Pressed = { on: 'answer', guest: 'eleven-six' };
    const closed = answer(late, 'eleven-six', 'curry');

    expect(closed.ask).toBeNull();
    expect(wordsAfter(en, late, closed, pressed)).toBeNull();
    expect(landsOn(late, closed, pressed)).not.toBe('told');
  });

  it('goes nowhere when the press did nothing', () => {
    const now = state('on-its-way');

    expect(landsOn(now, now, { on: 'setDown' })).toBeNull();
  });

  it('goes nowhere when a press is refused: the button is still there', () => {
    const was = loses(state('start'));

    expect(landsOn(was, start(was), { on: 'start' })).toBeNull();
  });
});

describe('what is read out', () => {
  it('says what was done and until when it can be taken back', () => {
    const was = state('last-plate');

    expect(wordsAfter(en, was, tick(was, MUSA), { on: 'tick' })).toBe(
      '4 · Musa Yusuf served. Undo until 20:19',
    );
  });

  it('says how many are left when Check finds some', () => {
    const was = state('in-hand');

    expect(wordsAfter(en, was, check(was), { on: 'check' })).toContain('1');
  });

  it('says a refusal, and not what would have been done', () => {
    const was = loses(state('down'));
    const words = wordsAfter(en, was, tick(was, MUSA), { on: 'tick' });

    expect(words).toContain('connection');
    expect(words).not.toContain('Undo');
  });

  it('says what a guest is getting when the answer came too late', () => {
    const was = state('last-answer');

    expect(wordsAfter(en, was, answer(was, 'remi', null), { on: 'answer', guest: 'remi' })).toBe(
      'Remi Balogun: now Jollof rice.',
    );
  });

  it.each(LANGUAGES)('has words of its own in %s', (language) => {
    const speech = speechIn(language);
    const down = state('down');
    const said = [
      wordsAfter(speech, down, tick(down, HALIMA), { on: 'tick' }),
      wordsAfter(speech, down, allServed(down), { on: 'allServed' }),
      wordsAfter(speech, down, sendBack(down, HALIMA, 'wrongDish'), { on: 'sendBack' }),
      wordsAfter(speech, state('after'), undo(state('after')), { on: 'undo' }),
      wordsAfter(speech, loses(down), tick(loses(down), MUSA), { on: 'tick' }),
      wordsAfter(speech, state('settled'), check(state('settled')), { on: 'check' }),
    ];

    for (const words of said) expect(words).toMatch(/\S/);
    for (const words of said) expect(words).not.toMatch(/service\.|\{\{|undefined/);
  });
});

it('tells the tray’s place apart, so that a new one is read from its top', () => {
  expect(placeOf(state('start'))).toBe('offer');
  expect(placeOf(state('after'))).toBe('still');
  expect(placeOf(state('nothing'))).toBe('none');
  expect(placeOf(state('down'))).toBe(placeOf(state('one-served')));
});

describe('a request declined with no reason', () => {
  it('says what is missing, and nothing once there is a reason', () => {
    const asked = startDecline(state('requests'), WATER.id);
    const pressed: Pressed = { on: 'decline' };
    const empty = declineRequest(asked);

    expect(wordsAfter(en, asked, empty, pressed)).toBe(en.t('service.floor.requests.sayWhy'));
    const said = { ...empty, declining: { request: WATER.id, reason: 'None left', wrong: false } };
    expect(wordsAfter(en, said, declineRequest(said), pressed)).toBeNull();
  });
});
