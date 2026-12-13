import {
  type BudgetLine,
  type CostCard,
  askedAsWords,
  costCardOf,
  costRefusalWords,
  headlineWords,
  stillWords,
} from '@soirely/api-client';
import type { Translate } from '@soirely/domain';

export const BUDGET_CONTEXT = 'budget';

export const COST_CHIPS = ['guests', 'day'] as const;

/** The budget and nothing else: the app drafts no budget (sc-93), so it never asks for past rates, which only a draft reads (sc-108). */
export function budgetResources(eventId: string): string[] {
  return [`soirely://events/${eventId}`, `soirely://events/${eventId}/budget`];
}

export type Rate = Pick<BudgetLine, 'rate' | 'amount'>;

/** sc-86's answer as it came back, and the rate of each line it moved, read from the budget at the same time. */
export interface CostTurn {
  card: CostCard;
  rates: Readonly<Record<string, Rate>>;
}

export function costTurnOf(result: unknown, lines: readonly BudgetLine[]): CostTurn {
  const card = costCardOf(result);
  const moved = card.kind === 'costed' ? card.whatIf.lines.map((one) => one.id) : [];

  return {
    card,
    rates: Object.fromEntries(
      lines
        .filter((line) => moved.includes(line.id))
        .map((line) => [line.id, { rate: line.rate, amount: line.amount }]),
    ),
  };
}

/** What the screen reader says once the answer lands: the refusal, or the sentence and the headline with the figure it lands on. */
export function costTurnWords(t: Translate, cost: CostTurn, locale: string): string {
  const refused = costRefusalWords(t, cost.card);
  if (refused != null || cost.card.kind !== 'costed') return refused ?? '';
  const head = headlineWords(t, cost.card.whatIf, locale);
  const still = head.up == null ? stillWords(t, cost.card) : null;

  return [
    t('budgetAssist.figuresOurs'),
    head.lands == null ? `${head.figure}.` : `${head.figure}, ${head.lands}.`,
    `${t('budgetAssist.askedAs')} ${askedAsWords(t, cost.card)}`,
    ...(still == null ? [] : [still]),
  ].join(' ');
}
