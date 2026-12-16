import { ApiError, type UntoldChange } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  changeAudienceWords,
  hasLifecycleNotice,
  tellSendFailed,
  tellSheetParts,
} from './tellGuests.ts';

const item = (kind: UntoldChange['kind'], line = kind): UntoldChange => ({ kind, guests: 1, line });

function refusal(status: number, members: Record<string, unknown> = {}): ApiError {
  return new ApiError({ type: 'https://soirely.com/errors/x', title: 'x', status, ...members });
}

describe('hasLifecycleNotice', () => {
  it('offers to tell guests after ending only for a call-off or an early end', () => {
    expect(hasLifecycleNotice('ended', [item('venue')])).toBe(false);
    expect(hasLifecycleNotice('ended', [item('venue'), item('endedEarly')])).toBe(true);
    expect(hasLifecycleNotice('ended', [item('calledOff')])).toBe(true);
  });

  it('keeps unrelated changes on the banner when a pause and resume cancel out', () => {
    expect(hasLifecycleNotice('live', [item('date')])).toBe(false);
    expect(hasLifecycleNotice('paused', [item('date'), item('paused')])).toBe(true);
    expect(hasLifecycleNotice('live', [item('resumed')])).toBe(true);
  });
});

describe('changeAudienceWords', () => {
  const t = (key: string, options: { name?: string }) => options.name ?? key;

  it.each([
    ['date', 'toInvited'],
    ['startTime', 'toInvited'],
    ['venue', 'toInvited'],
    ['venueAdded', 'toInvited'],
    ['venueGone', 'toInvited'],
    ['venueAddressAdded', 'toInvited'],
    ['paused', 'toInvited'],
    ['endedEarly', 'toInvited'],
    ['calledOff', 'toEveryone'],
    ['resumed', 'toPaused'],
    ['tables', 'toTables'],
    ['menu', 'toMenu'],
  ] as const)('names the audience for %s', (kind, label) => {
    expect(changeAudienceWords({ kind, name: null, mixed: false }, t)).toBe(`tellGuests.${label}`);
  });

  it('uses the guest’s full name or the mixed audience label', () => {
    expect(changeAudienceWords({ kind: 'link', name: 'Dr. Ada Obi', mixed: false }, t)).toBe(
      'Dr. Ada Obi',
    );
    expect(changeAudienceWords({ kind: 'venue', name: null, mixed: true }, t)).toBe(
      'tellGuests.toMixed',
    );
  });

  it.each(['link', 'venue'] as const)('labels a removed sole recipient for %s', (kind) => {
    expect(changeAudienceWords({ kind, name: null, mixed: false, gone: true }, t)).toBe(
      'tellGuests.toGone',
    );
  });
});

describe('tellSheetParts', () => {
  it('gives one audience line when every change goes to the same guests', () => {
    expect(tellSheetParts({ items: [item('startTime'), item('venue')], guests: 1 })).toEqual({
      mixed: false,
      who: 'tellGuests.whoChange',
      parts: [
        { item: 'tellGuests.item.startTime', line: 'startTime', who: null },
        { item: 'tellGuests.item.venue', line: 'venue', who: null },
      ],
    });
  });

  it('puts each change under its item with its own audience when they differ', () => {
    expect(
      tellSheetParts({ items: [item('venue'), { ...item('calledOff'), guests: 2 }], guests: 2 })
        .parts,
    ).toEqual([
      { item: 'tellGuests.item.venue', line: 'venue', who: null, count: 1 },
      { item: 'tellGuests.item.calledOff', line: 'calledOff', who: null, count: 2 },
    ]);
  });

  it('recognises different audiences even when their sizes and labels match', () => {
    const sheet = tellSheetParts({ items: [item('venue'), item('paused')], guests: 2 });

    expect(sheet.who).toBeNull();
    expect(sheet.parts.map((part) => part.count)).toEqual([1, 1]);
  });

  it.each([true, false])(
    'keeps the app receipt’s audience labels with mixed set to %s',
    (mixed) => {
      const sheet = tellSheetParts(
        {
          items: [
            { ...item('venue'), guests: null },
            { ...item('calledOff'), guests: 2 },
          ],
          guests: 2,
        },
        { kind: 'venue', mixed, name: null },
      );

      expect(sheet.mixed).toBe(mixed);
      expect(sheet.parts.map((part) => part.who)).toEqual(
        mixed ? ['tellGuests.whoChange', 'tellGuests.whoEveryone'] : [null, null],
      );
    },
  );

  it('labels a named link recipient only in the mixed item panel', () => {
    const link = { ...item('link'), name: 'Dr. Ada Obi' };
    const mixed = tellSheetParts({ guests: 2, items: [link, { ...item('venue'), guests: 2 }] });
    expect(mixed.parts[0]).toMatchObject({ who: 'tellGuests.toName', name: 'Dr. Ada Obi' });

    const standalone = tellSheetParts({ guests: 1, items: [link] });
    expect(standalone.who).toBeNull();
    expect(standalone.parts[0]?.who).toBeNull();
  });

  it('groups replacements for different guests even when the links are the only change kind', () => {
    const links = { ...item('link'), guests: 2 };
    expect(tellSheetParts({ guests: 2, items: [links] })).toEqual({
      mixed: true,
      who: null,
      parts: [{ item: 'tellGuests.item.link', line: 'link', who: 'tellGuests.toMixed' }],
    });
  });

  it('counts unnamed links among other changes and keeps the app receipt’s link label', () => {
    const figures = { guests: 3, items: [{ ...item('link'), guests: 2 }, item('venue')] };

    expect(tellSheetParts(figures).parts[0]).toMatchObject({ who: null, count: 2 });
    expect(tellSheetParts(figures, { kind: 'link', mixed: true, name: null }).parts[0]).toEqual({
      item: 'tellGuests.item.link',
      line: 'link',
      who: 'tellGuests.toMixed',
    });
  });
});

describe('tellSendFailed', () => {
  it('says nothing was sent only when it knows', () => {
    expect(tellSendFailed(new TypeError('fetch'))).toBe('failUnconfirmed');
    expect(tellSendFailed(refusal(502))).toBe('failUnconfirmed');
  });

  it('names each refusal', () => {
    expect(tellSendFailed(refusal(403))).toBe('failRole');
    expect(tellSendFailed(refusal(404))).toBe('failDeleted');
    expect(tellSendFailed(refusal(409, { phase: 'draft' }))).toBe('failDraft');
    expect(tellSendFailed(refusal(409, { phase: 'finished' }))).toBe('failFinished');
    expect(tellSendFailed(refusal(422))).toBe('failRefused');
  });
});
