import type { BillingCredits, CreditPack } from '@soirely/api-client';
import { formatLongDate } from '@soirely/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { CardLedger } from './CreditLines.tsx';
import { MessageRates } from './MessageRates.tsx';
import { openHostedCheckout } from '../../../paddle.ts';
import { money, riseLines } from './planAndBilling.ts';
import { type PackPurchase, keepPackPurchases, readPackPurchases } from './packPurchases.ts';
import { SLOW_AFTER_MS } from './planPayment.ts';

const POLL_MS = 3000;

/** Credits' card (sc-3934) with Add credits and its packs for billing.manage (sc-3932), as the web demo's /demo/settings/plan-and-billing draws them. */
export function CreditsCard({
  organisationId,
  organisation,
  country,
  sharedBy,
  credits,
  manages,
  locale,
  refresh,
  onNotOpened,
}: {
  organisationId: string;
  organisation: string;
  /** The organisation's, which Message rates opens on (sc-149077). */
  country: string;
  /** How many organisations the billing account pays for (sc-3944); with more than one the included line names this one. */
  sharedBy: number;
  credits: BillingCredits;
  manages: boolean;
  locale: string;
  refresh: () => void;
  onNotOpened: (notOpened: boolean) => void;
}) {
  const { t } = useTranslation();
  const rise = riseLines(credits, t, locale);
  const packsId = useId();
  const [packsOpen, setPacksOpen] = useState(false);
  const [notAdded, setNotAdded] = useState(false);
  const [opening, setOpening] = useState(false);
  const [waits, setWaits] = useState<PackPurchase[]>(() => readPackPurchases(organisationId));
  const [now, setNow] = useState(() => Date.now());
  const [said, setSaid] = useState('');
  const bought = useRef<number | null>(null);
  const pills = useRef<(HTMLButtonElement | null)[]>([]);
  const pressed = useRef(0);
  const disclosure = useRef<HTMLButtonElement>(null);
  const [rates, setRates] = useState(false);
  const ratesOpener = useRef<HTMLButtonElement | null>(null);
  const openRates = (event: { currentTarget: HTMLButtonElement }) => {
    ratesOpener.current = event.currentTarget;
    setRates(true);
  };
  const [seen, setSeen] = useState(() => new Set(credits.lines.map((line) => line.key)));
  const [dropped, setDropped] = useState<string | null>(null);

  // A line that arrives with a re-read drops in at the top, as the demo's bought line does.
  if (credits.lines.some((line) => !seen.has(line.key))) {
    const top = credits.lines[0];
    setDropped(top != null && !seen.has(top.key) ? top.key : null);
    setSeen(new Set([...seen, ...credits.lines.map((line) => line.key)]));
  }

  const waitsFor = (next: PackPurchase[]) => {
    keepPackPurchases(organisationId, next);
    setWaits(next);
  };

  useEffect(() => {
    if (waits.length === 0) return;
    let live = true;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      for (const wait of waits)
        api.creditPackStatus(organisationId, wait.transactionId).then(
          (status) => {
            if (!live || status === 'waiting') return;
            const left = readPackPurchases(organisationId).filter(
              (one) => one.transactionId !== wait.transactionId,
            );
            keepPackPurchases(organisationId, left);
            setWaits(left);
            if (status === 'bought') {
              bought.current = (bought.current ?? 0) + wait.credits;
              refresh();
            } else {
              setNotAdded(true);
              setPacksOpen(true);
            }
          },
          () => undefined,
        );
    }, POLL_MS);

    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [waits, organisationId, refresh]);

  // Said once, when the card has read the balance the bought credits went into.
  useEffect(() => {
    if (bought.current == null) return;
    const added = bought.current;
    bought.current = null;
    setSaid(t('planAndBilling.packs.boughtSaid', { bought: added, count: credits.balance }));
  }, [credits.balance, t]);

  const buy = (pack: CreditPack, index: number) => {
    if (opening) return;
    pressed.current = index;
    setOpening(true);
    setNotAdded(false);
    onNotOpened(false);
    let paid = false;
    api
      .creditPackCheckout(organisationId, pack.credits)
      .then((transactionId) =>
        openHostedCheckout(
          transactionId,
          () => {
            if (paid) {
              disclosure.current?.focus();

              return;
            }
            setNotAdded(true);
            pills.current[pressed.current]?.focus();
          },
          () => {
            paid = true;
            const paidAt = Date.now();
            setNow(paidAt);
            setPacksOpen(false);
            waitsFor([
              ...readPackPurchases(organisationId),
              { transactionId, credits: pack.credits, paidAt },
            ]);
          },
        ),
      )
      .catch(() => {
        onNotOpened(true);
        pills.current[index]?.focus();
      })
      .finally(() => setOpening(false));
  };

  return (
    <>
      <p className="pb-balance" aria-busy={waits.length > 0 || undefined}>
        {t('planAndBilling.balance', { count: credits.balance })}
      </p>
      <p className="desk-line">
        {sharedBy > 1
          ? t('planAndBilling.account.includes', {
              organisation,
              count: credits.includedEachPeriod,
            })
          : t('planAndBilling.eachPeriod', { count: credits.includedEachPeriod })}
      </p>
      {rise != null && (
        <div className="pb-rise">
          <p>{rise.head}</p>
          <ul>
            {rise.units.map((unit) => (
              <li key={unit}>{unit}</li>
            ))}
          </ul>
        </div>
      )}
      <div className={credits.whatsAppRise == null ? 'mr-on-card' : 'mr-on-card is-line'}>
        {credits.whatsAppRise != null && (
          <p>
            {t('planAndBilling.rates.whatsAppRise', {
              date: formatLongDate(credits.whatsAppRise, locale, credits.timeZone),
            })}
          </p>
        )}
        <button type="button" className="desk-text" onClick={openRates}>
          {t('planAndBilling.rates.open')}
        </button>
      </div>
      <div className="pb-waits" role="status">
        {waits.map((wait) => {
          const slow = now - wait.paidAt >= SLOW_AFTER_MS;

          return (
            <div key={wait.transactionId} className="pb-inset pb-pack-wait">
              {slow ? (
                <Glyph name="clock" size={18} weight={2.2} />
              ) : (
                <span className="pending-spinner" aria-hidden="true" />
              )}
              <div className="pb-inset-words">
                {slow ? (
                  <>
                    <p>{t('planAndBilling.compare.slow')}</p>
                    <p className="pb-inset-under">{t('planAndBilling.compare.slowEmail')}</p>
                  </>
                ) : (
                  <p>{t('planAndBilling.packs.buying', { count: wait.credits })}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="desk-unseen" role="status">
        {said}
      </p>
      {manages && credits.packs.length > 0 && (
        <>
          <button
            ref={disclosure}
            type="button"
            className="desk-text pb-disclosure"
            aria-expanded={packsOpen}
            aria-controls={packsId}
            onClick={() => setPacksOpen((open) => !open)}
          >
            {t('planAndBilling.packs.addCredits')}
            <Glyph
              name="chevdown"
              size={16}
              weight={2.4}
              className={packsOpen ? 'pb-chevron is-open' : 'pb-chevron'}
            />
          </button>
          <div id={packsId} className="pb-packs" hidden={!packsOpen}>
            <div className="pb-not-added" role="status">
              {notAdded && (
                <div className="pb-inset">
                  <span className="pb-dash" aria-hidden="true">
                    –
                  </span>
                  <p>{t('planAndBilling.packs.notAdded')}</p>
                </div>
              )}
            </div>
            <ul className="pb-pills">
              {credits.packs.map((pack, index) => (
                <li key={pack.credits}>
                  <button
                    ref={(node) => {
                      pills.current[index] = node;
                    }}
                    type="button"
                    className="pb-pill"
                    aria-disabled={opening || undefined}
                    onClick={() => buy(pack, index)}
                  >
                    <span className="pb-pill-credits">
                      {t('planAndBilling.packs.pack', { count: pack.credits })}
                    </span>
                    <span>{money(pack.price, credits.currency, locale)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="mr-on-card">
              <p className="pb-note mr-note">
                {t('planAndBilling.packs.packsNote')} {t('planAndBilling.rates.packsCountry')}
              </p>
              <button type="button" className="desk-text" onClick={openRates}>
                {t('planAndBilling.rates.open')}
              </button>
            </div>
          </div>
        </>
      )}
      <CardLedger
        lines={credits.lines}
        more={credits.more}
        timeZone={credits.timeZone}
        locale={locale}
        dropped={dropped}
      />
      {rates && (
        <MessageRates
          organisationId={organisationId}
          country={country}
          locale={locale}
          onClose={() => {
            setRates(false);
            requestAnimationFrame(() => ratesOpener.current?.focus());
          }}
        />
      )}
    </>
  );
}
