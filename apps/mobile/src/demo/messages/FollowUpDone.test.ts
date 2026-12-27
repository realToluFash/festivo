import { describe, expect, it } from 'vitest';

import { type Messages, reduce, sectionsOf, startOf } from './MessagesModel.ts';

function ticks(m: Messages, n: number): Messages {
  return Array.from({ length: n }).reduce<Messages>((one) => reduce(one, { type: 'tick' }), m);
}

function untilSent(m: Messages): Messages {
  let one = m;
  for (let i = 0; i < 60 && one.draft?.step !== 'sent'; i += 1) one = ticks(one, 1);
  return one;
}

describe('a delivered follow-up settles under Done (sc-182578, #185139)', () => {
  it('keeps the conversation at the top while the follow-up is on its way', () => {
    const m = startOf('followUp', true);
    const row = { kind: 'draft', id: m.thread?.id ?? '' } as const;

    expect(sectionsOf(m).top).toContainEqual(row);
    expect(sectionsOf(m).done).not.toContainEqual(row);
  });

  it('moves it once under Done when the follow-up has been sent', () => {
    const written = [
      { type: 'followUp', base: null },
      { type: 'body', text: 'The north gate opens at 17:30.' },
      { type: 'send' },
      { type: 'confirm' },
    ] as const;
    const m = untilSent(
      written.reduce<Messages>((one, action) => reduce(one, action), startOf('sent', true)),
    );
    const row = { kind: 'draft', id: m.thread?.id ?? '' } as const;
    const { top, needs, scheduled, done } = sectionsOf(m);

    expect(m.draft?.step).toBe('sent');
    expect(top).not.toContainEqual(row);
    expect(
      [...top, ...needs, ...scheduled, ...done].filter((one) => 'id' in one && one.id === row.id),
    ).toHaveLength(1);
    expect(done).toContainEqual(row);
  });
});
