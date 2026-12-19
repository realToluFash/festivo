import { describe, expect, it } from 'vitest';

import { latestOf, openingOf, recoverDraft, theirsFor } from './erasedRecovery.ts';
import {
  type Guest,
  type Values,
  erasedMidEdit,
  erasurePendingHousehold,
  guestsStart,
  valuesOf,
} from './guests.ts';
import { NO_NEEDS } from './guestNeeds.ts';

function tariq(): Guest {
  const list = erasurePendingHousehold(guestsStart(null, new URLSearchParams()).list);
  const found = list.find((one) => one.id === 'tariq-hassan');

  if (found == null) throw new Error('no Tariq Hassan in the sample');
  return found;
}

const place = (id: string | null, name: string) => ({ id, name, needs: NO_NEEDS });

describe('recoverDraft (sc-188765)', () => {
  const guest = tariq();
  const opened = valuesOf(guest);
  const latest = valuesOf(latestOf(guest, { erase: ['tariq-hassan-c3'], greetAs: 'The Hassans' }));

  it('keeps the host’s edits, drops the erased place’s rename and takes untouched fields from the latest', () => {
    const draft: Values = {
      ...opened,
      name: 'Tariq A. Hassan',
      companions: [
        place('tariq-hassan-c1', 'Amira N. Hassan'),
        place('tariq-hassan-c2', ''),
        place('tariq-hassan-c3', 'Bilal O. Hassan'),
      ],
    };
    const got = recoverDraft(draft, opened, latest);

    expect(got.values.name).toBe('Tariq A. Hassan');
    expect(got.values.greetAs).toBe('The Hassans');
    expect(got.values.companions.map((one) => [one.name, one.erased === true])).toEqual([
      ['Amira N. Hassan', false],
      ['', false],
      ['', true],
    ]);
    expect(got.differs).toEqual([]);
    expect(got.dropped).toBe(true);
  });

  it('never removes the erased place, even when the draft removed it', () => {
    const draft: Values = { ...opened, companions: opened.companions.slice(0, 2) };
    const got = recoverDraft(draft, opened, latest);

    expect(got.values.companions).toHaveLength(3);
    expect(got.values.companions[2]?.erased).toBe(true);
    expect(got.dropped).toBe(true);
  });

  it('carries a permitted removal and an added place', () => {
    const draft: Values = {
      ...opened,
      companions: [opened.companions[0]!, opened.companions[2]!, place(null, 'Yusuf Hassan')],
    };
    const got = recoverDraft(draft, opened, latest);

    expect(got.values.companions.map((one) => one.id)).toEqual([
      'tariq-hassan-c1',
      'tariq-hassan-c3',
      null,
    ]);
    expect(got.values.companions[2]?.name).toBe('Yusuf Hassan');
  });

  it('asks about a field both sessions changed to different values, and Use theirs takes the latest', () => {
    const both = valuesOf(latestOf(guest, { erase: ['tariq-hassan-c3'], name: 'Tariq Al-Hassan' }));
    const got = recoverDraft({ ...opened, name: 'Tariq A. Hassan' }, opened, both);

    expect(got.differs).toEqual(['name']);
    expect(got.values.name).toBe('Tariq A. Hassan');
    expect(theirsFor(got.values, both, got.differs).name).toBe('Tariq Al-Hassan');
  });

  it('asks about a surviving companion both sessions renamed differently, and keeps the rest either way', () => {
    const both = valuesOf(
      latestOf(guest, {
        erase: ['tariq-hassan-c3'],
        greetAs: 'The Hassans',
        renames: { 'tariq-hassan-c1': 'Amira Hassan-Ali' },
      }),
    );
    const draft: Values = {
      ...opened,
      name: 'Tariq A. Hassan',
      companions: [
        place('tariq-hassan-c1', 'Amira N. Hassan'),
        place('tariq-hassan-c2', ''),
        place('tariq-hassan-c3', 'Bilal O. Hassan'),
      ],
    };
    const got = recoverDraft(draft, opened, both);

    expect(got.differs).toEqual([]);
    expect(got.renamed).toEqual(['tariq-hassan-c1']);
    expect(got.values.companions[0]?.name).toBe('Amira N. Hassan');

    const theirs = theirsFor(got.values, both, got.differs, got.renamed);

    expect(theirs.companions[0]?.name).toBe('Amira Hassan-Ali');
    expect(theirs.name).toBe('Tariq A. Hassan');
    expect(theirs.greetAs).toBe('The Hassans');
    expect(theirs.companions[2]?.erased).toBe(true);
  });

  it('does not ask when both sessions gave the companion the same name', () => {
    const same = valuesOf(
      latestOf(guest, {
        erase: ['tariq-hassan-c3'],
        renames: { 'tariq-hassan-c1': 'Amira N. Hassan' },
      }),
    );
    const got = recoverDraft(
      {
        ...opened,
        companions: [place('tariq-hassan-c1', 'Amira N. Hassan'), ...opened.companions.slice(1)],
      },
      opened,
      same,
    );

    expect(got.renamed).toEqual([]);
    expect(got.values.companions[0]?.name).toBe('Amira N. Hassan');
  });

  it('takes the other session’s rename of a companion the host left alone', () => {
    const theirs = valuesOf(
      latestOf(guest, {
        erase: ['tariq-hassan-c3'],
        renames: { 'tariq-hassan-c1': 'Amira Hassan-Ali' },
      }),
    );
    const got = recoverDraft({ ...opened, name: 'Tariq A. Hassan' }, opened, theirs);

    expect(got.renamed).toEqual([]);
    expect(got.values.companions[0]?.name).toBe('Amira Hassan-Ali');
  });

  it('keeps the other session’s rename when the host changed only that companion’s needs', () => {
    const theirs = valuesOf(
      latestOf(guest, {
        erase: ['tariq-hassan-c3'],
        renames: { 'tariq-hassan-c1': 'Amira Hassan-Ali' },
      }),
    );
    const vegan = { ...NO_NEEDS, diet: ['vegan' as const] };
    const draft: Values = {
      ...opened,
      companions: opened.companions.map((one) =>
        one.id === 'tariq-hassan-c1' ? { ...one, needs: vegan } : one,
      ),
    };
    const got = recoverDraft(draft, opened, theirs);

    expect(got.renamed).toEqual([]);
    expect(got.values.companions[0]?.name).toBe('Amira Hassan-Ali');
    expect(got.values.companions[0]?.needs).toEqual(vegan);
  });

  it('keeps the other session’s needs when the host changed only that companion’s name', () => {
    const halal = { ...NO_NEEDS, diet: ['halal' as const] };
    const theirs: Values = {
      ...latest,
      companions: latest.companions.map((one) =>
        one.id === 'tariq-hassan-c1' ? { ...one, needs: halal } : one,
      ),
    };
    const draft: Values = {
      ...opened,
      companions: opened.companions.map((one) =>
        one.id === 'tariq-hassan-c1' ? { ...one, name: 'Amira N. Hassan' } : one,
      ),
    };
    const got = recoverDraft(draft, opened, theirs);

    expect(got.values.companions[0]?.name).toBe('Amira N. Hassan');
    expect(got.values.companions[0]?.needs).toEqual(halal);
  });

  it('leaves nothing to save when the only change was to the erased place', () => {
    const draft: Values = {
      ...opened,
      companions: opened.companions.map((one) =>
        one.id === 'tariq-hassan-c3' ? { ...one, name: 'Bilal O. Hassan' } : one,
      ),
    };
    const got = recoverDraft(draft, opened, latest);

    expect(JSON.stringify(got.values)).toBe(JSON.stringify(latest));
  });
});

describe('openingOf (sc-188765)', () => {
  it('opens recovered with the next erasure still to come', () => {
    const got = openingOf(tariq(), erasedMidEdit('erasedAgain'));

    expect(got.refusal).toEqual({ at: 'recovered', dropped: true });
    expect(got.elsewhere).toEqual({ erase: ['tariq-hassan-c1'] });
    expect(got.latestGuest?.companions[2]?.erased).toBe(true);
  });

  it('opens with the load failed on the draft as typed, nothing recovered yet', () => {
    const got = openingOf(tariq(), erasedMidEdit('erasedLoadFailed'));

    expect(got.refusal).toEqual({ at: 'failed' });
    expect(got.values.name).toBe('Tariq A. Hassan');
    expect(got.latestGuest).toBeNull();
  });
});
