import { initials } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Ask, Dialog, Head, Tag, TextAction } from '../components/SettingsParts.tsx';
import { meshFor } from '../mesh.ts';
import type { Lang } from './credits.ts';
import {
  ACCOUNT,
  type AccountRow,
  BA_WORDS,
  type BaStart,
  type Org,
  type Refusal,
  type Said,
  andList,
  byName,
  isoMoney,
  keepsHere,
  leavesNow,
  orgOf,
  ordered,
  paidFor,
  rowDate,
} from './billingAccount.ts';
import { A_WORDS } from './planBillingA.ts';
import '../components/orgMenu.css';
import '../routes/app/settings/billingAccount.css';

const LOAD_MS = 900;
const ANSWER_MS = 1200;

/** What stands where Add an organisation would: the button, a line saying why not, or nothing on a contract. */
export type AddPlace = 'add' | 'needsMethod' | 'settleFirst' | 'none';

type Asking = { kind: 'add' | 'leave'; org: Org; refused: Refusal | null; busy: boolean } | null;

/** sc-3944's On this account, between Usage this period and Credits (BillingAccount, page 37). */
export function BillingAccount({
  start,
  lang,
  locale,
  manages,
  place,
  method,
  current,
  onCount,
  onAlone,
}: {
  start: BaStart;
  lang: Lang;
  locale: string;
  manages: boolean;
  place: AddPlace;
  /** The account's payment method as a question names it, such as "Visa ending 5556". */
  method: string;
  /** What the page above last read of this organisation, where the sample's own row would differ (sc-223490). */
  current?: Pick<Org, 'name' | 'plan'> | undefined;
  onCount: (count: number) => void;
  /** This organisation, on Free, has just left for an account of its own. */
  onAlone: () => void;
}) {
  const w = BA_WORDS[lang];
  const [rows, setRows] = useState(start.rows);
  const [candidates, setCandidates] = useState(start.candidates);
  const [card, setCard] = useState(start.card);
  const [refreshing, setRefreshing] = useState(false);
  const [said, setSaid] = useState<Said | null>(start.said);
  const [list, setList] = useState(start.add);
  const [asking, setAsking] = useState<Asking>(() =>
    start.asks == null
      ? null
      : {
          kind: start.asks.kind,
          org: orgOf(start.asks.org),
          refused: start.asks.refused,
          busy: false,
        },
  );
  const head = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const count = paidFor(rows);
  const shownRows =
    current == null
      ? rows
      : rows.map((row) =>
          row.org.id === start.here ? { ...row, org: { ...row.org, ...current } } : row,
        );
  const staying = rows.filter((row) => row.line == null);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => onCount(count), [count, onCount]);

  const later = (ms: number, then: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(then, ms);
  };

  const focusLater = (target: { current: HTMLElement | null }) =>
    window.requestAnimationFrame(() => target.current?.focus());

  const retryCard = () => {
    setRefreshing(true);
    later(LOAD_MS, () => {
      setCard('loaded');
      setRefreshing(false);
    });
  };

  const retryList = () => {
    setList('loading');
    later(LOAD_MS, () => setList('list'));
  };

  const openList = () => {
    setSaid(null);
    setList('list');
  };

  const closeList = () => {
    setList(null);
    focusLater(addButton);
  };

  const choose = (org: Org) => {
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
    if (was?.refused === 'leave409')
      setRows((all) => all.filter((row) => row.org.id === start.here));
    focusLater(head);
  };

  const confirm = () => {
    if (asking == null || asking.busy) return;
    const { kind, org } = asking;
    setAsking({ ...asking, busy: true });
    later(ANSWER_MS, () => {
      setAsking(null);
      if (kind === 'add') {
        const line = org.open
          ? ({ kind: 'joinsOpen' } as const)
          : org.plan === 'free'
            ? null
            : ({ kind: 'joins' } as const);
        setRows((all) => [...all, { org, line }]);
        setCandidates((all) => all.filter((one) => one.id !== org.id));
        setSaid(
          org.open
            ? { kind: 'addedOpen', org: org.name }
            : { kind: 'added', org: org.name, date: org.plan === 'free' ? null : org.renews },
        );
        focusLater(addButton);
        return;
      }
      if (leavesNow(org)) {
        const self = org.id === start.here;
        setRows((all) => all.filter((row) => (row.org.id === org.id) === self));
        setSaid({ kind: 'leftNow', org: org.name });
        if (self) onAlone();
        focusLater(head);
        return;
      }
      setRows((all) =>
        all.map((row) =>
          row.org.id === org.id ? { org, line: { kind: 'leaves', askedFrom: start.here } } : row,
        ),
      );
      setSaid({ kind: 'left', org: org.name, date: org.renews });
      focusLater(head);
    });
  };

  const cancelJoin = (org: Org) => {
    setRows((all) => all.filter((row) => row.org.id !== org.id));
    setCandidates((all) => [...all, org]);
    setSaid({ kind: 'cancelled', org: org.name });
    focusLater(head);
  };

  const keep = (org: Org) => {
    setRows((all) => all.map((row) => (row.org.id === org.id ? { org, line: null } : row)));
    setSaid({ kind: 'kept', org: org.name, date: org.renews });
    focusLater(head);
  };

  const actionFor = (row: AccountRow) => {
    if (!manages) return null;
    const { org, line } = row;
    if (line?.kind === 'joins' || line?.kind === 'joinsOpen')
      return (
        <button
          type="button"
          className="desk-text"
          aria-label={w.payCancelName(org.name)}
          onClick={() => cancelJoin(org)}
        >
          {w.payCancel}
        </button>
      );
    if (line?.kind === 'leaves') {
      if (!keepsHere(row, start.here) || refusedKeep(said, org.name)) return null;

      return (
        <button
          type="button"
          className="desk-text"
          aria-label={w.keepName(org.name)}
          onClick={() => keep(org)}
        >
          {w.keep}
        </button>
      );
    }
    if (staying.length < 2) return null;

    return (
      <button
        type="button"
        className="desk-text"
        aria-label={w.payAskName(org.name)}
        onClick={() => {
          setSaid(null);
          setAsking({ kind: 'leave', org, refused: null, busy: false });
        }}
      >
        {w.payAsk}
      </button>
    );
  };

  const alert = said == null ? null : alertWords(said, lang, locale);
  const status = said == null || alert != null ? '' : statusWords(said, lang, locale);

  return (
    <section
      className="desk-block pb-card ba"
      aria-labelledby="ba-title"
      aria-busy={refreshing || card === 'loading'}
    >
      <Head title={<span id="ba-title">{w.title}</span>} headingRef={head} />

      {card === 'loading' && (
        <>
          <div className="desk-loading" aria-hidden="true">
            {[1, 2, 3].map((row) => (
              <span key={row} className={`desk-sunk is-line b${String(row)}`} />
            ))}
          </div>
          <div className="bl-demo-only">
            <p>Stand-in for the read finishing, in the demo only.</p>
            <button type="button" className="desk-text" onClick={() => setCard('loaded')}>
              The card loads
            </button>
          </div>
        </>
      )}

      {card === 'failed' && (
        <div className="pb-failed-in" role="alert">
          <span className="pb-diamond" aria-hidden="true" />
          <div className="desk-failed-words">
            <p className="desk-line is-ink">{w.didNotLoad}</p>
            <p className="desk-line">{A_WORDS[lang].failedLine}</p>
            {refreshing ? (
              <p className="desk-line ba-refreshing">
                <span className="pb-ring" aria-hidden="true" />
                {A_WORDS[lang].refreshing}
              </p>
            ) : (
              <TextAction label={A_WORDS[lang].tryAgain} onClick={retryCard} />
            )}
          </div>
        </div>
      )}

      {card === 'loaded' && (
        <>
          <p className="desk-line">
            {count > 1 ? w.share(count, ACCOUNT.currency, locale) : w.alone}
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
            {ordered(shownRows, start.here, locale).map((row) => (
              <OrgRow
                key={row.org.id}
                row={row}
                here={row.org.id === start.here}
                lang={lang}
                locale={locale}
                action={actionFor(row)}
              />
            ))}
          </ul>
          {manages && place === 'add' && (
            <button ref={addButton} type="button" className="desk-step ba-add" onClick={openList}>
              <Glyph name="plus" size={17} weight={2.3} />
              {w.add}
            </button>
          )}
          {manages && (place === 'needsMethod' || place === 'settleFirst') && (
            <p className="desk-line ba-why">{w[place]}</p>
          )}
        </>
      )}

      {list != null && (
        <Dialog title={w.listTitle} verb={null} onDismiss={closeList} onConfirm={closeList}>
          <AddList
            list={list}
            orgs={byName(candidates, locale)}
            lang={lang}
            onRetry={retryList}
            onLoaded={() => setList('list')}
            onChoose={choose}
          />
        </Dialog>
      )}

      {asking != null && (
        <Question
          asking={asking}
          lang={lang}
          locale={locale}
          method={method}
          self={asking.org.id === start.here}
          others={staying.filter((row) => row.org.id !== asking.org.id).map((row) => row.org.name)}
          onKeep={closeAsk}
          onGo={confirm}
        />
      )}
    </section>
  );
}

function refusedKeep(said: Said | null, org: string): boolean {
  return said?.kind === 'keep403' && said.org === org;
}

function statusWords(said: Said, lang: Lang, locale: string): string {
  const w = BA_WORDS[lang].said;
  switch (said.kind) {
    case 'cancelled':
      return w.cancelled(said.org);
    case 'added':
      return said.date == null
        ? w.addedNow(said.org)
        : w.added(said.org, rowDate(said.date, locale));
    case 'addedOpen':
      return w.addedOpen(said.org);
    case 'left':
      return w.left(said.org, rowDate(said.date, locale));
    case 'leftNow':
      return w.leftNow(said.org);
    case 'kept':
      return w.kept(said.org, rowDate(said.date, locale));
    default:
      return '';
  }
}

function alertWords(said: Said, lang: Lang, locale: string): string | null {
  const w = BA_WORDS[lang].said;
  switch (said.kind) {
    case 'keep403':
      return said.leaverAsked ? w.keep403Leaver(said.org) : w.keep403Payer(said.org);
    case 'keep409Kept':
      return w.keep409Kept(said.org);
    case 'keep409Past':
      return w.keep409Past(said.org, rowDate(said.date, locale));
    default:
      return null;
  }
}

function OrgMark({ org }: { org: Org }) {
  return (
    <span className="sw-mark ba-mark" aria-hidden="true">
      <span className={`sw-tile today-cover is-${meshFor(org.id)}`}>{initials(org.name)}</span>
    </span>
  );
}

function OrgRow({
  row,
  here,
  lang,
  locale,
  action,
}: {
  row: AccountRow;
  here: boolean;
  lang: Lang;
  locale: string;
  action: ReactNode;
}) {
  const w = BA_WORDS[lang];
  const { org, line } = row;

  return (
    <li className="ba-row">
      <OrgMark org={org} />
      <span className="ba-row-words">
        <span className="ba-row-top">
          <span className="desk-row-name">{org.name}</span>
          {here && <Tag kind="now" word={w.thisOrg} />}
        </span>
        <span className="pb-figure">{w.plans[org.plan]}</span>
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
              ? w.joins(rowDate(org.renews, locale))
              : line.kind === 'joinsOpen'
                ? w.joinsOpen
                : w.leaves(rowDate(org.renews, locale))}
          </span>
        )}
      </span>
      {action != null && <span className="ba-action">{action}</span>}
    </li>
  );
}

function AddList({
  list,
  orgs,
  lang,
  onRetry,
  onLoaded,
  onChoose,
}: {
  list: 'list' | 'loading' | 'failed';
  orgs: readonly Org[];
  lang: Lang;
  onRetry: () => void;
  onLoaded: () => void;
  onChoose: (org: Org) => void;
}) {
  const w = BA_WORDS[lang];

  if (list === 'loading')
    return (
      <>
        <p className="desk-line ba-refreshing" role="status">
          <span className="pb-ring" aria-hidden="true" />
          {w.listLoading}
        </p>
        <div className="bl-demo-only">
          <p>Stand-in for the read finishing, in the demo only.</p>
          <button type="button" className="desk-text" onClick={onLoaded}>
            The list loads
          </button>
        </div>
      </>
    );
  if (list === 'failed')
    return (
      <div className="pb-failed-in" role="alert">
        <span className="pb-diamond" aria-hidden="true" />
        <div className="desk-failed-words">
          <p className="desk-line is-ink">{w.listFailed}</p>
          <p className="desk-line">{w.listFailedLine}</p>
          <TextAction label={A_WORDS[lang].tryAgain} onClick={onRetry} />
        </div>
      </div>
    );
  if (orgs.length === 0) return <p className="desk-line">{w.empty}</p>;

  return (
    <>
      <p className="desk-line">{w.listLine}</p>
      <ul className="ba-choices">
        {orgs.map((org) => (
          <li key={org.id}>
            <button type="button" className="ba-choice" onClick={() => onChoose(org)}>
              <OrgMark org={org} />
              <span className="ba-row-words">
                <span className="desk-row-name">{org.name}</span>
                <span className="pb-figure">{w.plans[org.plan]}</span>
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
  lang,
  locale,
  method,
  self,
  others,
  onKeep,
  onGo,
}: {
  asking: NonNullable<Asking>;
  lang: Lang;
  locale: string;
  method: string;
  self: boolean;
  others: readonly string[];
  onKeep: () => void;
  onGo: () => void;
}) {
  const w = BA_WORDS[lang];
  const { kind, org, refused, busy } = asking;
  const date = rowDate(org.renews, locale);
  const plan = w.plans[org.plan];
  const refusal = refused == null ? undefined : w.refused[refused](org.name);

  if (kind === 'leave')
    return (
      <Ask
        title={w.leaveTitle(org.name)}
        line={refusal ?? (leavesNow(org) ? w.leaveLineNow(org.name) : w.leaveLine(org.name, date))}
        keep={refusal == null ? w.keep : w.close}
        go={refusal == null ? w.leaveGo(org.name) : undefined}
        red={false}
        fits
        busy={busy ? w.taking : undefined}
        onKeep={onKeep}
        onGo={onGo}
      >
        {refusal == null && (
          <p>
            {self && others.length > 0
              ? w.leaveCreditsSelf(andList(others, locale))
              : w.leaveCredits}
          </p>
        )}
      </Ask>
    );

  const changes = org.plan !== 'free' && org.currency !== ACCOUNT.currency;

  return (
    <Ask
      title={w.addTitle(org.name)}
      line={
        refusal ??
        (org.plan === 'free'
          ? w.joinsFree(org.name)
          : org.open
            ? w.joinsAfterOpen(org.name)
            : w.joinsAt(org.name, date))
      }
      keep={refusal == null ? w.cancel : w.close}
      go={refusal == null ? w.addGo(org.name) : undefined}
      red={false}
      fits
      titleFirst={refusal == null}
      busy={busy ? w.adding : undefined}
      onKeep={onKeep}
      onGo={onGo}
    >
      {refusal == null && (
        <>
          {changes ? (
            <dl className="ba-prices">
              <div>
                <dt>{w.now}</dt>
                <dd>{w.priceLine(plan, isoMoney(org.price, org.currency, locale), org.period)}</dd>
              </div>
              <div>
                <dt>{w.from(date)}</dt>
                <dd>
                  {w.priceLine(
                    plan,
                    isoMoney(ACCOUNT.price[org.period], ACCOUNT.currency, locale),
                    org.period,
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            org.plan !== 'free' && (
              <p>{w.stays(plan, isoMoney(org.price, org.currency, locale), org.period)}</p>
            )
          )}
          <p>{org.plan === 'free' ? w.paysNow(method) : w.pays(method)}</p>
          {org.plan !== 'free' && <p>{w.until}</p>}
        </>
      )}
    </Ask>
  );
}
