import {
  type AccountCandidate,
  type AccountOrganisation,
  ApiError,
  type BillingAccount,
  type BillingAccountOrganisations,
} from '@soirely/api-client';
import { initials, listFormat } from '@soirely/domain';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask, Dialog, Head, Tag, TextAction } from '../../../components/SettingsParts.tsx';
import { meshFor } from '../../../mesh.ts';
import { accountDate, byName, isoMoney, methodName, ordered, paidFor } from './billingAccount.ts';
import '../../../components/orgMenu.css';
import './billingAccount.css';

type Card =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; value: BillingAccountOrganisations };

type List =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'list'; orgs: readonly AccountCandidate[] }
  | null;

type Refusal =
  'add403' | 'add409' | 'add409Contract' | 'needsMethod' | 'settleFirst' | 'leave403' | 'leave409';

type Said =
  | { kind: 'cancelled'; org: string }
  | { kind: 'added'; org: string; at: string | null }
  | { kind: 'addedOpen'; org: string }
  | { kind: 'left'; org: string; at: string }
  | { kind: 'leftNow'; org: string }
  | { kind: 'kept'; org: string; at: string }
  | { kind: 'keep403'; org: string; leaverAsked: boolean }
  | { kind: 'keep409Kept'; org: string }
  | { kind: 'keep409Past'; org: string; at: string };

type Asking =
  | { kind: 'add'; org: AccountCandidate; refused: Refusal | null; busy: boolean }
  | { kind: 'leave'; org: AccountOrganisation; refused: Refusal | null; busy: boolean }
  | null;

/** sc-3944's On this account, between Usage this period and Credits, as the web demo's BillingAccount draws it. */
export function BillingAccountCard({
  organisationId,
  account,
  locale,
  onCount,
  onLoading,
  onAlone,
}: {
  organisationId: string;
  /** The billing account read, for the payment method a question names. */
  account: BillingAccount | null;
  locale: string;
  onCount: (count: number) => void;
  /** Whether the card is still to take its height, which a link to a card below waits for. */
  onLoading: (loading: boolean) => void;
  /** This organisation, on Free, has just left for an account of its own, so the page's other cards read it again. */
  onAlone: () => void;
}) {
  const { t } = useTranslation();
  const [card, setCard] = useState<Card>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [list, setList] = useState<List>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;

    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(
    () =>
      api.accountOrganisations(organisationId).then(
        (value) => {
          if (!live.current) return;
          setCard({ kind: 'loaded', value });
          setRefreshing(false);
        },
        () => {
          if (!live.current) return;
          setCard((before) => (before.kind === 'loaded' ? before : { kind: 'failed' }));
          setRefreshing(false);
        },
      ),
    [organisationId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const rows = card.kind === 'loaded' ? card.value.organisations : [];
  const count = paidFor(rows);
  const loaded = card.kind === 'loaded';

  useEffect(() => {
    if (loaded) onCount(count);
  }, [count, loaded, onCount]);

  const loading = card.kind === 'loading';
  useEffect(() => onLoading(loading), [loading, onLoading]);

  const focusLater = (target: { current: HTMLElement | null }) =>
    window.requestAnimationFrame(() => target.current?.focus());

  const retryCard = () => {
    setRefreshing(true);
    void load();
  };

  const readList = () => {
    setList({ kind: 'loading' });
    api.accountCandidates(organisationId).then(
      (orgs) => {
        if (live.current) setList({ kind: 'list', orgs });
      },
      () => {
        if (live.current) setList({ kind: 'failed' });
      },
    );
  };

  const openList = () => {
    setSaid(null);
    readList();
  };

  const closeList = () => {
    setList(null);
    focusLater(addButton);
  };

  const choose = (org: AccountCandidate) => {
    setList(null);
    setAsking({ kind: 'add', org, refused: null, busy: false });
  };

  const closeAsk = () => {
    if (asking?.busy === true) return;
    const was = asking;
    setAsking(null);
    if (was?.kind === 'add') {
      focusLater(addButton);
      return;
    }
    if (was?.refused != null) void load();
    focusLater(head);
  };

  const refuse = (error: unknown, kind: 'add' | 'leave'): Refusal | null => {
    if (!(error instanceof ApiError)) return null;
    if (error.status === 403) return kind === 'add' ? 'add403' : 'leave403';
    if (error.status !== 409) return null;
    if (kind === 'leave') return 'leave409';
    if (error.is('no_payment_method')) return 'needsMethod';
    if (error.is('open_payment')) return 'settleFirst';
    if (error.is('on_contract')) return 'add409Contract';

    return 'add409';
  };

  const confirm = () => {
    if (asking == null || asking.busy) return;
    setAsking({ ...asking, busy: true });

    if (asking.kind === 'add') {
      const { org } = asking;
      api.addToAccount(organisationId, org.id).then(
        (line) => {
          if (!live.current) return;
          setAsking(null);
          void load();
          setSaid(
            line?.kind === 'joinsOpen'
              ? { kind: 'addedOpen', org: org.name }
              : { kind: 'added', org: org.name, at: line?.kind === 'joins' ? line.at : null },
          );
          focusLater(addButton);
        },
        (error: unknown) => {
          if (!live.current) return;
          setAsking({ ...asking, busy: false, refused: refuse(error, 'add') ?? 'add409' });
        },
      );
      return;
    }

    const { org } = asking;
    api.paySeparately(organisationId, org.id).then(
      (at) => {
        if (!live.current) return;
        setAsking(null);
        void load();
        setSaid(
          at == null ? { kind: 'leftNow', org: org.name } : { kind: 'left', org: org.name, at },
        );
        if (at == null && org.here) onAlone();
        focusLater(head);
      },
      (error: unknown) => {
        if (!live.current) return;
        setAsking({ ...asking, busy: false, refused: refuse(error, 'leave') ?? 'leave403' });
      },
    );
  };

  const cancelJoin = (org: AccountOrganisation) => {
    api.cancelJoin(organisationId, org.id).then(
      () => {
        if (!live.current) return;
        void load();
        setSaid({ kind: 'cancelled', org: org.name });
        focusLater(head);
      },
      () => {
        if (live.current) void load();
      },
    );
  };

  const keep = (org: AccountOrganisation) => {
    const at = org.line?.kind === 'leaves' ? org.line.at : '';
    api.keepOnAccount(organisationId, org.id).then(
      () => {
        if (!live.current) return;
        void load();
        setSaid({ kind: 'kept', org: org.name, at });
        focusLater(head);
      },
      (error: unknown) => {
        if (!live.current) return;
        if (error instanceof ApiError && error.status === 403) {
          const chosenBy = error.problem.chosenBy;
          setSaid({
            kind: 'keep403',
            org: org.name,
            leaverAsked: chosenBy == null ? org.here : chosenBy === 'itself',
          });
        } else if (error instanceof ApiError && error.is('paid_separately')) {
          void load();
          setSaid({ kind: 'keep409Past', org: org.name, at: error.problem.since ?? at });
        } else if (error instanceof ApiError && error.is('already_staying')) {
          void load();
          setSaid({ kind: 'keep409Kept', org: org.name });
        } else void load();
        focusLater(head);
      },
    );
  };

  const actionFor = (row: AccountOrganisation): ReactNode => {
    const { name, action } = row;
    if (action === 'cancelJoin')
      return (
        <button
          type="button"
          className="desk-text"
          aria-label={t('planAndBilling.account.payCancelName', { organisation: name })}
          onClick={() => cancelJoin(row)}
        >
          {t('planAndBilling.account.payCancel')}
        </button>
      );
    if (action === 'keep') {
      if (said?.kind === 'keep403' && said.org === name) return null;

      return (
        <button
          type="button"
          className="desk-text"
          aria-label={t('planAndBilling.account.keepName', { organisation: name })}
          onClick={() => keep(row)}
        >
          {t('planAndBilling.account.keep')}
        </button>
      );
    }
    if (action === 'paySeparately')
      return (
        <button
          type="button"
          className="desk-text"
          aria-label={t('planAndBilling.account.payAskName', { organisation: name })}
          onClick={() => {
            setSaid(null);
            setAsking({ kind: 'leave', org: row, refused: null, busy: false });
          }}
        >
          {t('planAndBilling.account.payAsk')}
        </button>
      );

    return null;
  };

  const timeZone = card.kind === 'loaded' ? card.value.timeZone : 'UTC';
  const date = (iso: string) => accountDate(iso, locale, timeZone);
  const alert = said == null ? null : alertWords(said);
  const status = said == null || alert != null ? '' : statusWords(said);

  function statusWords(one: Said): string {
    switch (one.kind) {
      case 'cancelled':
        return t('planAndBilling.account.said.cancelled', { organisation: one.org });
      case 'added':
        return one.at == null
          ? t('planAndBilling.account.said.addedNow', { organisation: one.org })
          : t('planAndBilling.account.said.added', { organisation: one.org, date: date(one.at) });
      case 'addedOpen':
        return t('planAndBilling.account.said.addedOpen', { organisation: one.org });
      case 'left':
        return t('planAndBilling.account.said.left', { organisation: one.org, date: date(one.at) });
      case 'leftNow':
        return t('planAndBilling.account.said.leftNow', { organisation: one.org });
      case 'kept':
        return t('planAndBilling.account.said.kept', { organisation: one.org, date: date(one.at) });
      default:
        return '';
    }
  }

  function alertWords(one: Said): string | null {
    switch (one.kind) {
      case 'keep403':
        return one.leaverAsked
          ? t('planAndBilling.account.said.keep403Leaver', { organisation: one.org })
          : t('planAndBilling.account.said.keep403Payer', { organisation: one.org });
      case 'keep409Kept':
        return t('planAndBilling.account.said.keep409Kept', { organisation: one.org });
      case 'keep409Past':
        return t('planAndBilling.account.said.keep409Past', {
          organisation: one.org,
          date: date(one.at),
        });
      default:
        return null;
    }
  }

  const place = card.kind === 'loaded' ? card.value.add : 'none';
  const staying = rows.filter((row) => row.line == null);

  return (
    <section
      className="desk-block pb-card ba"
      aria-labelledby="ba-title"
      aria-busy={refreshing || card.kind === 'loading'}
    >
      <Head
        title={<span id="ba-title">{t('planAndBilling.account.title')}</span>}
        headingRef={head}
      />

      {card.kind === 'loading' && (
        <div className="desk-loading" aria-hidden="true">
          {[1, 2, 3].map((row) => (
            <span key={row} className={`desk-sunk is-line b${String(row)}`} />
          ))}
        </div>
      )}

      {card.kind === 'failed' && (
        <div className="pb-failed-in" role="alert">
          <span className="pb-diamond" aria-hidden="true" />
          <div className="desk-failed-words">
            <p className="desk-line is-ink">{t('planAndBilling.account.didNotLoad')}</p>
            <p className="desk-line">{t('planAndBilling.failedLine')}</p>
            {refreshing ? (
              <p className="desk-line ba-refreshing">
                <span className="pb-ring" aria-hidden="true" />
                {t('planAndBilling.refreshing')}
              </p>
            ) : (
              <TextAction label={t('planAndBilling.tryAgain')} onClick={retryCard} />
            )}
          </div>
        </div>
      )}

      {card.kind === 'loaded' && (
        <>
          <p className="desk-line">
            {count > 1
              ? t('planAndBilling.account.share', { count, currency: card.value.currency })
              : t('planAndBilling.account.alone')}
          </p>
          <p className="ba-said" role="status">
            {status}
          </p>
          {alert != null && (
            <div className="pb-failed-in ba-alert" role="alert">
              <span className="pb-diamond" aria-hidden="true" />
              <p className="desk-line is-ink">{alert}</p>
            </div>
          )}
          <ul className="desk-rows ba-rows">
            {ordered(rows, locale).map((row) => (
              <OrgRow key={row.id} row={row} date={date} action={actionFor(row)} />
            ))}
          </ul>
          {place === 'add' && (
            <button ref={addButton} type="button" className="desk-step ba-add" onClick={openList}>
              <Glyph name="plus" size={17} weight={2.3} />
              {t('planAndBilling.account.add')}
            </button>
          )}
          {(place === 'needsMethod' || place === 'settleFirst') && (
            <p className="desk-line ba-why">{t(`planAndBilling.account.${place}`)}</p>
          )}
        </>
      )}

      {list != null && (
        <Dialog
          title={t('planAndBilling.account.listTitle')}
          verb={null}
          onDismiss={closeList}
          onConfirm={closeList}
        >
          <AddList list={list} locale={locale} onRetry={readList} onChoose={choose} />
        </Dialog>
      )}

      {asking != null && (
        <Question
          asking={asking}
          locale={locale}
          date={date}
          method={methodName(account, t)}
          others={staying.filter((row) => row.id !== asking.org.id).map((row) => row.name)}
          onKeep={closeAsk}
          onGo={confirm}
        />
      )}
    </section>
  );
}

function OrgMark({ id, name }: { id: string; name: string }) {
  return (
    <span className="sw-mark ba-mark" aria-hidden="true">
      <span className={`sw-tile today-cover is-${meshFor(id)}`}>{initials(name)}</span>
    </span>
  );
}

function OrgRow({
  row,
  date,
  action,
}: {
  row: AccountOrganisation;
  date: (iso: string) => string;
  action: ReactNode;
}) {
  const { t } = useTranslation();
  const { line } = row;

  return (
    <li className="ba-row">
      <OrgMark id={row.id} name={row.name} />
      <span className="ba-row-words">
        <span className="ba-row-top">
          <span className="desk-row-name">{row.name}</span>
          {row.here && <Tag kind="now" word={t('planAndBilling.account.thisOrganisation')} />}
        </span>
        <span className="pb-figure">{t(`plan.name.${row.plan}`)}</span>
        {line != null && (
          <span className="ba-line">
            {line.kind === 'joinsOpen' ? (
              <span className="pb-diamond" aria-hidden="true" />
            ) : (
              <Glyph
                name="arrow"
                size={15}
                weight={2.4}
                className={line.kind === 'joins' ? 'ba-in' : 'ba-out'}
              />
            )}
            {line.kind === 'joins'
              ? t('planAndBilling.account.joins', { date: date(line.at) })
              : line.kind === 'joinsOpen'
                ? t('planAndBilling.account.joinsOpen')
                : t('planAndBilling.account.leaves', { date: date(line.at) })}
          </span>
        )}
      </span>
      {action != null && <span className="ba-action">{action}</span>}
    </li>
  );
}

function AddList({
  list,
  locale,
  onRetry,
  onChoose,
}: {
  list: NonNullable<List>;
  locale: string;
  onRetry: () => void;
  onChoose: (org: AccountCandidate) => void;
}) {
  const { t } = useTranslation();

  if (list.kind === 'loading')
    return (
      <p className="desk-line ba-refreshing" role="status">
        <span className="pb-ring" aria-hidden="true" />
        {t('planAndBilling.account.listLoading')}
      </p>
    );
  if (list.kind === 'failed')
    return (
      <div className="pb-failed-in" role="alert">
        <span className="pb-diamond" aria-hidden="true" />
        <div className="desk-failed-words">
          <p className="desk-line is-ink">{t('planAndBilling.account.listFailed')}</p>
          <p className="desk-line">{t('planAndBilling.account.listFailedLine')}</p>
          <TextAction label={t('planAndBilling.tryAgain')} onClick={onRetry} />
        </div>
      </div>
    );
  if (list.orgs.length === 0)
    return <p className="desk-line">{t('planAndBilling.account.empty')}</p>;

  return (
    <>
      <p className="desk-line">{t('planAndBilling.account.listLine')}</p>
      <ul className="ba-choices">
        {byName(list.orgs, locale).map((org) => (
          <li key={org.id}>
            <button type="button" className="ba-choice" onClick={() => onChoose(org)}>
              <OrgMark id={org.id} name={org.name} />
              <span className="ba-row-words">
                <span className="desk-row-name">{org.name}</span>
                <span className="pb-figure">{t(`plan.name.${org.plan}`)}</span>
              </span>
              <Glyph name="chevron" size={17} weight={2.3} className="desk-chevron" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Question({
  asking,
  locale,
  date,
  method,
  others,
  onKeep,
  onGo,
}: {
  asking: NonNullable<Asking>;
  locale: string;
  date: (iso: string) => string;
  method: string;
  others: readonly string[];
  onKeep: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation();
  const { org, refused, busy } = asking;
  const refusal =
    refused == null
      ? undefined
      : refused === 'needsMethod' || refused === 'settleFirst'
        ? t(`planAndBilling.account.${refused}`)
        : t(`planAndBilling.account.refused.${refused}`, { organisation: org.name });
  const keep = refusal == null ? undefined : t('planAndBilling.account.close');

  if (asking.kind === 'leave') {
    const leaving = asking.org;

    return (
      <Ask
        title={t('planAndBilling.account.leaveTitle', { organisation: org.name })}
        line={
          refusal ??
          (leaving.plan === 'free' || leaving.renews == null
            ? t('planAndBilling.account.leaveLineNow', { organisation: org.name })
            : t('planAndBilling.account.leaveLine', {
                organisation: org.name,
                date: date(leaving.renews),
              }))
        }
        keep={keep ?? t('planAndBilling.account.keep')}
        go={
          refusal == null
            ? t('planAndBilling.account.leaveGo', { organisation: org.name })
            : undefined
        }
        red={false}
        fits
        busy={busy ? t('planAndBilling.account.taking') : undefined}
        onKeep={onKeep}
        onGo={onGo}
      >
        {refusal == null && (
          <p>
            {leaving.here && others.length > 0
              ? t('planAndBilling.account.leaveCreditsSelf', {
                  others: listFormat(locale, { type: 'conjunction' }).format(others),
                })
              : t('planAndBilling.account.leaveCredits')}
          </p>
        )}
      </Ask>
    );
  }

  const joining = asking.org;
  const free = joining.plan === 'free';
  const plan = t(`plan.name.${joining.plan}`);
  const { price, priceHere } = joining;
  const prices = price != null && priceHere != null ? { price, priceHere } : null;
  const when = joining.joinsAt == null ? '' : date(joining.joinsAt);

  return (
    <Ask
      title={t('planAndBilling.account.addTitle', { organisation: org.name })}
      line={
        refusal ??
        (free
          ? t('planAndBilling.account.joinsFree', { organisation: org.name })
          : joining.open
            ? t('planAndBilling.account.joinsAfterOpen', { organisation: org.name })
            : t('planAndBilling.account.joinsAt', { organisation: org.name, date: when }))
      }
      keep={keep ?? t('planAndBilling.account.cancel')}
      go={
        refusal == null ? t('planAndBilling.account.addGo', { organisation: org.name }) : undefined
      }
      red={false}
      fits
      titleFirst={refusal == null}
      busy={busy ? t('planAndBilling.account.adding') : undefined}
      onKeep={onKeep}
      onGo={onGo}
    >
      {refusal == null && (
        <>
          {prices != null &&
            (prices.price.currency !== prices.priceHere.currency ? (
              <dl className="ba-prices">
                <div>
                  <dt>{t('planAndBilling.account.now')}</dt>
                  <dd>
                    {t(`planAndBilling.account.priceLine.${prices.price.interval}`, {
                      plan,
                      price: isoMoney(prices.price.amount, prices.price.currency, locale),
                    })}
                  </dd>
                </div>
                <div>
                  <dt>{t('planAndBilling.account.from', { date: when })}</dt>
                  <dd>
                    {t(`planAndBilling.account.priceLine.${prices.priceHere.interval}`, {
                      plan,
                      price: isoMoney(prices.priceHere.amount, prices.priceHere.currency, locale),
                    })}
                  </dd>
                </div>
              </dl>
            ) : (
              <p>
                {t(`planAndBilling.account.stays.${prices.price.interval}`, {
                  plan,
                  price: isoMoney(prices.price.amount, prices.price.currency, locale),
                })}
              </p>
            ))}
          <p>
            {free
              ? t('planAndBilling.account.paysNow', { method })
              : t('planAndBilling.account.pays', { method })}
          </p>
          {!free && <p>{t('planAndBilling.account.until')}</p>}
        </>
      )}
    </Ask>
  );
}
