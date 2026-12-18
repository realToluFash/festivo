import { describe, expect, it } from 'vitest';

import {
  type Messages,
  draftLine,
  ownThreads,
  reduce,
  sectionsOf,
  startOf,
} from './MessagesModel.ts';

const DINNER = 'new-1';
const BAND = 'new-2';

const lineOf = (m: Messages, id: string) => {
  const own = ownThreads(m).find((one) => one.id === id);

  return own == null ? undefined : draftLine(own.draft, own.thread);
};

const ticked = (m: Messages, times: number): Messages =>
  Array.from({ length: times }).reduce<Messages>((at) => reduce(at, { type: 'tick' }), m);

function counting(wide: boolean): Messages {
  let m = reduce(reduce(startOf('newCancelledInFollowUp', wide), { type: 'send' }), {
    type: 'confirm',
  });
  for (let i = 0; i < 30 && m.draft?.step === 'check'; i += 1) m = reduce(m, { type: 'tick' });

  return m;
}

const rows = (m: Messages) => Object.values(sectionsOf(m)).flat();
const listed = (m: Messages, id: string) =>
  rows(m).filter((row) => row.kind === 'draft' && row.id === id).length;
const doneHas = (m: Messages, id: string) =>
  sectionsOf(m).done.some((row) => row.kind === 'draft' && row.id === id);
const dinnerDraft = (m: Messages) =>
  m.thread?.id === DINNER ? m.draft : m.kept.find((one) => one.id === DINNER)?.draft;

describe('a follow-up left on its countdown keeps counting (sc-189168)', () => {
  it('back on the list, the row counts down to the same deadline, once', () => {
    const m = ticked(counting(false), 2);
    const left = reduce(m, { type: 'back' });

    expect(left.open).toBeNull();
    expect(left.draft?.step).toBe('countdown');
    expect(listed(left, DINNER)).toBe(1);
    expect(lineOf(left, DINNER)).toBe('Follow-up · Sending in 8…');
    expect(lineOf(ticked(left, 3), DINNER)).toBe('Follow-up · Sending in 5…');
  });

  it('reopened before zero, it shows the time left and cancels back into the box', () => {
    const typed = startOf('newCancelledInFollowUp', false);
    const reach = lineOf(typed, DINNER);
    const left = ticked(reduce(ticked(counting(false), 2), { type: 'back' }), 3);
    const back = reduce(left, { type: 'openThread', id: DINNER });

    expect(back.draft?.step).toBe('countdown');
    expect(back.draft?.seconds).toBe(5);

    const cancelled = ticked(reduce(back, { type: 'cancelCountdown' }), 5);

    expect(cancelled.draft?.step).toBe('write');
    expect(cancelled.draft?.body).toBe(typed.draft?.body);
    expect(lineOf(cancelled, DINNER)).toBe(reach);
  });

  it('left on the list until zero, it settles once under Done with one sent copy', () => {
    const left = reduce(ticked(counting(false), 2), { type: 'back' });
    const sent = ticked(left, 20);

    let sending = left;
    while (dinnerDraft(sending)?.step === 'countdown') sending = reduce(sending, { type: 'tick' });

    expect(dinnerDraft(sending)?.step).toBe('sending');
    expect(lineOf(sending, DINNER)).toMatch(/^Follow-up · /);

    expect(dinnerDraft(sent)?.step).toBe('sent');
    expect(listed(sent, DINNER)).toBe(1);
    expect(doneHas(sent, DINNER)).toBe(true);
    expect(lineOf(sent, DINNER)).toMatch(/^To .+ · Reached \d+ of \d+$/);

    const own = ownThreads(sent).find((one) => one.id === DINNER);
    const earlierReachedNobody = own?.thread && {
      ...own.thread,
      earlier: own.thread.earlier.map((one) => ({
        ...one,
        channels: { ...one.channels, email: false, sms: false, wa: false },
      })),
    };

    expect(own && earlierReachedNobody && draftLine(own.draft, earlierReachedNobody)).toBe(
      lineOf(sent, DINNER),
    );

    const reopened = reduce(sent, { type: 'openThread', id: DINNER });
    const copies = [...(reopened.thread?.earlier ?? []), reopened.draft].filter(
      (one) => one?.body === startOf('newCancelledInFollowUp', false).draft?.body,
    );

    expect(copies).toHaveLength(1);
  });

  it('on a tablet, opening Band call at five leaves Dinner counting to the same deadline', () => {
    const m = ticked(counting(true), 2);
    const band = reduce(m, { type: 'openThread', id: BAND });

    expect(dinnerDraft(band)?.seconds).toBe(8);
    expect(lineOf(ticked(band, 3), DINNER)).toBe('Follow-up · Sending in 5…');
    expect(band.draft?.body).toBe('The band plays from 17:00 in the garden.');
  });
});
