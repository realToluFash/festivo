import { useLayoutEffect, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { pageTitle, usePageTitle } from '../pageTitle.ts';
import './signupClosed.css';

export function SignupClosedContent({ pricing, address }: { pricing: string; address: string }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const title = t('signupClosed.title');
  usePageTitle(pageTitle(t, [title]));

  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <>
      <div className="signup-closed-heading">
        <h1 tabIndex={-1} ref={heading}>
          {title}
        </h1>
        <p>
          {t('signupClosed.body')} {t('signupClosed.pricing')}
        </p>
      </div>
      <Link className="button button-primary signup-closed-pricing" to={pricing}>
        {t('signupClosed.button')}
      </Link>
      <SignupClosedSupport address={address} />
    </>
  );
}

export function SignupClosedSupport({ address }: { address: string }) {
  return (
    <p className="signup-closed-support">
      <Trans
        i18nKey="signupClosed.support"
        values={{ address }}
        components={{ email: <a href={`mailto:${address}`}>{address}</a> }}
      />
    </p>
  );
}
