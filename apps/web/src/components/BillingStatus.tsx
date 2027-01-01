import { type Membership } from '@soirely/api-client';
import {
  type EventPhase,
  type ReadOnlyRecovery,
  type ReadOnlyRefusal,
  billingBannerOf,
  readOnlyRecoveryOf,
  readOnlyWayPastOf,
  roleHolds,
  runsNormally,
} from '@soirely/domain';
import { type MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { openHostedCheckout } from '../paddle.ts';
import { useSessionState } from '../session.ts';

import { Glyph } from './Glyph.tsx';
import { recoveryFollowed } from './recoveryFollowed.ts';
import { Dialog } from './SettingsParts.tsx';
import './ruleNotices.css';
import './LimitRefusal.css';
import './BillingStatus.css';

const LEAVES_MS = 200;

/** The organisation worked in, or null outside the signed-in tree, where a demo or a test may draw these parts. */
function useOrganisation(): Membership | null {
  const state = useSessionState();

  return state.status === 'signedIn' ? state.session.organisation : null;
}

function holds(organisation: Membership | null, permission: string): boolean {
  return organisation != null && roleHolds(organisation, permission);
}

/** The two lines when the provider's page does not open: an alert region of its own beside its button, with no button, since Update payment method is the retry. */
function NotOpened({ shown, boxed = false }: { shown: boolean; boxed?: boolean }) {
  const { t } = useTranslation();
  const words = (
    <div className="rn-words">
      <p className="rn-title">{t('planAndBilling.notOpened')}</p>
      <p className="rn-body">{t('planAndBilling.notOpenedLine')}</p>
    </div>
  );

  return (
    <div
      className={boxed ? 'ro-not-opened rn-box is-attention' : 'ro-not-opened is-in-banner'}
      role="alert"
    >
      {shown &&
        (boxed ? (
          <>
            <span className="rn-mark" aria-hidden="true" />
            {words}
          </>
        ) : (
          words
        ))}
    </div>
  );
}

/** Update payment method opens the provider's hosted page as Plan and billing's Update does (sc-3934); when it does not open, its two lines show beside it, and the button stays as the retry and keeps the focus. */
function UpdatePaymentMethod({ look }: { look: 'banner' | 'refusal' }) {
  const { t } = useTranslation();
  const organisationId = useOrganisation()?.id;
  const button = useRef<HTMLButtonElement>(null);
  const [opening, setOpening] = useState(false);
  const [notOpened, setNotOpened] = useState(false);

  const open = () => {
    if (opening || organisationId == null) return;
    setOpening(true);
    setNotOpened(false);
    api
      .paymentMethodCheckout(organisationId)
      .then((transactionId) => openHostedCheckout(transactionId, () => button.current?.focus()))
      .catch(() => {
        setNotOpened(true);
        button.current?.focus();
      })
      .finally(() => setOpening(false));
  };

  if (look === 'banner')
    return (
      <>
        <button ref={button} type="button" className="desk-step" onClick={open}>
          {t('readOnly.update')}
        </button>
        <NotOpened shown={notOpened} />
      </>
    );

  return (
    <>
      <div className="lr-plan">
        <button ref={button} type="button" className="button button-primary" onClick={open}>
          <span className="button-label">{t('readOnly.update')}</span>
        </button>
      </div>
      <NotOpened shown={notOpened} boxed />
    </>
  );
}

/** For billing.manage only, in place of Update payment method, which has nothing to update once the contract has ended (sc-222725). */
function recoveryFor(organisation: Membership | null): ReadOnlyRecovery | null {
  return organisation != null && holds(organisation, 'billing.manage')
    ? readOnlyRecoveryOf(organisation)
    : null;
}

const PLAN_AND_BILLING = '/app/settings/plan-and-billing';

function RecoveryLinks({
  look,
  recovery,
}: {
  look: 'banner' | 'refusal';
  recovery: ReadOnlyRecovery;
}) {
  const { t } = useTranslation();
  const id = useId();
  // A link opened in another tab leaves this page, and what is typed on it, as it is.
  const follow = (click: MouseEvent) => {
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
    recoveryFollowed();
  };

  return (
    <div className={`ro-recover is-${look}`}>
      <Link
        className={look === 'banner' ? 'desk-step' : 'button button-primary'}
        to={`${PLAN_AND_BILLING}#invoices-and-payments`}
        onClick={follow}
      >
        {t('planAndBilling.taxInvoices.invoices')}
      </Link>
      {recovery.plans && (
        <div className="ro-recover-plan">
          <Link
            className={look === 'banner' ? 'desk-step' : 'button'}
            to={`${PLAN_AND_BILLING}?plans=compare`}
            aria-describedby={`${id}-guidance`}
            onClick={follow}
          >
            {t('planAndBilling.compare.title')}
          </Link>
          <p id={`${id}-guidance`} className="desk-line is-ink">
            {t('readOnly.planGuidance')}
          </p>
        </div>
      )}
    </div>
  );
}

/** sc-3937: past due and read-only above every web page, for billing.read; billing.manage also gets Update payment method. It cannot be closed, and fades once paid. */
export function BillingBanner() {
  const { t } = useTranslation();
  const organisation = useOrganisation();
  const recovery = recoveryFor(organisation);
  const said =
    organisation == null
      ? null
      : billingBannerOf(
          organisation.subscription,
          { name: organisation.name, timezone: organisation.timezone },
          {
            read: holds(organisation, 'billing.read'),
            manage: holds(organisation, 'billing.manage'),
          },
          t,
          dateLocale(),
          organisation.overdueInvoice ?? null,
        );
  const banner = said == null ? null : { ...said, recovery };
  const [shown, setShown] = useState(banner);
  const [leaving, setLeaving] = useState(false);

  if (
    banner != null &&
    (shown?.words !== banner.words ||
      shown.update !== banner.update ||
      shown.recovery?.plans !== banner.recovery?.plans)
  ) {
    setShown(banner);
    setLeaving(false);
  }
  if (banner == null && shown != null && !leaving) setLeaving(true);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, LEAVES_MS);

    return () => window.clearTimeout(timer);
  }, [leaving]);

  if (shown == null) return null;

  return (
    <div
      className={
        leaving ? 'rn-box is-attention ro-banner is-leaving' : 'rn-box is-attention ro-banner'
      }
    >
      <span className="rn-mark" aria-hidden="true" />
      <div className="rn-main ro-banner-main">
        <p className="ro-banner-words" role="status">
          {shown.words}
        </p>
        {shown.recovery != null ? (
          <RecoveryLinks look="banner" recovery={shown.recovery} />
        ) : (
          shown.update && <UpdatePaymentMethod look="banner" />
        )}
      </div>
    </div>
  );
}

/** Beside a live event's Live or Happening now tag while its organisation is read-only, for everyone who can see the event. */
export function RunningNormally({
  phase,
  as: Shape = 'span',
}: {
  phase: EventPhase;
  as?: 'span' | 'li';
}) {
  const { t } = useTranslation();
  const status = useOrganisation()?.subscription.status ?? 'active';
  const [was, setWas] = useState(false);
  const runs = runsNormally(status, phase);

  if (runs && !was) setWas(true);

  useEffect(() => {
    if (runs || !was) return;
    const timer = window.setTimeout(() => setWas(false), LEAVES_MS);

    return () => window.clearTimeout(timer);
  }, [runs, was]);

  if (!runs && !was) return null;

  return (
    <Shape className={runs ? 'desk-tag ro-running' : 'desk-tag ro-running is-leaving'}>
      <Glyph name="shield" size={13} weight={2.4} />
      {t('readOnly.running')}
    </Shape>
  );
}

/** sc-3930's parts in its order over the page the work was refused on: what happened, what is safe, the way past, and the one way back, which leaves the work as it was. */
export function ReadOnlyRefusalDialog({
  refusal,
  onBack,
}: {
  refusal: ReadOnlyRefusal;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const organisation = useOrganisation();
  const recovery = recoveryFor(organisation);
  const pays =
    recovery == null && readOnlyWayPastOf(holds(organisation, 'billing.manage'), 'web') === 'pay';

  return (
    <Dialog title={refusal.title} verb={null} cancel={false} onDismiss={onBack} onConfirm={onBack}>
      <div className={pays ? 'lr lr-hard-limit' : 'lr lr-hard-limit ro-refusal'}>
        <p className="lr-safe">
          <Glyph name="shield" size={16} weight={2.2} />
          {refusal.safe}
        </p>
        {recovery != null ? (
          <RecoveryLinks look="refusal" recovery={recovery} />
        ) : pays ? (
          <div className="ro-way-past">
            <UpdatePaymentMethod look="refusal" />
          </div>
        ) : (
          <p className="desk-line is-ink">{t('readOnly.ask')}</p>
        )}
        <div className="lr-back">
          <button type="button" className="button" onClick={onBack}>
            <span className="button-label">{refusal.back}</span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}
