import { describe, expect, it } from 'vitest';

import {
  composerScrolls,
  conversationHref,
  UNMATCHED_SENDER,
  countsOf,
  listCounts,
  listArrangementOf,
  listCountOf,
  listLanguageOf,
  listSenderOf,
  listSizeOf,
  listedGuests,
  senderPlace,
} from './messagesTextSizeRules.ts';

describe('composerScrolls', () => {
  it('keeps the composer pinned on a phone at the default size', () => {
    expect(composerScrolls('auto', 1, 'phone')).toBe(false);
  });

  it('puts the composer in the scroll on a phone at iOS accessibility XXXL', () => {
    expect(composerScrolls('auto', 3.571, 'phone')).toBe(true);
  });

  it('keeps a tablet pinned at every size', () => {
    expect(composerScrolls('auto', 3.571, 'tabletPortrait')).toBe(false);
    expect(composerScrolls('auto', 3.571, 'tabletLandscape')).toBe(false);
  });
});

describe('listedGuests', () => {
  it('lists sc-191235’s guest alone, with their last question', () => {
    expect(listedGuests('fr', 'one')).toEqual([
      {
        guest: 0,
        name: 'Chiamaka Obi',
        line: 'Merci. Le nouvel horaire change-t-il l’ouverture des portes ?',
        at: '18:12',
      },
    ]);
  });

  it('lists twelve guests newest first', () => {
    const guests = listedGuests('en', 'many');

    expect(guests).toHaveLength(12);
    expect(guests.at(-1)).toMatchObject({ name: 'Élodie Martin', at: '16:55' });
  });

  it('opens each row’s own guest in the list’s language', () => {
    expect(conversationHref('fr', 11)).toBe('/demo/conversation-text-size?lang=fr&guest=11');
  });
});

describe('senderPlace', () => {
  it('puts the unmatched sender second, after the guest who wrote at 18:12', () => {
    expect(UNMATCHED_SENDER.at).toBe('18:09');
    expect(senderPlace(listedGuests('en', 'one'), UNMATCHED_SENDER)).toBe(1);
    expect(senderPlace(listedGuests('en', 'many'), UNMATCHED_SENDER)).toBe(1);
  });
});

describe('route values', () => {
  it('falls back to English, one guest and the phone’s own size', () => {
    expect(listLanguageOf('de')).toBe('en');
    expect(listSizeOf(undefined)).toBe('one');
    expect(listArrangementOf('sideways')).toBe('auto');
    expect(listSenderOf(undefined)).toBe('none');
    expect(listSenderOf('shown')).toBe('shown');
  });
});

describe('listCounts', () => {
  it('counts each listed guest as waiting, as the tab badge does', () => {
    expect(listCounts(listedGuests('en', 'many'), 'none')).toEqual({
      waiting: listedGuests('en', 'many').length,
      notMatched: 0,
    });
  });

  it('counts the unmatched sender apart when shown', () => {
    expect(listCounts(listedGuests('en', 'one'), 'shown')).toEqual({ waiting: 1, notMatched: 1 });
  });
});

describe('countsOf', () => {
  const guests = listedGuests('en', 'many');

  it('counts the rows unless a case is chosen', () => {
    expect(countsOf(listCountOf(undefined), guests, 'shown')).toEqual(listCounts(guests, 'shown'));
  });

  it('draws the badge’s cases from the AC: 12 as 10 waiting and 2 not matched, 10, 1 and none', () => {
    expect(countsOf(listCountOf('mixed'), guests, 'none')).toEqual({ waiting: 10, notMatched: 2 });
    expect(countsOf(listCountOf('ten'), guests, 'none')).toEqual({ waiting: 10, notMatched: 0 });
    expect(countsOf(listCountOf('one'), guests, 'none')).toEqual({ waiting: 1, notMatched: 0 });
    expect(countsOf(listCountOf('none'), guests, 'none')).toEqual({ waiting: 0, notMatched: 0 });
  });
});
