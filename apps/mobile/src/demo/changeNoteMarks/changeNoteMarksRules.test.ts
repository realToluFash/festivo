import { describe, expect, it } from 'vitest';

import {
  channelsOf,
  deliveriesOf,
  languageOf,
  seenOf,
  stageWidth,
  widthOf,
} from './changeNoteMarksRules.ts';

describe('the change note’s delivery marks demo (sc-189078)', () => {
  it('opens on QA2’s case: French, an iPhone SE, the email only, not seen', () => {
    expect([widthOf(), languageOf(), channelsOf(), seenOf()]).toEqual(['se', 'fr', 'email', false]);
    expect(widthOf('nonsense')).toBe('se');
  });

  it('draws each width named, and this phone at its own width', () => {
    expect(stageWidth('se', 412)).toBe(375);
    expect(stageWidth('android', 412)).toBe(360);
    expect(stageWidth('wide', 412)).toBe(600);
    expect(stageWidth('phone', 411.4)).toBe(411);
  });

  it('never emails a guest with no address, and texts them when SMS was ticked', () => {
    expect(deliveriesOf('email')).toEqual([
      { channel: 'email', state: 'not_sent', reason: 'no_address' },
    ]);
    expect(deliveriesOf('both').map((one) => [one.channel, one.state])).toEqual([
      ['email', 'not_sent'],
      ['sms', 'delivered'],
    ]);
  });
});
