import { describe, expect, it } from 'vitest';

import {
  NOW,
  PUBLISHED,
  answer,
  auditLine,
  checkVersion,
  inForce,
  moved,
  versionSampleFor,
} from './supportPlansVersion.ts';

describe('Change plans version’s rules (sc-147458)', () => {
  it('takes the newest version published by now as the one in force', () => {
    expect(inForce(PUBLISHED, NOW)).toBe('2026-12-08');
    expect(inForce(PUBLISHED, '2026-11-01T00:00:00Z')).toBe('2026-10-19');
    expect(inForce([], NOW)).toBeNull();
  });

  it('refuses no version, the version it is on, and a blank reason before sending', () => {
    expect(checkVersion({ to: null, reason: 'Ticket 1' }, '2026-10-19')).toEqual({
      to: 'Choose a plans version.',
    });
    expect(checkVersion({ to: '2026-10-19', reason: '  ' }, '2026-10-19')).toEqual({
      to: 'This subscription is already on 2026-10-19. Choose another version.',
      reason: 'Enter a reason.',
    });
    expect(checkVersion({ to: '2026-12-08', reason: 'Ticket 1' }, '2026-10-19')).toEqual({});
  });

  it('answers a version withdrawn meanwhile with the versions left', () => {
    const answered = answer('2026-09-01', PUBLISHED);

    expect(answered.kind).toBe('withdrawn');
    expect(answered.kind === 'withdrawn' && answered.left.map((one) => one.name)).toEqual([
      '2026-12-08',
      '2026-10-19',
    ]);
    expect(answer('2026-12-08', PUBLISHED).kind).toBe('moved');
  });

  it('moves the version and adds one catalogue_version line, nothing else', () => {
    const before = versionSampleFor('versionChange');
    const to = PUBLISHED[0];
    if (to == null) throw new Error('No version.');
    const after = moved(before, to, 'Ticket 4311', NOW);

    expect(after.plansVersion).toEqual({ name: '2026-12-08', from: '2026-12-08' });
    expect(after.history).toHaveLength(before.history.length + 1);
    expect(after.history[0]).toMatchObject({
      kind: 'catalogue_version',
      from: '2026-10-19',
      to: '2026-12-08',
      agent: { name: 'Ana Lima', reason: 'Ticket 4311' },
    });
    expect(after.plan).toBe(before.plan);
    expect(after.periodEnd).toBe(before.periodEnd);
  });

  it('names Soirely support in the Audit log, never the agent', () => {
    const line = auditLine('Ìrè Events', '2026-10-19', '2026-12-08', 'Ticket 4311');

    expect(line).toBe(
      'Moved Ìrè Events to another plans version · Soirely support · 2026-10-19 → 2026-12-08 · Reason: Ticket 4311',
    );
    expect(line).not.toContain('Ana Lima');
  });
});
