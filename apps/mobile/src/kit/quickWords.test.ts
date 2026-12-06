import { ApiError } from '@soirely/api-client';
import {
  EMPTY_REQUEST_FORM,
  type Freshness,
  REQUEST_KINDS,
  type RequestForm,
  missingRequestFields,
} from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { quickWordChosen, quickWordsShown, readQuickWords, takeQuickWord } from './quickWords.ts';

const quick = ['High chair', 'Tap water'];

describe('quickWordsShown', () => {
  it('shows the row while no kind or Something for the table is chosen', () => {
    expect(quickWordsShown(null, quick)).toBe(quick);
    expect(quickWordsShown('table', quick)).toBe(quick);
  });

  it.each(REQUEST_KINDS.filter((kind) => kind !== 'table'))(
    'folds the row away for %s, and brings the same words back for Something for the table',
    (kind) => {
      expect(quickWordsShown(kind, quick)).toEqual([]);
      expect(quickWordsShown('table', quick)).toBe(quick);
    },
  );

  it('shows no row when the quick words were not read', () => {
    expect(quickWordsShown(null, null)).toEqual([]);
  });
});

describe('takeQuickWord', () => {
  const asked: RequestForm = { ...EMPTY_REQUEST_FORM, seat: '3', words: 'Half typed' };

  it('sets the kind and replaces the words, keeping who asked', () => {
    expect(takeQuickWord(asked, 'High chair')).toEqual({
      kind: 'table',
      seat: '3',
      dish: null,
      words: 'High chair',
    });
  });

  it('leaves a form that sends under the usual rules once its words are edited', () => {
    const tapped = takeQuickWord(EMPTY_REQUEST_FORM, 'High chair');
    const edited = { ...tapped, words: 'High chair and a bib' };
    expect(missingRequestFields(edited, { unread: false, seatRuledOut: false })).toEqual([]);
  });

  it('marks the word only while the field holds exactly it', () => {
    const tapped = takeQuickWord(EMPTY_REQUEST_FORM, 'High chair');
    expect(quickWordChosen(tapped, 'High chair')).toBe(true);
    expect(quickWordChosen(tapped, 'Tap water')).toBe(false);
    expect(quickWordChosen({ ...tapped, words: 'High chair and a bib' }, 'High chair')).toBe(false);
  });
});

describe('readQuickWords', () => {
  const live: Freshness = { state: 'connected', asOf: new Date(0) };
  const noConnection: Freshness = { state: 'noConnection', asOf: null, waiting: 0 };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the words read', async () => {
    expect(
      await readQuickWords(
        () => Promise.resolve(quick),
        () => live,
      ),
    ).toEqual(quick);
  });

  it('reads nothing with No connection', async () => {
    const load = vi.fn(() => Promise.resolve(quick));
    expect(await readQuickWords(load, () => noConnection)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('gives none when the read fails, logging its status and none of the words', async () => {
    const log = vi.fn();
    const problem = {
      type: 'https://soirely.com/errors/forbidden',
      title: 'Forbidden',
      status: 403,
    };
    expect(
      await readQuickWords(
        () => Promise.reject(new ApiError(problem)),
        () => live,
        log,
      ),
    ).toBeNull();
    expect(log).toHaveBeenCalledWith(
      "Add request's quick words read failed: status 403; Floor connected",
    );
  });

  it('gives none when nothing comes back in time', async () => {
    vi.useFakeTimers();
    const read = readQuickWords(
      () => new Promise(() => undefined),
      () => live,
      () => undefined,
    );
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await read).toBeNull();
  });
});
