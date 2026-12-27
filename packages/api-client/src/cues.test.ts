import { describe, expect, it } from 'vitest';

import { asCueLinks, asCuePage, asCueTexts } from './cues.ts';

describe('cue links (sc-3896)', () => {
  const named = { eventId: 'e1', name: 'Tunde', locale: 'en', at: '2027-03-06T14:00:00+01:00' };
  const cue = { id: 'i1', title: 'Welcome', place: 'Garden', note: null, startsAt: named.at };

  it('reads each kind of page with only what it shows', () => {
    expect(asCuePage({ kind: 'gone', at: named.at })).toEqual({ kind: 'gone', at: named.at });
    expect(asCuePage({ kind: 'ended', ...named })).toEqual({
      kind: 'ended',
      name: 'Tunde',
      locale: 'en',
      at: named.at,
    });
    expect(asCuePage({ kind: 'allDone', ...named, organisation: 'Ire Events' })).toEqual({
      kind: 'allDone',
      ...named,
      organisation: 'Ire Events',
    });
    expect(
      asCuePage({
        kind: 'cues',
        ...named,
        role: 'MC',
        place: null,
        left: 2,
        on: cue,
        later: [cue],
      }),
    ).toEqual({
      kind: 'cues',
      ...named,
      role: 'MC',
      place: null,
      left: 2,
      on: cue,
      later: [cue],
      texts: null,
    });
  });

  it('reads Text me (sc-14611), dropping a code it cannot read', () => {
    const texts = {
      cues: [{ id: 'i1', title: 'Welcome', startsAt: named.at, text: 'held' }],
      running: false,
      country: 'NG',
      host: 'Ire Events',
      on: { number: '+234 •••• 4567', channel: 'whatsapp' },
      code: { number: '+234 •••• 0677', channel: 'sms', codeState: 'gone' },
      refused: null,
    };

    expect(asCueTexts(texts)).toEqual({ ...texts, code: null, preview: false });
    const waiting = [{ ...texts.cues[0], text: 'waiting' }];
    expect(asCueTexts({ ...texts, cues: waiting })?.cues).toEqual(waiting);
    expect(asCueTexts({ ...texts, cues: [{ id: 'i1' }] })).toBeNull();
  });

  it('refuses a shape it does not know', () => {
    expect(asCuePage({ kind: 'cues', ...named, left: 1, on: { id: 'i1' }, later: [] })).toBeNull();
    expect(asCuePage({ kind: 'later', ...named })).toBeNull();
    expect(asCueLinks({ links: [{ owner: 'Tunde' }] })).toBeNull();
    expect(asCueLinks({ links: [{ owner: 'Tunde', token: 't', replacedAt: null }] })).toEqual([
      { owner: 'Tunde', token: 't', replacedAt: null },
    ]);
  });
});
