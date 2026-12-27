import { describe, expect, it } from 'vitest';

import {
  type Change,
  type Inbox,
  FOLLOW_UP,
  GATES,
  changed,
  draftOf,
  freshId,
  rowOf,
  seedOf,
} from './messages.ts';
import { GROUPS } from './messagesTo.ts';
import { UNCONFIRMED_WORDS } from './messagesUnconfirmed.ts';

const after = (inbox: Inbox, ...changes: Change[]) => changes.reduce(changed, inbox);
const ticks = (count: number): Change[] => Array.from({ length: count }, () => ({ kind: 'tick' }));
const line = (inbox: Inbox) => rowOf(inbox, 'new', GROUPS).line;
const plain = (inbox: Inbox) =>
  inbox.draft?.body.map((one) => (one.kind === 'text' ? one.text : '')).join('');
const typing = (thread: 'new' | 'new2', text: string): Change => ({
  kind: 'compose',
  draft: { ...draftOf({ kind: 'all' }, 'write', false, thread), body: [{ kind: 'text', text }] },
});

describe('A follow-up whose Cancel is not yet confirmed (sc-203924)', () => {
  it('holds at 1 with its Cancel on its way, then claims nothing', () => {
    const held = seedOf('unconfirmedCancelled');

    expect(held.outs.at(-1)).toMatchObject({ stage: 'countdown', left: 1, holding: 1 });
    expect(line(held)).toBe('Follow-up · Sending in 1…');

    const shown = after(held, { kind: 'waitedOut', holding: 1 });

    expect(shown.outs.at(-1)?.stage).toBe('unconfirmed');
    expect(shown.outs.at(-1)?.notCancelled).toBeUndefined();
    expect(shown.draft).toBeNull();
    expect(shown.cancelled).toBe(false);
    expect(line(shown)).toBe(
      'Follow-up · We cannot yet confirm whether the message was cancelled.',
    );
  });

  it('says it on the row in each language, after that language’s Follow-up', () => {
    expect(line(seedOf('unconfirmedEs'))).toBe(`Seguimiento · ${UNCONFIRMED_WORDS.es}`);
    expect(line(seedOf('unconfirmedFr'))).toBe(`Suivi · ${UNCONFIRMED_WORDS.fr}`);
    expect(line(seedOf('unconfirmedPt'))).toBe(`Seguimento · ${UNCONFIRMED_WORDS.pt}`);
  });

  it('stays through leaving the conversation and coming back', () => {
    const shown = seedOf('unconfirmed');
    const away = after(shown, { kind: 'open', id: 'parking' });

    expect(line(away)).toBe(line(shown));
    expect(after(away, { kind: 'open', id: 'new' }).outs).toEqual(shown.outs);
  });

  it('gives the words back once when it is confirmed cancelled, and a later answer changes nothing', () => {
    const shown = after(seedOf('unconfirmedCancelled'), { kind: 'waitedOut', holding: 1 });
    const settled = after(shown, { kind: 'settled' });

    expect(settled.outs).toHaveLength(1);
    expect(settled.cancelled).toBe(true);
    expect(plain(settled)).toBe(FOLLOW_UP);
    expect(line(settled)).not.toContain('Follow-up');
    expect(after(settled, { kind: 'settled' })).toBe(settled);
  });

  it('reads It went, with nothing back in the box, when it is confirmed sent', () => {
    const settled = after(
      seedOf('unconfirmedWent'),
      { kind: 'waitedOut', holding: 1 },
      { kind: 'settled' },
    );

    expect(settled.outs.at(-1)).toMatchObject({ stage: 'sent', notCancelled: 'went' });
    expect(settled.draft).toBeNull();
    expect(line(settled)).toContain('Reached');
  });

  it('lets a Cancel pressed at 9 be tried again while seconds are left, then claims nothing', () => {
    const resumed = after(seedOf('unconfirmedEarly'), { kind: 'waitedOut', holding: 1 });

    expect(resumed.outs.at(-1)).toMatchObject({
      stage: 'countdown',
      left: 4,
      notCancelled: 'offline',
    });
    expect(resumed.outs.at(-1)?.holding).toBeUndefined();

    const shown = after(resumed, ...ticks(4));

    expect(shown.outs.at(-1)?.stage).toBe('unconfirmed');
    expect(shown.outs.at(-1)?.notCancelled).toBeUndefined();
  });

  it('leaves the New being written alone, and waits in its own conversation with its line', () => {
    const shown = seedOf('unconfirmed');
    const writing = after(shown, typing('new2', 'Band call at five'));
    const cancelling: Inbox = {
      ...writing,
      outs: writing.outs.map((out) =>
        out.stage === 'unconfirmed'
          ? { ...out, settles: { by: 'cancelled', language: 'en' } }
          : out,
      ),
    };
    const settled = after(cancelling, { kind: 'settled' });

    expect(settled.pane).toBe(writing.pane);
    expect(settled.draft).toBe(writing.draft);
    expect(settled.cancelled).toBe(false);

    const opened = after(settled, { kind: 'open', id: 'new' });

    expect(plain(opened)).toBe(FOLLOW_UP);
    expect(opened.cancelled).toBe(true);

    const again = after(opened, { kind: 'open', id: 'new2' }, { kind: 'open', id: 'new' });

    expect(plain(again)).toBe(FOLLOW_UP);
    expect(again.cancelled).toBe(true);
    expect(freshId(again)).not.toBe('new');
  });

  it('puts the words before what the host typed in the same box meanwhile', () => {
    const shown = after(seedOf('unconfirmedCancelled'), { kind: 'waitedOut', holding: 1 });
    const typed = after(shown, typing('new', GATES), { kind: 'settled' });

    expect(plain(typed)).toBe(`${FOLLOW_UP}\n\n${GATES}`);

    const left = after(shown, typing('new', GATES), { kind: 'open', id: 'parking' });
    const back = after(left, { kind: 'settled' }, { kind: 'open', id: 'new' });

    expect(plain(back)).toBe(`${FOLLOW_UP}\n\n${GATES}`);
  });
});
