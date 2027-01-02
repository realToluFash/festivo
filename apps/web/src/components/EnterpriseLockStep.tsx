import type { BillingPlan, Membership } from '@soirely/api-client';
import {
  type EnterpriseAsk,
  type LockedPage,
  enterpriseAskPress,
  lockStepOf,
} from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { PlanChangeLayers, usePlanChange } from '../routes/app/settings/PlanChangeSteps.tsx';
import { can, useSession } from '../session.ts';

import { Glyph } from './Glyph.tsx';
import { CardStep } from './SettingsParts.tsx';
import './EnterpriseLockStep.css';

/** The step at the foot of a locked Enterprise card (sc-72241): Contact Soirely about Enterprise for whoever can change the plan, Ask an owner for anyone else who can open the page. A card off Enterprise after being on it carries none. */
export function EnterpriseLockStep({ page }: { page: LockedPage }) {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;

  const step = lockStepOf(
    {
      billing: can(session, 'billing.manage'),
      manages: can(session, 'organisation.manage'),
    },
    'web',
  );

  if (step === 'contact') return <ContactStep organisation={organisation} />;
  if (step === 'ask') return <AskStep organisationId={organisation.id} page={page} />;

  return null;
}

/** Compare plans opens over the page with Enterprise's card in view; closing it puts the focus back on the step. */
function ContactStep({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const [plan, setPlan] = useState<BillingPlan | null>(null);
  const { change, changeButton } = usePlanChange({
    organisationId: organisation.id,
    plan,
    manages: true,
    refresh: useCallback(() => undefined, []),
    met: 'enterprise',
  });

  const open = () => {
    api.billingPlan(organisation.id).then(setPlan, () => undefined);
    change.compare();
  };

  return (
    <div className="el-step">
      <CardStep ref={changeButton} label={t('enterpriseLock.contact')} onClick={open} />
      <PlanChangeLayers organisation={organisation} plan={plan} change={change} />
    </div>
  );
}

/** Both regions are in the page before they fill, so each answer is announced; the focus moves to the line that replaces the button. */
function AskStep({ organisationId, page }: { organisationId: string; page: LockedPage }) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<EnterpriseAsk>({ now: 'ready' });
  const [pressAsk] = useState(() => enterpriseAskPress(setAsk));
  const said = useRef<HTMLParagraphElement>(null);
  const sending = ask.now === 'sending';
  const answered = ask.now === 'sent' || ask.now === 'asked';

  useEffect(() => {
    if (answered) said.current?.focus();
  }, [answered]);

  const press = () =>
    pressAsk(organisationId, page, (...asked) => api.askOwnersAboutEnterprise(...asked));

  return (
    <div className="el-step">
      {!answered && (
        <button
          type="button"
          className="desk-step"
          aria-busy={sending || undefined}
          onClick={sending ? undefined : press}
        >
          {t('limitReached.askOwner')}
        </button>
      )}
      <div role="alert" className="el-said-region">
        {ask.now === 'notSent' && (
          <p className="el-said is-broken">
            <Glyph name="alert" size={18} weight={2.2} />
            {t('limitReached.askNotSent')}
          </p>
        )}
        {ask.now === 'asked' && (
          <p ref={said} tabIndex={-1} className="el-said is-asked">
            <Glyph name="info" size={18} weight={2.2} />
            {t('enterpriseLock.asked', { count: ask.owners })}
          </p>
        )}
      </div>
      <div role="status" className="el-said-region">
        {ask.now === 'sent' && (
          <p ref={said} tabIndex={-1} className="el-said is-sent">
            <Glyph name="tick" size={18} weight={2.6} />
            {t('limitReached.askSent', { count: ask.owners })}
          </p>
        )}
      </div>
    </div>
  );
}
