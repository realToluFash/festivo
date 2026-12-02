import type { PlanDifference } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { changeLines } from './planChange.ts';

const PRO = { email: 100_000, assistantDrafts: 100, storageBytes: 100_000_000_000, credits: 3000 };
const FREE = { email: 2500, assistantDrafts: 5, storageBytes: 2_000_000_000, credits: 50 };

function upgrade(monthly: PlanDifference['monthly']): PlanDifference {
  return {
    eventsOver: null,
    peopleOver: null,
    seatsOver: null,
    eventsFreed: null,
    peopleFreed: null,
    seatsFreed: null,
    monthly,
    monthlyWas: FREE,
    settingsOff: [],
    settingsBack: [],
    adds: [],
  };
}

function monthlyLine(monthly: PlanDifference['monthly'], locale: string): string {
  const lines = changeLines(upgrade(monthly), 'free', 'QA', i18next.getFixedT(locale), locale);

  return (lines[0] ?? '').replace(/\s/gu, ' ');
}

describe('Compare plans’ monthly amounts read as the demo’s (sc-3935)', () => {
  it('names each amount with its own plural, joined for the locale', () => {
    expect(monthlyLine(PRO, 'en')).toBe(
      'Each month includes 100,000 emails, 100 assistant requests, 100 GB of storage, and 3,000 credits, instead of 2,500, 5, 2 GB, and 50.',
    );
    expect(monthlyLine(PRO, 'fr')).toBe(
      'Chaque mois comprend 100 000 e-mails, 100 demandes à l’assistant, 100 Go de stockage et 3 000 crédits, au lieu de 2 500, 5, 2 Go et 50.',
    );
  });

  it('agrees with one, and words an amount with no limit', () => {
    expect(
      monthlyLine({ email: 1, assistantDrafts: null, storageBytes: null, credits: 1 }, 'en'),
    ).toBe(
      'Each month includes 1 email, unlimited assistant requests, unlimited storage, and 1 credit, instead of 2,500, 5, 2 GB, and 50.',
    );
  });
});
