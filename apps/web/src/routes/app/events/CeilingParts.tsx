import {
  ApiError,
  type CeilingState,
  type ComparedState,
  type EventBudget,
  VENDOR_CATEGORIES,
  type VendorCategory,
} from '@soirely/api-client';
import {
  ceilingDifference,
  ceilingSentence,
  ceilingStateWord,
  minorOf,
  moneyLanguage,
  wholeMoney,
} from '@soirely/domain';
import { createRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Dialog, RowWords, TextAction } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { budgetWords, currencySign } from './budgetArea.ts';
import { MoneyField } from './BudgetParts.tsx';
import {
  CEILING_KEYS,
  type CeilingKey,
  type RateCrossing,
  ceilingProblem,
  ceilingProblemWords,
  sentCeiling,
  startCeilings,
  typedMinors,
} from './ceilingArea.ts';
import { Block, Rows } from './QuoteParts.tsx';
import './ceiling.css';

const RING: Record<ComparedState, string> = {
  within: 'is-within',
  close: 'is-close',
  over_if_all_come: 'is-over-if-all',
  over: 'is-over',
};

/** A state's shape (sc-90): a filled ring, a quarter, a half, the whole; never colour alone. */
export function CeilingRing({ state, glass = false }: { state: ComparedState; glass?: boolean }) {
  return (
    <span
      className={['bt-ring', RING[state], glass && 'is-glass'].filter(Boolean).join(' ')}
      aria-hidden="true"
    />
  );
}

export function CeilingTag({ state }: { state: CeilingState }) {
  const { t } = useTranslation();

  if (state === 'not_compared') return null;

  return (
    <span className={state === 'within' ? 'bt-tag' : 'bt-tag is-amber'}>
      <CeilingRing state={state} />
      {ceilingStateWord(budgetWords(t), state)}
    </span>
  );
}

/** A category's state on its head, when it has a ceiling; none without one (sc-90). */
export function CategoryCeiling({
  budget,
  category,
}: {
  budget: EventBudget;
  category: VendorCategory;
}) {
  const held = budget.ceiling.categories.find((one) => one.category === category);

  return held == null ? null : <CeilingTag state={held.state} />;
}

/** The ceiling's row after Due next: Set a ceiling, or each ceiling with its state and sentence. */
export function CeilingBlock({
  budget,
  washed,
  manages,
  onChange,
}: {
  budget: EventBudget;
  washed: boolean;
  manages: boolean;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { ceiling, currency } = budget;
  const held = [
    ...(ceiling.whole == null ? [] : [{ key: 'whole' as const, ...ceiling.whole }]),
    ...ceiling.categories.map((one) => ({ key: one.category, ...one })),
  ];
  const name = (key: CeilingKey) =>
    key === 'whole' ? t('budget.ceiling.whole') : t(`vendors.categories.${key}`);
  const difference = ceilingDifference(
    budgetWords(t),
    ceiling.whole == null ? null : minorOf(ceiling.whole.amount, currency),
    ceiling.categories.map((one) => minorOf(one.amount, currency)),
    currency,
    locale,
  );

  return (
    <Block
      title={t('budget.ceiling.title')}
      action={
        manages ? (
          <TextAction
            label={held.length === 0 ? t('budget.ceiling.set') : t('budget.ceiling.change')}
            onClick={onChange}
          />
        ) : undefined
      }
    >
      {held.length === 0 ? (
        <p className={washed ? 'desk-line is-washed' : 'desk-line'}>{t('budget.ceiling.none')}</p>
      ) : (
        <>
          <Rows>
            {held.map((one) => (
              <li key={one.key}>
                <div className={washed ? 'desk-row bt-row is-washed' : 'desk-row bt-row'}>
                  {one.state !== 'not_compared' && (
                    <span className="bt-lead">
                      <CeilingRing state={one.state} />
                    </span>
                  )}
                  <RowWords
                    title={t('budget.ceiling.row', {
                      name: name(one.key),
                      amount: wholeMoney(one.amount, currency, locale),
                    })}
                    lines={[ceilingSentence(budgetWords(t), one, currency, locale)]}
                  />
                  <CeilingTag state={one.state} />
                </div>
              </li>
            ))}
          </Rows>
          {difference != null && <p className="desk-note">{difference}</p>}
        </>
      )}
    </Block>
  );
}

/** The rate-edit warning (sc-90, #1919): under the rate while editing, in amber, and Save stays on. */
export function RateWarning({
  crossing,
  rate,
  currency,
}: {
  crossing: RateCrossing;
  rate: string;
  currency: string;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const values = {
    rate: wholeMoney(rate, currency, locale),
    amount: wholeMoney(crossing.total, currency, locale),
    ceiling: wholeMoney(crossing.ceiling, currency, locale),
  };

  return (
    <div className="bt-warn" role="status">
      <CeilingRing state="over_if_all_come" />
      <span>
        <strong>
          {crossing.category == null
            ? t('budget.ceiling.rate.event', values)
            : t('budget.ceiling.rate.category', {
                ...values,
                category: t(`vendors.categories.${crossing.category}`),
              })}
        </strong>{' '}
        {t(crossing.settled ? 'budget.ceiling.rate.settled' : 'budget.ceiling.rate.ifAll', values)}
      </span>
    </div>
  );
}

/** Set a ceiling or Change the ceiling (sc-90): Whole event, then each category, optional; checked on Save at the field, with nothing sent. */
export function CeilingDialog({
  eventId,
  budget,
  onDismiss,
  onSaved,
}: {
  eventId: string;
  budget: EventBudget;
  onDismiss: () => void;
  onSaved: (next: EventBudget) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = moneyLanguage(i18n.language);
  const locale = dateLocale();
  const currency = budget.currency;
  const [values, setValues] = useState(() => startCeilings(budget, language));
  const [tried, setTried] = useState(false);
  const [server, setServer] = useState<Partial<Record<CeilingKey, string>>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields] = useState(() =>
    Object.fromEntries(CEILING_KEYS.map((key) => [key, createRef<HTMLInputElement>()])),
  );
  const problems = Object.fromEntries(
    CEILING_KEYS.map((key) => {
      const found = ceilingProblem(values[key], language, currency, locale);

      return [key, found == null ? null : ceilingProblemWords(t, found, language, currency)];
    }),
  ) as Record<CeilingKey, string | null>;
  const shown = (key: CeilingKey) => (tried ? problems[key] : null) ?? server[key] ?? null;
  const count = tried ? CEILING_KEYS.filter((key) => problems[key] != null).length : 0;
  const typed = typedMinors(values, language, currency, locale);
  const difference = ceilingDifference(
    budgetWords(t),
    typed.whole,
    typed.categories,
    currency,
    locale,
  );
  const sign = currencySign(currency, locale);
  const set = budget.ceiling.whole != null || budget.ceiling.categories.length > 0;
  const name = (key: CeilingKey) =>
    key === 'whole' ? t('budget.ceiling.whole') : t(`vendors.categories.${key}`);

  const change = (key: CeilingKey, value: string) => {
    setValues((now) => ({ ...now, [key]: value }));
    if (server[key] != null) setServer(({ [key]: _gone, ...rest }) => rest);
  };

  async function save(): Promise<void> {
    if (busy) return;
    setTried(true);
    setServer({});
    setFailed(false);
    const wrong = CEILING_KEYS.find((key) => problems[key] != null);
    if (wrong != null) {
      fields[wrong]?.current?.focus();
      return;
    }
    const sent = (key: CeilingKey) => sentCeiling(values[key], language, currency, locale);
    setBusy(true);
    try {
      onSaved(
        await api.setBudgetCeiling(eventId, {
          whole: sent('whole'),
          categories: Object.fromEntries(VENDOR_CATEGORIES.map((key) => [key, sent(key)])),
        }),
      );
    } catch (error) {
      setBusy(false);
      const refused = error instanceof ApiError ? error.fieldErrors() : {};
      const marked: Partial<Record<CeilingKey, string>> = {};
      for (const [path, words] of Object.entries(refused)) {
        const key = CEILING_KEYS.find((one) =>
          one === 'whole' ? path === 'whole' : path === `categories.${one}`,
        );
        if (key != null) marked[key] ??= words;
      }
      if (Object.keys(marked).length === 0) {
        setFailed(true);
        return;
      }
      setTried(false);
      setServer(marked);
      const first = CEILING_KEYS.find((key) => marked[key] != null);
      if (first != null) fields[first]?.current?.focus();
    }
  }

  return (
    <Dialog
      title={set ? t('budget.ceiling.change') : t('budget.ceiling.set')}
      verb={busy ? t('budget.saving') : t('budget.ceiling.save')}
      locked={busy}
      first={fields.whole}
      onDismiss={onDismiss}
      onConfirm={() => void save()}
    >
      <span className="bt-width" hidden />
      {count > 0 && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('budget.form.fieldsWrong', { count })}
        </p>
      )}
      {!tried && Object.keys(server).length > 0 && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('budget.ceiling.notSaved', { count: Object.keys(server).length })}
        </p>
      )}
      {failed && (
        <div className="bt-alert" role="alert">
          <Glyph name="alert" size={16} weight={2.3} />
          <p>{t('budget.form.failed')}</p>
        </div>
      )}
      <div className="bt-ceiling-whole">
        <MoneyField
          label={name('whole')}
          sign={sign}
          value={values.whole}
          help={t('budget.ceiling.wholeHelp')}
          error={shown('whole')}
          {...(fields.whole == null ? {} : { inputRef: fields.whole })}
          onChange={(value) => change('whole', value)}
        />
      </div>
      <p className="bt-caps">{t('budget.ceiling.eachCategory')}</p>
      <div className="bt-ceiling-grid">
        {VENDOR_CATEGORIES.map((key) => (
          <MoneyField
            key={key}
            label={name(key)}
            sign={sign}
            value={values[key]}
            error={shown(key)}
            {...(fields[key] == null ? {} : { inputRef: fields[key] })}
            onChange={(value) => change(key, value)}
          />
        ))}
      </div>
      {difference != null && <p className="desk-note">{difference}</p>}
    </Dialog>
  );
}
