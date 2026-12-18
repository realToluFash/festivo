import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { answeredOf, startOf } from './MessagesModel.ts';
import { caseFor, guestOf, headLineOf, nameOf } from './NoticeStates.ts';
import { LONG_NAME_60, moreBesideName, targetLift } from './moreBeside.ts';

const source = (file: string) => readFileSync(join('src', 'demo', 'messages', file), 'utf8');
const at = {
  under: true,
  besideTitle: true,
  action: true,
  detail: false,
  detailActions: false,
};

describe('More actions beside a wrapped name on a phone (sc-191337)', () => {
  it('sits beside the name only when it wraps under the bar with no contact line', () => {
    expect(moreBesideName(at)).toBe(true);
    expect(moreBesideName({ ...at, under: false })).toBe(false);
    expect(moreBesideName({ ...at, detail: true })).toBe(false);
  });

  it('keeps a row of actions, Mark as done with More actions, under the name', () => {
    expect(moreBesideName({ ...at, besideTitle: false })).toBe(false);
    expect(moreBesideName({ ...at, detailActions: true })).toBe(false);
    expect(moreBesideName({ ...at, action: false })).toBe(false);
  });

  it('centres the 44-point target on the name’s first line', () => {
    expect(targetLift(44, 17 * 1.3)).toBeCloseTo(10.95);
    expect(targetLift(44, 60)).toBe(0);
  });

  it('opens a 60-character name with no contact line, answered on their page, in Done', () => {
    const m = startOf('longNameNoChannel', false);
    const segments = [...new Intl.Segmenter().segment(LONG_NAME_60)].length;

    expect(segments).toBe(60);
    expect(nameOf(guestOf(m, 'marta'))).toBe(LONG_NAME_60);
    expect(headLineOf(m, 'marta')).toBe('');
    expect(caseFor(m, 'marta')?.noChannel).toBe(true);
    expect(answeredOf(m, 'marta')).toBe(true);
    expect(m.answers.marta).toMatchObject({ seen: '09:31', untold: true });
  });

  it('tells the phone’s bar when More actions is alone', () => {
    expect(source('Conversation.tsx')).toMatch(
      /moreAlone: head === 'doneAndMore' && doneOrWaiting == null && change === false/u,
    );
    expect(source('MessagesScreen.tsx')).toMatch(/besideTitle=\{parts\.moreAlone === true\}/u);
    expect(source('PhoneBarBeside.tsx')).toMatch(/under && right && !beside/u);
  });
});
