import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LAST_FOLLOW_UP, MESSAGES_STATES, reduce, startOf } from './MessagesModel.ts';
import { followCountOf } from './Reach.ts';

function ticked(m: ReturnType<typeof startOf>, times: number): ReturnType<typeof startOf> {
  return Array.from({ length: times }).reduce<ReturnType<typeof startOf>>(
    (at) => reduce(at, { type: 'tick' }),
    m,
  );
}

describe('a follow-up whose last guest goes as it is sent (sc-184409)', () => {
  it('ends the states with the two attempts and the refusal', () => {
    expect(MESSAGES_STATES.slice(-9, -6)).toEqual([
      'followLastSend',
      'followLastCheck',
      'followRefused',
    ]);
  });

  it('opens typed to the one guest left', () => {
    const m = startOf('followLastSend', false);

    expect(m.draft?.body).toBe(LAST_FOLLOW_UP);
    expect(m.draft?.step).toBe('write');
    expect(followCountOf(m, 'parking')).toBe(1);
  });

  it('refuses Send, keeps the words and turns the composer off', () => {
    const m = reduce(startOf('followLastSend', false), { type: 'send' });

    expect(m.draft).toBeNull();
    expect(m.followRefused).toBe(LAST_FOLLOW_UP);
    expect(followCountOf(m, 'parking')).toBe(0);
    expect(m.open).toEqual({ kind: 'many', key: 'parking' });
  });

  it('closes the check at its refused Send, with no countdown', () => {
    const open = startOf('followLastCheck', false);

    expect(open.draft?.step).toBe('check');

    const pressed = reduce(open, { type: 'confirm' });

    expect(pressed.draft?.going).toBe('waiting');

    const refused = ticked(pressed, 5);

    expect(refused.draft).toBeNull();
    expect(refused.followRefused).toBe(LAST_FOLLOW_UP);
    expect(followCountOf(refused, 'parking')).toBe(0);
  });

  it('opens on the settled refusal', () => {
    const m = startOf('followRefused', true);

    expect(m.draft).toBeNull();
    expect(m.followRefused).toBe(LAST_FOLLOW_UP);
    expect(followCountOf(m, 'parking')).toBe(0);
  });

  it('still sends a follow-up while its one guest is on the list', () => {
    const m = reduce(startOf('followLastSend', false), { type: 'send' });
    const kept = startOf('followLastSend', false);
    const sent = reduce({ ...kept, parkingLast: undefined }, { type: 'send' });

    expect(m.draft).toBeNull();
    expect(sent.draft?.step).toBe('check');
  });

  it("lets the phone keyboard's Go confirm the open check, through the same confirm as the button", () => {
    const demo = join('src', 'demo', 'messages');
    const conversation = readFileSync(join(demo, 'Conversation.tsx'), 'utf8');
    const composers = readFileSync(join(demo, 'Composers.tsx'), 'utf8');

    expect(conversation).toContain(
      '!talk.wide && locked && draft.unsure == null ? talk.onConfirm : undefined,',
    );
    expect(composers).toContain("returnKeyType={onConfirm == null ? undefined : 'go'}");
    expect(composers).toContain('onSubmitEditing={onConfirm}');
  });

  it('refuses a Go pressed twice once, as the button does', () => {
    const pressed = reduce(reduce(startOf('followLastCheck', false), { type: 'confirm' }), {
      type: 'confirm',
    });
    const refused = ticked(pressed, 5);

    expect(refused.draft).toBeNull();
    expect(refused.followRefused).toBe(LAST_FOLLOW_UP);
  });
});
