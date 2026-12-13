import {
  type DishAllergen,
  type DishDiet,
  type DishPrice,
  VARIANT_NAME_MAXIMUM,
} from '@soirely/api-client';
import {
  type MoneyLanguage,
  type VariantForm,
  type VariantLike,
  type VariantMode,
  type VariantProblems,
  type VariantRefusal,
  type VariantWhere,
  amountExample,
  variantPrefix,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { HintButton } from '../../../components/HintButton.tsx';
import { describedBy } from '../events/eventFieldOrder.ts';
import { ActionGlyph, ContainsMark } from './DishParts.tsx';
import {
  ContainsField,
  DescriptionField,
  DietsField,
  DishNameField,
  LastPriceField,
  NameField,
  Wrong,
} from './MenuFields.tsx';
import { moneyLine, refusalWords } from './variants.ts';
import './variants.css';
import { VariantPicks } from '../events/menuPicks.tsx';

/** sc-3903's variants of a dish, on the event's Menu and in the Menu library, as the demo's DishVariants draws them. */

export interface ShownVariant extends VariantLike {
  picked?: boolean;
  price: DishPrice | null;
}

export type VariantAsk =
  | { variantId: string; kind: 'ask' | 'fold' }
  | { variantId: string; kind: 'refused'; lines: readonly VariantRefusal[]; said?: string };

/** Variants have no glyph in the web’s set: stacked layers, in its 24 px stroke. */
export function LayersGlyph() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3 21 8 12 13 3 8z" />
      <path d="m3 12.5 9 5 9-5" />
      <path d="m3 16.5 9 5 9-5" />
    </svg>
  );
}

export function AddVariantButton({
  id,
  dish,
  onClick,
}: {
  id: string;
  dish: string;
  onClick: () => void;
}) {
  const { t } = useTranslation();

  return (
    <HintButton
      id={id}
      label={t('dishVariants.addVariantAria', { dish })}
      hint={t('dishVariants.addVariant')}
      className="lib-act"
      onClick={onClick}
    >
      <LayersGlyph />
    </HintButton>
  );
}

/** A refusal under a row or an inset, in a polite status region: the amber ring and ink words. */
export function RowLine({ id, words }: { id: string; words: readonly string[] }) {
  return (
    <div id={id} className="vr-lines" role="status" tabIndex={-1}>
      {words.map((one) => (
        <p key={one} className="mc-refused vr-line">
          <span className="mc-ring is-warn" aria-hidden="true">
            !
          </span>
          {one}
        </p>
      ))}
    </div>
  );
}

function Tags({ diets, name }: { diets: readonly DishDiet[]; name: string }) {
  const { t } = useTranslation();
  if (diets.length === 0) return null;

  return (
    <ul className="lib-tags" aria-label={t('menuLibrary.tagsFor', { name })}>
      {diets.map((diet) => (
        <li key={diet} className="lib-tag">
          {t(`guestNeeds.dietName.${diet}`)}
        </li>
      ))}
    </ul>
  );
}

export function ChildrenTag() {
  const { t } = useTranslation();

  return (
    <span className="vr-children">
      <Glyph name="user" size={14} weight={2.4} />
      {t('dishVariants.childrenOnly')}
    </span>
  );
}

/** A dish with variants: one inset per variant with its own Contains and Suitable for, its Edit and Remove…, and the question Remove… asks under it. */
export function VariantInsets({
  dish,
  variants,
  where,
  ids,
  manage,
  prices,
  language,
  asking,
  lit,
  onEdit,
  onRemove,
  onKeep,
  onConfirm,
  foldItem = null,
  removable = true,
}: {
  dish: string;
  variants: readonly ShownVariant[];
  where: VariantWhere;
  ids: string;
  manage: boolean;
  prices: boolean;
  language: MoneyLanguage;
  asking: VariantAsk | null;
  lit: string | null;
  onEdit: (variant: ShownVariant) => void;
  onRemove: (variant: ShownVariant) => void;
  onKeep: (variant: ShownVariant) => void;
  onConfirm: (variant: ShownVariant) => void;
  /** sc-34230: the fold question's line when the variants are one of the dish's items. */
  foldItem?: string | null;
  /** sc-4009: false on a fired course whose variants are one of the dish's items. */
  removable?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="vr-box">
      {where === 'event' && <p className="mn-quiet vr-each">{t('dishVariants.eachOwn')}</p>}
      <ul
        className="vr-insets"
        aria-label={t('dishVariants.ways', { dish, count: variants.length })}
      >
        {variants.map((variant) => {
          const here = asking?.variantId === variant.id ? asking : null;
          const staying = variants.find((one) => one.id !== variant.id) ?? null;

          return (
            <li key={variant.id} className="vr-item">
              <div
                className={[
                  'vr-inset',
                  where === 'library' ? 'is-library' : 'is-event',
                  lit === variant.id && 'is-lit',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="vr-words">
                  <h4 className="vr-name">
                    {variant.name}
                    {variant.for === 'children' && <ChildrenTag />}
                  </h4>
                  <ContainsMark dish={{ allergens: [...variant.allergens] }} />
                  <Tags diets={variant.diets} name={variant.name} />
                  {where === 'event' && <VariantPicks id={variant.id} />}
                </div>
                {manage && (
                  <div
                    className="lib-acts vr-acts"
                    role="group"
                    aria-label={t('dishVariants.actionsFor', { variant: variant.name })}
                  >
                    <HintButton
                      id={`${ids}-vedit-${variant.id}`}
                      label={t('dishVariants.editAria', { variant: variant.name })}
                      hint={t('dishVariants.editHint')}
                      className="lib-act"
                      onClick={() => onEdit(variant)}
                    >
                      <ActionGlyph icon="edit" />
                    </HintButton>
                    {removable && (
                      <HintButton
                        id={`${ids}-vremove-${variant.id}`}
                        label={t('dishVariants.removeAria', { variant: variant.name })}
                        hint={t('dishVariants.removeHint')}
                        className="lib-act"
                        onClick={() => onRemove(variant)}
                      >
                        <ActionGlyph icon="remove" />
                      </HintButton>
                    )}
                  </div>
                )}
              </div>
              {here?.kind === 'refused' && (
                <RowLine
                  id={`${ids}-vline-${variant.id}`}
                  words={
                    here.said == null
                      ? here.lines.map((one) => refusalWords(t, one, variant.name))
                      : [here.said]
                  }
                />
              )}
              {here?.kind === 'ask' && (
                <div className="mn-ask">
                  <p id={`${ids}-vask-${variant.id}`} tabIndex={-1}>
                    {t('dishVariants.removeAsk', { variant: variant.name, dish })}
                  </p>
                  <div className="mn-ask-acts">
                    <button type="button" className="desk-text" onClick={() => onKeep(variant)}>
                      {t('dishVariants.keepIt')}
                    </button>
                    <button
                      type="button"
                      className="gs-pill is-secondary"
                      onClick={() => onConfirm(variant)}
                    >
                      {t('dishVariants.removeVariant')}
                    </button>
                  </div>
                </div>
              )}
              {here?.kind === 'fold' && staying != null && (
                <FoldAsk
                  foldItem={foldItem}
                  id={`${ids}-vask-${variant.id}`}
                  dish={dish}
                  staying={staying}
                  where={where}
                  prices={prices}
                  language={language}
                  onKeep={() => onKeep(variant)}
                  onFold={() => onConfirm(variant)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FoldAsk({
  foldItem,
  id,
  dish,
  staying,
  where,
  prices,
  language,
  onKeep,
  onFold,
}: {
  foldItem: string | null;
  id: string;
  dish: string;
  staying: ShownVariant;
  where: VariantWhere;
  prices: boolean;
  language: MoneyLanguage;
  onKeep: () => void;
  onFold: () => void;
}) {
  const { t } = useTranslation();
  const named = { dish, variant: staying.name };
  const body = !prices
    ? t('dishVariants.foldBody', named)
    : t(where === 'event' ? 'dishVariants.foldBodyCost' : 'dishVariants.foldBodyPrice', named);
  const money = !prices
    ? null
    : staying.price != null
      ? t('dishVariants.foldMoney', {
          money: moneyLine(staying.price, language),
          variant: staying.name,
        })
      : t(where === 'event' ? 'dishVariants.foldNoCost' : 'dishVariants.foldNoPrice', {
          variant: staying.name,
        });

  return (
    <div className="mn-ask vr-fold" role="group" aria-labelledby={id}>
      <div className="vr-fold-words">
        <p id={id} className="vr-fold-title" tabIndex={-1}>
          {t('dishVariants.foldTitle')}
        </p>
        <p>{body}</p>
        <div className="vr-fold-inset">
          <ContainsMark dish={{ allergens: [...staying.allergens] }} />
          <Tags diets={staying.diets} name={staying.name} />
          {money != null && (
            <p className="vr-fold-money">
              <span className="vr-fold-label">
                {where === 'event' ? t('dishVariants.cost') : t('menuLibrary.price')}
              </span>
              {money}
            </p>
          )}
        </div>
        {staying.for === 'children' && <p>{t('dishVariants.foldChildren')}</p>}
        {foldItem != null && <p>{foldItem}</p>}
      </div>
      <div className="mn-ask-acts">
        <button type="button" className="desk-text" onClick={onKeep}>
          {t('dishVariants.keepBoth')}
        </button>
        <button type="button" className="gs-pill is-primary" onClick={onFold}>
          {t('dishVariants.makeSingle')}
        </button>
      </div>
    </div>
  );
}

function nameProblem(t: TFunction, problem: VariantProblems['name']): string | null {
  if (problem === 'blank') return t('dishVariants.nameBlank');
  if (problem === 'long') return t('dishVariants.nameLong', { most: VARIANT_NAME_MAXIMUM });
  if (problem === 'taken') return t('dishVariants.nameTaken');

  return null;
}

/** One variant's fields: Name, For, Contains, Suitable for, and the money field only with budget.read. */
function VariantBlock({
  at,
  title,
  form,
  problems,
  where,
  prices,
  language,
  eventCurrency,
  heldCurrency,
  pricedIn,
  stale,
  forRefused,
  nameLock,
  onPatch,
}: {
  at: number;
  title: string | null;
  form: VariantForm;
  problems: VariantProblems | null;
  where: VariantWhere;
  prices: boolean;
  language: MoneyLanguage;
  eventCurrency: string;
  heldCurrency: string;
  pricedIn: string | null;
  /** sc-100: the event's currency now, once a Cost was refused for the one the form was opened in. */
  stale: string | null;
  forRefused: string | null;
  nameLock: string | null;
  onPatch: (next: Partial<VariantForm>) => void;
}) {
  const { t } = useTranslation();
  const p = variantPrefix(at);
  const forWrong = problems?.for != null || forRefused != null;
  const example = amountExample(language, eventCurrency);
  const showPricedIn = pricedIn != null && form.amount.trim() === '';

  const fields = (
    <>
      <NameField
        prefix={p}
        label={t('dishVariants.name')}
        value={form.name}
        most={VARIANT_NAME_MAXIMUM}
        wrong={nameProblem(t, problems?.name ?? null)}
        lock={nameLock}
        onChange={(name) => onPatch({ name })}
      />
      <fieldset
        className="lib-set vr-for"
        aria-invalid={forWrong || undefined}
        aria-describedby={describedBy(forWrong ? `${p}for-error` : null, `${p}for-help`)}
      >
        <legend className="desk-label gs-label">{t('dishVariants.forLegend')}</legend>
        <div className="vr-radios">
          {(['everyone', 'children'] as const).map((one) => (
            <label key={one} className="mc-radio">
              <input
                id={`${p}for-${one}`}
                type="radio"
                className={forWrong ? 'desk-radio vr-radio is-wrong' : 'desk-radio vr-radio'}
                name={`${p}for`}
                checked={form.for === one}
                aria-describedby={forWrong ? `${p}for-error` : undefined}
                onChange={() => onPatch({ for: one })}
              />
              {one === 'everyone' ? t('dishVariants.everyone') : t('dishVariants.childrenOnly')}
            </label>
          ))}
        </div>
        {forWrong && (
          <Wrong id={`${p}for-error`}>
            {problems?.for != null ? t('dishVariants.needsEveryone') : forRefused}
          </Wrong>
        )}
        <p id={`${p}for-help`} className="desk-help">
          {t('dishVariants.childrenHelp')}
        </p>
      </fieldset>
      <ContainsField
        prefix={p}
        help={t('dishVariants.containsHelp')}
        allergens={form.allergens}
        none={form.none}
        notStated={false}
        wrong={problems?.contains != null}
        onChange={onPatch}
      />
      <DietsField
        prefix={p}
        diets={form.diets}
        clashes={problems?.clashes ?? []}
        onChange={(diets) => onPatch({ diets })}
      />
      {prices &&
        (where === 'event' ? (
          <CostField
            id={`${p}amount`}
            label={t('dishVariants.cost')}
            currency={form.currency === '' ? eventCurrency : form.currency}
            amount={form.amount}
            language={language}
            error={
              problems?.amount != null
                ? t('dishVariants.costWrong', { example })
                : stale != null && form.amount.trim() !== ''
                  ? t('dishVariants.staleCurrency', { code: stale })
                  : null
            }
            notes={
              showPricedIn
                ? [
                    {
                      key: 'priced-in',
                      words: t('dishVariants.pricedIn', { code: pricedIn }),
                      warn: true,
                    },
                  ]
                : []
            }
            help={t('dishVariants.costHelp')}
            onChange={(amount) => onPatch({ amount })}
          />
        ) : (
          <LastPriceField
            prefix={p}
            currency={form.currency}
            amount={form.amount}
            held={heldCurrency}
            problems={problems}
            language={language}
            onChange={onPatch}
          />
        ))}
    </>
  );

  if (title == null) return fields;

  return (
    <section className="vr-block" aria-labelledby={`${p}title`}>
      <h3 id={`${p}title`} className="vr-block-title">
        {title}
      </h3>
      {fields}
    </section>
  );
}

/** The variant form's body: for the first two, the grey box of what the dish said until now; then one block, or two. */
export function VariantFields({
  mode,
  dish,
  forms,
  problems,
  where,
  prices,
  language,
  eventCurrency = '',
  heldCurrency = '',
  pricedIn = null,
  stale = null,
  after = null,
  forRefused = null,
  nameLock = null,
  onPatch,
}: {
  mode: VariantMode;
  dish: { name: string; allergens: DishAllergen[] | null; diets: readonly DishDiet[] };
  forms: readonly VariantForm[];
  problems: readonly VariantProblems[] | null;
  where: VariantWhere;
  prices: boolean;
  language: MoneyLanguage;
  eventCurrency?: string;
  heldCurrency?: string;
  pricedIn?: string | null;
  /** sc-100: the event's currency now, once the blocks' Costs were refused for the old one. */
  stale?: string | null;
  after?: ReactNode;
  /** The first block's For refused for another reason than Everyone, in these words (sc-1362). */
  forRefused?: string | null;
  /** sc-4009: the fired line, when the variants are one of a fired course's items. */
  nameLock?: string | null;
  onPatch: (at: number, next: Partial<VariantForm>) => void;
}) {
  const { t } = useTranslation();
  const titles = [t('dishVariants.firstBlock'), t('dishVariants.secondBlock')];

  return (
    <>
      {mode === 'addFirst' && (
        <div className="vr-was">
          <p className="vr-was-title">{t('dishVariants.untilNow', { dish: dish.name })}</p>
          <ContainsMark dish={dish} />
          <Tags diets={dish.diets} name={dish.name} />
          <p className="desk-help">{t('dishVariants.startsBlank')}</p>
        </div>
      )}
      {forms.map((form, at) => (
        <VariantBlock
          key={variantPrefix(at)}
          at={at}
          title={mode === 'addFirst' ? (titles[at] ?? null) : null}
          form={form}
          problems={problems?.[at] ?? null}
          where={where}
          prices={prices}
          language={language}
          eventCurrency={eventCurrency}
          heldCurrency={heldCurrency}
          pricedIn={mode === 'edit' ? pricedIn : null}
          stale={stale}
          forRefused={at === 0 ? forRefused : null}
          nameLock={nameLock}
          onPatch={(next) => onPatch(at, next)}
        />
      ))}
      {after}
    </>
  );
}

/** Edit on a dish with variants asks only Name and Description: the variants hold its allergens and diets. */
export function NameDescFields({
  form,
  problems,
  nameLock = null,
  onPatch,
}: {
  form: { name: string; description: string };
  problems: { name: 'blank' | 'long' | null; description: 'long' | null } | null;
  nameLock?: string | null;
  onPatch: (next: { name?: string; description?: string }) => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <DishNameField
        value={form.name}
        problem={problems?.name ?? null}
        lock={nameLock}
        onChange={(name) => onPatch({ name })}
      />
      <DescriptionField
        value={form.description}
        problem={problems?.description ?? null}
        onChange={(description) => onPatch({ description })}
      />
      <p className="desk-help vr-each">{t('dishVariants.eachOwn')}</p>
    </>
  );
}

export interface CostNote {
  key: string;
  words: string;
  /** An amber ring before it: the cost is not what the library had. */
  warn: boolean;
}

/** sc-100: a Cost in the event's currency, the code a fixed prefix and never a picker; blank is unpriced, not 0. */
export function CostField({
  id,
  label,
  currency,
  amount,
  language,
  error,
  notes,
  help,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  currency: string;
  amount: string;
  language: MoneyLanguage;
  error: string | null;
  notes: readonly CostNote[];
  help: string;
  placeholder?: string;
  onChange: (amount: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label gs-label">
        {label}
        <span className="gs-optional">{t('menuLibrary.optional')}</span>
      </label>
      <div className="vr-cost">
        <span className="vr-currency">{currency}</span>
        <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            id={id}
            type="text"
            inputMode="decimal"
            lang={language}
            value={amount}
            placeholder={placeholder}
            autoComplete="off"
            aria-invalid={error != null}
            aria-describedby={describedBy(
              error == null ? null : `${id}-error`,
              ...notes.map((one) => `${id}-${one.key}`),
              `${id}-help`,
            )}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      </div>
      {error != null && <Wrong id={`${id}-error`}>{error}</Wrong>}
      {notes.map((one) => (
        <p
          key={one.key}
          id={`${id}-${one.key}`}
          className={one.warn ? 'vr-priced-in' : 'desk-help'}
        >
          {one.warn && (
            <span className="mc-ring is-warn" aria-hidden="true">
              !
            </span>
          )}
          {one.words}
        </p>
      ))}
      <p id={`${id}-help`} className="desk-help">
        {help}
      </p>
    </div>
  );
}
