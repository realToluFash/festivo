import { describe, expect, it } from 'vitest';

import { cueStart, worldOf } from './cueLinks.ts';
import {
  TEXT_ME_STATES,
  capRefusal,
  channelOf,
  maskedNumber,
  minutesUntil,
  numberCheck,
  textLine,
  tooCloseAt,
  upcomingOf,
} from './textMe.ts';

const KEMI = 'kemi adebayo';

function worldFor(name: keyof typeof TEXT_ME_STATES) {
  const state = TEXT_ME_STATES[name];

  return {
    ...worldOf(cueStart(state.cue)),
    ...('at' in state ? { at: state.at } : {}),
    ...('marks' in state ? { marks: state.marks } : {}),
  };
}

describe('the Text me line', () => {
  it('is offered while one cue not yet started is over 10 minutes away', () => {
    const world = worldFor('off');

    expect(textLine(upcomingOf(world, KEMI), world.at)).toEqual({ kind: 'offer' });
  });

  it('counts down to the nearest cue when every one is 10 minutes away or less', () => {
    const world = worldFor('soon');
    const line = textLine(upcomingOf(world, KEMI), world.at);

    expect(line.kind).toBe('soon');
    expect(line).toEqual({ kind: 'soon', n: 7 });
  });

  it('is gone while the owner’s last cue runs', () => {
    const world = worldFor('lastRuns');

    expect(upcomingOf(world, KEMI)).toEqual([]);
    expect(textLine([], world.at)).toEqual({ kind: 'gone' });
  });

  it('rounds {n} up to a whole minute and never under 1', () => {
    expect(minutesUntil('2026-11-06T19:00', '2026-11-06T19:06:20')).toBe(7);
    expect(minutesUntil('2026-11-06T19:00', '2026-11-06T18:58')).toBe(1);
    expect(minutesUntil('2026-11-06T19:00', '2026-11-06T19:00')).toBe(1);
  });

  it('names the cues too close for a text when texts turn on', () => {
    const upcoming = [
      { title: 'Grand entrance', start: '2026-11-06T17:00' },
      { title: 'Speeches', start: '2026-11-06T19:15' },
    ];

    expect(tooCloseAt(upcoming, '2026-11-06T16:55')).toEqual([{ title: 'Grand entrance', n: 5 }]);
  });
});

describe('the number', () => {
  it('is checked before it is sent, with sc-62’s messages', () => {
    expect(numberCheck('', 'NG').line).toBe('Enter your mobile number.');
    expect(numberCheck('0803 555', 'NG').line).toMatch(/too short for Nigeria/);
    expect(numberCheck('0803 555 0142 999999', 'NG').line).toMatch(/too long for Nigeria/);
    expect(numberCheck('0803 555 0142', 'NG')).toEqual({ line: null, e164: '+2348035550142' });
  });

  it('shows masked once sent: the country code and the last 4 digits, never broken across lines', () => {
    expect(maskedNumber('+2348035550142')).toBe('+234\u00a0••••\u00a00142');
    expect(maskedNumber('+447400123456')).toBe('+44\u00a0••••\u00a03456');
    expect(maskedNumber('+12025550142')).not.toMatch(/ /);
  });

  it('comes by WhatsApp first, by text where the country is SMS only', () => {
    expect(channelOf('NG')).toBe('whatsapp');
    expect(channelOf('US')).toBe('sms');
  });
});

describe('the code caps', () => {
  it('refuse a sixth code in 24 hours and an eleventh for the link, the link’s when both', () => {
    expect(capRefusal(4, 4)).toBeNull();
    expect(capRefusal(5, 5)).toBe('today');
    expect(capRefusal(3, 10)).toBe('link');
    expect(capRefusal(5, 10)).toBe('link');
  });
});
