import type { DishPrice, MenuDish } from '@soirely/api-client';
import { type MoneyLanguage, readAmount } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { moneyLine } from '../menu/variants.ts';

/** A dish's Cost per cover on an event's menu (sc-100): what Edit dish shows under it, when it offers the library the Cost, and what the status line says once saved. */

const samePrice = (a: DishPrice | null, b: DishPrice | null): boolean =>
  a == null || b == null
    ? a == null && b == null
    : a.currency === b.currency && Number(a.amount) === Number(b.amount);

/** The Cost as typed, in the form's currency; null when blank or not a number. */
export function typedCost(
  form: { amount: string; currency: string },
  language: MoneyLanguage,
): DishPrice | null {
  if (form.amount.trim() === '') return null;
  const amount = readAmount(form.amount, language, form.currency);

  return amount == null ? null : { amount, currency: form.currency };
}

/** Also make this the library’s last price shows only while ticking it would change the library's Last price. */
export function offersLibrary(cost: DishPrice | null, dish: MenuDish): boolean {
  if (cost == null || dish.library == null) return false;

  return !samePrice(cost, dish.library.lastPrice);
}

export interface CostLine {
  key: string;
  words: string;
  warn: boolean;
}

/** The line under Cost per cover: the library's other currency, the library's price it was filled from, or what blank means. */
export function costNotes(
  t: TFunction,
  dish: MenuDish,
  form: { amount: string; currency: string },
  language: MoneyLanguage,
): CostLine[] {
  const typed = form.amount.trim();
  if (dish.pricedIn != null)
    return [
      typed === ''
        ? {
            key: 'priced-in',
            words: t('dishVariants.pricedIn', { code: dish.pricedIn }),
            warn: true,
          }
        : {
            key: 'priced-in',
            words: t('dishCost.pricedInTyped', { code: dish.pricedIn }),
            warn: false,
          },
    ];
  const cost = dish.cost ?? null;
  if (dish.costFilled === true && cost != null && samePrice(typedCost(form, language), cost))
    return [{ key: 'filled', words: t('dishCost.filled'), warn: false }];

  return typed === '' ? [{ key: 'blank', words: t('dishCost.blank'), warn: false }] : [];
}

/** What Save changes says about the Cost, or null when neither it nor the library changed. */
export function costSavedWords(
  t: TFunction,
  dish: string,
  was: DishPrice | null,
  cost: DishPrice | null,
  { toLibrary, library }: { toLibrary: boolean; library: MenuDish['library'] },
  language: MoneyLanguage,
): string | null {
  if (toLibrary && cost != null)
    return t('dishCost.savedToLibrary', { dish, money: moneyLine(cost, language) });
  if (samePrice(was, cost)) return null;
  if (cost == null) return t('dishCost.cleared', { dish });
  const money = moneyLine(cost, language);
  const kept = library?.lastPrice ?? null;

  return kept != null && !samePrice(kept, cost)
    ? t('dishCost.savedLibraryStays', { dish, money, was: moneyLine(kept, language) })
    : t('dishCost.saved', { dish, money });
}
