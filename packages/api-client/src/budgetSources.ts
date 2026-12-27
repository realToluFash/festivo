import { EVENT_TYPES, type EventType } from '@soirely/domain';

import { type CostBasis, asCostBasis } from './budget.ts';
import { VENDOR_CATEGORIES, type VendorCategory } from './vendors.ts';

export type BudgetSourceKind = 'event' | 'template';

/** An earlier event's budget or a saved template (sc-96); amounts are decimal strings in `currency`. */
export interface BudgetSource {
  kind: BudgetSourceKind;
  id: string;
  name: string;
  type: EventType;
  startsOn: string | null;
  city: string | null;
  costs: number;
  currency: string;
}

export type BudgetSourceGroupKind = 'same_type' | 'other_types' | 'events' | 'templates';

export interface BudgetSourceGroup {
  kind: BudgetSourceGroupKind;
  sources: BudgetSource[];
}

/** `typed` is false for an event of type Other: one list of events, then the templates. */
export interface BudgetSources {
  typed: boolean;
  groups: BudgetSourceGroup[];
}

/** A saved template on its Templates page (sc-2016): `changes` where the caller may rename or delete it. */
export interface SavedTemplate {
  id: string;
  name: string;
  costs: number;
  currency: string;
  changes: boolean;
}

/** `administers` for an Owner or Admin, who may change every template of the organisation. */
export interface SavedTemplates {
  administers: boolean;
  templates: SavedTemplate[];
}

export type SourceFallback =
  | 'not_over'
  | 'staff_time'
  | 'from_menu'
  | 'no_quote'
  | 'shared_quote'
  | 'never_priced'
  | 'nothing_paid'
  | 'no_quantity'
  | 'other_currency';

/** What a cost is charged at, worked out by the server as the Margin page works it out: `charged` is the rate marked up, or the line's own price. */
export interface SourceCharge {
  source: 'line' | 'category' | 'event' | 'price';
  markup: string | null;
  price: string | null;
  charged: string | null;
}

/** A cost as it would come across: `rate` in the new event's currency, `planned` the source's planned rate where `actual`; `charge` only for a reader who may see margin. */
export interface SourceLine {
  label: string;
  category: VendorCategory;
  basis: CostBasis;
  rate: string | null;
  planned: string | null;
  actual: boolean;
  fallback: SourceFallback | null;
  charge: SourceCharge | null;
}

/** `concluded` is null for a template, and without `vendors`, where every cost comes at its planned rate. */
export interface SourcePreview {
  source: BudgetSource;
  concluded: boolean | null;
  lines: SourceLine[];
}

/** Paid less planned, worked by the server; `percent` is null on a plan of 0. */
export interface CalibrationVariance {
  amount: string;
  percent: string | null;
}

export interface CalibrationCategory {
  category: VendorCategory;
  planned: string;
  actual: string;
  variance: CalibrationVariance;
  events: number;
}

export interface CalibrationVendor {
  id: string;
  name: string;
  paid: { amount: string; currency: string }[];
  events: number;
}

export interface CalibrationCurrency {
  currency: string;
  categories: CalibrationCategory[];
  vendors: CalibrationVendor[];
}

/** Empty with nothing to learn from yet. */
export interface Calibration {
  currencies: CalibrationCurrency[];
}

const FALLBACKS: readonly SourceFallback[] = [
  'not_over',
  'staff_time',
  'from_menu',
  'no_quote',
  'shared_quote',
  'never_priced',
  'nothing_paid',
  'no_quantity',
  'other_currency',
];

const GROUPS: readonly BudgetSourceGroupKind[] = [
  'same_type',
  'other_types',
  'events',
  'templates',
];

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value != null ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const whole = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const known = <T extends string>(values: readonly T[], value: unknown): T | null =>
  values.find((one) => one === value) ?? null;

function asSource(value: unknown): BudgetSource | null {
  const one = record(value);
  const kind = one.kind === 'event' || one.kind === 'template' ? one.kind : null;
  const type = known(EVENT_TYPES, one.type);
  if (kind == null || type == null || text(one.id) === '') return null;

  return {
    kind,
    id: text(one.id),
    name: text(one.name),
    type,
    startsOn: textOrNull(one.startsOn),
    city: textOrNull(one.city),
    costs: whole(one.costs),
    currency: text(one.currency),
  };
}

const sources = (value: unknown): BudgetSource[] =>
  list(value)
    .map(asSource)
    .filter((one): one is BudgetSource => one != null);

export function asBudgetSources(value: unknown): BudgetSources {
  const one = record(value);

  return {
    typed: one.typed !== false,
    groups: list(one.groups).flatMap((raw) => {
      const group = record(raw);
      const kind = known(GROUPS, group.kind);

      return kind == null ? [] : [{ kind, sources: sources(group.sources) }];
    }),
  };
}

function asSourceLine(value: unknown): SourceLine | null {
  const one = record(value);
  const category = known(VENDOR_CATEGORIES, one.category);
  const basis = asCostBasis(one.basis);
  if (category == null || basis == null) return null;

  return {
    label: text(one.label),
    category,
    basis,
    rate: textOrNull(one.rate),
    planned: textOrNull(one.planned),
    actual: one.actual === true,
    fallback: known(FALLBACKS, one.fallback),
    charge: asCharge(one.charge),
  };
}

const CHARGE_SOURCES: readonly SourceCharge['source'][] = ['line', 'category', 'event', 'price'];

function asCharge(value: unknown): SourceCharge | null {
  if (value == null) return null;
  const one = record(value);
  const source = known(CHARGE_SOURCES, one.source);

  return source == null
    ? null
    : {
        source,
        markup: textOrNull(one.markup),
        price: textOrNull(one.price),
        charged: textOrNull(one.charged),
      };
}

export function asSourcePreview(value: unknown): SourcePreview | null {
  const one = record(value);
  const source = asSource(one.source);
  if (source == null) return null;

  return {
    source,
    concluded: typeof one.concluded === 'boolean' ? one.concluded : null,
    lines: list(one.lines)
      .map(asSourceLine)
      .filter((line): line is SourceLine => line != null),
  };
}

export function asCalibration(value: unknown): Calibration {
  return {
    currencies: list(record(value).currencies).map((raw) => {
      const one = record(raw);

      return {
        currency: text(one.currency),
        categories: list(one.categories).flatMap((row) => {
          const category = known(VENDOR_CATEGORIES, record(row).category);
          const variance = record(record(row).variance);

          return category == null
            ? []
            : [
                {
                  category,
                  planned: text(record(row).planned) || '0',
                  actual: text(record(row).actual) || '0',
                  variance: {
                    amount: text(variance.amount) || '0',
                    percent: textOrNull(variance.percent),
                  },
                  events: whole(record(row).events),
                },
              ];
        }),
        vendors: list(one.vendors).map((row) => ({
          id: text(record(row).id),
          name: text(record(row).name),
          paid: list(record(row).paid).map((paid) => ({
            amount: text(record(paid).amount) || '0',
            currency: text(record(paid).currency),
          })),
          events: whole(record(row).events),
        })),
      };
    }),
  };
}

export function asSavedTemplates(value: unknown): SavedTemplates {
  const one = record(value);

  return {
    administers: one.administers === true,
    templates: list(one.templates).flatMap((raw) => {
      const template = record(raw);
      const id = text(template.id);

      return id === ''
        ? []
        : [
            {
              id,
              name: text(template.name),
              costs: whole(template.costs),
              currency: text(template.currency),
              changes: template.changes === true,
            },
          ];
    }),
  };
}
