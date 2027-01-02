import { formatLongDate, formattingLocale } from '@soirely/domain';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  Card,
  CardStep,
  Head,
  OnCard,
  Says,
  type Tell,
  TextAction,
  TitleRow,
} from '../components/SettingsParts.tsx';
import { billingAt, methodLine, money } from './billing.ts';
import { bannerWords, contractStart, standingOf } from './contract.ts';
import { CREDITS_WORDS, type Lang } from './credits.ts';
import { type AddPlace, BillingAccount } from './BillingAccount.tsx';
import { BA_WORDS, baStartOf, orgOf, paidFor } from './billingAccount.ts';
import { catalogueCardWords } from './catalogueCompareWords.ts';
import type { Talk } from './ComparePlans.tsx';
import { COMPARE_WORDS, answerTalk, moveClockOf, renewsOn, sentWhen } from './comparePlans.ts';
import { DemoBell } from './DemoBell.tsx';
import { legalLang } from './legal.ts';
import { MessageRates } from './MessageRates.tsx';
import {
  ORG_COUNTRY,
  RATES_WORDS,
  type RatesStart,
  type World,
  ORG_ZONE,
  ratesStartOf,
  whatsAppRiseDay,
  worldOf,
} from './messageRates.ts';
import {
  A_WORDS,
  ALLOWANCE,
  type AState,
  type CardKey,
  PRICE,
  type Row,
  type Rule,
  type Sample,
  isEnded,
  movedTo,
  periodRange,
  riseLines,
  rowsOf,
  sampleOf,
  sampleOn,
} from './planBillingA.ts';
import { PlanChange } from './PlanChange.tsx';
import { OriginalPayment } from './OutstandingPurchase.tsx';
import { usePurchase } from './usePurchase.ts';
import type { PurchaseStart } from './outstandingPurchase.ts';
import { type PlanChangeStart, startFor } from './planChange.ts';
import { BillingBanner } from './ReadOnly.tsx';
import { ORGANISATION, RW, SAMPLE, dayOf, readOnlyOn } from './readOnly.ts';
import { kept, recoveryWords } from './readOnlyRecovery.ts';
import { RecoveryLinks } from './RecoveryLinks.tsx';
import { TaxInvoices } from './TaxInvoices.tsx';
import { tiStartOf, tiStateOf } from './taxInvoices.ts';
import '../routes/app/settings/planAndBilling.css';
import './supportTrial.css';

const LOAD_MS = 900;

type Reader = 'owner' | 'admin' | 'member';

export function PlanBillingA({
  state,
  lang,
  reader,
  tell,
  change,
  purchase,
}: {
  state: AState;
  lang: Lang;
  reader: Reader;
  tell: Tell;
  /** sc-3935's state, which Your plan starts in. */
  change?: PlanChangeStart | undefined;
  purchase?: PurchaseStart | undefined;
}) {
  const w = A_WORDS[lang];
  const navigate = useNavigate();
  const locale = useMemo(() => formattingLocale(lang, navigator.language), [lang]);
  const ended = isEnded(state);
  const [settled] = useState(() => ended && purchase == null && kept.settled());
  const [base, setSample] = useState<Sample>(() =>
    ended && purchase == null && kept.active()
      ? { ...sampleOf(state), standing: 'active' }
      : change == null || ended
        ? sampleOf(state)
        : sampleStarting(state, change, reader === 'owner'),
  );
  const [page, setPage] = useState(base.page);
  const [failed, setFailed] = useState<readonly CardKey[]>(base.failed);
  const [refreshing, setRefreshing] = useState(false);
  const [notOpened, setNotOpened] = useState(false);
  const [params] = useSearchParams();
  const { key: arrival } = useLocation();
  const copy = legalLang(params.get('lang') ?? '');
  const outstanding = usePurchase(purchase, copy);
  const sample: Sample =
    outstanding == null
      ? base
      : {
          ...base,
          plan: outstanding.seen.plan,
          standing: outstanding.readOnly ? 'read_only' : 'active',
        };
  const readOnlyWord =
    copy === 'es' || copy === 'pt' ? catalogueCardWords(copy).readOnly : undefined;
  const usageHead = useRef<HTMLHeadingElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const manages = reader === 'owner';
  const tax = tiStateOf(state);
  const [taxId, setTaxId] = useState(() => tax != null && tiStartOf(tax).tax != null);
  const [account] = useState(() => baStartOf(state));
  const [shared, setShared] = useState(() => paidFor(account.rows));
  const sharedLine = shared > 1 ? BA_WORDS[lang].shared(shared, locale) : null;
  const [world] = useState(() => worldOf(state));
  const [rates, setRates] = useState<RatesStart | null>(() => ratesStartOf(state));
  const ratesButton = useRef<HTMLButtonElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (state !== 'a-arrived') return;
    usageHead.current?.scrollIntoView({ block: 'start' });
    usageHead.current?.focus();
  }, [state]);

  if (reader === 'member') return <NoAccess lang={lang} tell={tell} />;

  const later = (then: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(then, LOAD_MS);
  };

  const retryCard = (card: CardKey) => {
    setRefreshing(true);
    later(() => {
      setFailed((all) => all.filter((one) => one !== card));
      setRefreshing(false);
    });
  };

  const retryPage = () => {
    setPage('loading');
    setFailed([]);
    later(() => setPage('loaded'));
  };

  const openProvider = () => {
    if (sample.opens) {
      tell('Opens the payment provider’s hosted page (sc-3933).');
      return;
    }
    setNotOpened(false);
    later(() => setNotOpened(true));
  };

  const banner = bannerFor(sample, manages || reader === 'admin', locale);
  const allFailed = failed.length === 4;
  const failure = (card: CardKey) => (
    <Failed words={w.didNotLoad[card]} lang={lang} onRetry={() => retryCard(card)} />
  );

  return (
    <div className={ended ? 'desk-page ro-ended' : 'desk-page'}>
      <div className="desk-column pb">
        {banner != null && (
          <BillingBanner
            words={ended ? recoveryWords(copy).banner : banner}
            update={manages && !ended}
            recovery={
              ended &&
              manages && (
                <RecoveryLinks
                  look="banner"
                  sold={sample.sold}
                  lang={copy}
                  stays={purchase?.query}
                />
              )
            }
            leaving={false}
            onUpdate={() => tell('Opens the payment provider’s hosted page (sc-3933).')}
          />
        )}
        <TitleRow title={w.title} bell={<DemoBell tell={tell} />} />
        <p className="pb-status-line" role="status" aria-label={w.title}>
          {(page === 'loading' || refreshing || outstanding?.checking === 'page') && (
            <>
              <span className="pb-ring" aria-hidden="true" />
              {page === 'loading' ? w.loading : w.refreshing}
            </>
          )}
        </p>

        {ended && outstanding == null && (
          <div className="bl-demo-only">
            <p>In the demo only: New event, opened again from here or by the browser’s Back.</p>
            <Link
              className="desk-text"
              to={`/demo/read-only?state=${sample.sold ? 'endedCreate' : 'endedCreateNotSold'}`}
            >
              Open New event again
            </Link>
          </div>
        )}

        {page === 'loading' && <Bones />}
        {page === 'loading' && sample.page === 'loading' && (
          <div className="bl-demo-only">
            <p>Stand-in for the read finishing, in the demo only.</p>
            <button type="button" className="desk-text" onClick={() => setPage('loaded')}>
              The page loads
            </button>
          </div>
        )}

        {(page === 'nothing' || (page === 'loaded' && allFailed)) && (
          <section className="pb-failed is-page" aria-label={w.title}>
            <Failed words={w.didNotLoad.page} lang={lang} onRetry={retryPage} />
          </section>
        )}

        {page === 'loaded' && !allFailed && (
          <>
            {failed.includes('plan') ? (
              <section className="pb-failed" aria-labelledby="pb-plan-failed">
                <p id="pb-plan-failed" className="pb-label">
                  {w.yourPlan}
                </p>
                {failure('plan')}
              </section>
            ) : change != null ? (
              <PlanChange
                start={change}
                lang={lang}
                locale={locale}
                manages={manages}
                tell={tell}
                onMoved={(plan) => {
                  if (!ended) setSample((was) => (was.plan === plan ? was : movedTo(was, plan)));
                }}
                {...(ended && {
                  meter: {
                    liveEvents: sample.usage.liveEvents,
                    overPeople: 0,
                    seats: sample.usage.seats,
                    settings: [],
                  },
                  called: purchase?.organisation ?? ORGANISATION,
                  outstanding,
                  readOnlyTag: outstanding?.readOnly === true && (
                    <StatusTag sample={sample} lang={lang} word={readOnlyWord} />
                  ),
                  comparing: params.get('plans') === 'compare' ? arrival : null,
                  bought: purchase == null ? kept.bought() : null,
                  onPaid: (plan) => {
                    outstanding?.settled(plan.plan, plan.period);
                    kept.paid(plan);
                    setSample((was) => ({ ...was, standing: 'active' }));
                  },
                })}
              />
            ) : (
              <PlanCard
                sample={sample}
                lang={lang}
                locale={locale}
                manages={manages}
                tell={tell}
                navigate={navigate}
                taxId={taxId}
              />
            )}

            <section
              className="desk-block pb-card"
              aria-labelledby="usage-this-period-title"
              id="usage-this-period"
            >
              <Head
                title={
                  <span id="usage-this-period-title" ref={usageHead} tabIndex={-1}>
                    {w.usage}
                  </span>
                }
              />
              {failed.includes('usage') ? (
                failure('usage')
              ) : (
                <>
                  <p className="desk-line pb-period">
                    {periodRange(sample.start, sample.end, locale)}
                  </p>
                  <ul className="desk-rows pb-rows">
                    {rowsOf(sample, lang, locale).map((row) => (
                      <UsageRow key={row.key} row={row} lang={lang} />
                    ))}
                  </ul>
                </>
              )}
            </section>

            <BillingAccount
              start={account}
              lang={lang}
              locale={locale}
              manages={manages}
              place={addPlace(sample)}
              method={methodName(sample, lang)}
              current={
                outstanding == null
                  ? change == null || ended
                    ? undefined
                    : { name: orgOf(account.here).name, plan: sample.plan }
                  : { name: outstanding.organisation, plan: outstanding.seen.plan }
              }
              onCount={setShared}
              onAlone={() => setSample(sampleOf('ba-free-left-self'))}
            />

            <section className="desk-block pb-card" aria-labelledby="pb-credits">
              <Head title={<span id="pb-credits">{w.credits}</span>} />
              {failed.includes('credits') ? (
                failure('credits')
              ) : (
                <>
                  {sharedLine != null && <p className="desk-line">{sharedLine}</p>}
                  <p className="pb-balance">{w.balance(sample.balance, locale)}</p>
                  <p className="desk-line">
                    {sharedLine == null
                      ? w.eachPeriod(ALLOWANCE[sample.plan].credits, locale)
                      : BA_WORDS[lang].includes(
                          orgOf(account.here).name,
                          ALLOWANCE[sample.plan].credits,
                          locale,
                        )}
                  </p>
                  {sample.rise && <Rise lang={lang} locale={locale} />}
                  <RatesOnCard
                    world={world}
                    lang={lang}
                    locale={locale}
                    buttonRef={ratesButton}
                    onOpen={() =>
                      setRates({
                        world,
                        country: ORG_COUNTRY,
                        load: 'loaded',
                        typed: null,
                        focus: 'picker',
                      })
                    }
                  />
                  {manages && sample.sold && (
                    <button
                      type="button"
                      className="desk-text pb-disclosure"
                      onClick={() => void navigate(billingAt('packs'))}
                    >
                      {CREDITS_WORDS[lang].addCredits}
                      <Glyph name="chevdown" size={16} weight={2.4} className="pb-chevron" />
                    </button>
                  )}
                </>
              )}
            </section>

            <section className="desk-block pb-card" aria-labelledby="pb-method">
              <Head title={<span id="pb-method">{w.paymentMethod}</span>}>
                {manages &&
                  !failed.includes('method') &&
                  sample.source === 'card' &&
                  sample.sold &&
                  sample.method != null && (
                    <button
                      type="button"
                      className="desk-text"
                      aria-label={w.updateName}
                      onClick={openProvider}
                    >
                      {w.update}
                    </button>
                  )}
              </Head>
              {failed.includes('method') ? (
                failure('method')
              ) : (
                <>
                  {sharedLine != null && <p className="desk-line">{sharedLine}</p>}
                  <MethodLines sample={sample} lang={lang} />
                  {notOpened && (
                    <div className="pb-failed-in pb-not-opened" role="alert">
                      <span className="pb-diamond" aria-hidden="true" />
                      <div className="desk-failed-words">
                        <p className="desk-line is-ink">{w.didNotOpen}</p>
                        <p className="desk-line">{w.didNotOpenLine}</p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>

            {rates != null && (
              <MessageRates
                start={rates}
                lang={lang}
                locale={locale}
                onClose={() => {
                  setRates(null);
                  requestAnimationFrame(() => ratesButton.current?.focus());
                }}
              />
            )}

            {tax != null && (
              <TaxInvoices
                key={outstanding?.seen.enterprise}
                state={outstanding?.seen.enterprise === 'paid' ? 'invoices-contract-settled' : tax}
                lang={lang}
                locale={locale}
                manages={manages}
                tell={tell}
                onTaxId={setTaxId}
                settled={settled}
              />
            )}
          </>
        )}
      </div>
      {outstanding != null && <OriginalPayment control={outstanding} />}
    </div>
  );
}

function sampleStarting(state: AState, change: PlanChangeStart, manages: boolean): Sample {
  const { plan, meter } = startFor(change.state, manages, Date.now(), change.window);

  return sampleOn(sampleOf(state), plan === 'confirming' ? 'free' : plan, meter);
}

function addPlace(sample: Sample): AddPlace {
  if (sample.source === 'invoice') return 'none';
  if (sample.standing !== 'active') return 'settleFirst';

  return sample.method == null ? 'needsMethod' : 'add';
}

function methodName(sample: Sample, lang: Lang): string {
  const line = sample.method == null ? null : methodLine(sample.method, lang);

  return (
    line?.split(' · ')[0] ??
    (lang === 'fr' ? 'le moyen de paiement du compte' : 'the account’s payment method')
  );
}

function bannerFor(sample: Sample, reads: boolean, locale: string): string | null {
  if (!reads || sample.standing === 'active') return null;
  if (sample.standing === 'read_only') return RW.readOnly;
  if (sample.source === 'invoice') {
    const { today, contract, invoices } = contractStart('overdue');

    return bannerWords(standingOf(invoices, today), contract, locale);
  }

  return RW.pastDue(dayOf(SAMPLE.retryOn), dayOf(readOnlyOn(SAMPLE.firstFailed)), 'Ìrè Events');
}

function PlanCard({
  sample,
  lang,
  locale,
  manages,
  tell,
  navigate,
  taxId,
}: {
  sample: Sample;
  lang: Lang;
  locale: string;
  manages: boolean;
  tell: Tell;
  navigate: ReturnType<typeof useNavigate>;
  /** The Tax and invoices card holds a tax ID, so the plan's prices are before tax (sc-3940). */
  taxId: boolean;
}) {
  const w = A_WORDS[lang];
  const buyerAt = (state: 'compare' | 'compare_enterprise' | 'yearly_ask') =>
    `${billingAt(state)}${taxId ? '&taxid=1' : ''}`;
  const contract = sample.source === 'invoice';
  const trial = sample.trialEnds;
  const [params] = useSearchParams();
  const clock = moveClockOf(params.get('zone'), params.get('renewal'));
  const [talked, setTalked] = useState<Talk>({ lastAt: null, say: null });
  const talk = () => {
    if (trial == null) {
      tell('Talk to us sends a request to Soirely (sc-3935).');
      return;
    }
    const at = Date.now();
    const answer = answerTalk(talked.lastAt, at);
    setTalked(
      'sent' in answer
        ? { lastAt: answer.sent, say: 'thanks' }
        : { lastAt: talked.lastAt, say: { already: answer.already, at } },
    );
  };
  const said = talked.say;
  const line =
    sample.plan === 'free'
      ? sample.sold
        ? null
        : w.notSold
      : trial != null
        ? w.trialEnds(renewsOn(trial, locale, clock))
        : contract
          ? w.contractUntil(renewsOn(sample.renews, locale, clock))
          : (sample.period === 'year' ? w.yearly : w.monthly)(
              money(PRICE[sample.period], 'USD', locale),
              renewsOn(sample.renews, locale, clock),
            );

  return (
    <Card>
      <p className="pb-label is-on-card">{w.yourPlan}</p>
      <div className="pb-plan-name">
        <Says>{sample.plan === 'free' ? w.free : w.enterprise}</Says>
        <StatusTag sample={sample} lang={lang} />
      </div>
      {line != null && <OnCard>{line}</OnCard>}
      {trial != null && <OnCard>{w.trialAfter}</OnCard>}
      {contract && manages && <OnCard>{w.contractTalk}</OnCard>}
      {trial != null && manages && <OnCard>{w.trialTalk}</OnCard>}
      {manages && (
        <div className="pb-steps">
          {contract || !sample.sold || trial != null ? (
            <button type="button" className="desk-step" onClick={talk}>
              {w.talk}
            </button>
          ) : (
            <>
              <CardStep
                label={w.changePlan}
                onClick={() =>
                  void navigate(
                    buyerAt(sample.plan === 'enterprise' ? 'compare_enterprise' : 'compare'),
                  )
                }
              />
              {sample.plan === 'enterprise' && sample.period === 'month' && (
                <button
                  type="button"
                  className="desk-step"
                  onClick={() => void navigate(buyerAt('yearly_ask'))}
                >
                  {w.switchYearly}
                </button>
              )}
            </>
          )}
        </div>
      )}
      {trial != null && manages && (
        <div role="status" aria-live="polite">
          {said != null && (
            <OnCard>
              {said === 'thanks'
                ? COMPARE_WORDS[lang].thanks
                : COMPARE_WORDS[lang].already(sentWhen(said.already, said.at, locale, lang))}
            </OnCard>
          )}
        </div>
      )}
    </Card>
  );
}

function StatusTag({
  sample,
  lang,
  word,
}: {
  sample: Sample;
  lang: Lang;
  word?: string | undefined;
}) {
  const status = statusOf(sample, lang);
  if (status == null) return null;

  return (
    <span className={status.shape === 'hourglass' ? 'pb-status is-trial' : 'pb-status'}>
      {status.shape === 'lock' || status.shape === 'hourglass' ? (
        <Glyph name={status.shape} size={13} weight={2.4} />
      ) : (
        <span className="pb-diamond" aria-hidden="true" />
      )}
      {word ?? status.word}
    </span>
  );
}

function statusOf(
  sample: Sample,
  lang: Lang,
): { shape: 'diamond' | 'lock' | 'hourglass'; word: string } | null {
  const words = A_WORDS[lang].status;
  if (sample.standing === 'read_only') return { shape: 'lock', word: words.readOnly };
  if (sample.standing === 'past_due')
    return { shape: 'diamond', word: sample.source === 'invoice' ? words.overdue : words.failed };
  if (sample.trialEnds != null) return { shape: 'hourglass', word: words.trial };

  return null;
}

function UsageRow({ row, lang }: { row: Row; lang: Lang }) {
  const w = A_WORDS[lang];
  const lines = [row.line, row.figure].filter((one) => one != null && one !== '');

  return (
    <li className="pb-row">
      <div className="pb-row-top">
        <span className="desk-row-name">{row.name}</span>
        {row.over != null && (
          <span className="pb-over">
            <span className="pb-diamond" aria-hidden="true" />
            {row.over === 'full' ? w.full : w.allUsed}
          </span>
        )}
      </div>
      {lines.map((line) => (
        <span key={line} className="pb-figure">
          {line}
        </span>
      ))}
      {row.parts != null && row.parts.length > 0 && (
        <ul className="pb-parts">
          {row.parts.map((part) => (
            <li key={part.key} className="pb-part">
              <span className="pb-part-name">{part.name}</span>
              <span className="pb-part-count">{part.count}</span>
            </li>
          ))}
        </ul>
      )}
      {row.meter != null && (
        <span className={row.over == null ? 'pb-meter' : 'pb-meter is-over'} aria-hidden="true">
          <span className={`pb-fill w${fillStep(row.meter.used, row.meter.of)}`} />
        </span>
      )}
      {row.rule != null && <RuleLine rule={row.rule} lang={lang} />}
    </li>
  );
}

function fillStep(used: number, of: number): number {
  return Math.min(20, Math.max(used > 0 ? 1 : 0, Math.floor((used / of) * 20)));
}

function RuleLine({ rule, lang }: { rule: Rule; lang: Lang }) {
  return (
    <span className="pb-rule">
      <span className={`pb-shape is-${rule}`} aria-hidden="true">
        {rule === 'waits' && (
          <>
            <span />
            <span />
          </>
        )}
      </span>
      {A_WORDS[lang].rules[rule]}
    </span>
  );
}

function Rise({ lang, locale }: { lang: Lang; locale: string }) {
  const rise = riseLines(lang, locale);

  return (
    <div className="pb-rise">
      <p>{rise.head}</p>
      <ul>
        {rise.units.map((unit) => (
          <li key={unit}>{unit}</li>
        ))}
      </ul>
    </div>
  );
}

/** sc-149077: Message rates for anyone who can read the page, beside the line while a loaded card raises a WhatsApp rate a send would be charged. */
function RatesOnCard({
  world,
  lang,
  locale,
  buttonRef,
  onOpen,
}: {
  world: World;
  lang: Lang;
  locale: string;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
}) {
  const w = RATES_WORDS[lang];
  const day = whatsAppRiseDay(world);

  return (
    <div className={day == null ? 'mr-on-card' : 'mr-on-card is-line'}>
      {day != null && <p>{w.whatsAppRise(formatLongDate(day, locale, ORG_ZONE))}</p>}
      <button ref={buttonRef} type="button" className="desk-text" onClick={onOpen}>
        {w.open}
      </button>
    </div>
  );
}

function MethodLines({ sample, lang }: { sample: Sample; lang: Lang }) {
  const w = A_WORDS[lang];
  if (sample.source === 'invoice')
    return (
      <>
        <p className="desk-line is-ink">{w.invoice}</p>
        <p className="desk-line">{w.invoiceNote}</p>
      </>
    );
  if (!sample.sold) return <p className="desk-line">{w.freeNeedsNone}</p>;
  if (sample.trialEnds != null) return <p className="desk-line">{w.trialNeedsNone}</p>;
  if (sample.method == null) return <p className="desk-line">{w.noMethod}</p>;
  const line = methodLine(sample.method, lang);

  return (
    <>
      {line != null && <p className="desk-line is-ink pb-method">{line}</p>}
      <p className="desk-line">{w.cardNote}</p>
    </>
  );
}

function Failed({ words, lang, onRetry }: { words: string; lang: Lang; onRetry: () => void }) {
  const w = A_WORDS[lang];

  return (
    <div className="pb-failed-in" role="alert">
      <span className="pb-diamond" aria-hidden="true" />
      <div className="desk-failed-words">
        <p className="desk-line is-ink">{words}</p>
        <p className="desk-line">{w.failedLine}</p>
        <TextAction label={w.tryAgain} onClick={onRetry} />
      </div>
    </div>
  );
}

function Bones() {
  return (
    <div className="desk-loading" aria-hidden="true">
      <span className="desk-sunk is-card" />
      {[0, 1, 2].map((card) => (
        <div key={card} className="desk-block pb-card">
          <span className="desk-sunk is-title b2" />
          {[1, 2, 3, 4].map((row) => (
            <span key={row} className={`desk-sunk is-line b${String(row)}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

function NoAccess({ lang, tell }: { lang: Lang; tell: Tell }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="desk-page">
      <div className="desk-column" role="alert">
        <TitleRow title={t('forbidden.title')} bell={<DemoBell tell={tell} />} />
        <p className="desk-line">{A_WORDS[lang].askOwner}</p>
        <TextAction label={t('forbidden.back')} onClick={() => void navigate('/demo/today')} />
      </div>
    </div>
  );
}
