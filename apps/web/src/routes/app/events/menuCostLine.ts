import type { BudgetLine, BudgetMenu, BudgetMenuCourse } from '@soirely/api-client';
import { listFormat, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { minorMoney } from './budgetArea.ts';

/** The menu, where Set its cost opens the dish it names (sc-100). */
export function menuPath(eventId: string): string {
  return `/app/events/${encodeURIComponent(eventId)}/menu`;
}

/** sc-163895: the row's first sentence, each guest with no pick to cost counted once in each part; null when there is none. */
export function averageSentence(t: TFunction, menu: BudgetMenu, locale: string): string | null {
  const { notChosen, needsHost, menuChanged, notNamed } = menu.atAverage;
  const parts = (
    [
      ['budgetMenu.partNotChosen', notChosen],
      ['budgetMenu.partNeedsHost', needsHost],
      ['budgetMenu.partMenuChanged', menuChanged],
      ['budgetMenu.partNotNamed', notNamed],
    ] as const
  )
    .filter(([, count]) => count > 0)
    .map(([key, count]) => t(key, { count }));

  return parts.length === 0
    ? null
    : t('budgetMenu.averageSentence', {
        parts: listFormat(locale, { type: 'unit' }).format(parts),
      });
}

/** The second sentence: unpriced dishes, courses with no average and companions waiting on their guest's answer, never said by colour alone. */
export function leftOutSentence(t: TFunction, menu: BudgetMenu, locale: string): string | null {
  const parts = [
    ...menu.notCounted.dishes
      .filter((one) => one.guests > 0)
      .map((one) => t('budgetMenu.leftOutDish', { count: one.guests, name: one.name })),
    ...menu.notCounted.courses
      .filter((one) => one.guests > 0)
      .map((one) => {
        const missing = menu.courses.find((course) => course.id === one.id)?.missing.length ?? 0;
        if (one.noneForEveryone)
          return t('budgetMenu.leftOutChildren', { count: one.guests, name: one.name });

        return missing > 1
          ? t('budgetMenu.leftOutCourseDishes', {
              count: one.guests,
              name: one.name,
              dishes: numberFormat(locale).format(missing),
            })
          : t('budgetMenu.leftOutCourse', { count: one.guests, name: one.name });
      }),
    ...(menu.notCounted.waiting > 0
      ? [t('budgetMenu.leftOutWaiting', { count: menu.notCounted.waiting })]
      : []),
  ];

  return parts.length === 0
    ? null
    : t('budgetMenu.leftOutSentence', {
        parts: listFormat(locale, { type: 'unit' }).format(parts),
      });
}

/** Why a course has no average, in its table's caption; null when it has one. */
export function captionWhy(t: TFunction, course: BudgetMenuCourse, locale: string): string | null {
  if (course.average != null) return null;
  if (course.noneForEveryone) return t('budgetMenu.captionChildren', { course: course.name });

  return t('budgetMenu.captionMissing', {
    count: course.missing.length,
    dishes: listFormat(locale, { type: 'conjunction' }).format(course.missing),
  });
}

/** Each course's Guests column, which adds up to the number coming. */
export function courseGuests(course: BudgetMenuCourse): number {
  return (
    course.rows.reduce((sum, row) => sum + (row.guests ?? 0), 0) +
    course.kitchen.guests +
    course.skipped +
    course.notChosen.guests +
    course.needsHost.guests +
    course.menuChanged.guests +
    course.notNamed.guests
  );
}

/** The priced Per head lines in Catering: the hint names them, and Add a cost offers the switch only when there is one (sc-164563). */
export function perHeadNamed(lines: readonly BudgetLine[]): BudgetLine[] {
  return lines.filter(
    (one) =>
      one.category === 'catering' && one.basis === 'per_head' && !one.notPriced && one.rate != null,
  );
}

/** Add a cost's hint beside the From the menu row: each Per head line in Catering with its rate, said and not refused; null with none. */
export function perHeadHint(
  t: TFunction,
  lines: readonly BudgetLine[],
  locale: string,
): string | null {
  const named = perHeadNamed(lines).map((one) =>
    t('budgetMenu.perHeadNamed', {
      name: one.label,
      rate: minorMoney(one.rate ?? '0', one.currency, locale),
    }),
  );
  if (named.length === 0) return null;
  // Each "name, rate" is set off by commas, so the list's own comma is not doubled.
  const listed = listFormat(locale, { type: 'conjunction' })
    .formatToParts(named)
    .map((one, index, all) =>
      one.type === 'element' && all[index + 1]?.value.startsWith(',') !== true
        ? `${one.value},`
        : one.value,
    )
    .join('');

  return t('budgetMenu.perHeadHint', { count: named.length, lines: listed });
}
