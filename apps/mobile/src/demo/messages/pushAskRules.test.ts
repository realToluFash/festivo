import { describe, expect, it } from 'vitest';

import fr from '../../i18n/locales/fr.json';
import { piecesIn } from '../../layout/textSize.ts';
import { PUSH_REASON, PUSH_TITLE, pushAskSize } from './pushAskRules.ts';

describe('Turn on push?’s words on an iPhone (sc-192307)', () => {
  it('keeps “push ?” one piece in French, the translation’s no-break space unbroken', () => {
    expect(piecesIn([fr.notifications.pushAsk.title], 'ios')).toEqual([
      'Activer',
      'les',
      'notifications',
      'push\u00a0?',
    ]);
  });

  it('draws each text at its size × the text size while its widest word fits', () => {
    expect(pushAskSize(PUSH_TITLE, 1, 104, 311)).toBe(16);
    expect(pushAskSize(PUSH_REASON, 2.5, 280, 311)).toBe(35);
  });

  it('steps a text down to the largest size its widest word fits whole, as at AX5 in French', () => {
    const start = PUSH_TITLE * 3.12;
    const size = pushAskSize(PUSH_TITLE, 3.12, 360, 311);

    expect(size).toBeLessThan(start);
    expect((360 * size) / start).toBeLessThanOrEqual(311);
  });

  it('never draws under the default size, however wide the word', () => {
    expect(pushAskSize(PUSH_TITLE, 3.12, 2000, 311)).toBe(PUSH_TITLE);
    expect(pushAskSize(PUSH_REASON, 1, 400, 311)).toBe(PUSH_REASON);
  });

  it('sizes the heading and the explanation each on its own', () => {
    expect(pushAskSize(PUSH_TITLE, 3.12, 360, 311)).toBe(43);
    expect(pushAskSize(PUSH_REASON, 3.12, 250, 311)).toBe(PUSH_REASON * 3.12);
  });
});
