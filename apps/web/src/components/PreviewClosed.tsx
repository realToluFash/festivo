import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { config } from '../config.ts';
import { pageTitle, usePageTitle } from '../pageTitle.ts';
import { useSessionState } from '../session.ts';
import { AuthPage } from './AuthPage.tsx';
import { HaveAccount } from './Onboarding.tsx';
import { SignupClosedSupport } from './SignupClosedContent.tsx';

/** A refused sign-in in preview; it takes focus as it appears, so mount it afresh for each refusal. */
export function PreviewRefusal({ address }: { address: string }) {
  const { t } = useTranslation();
  const notice = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => notice.current?.focus(), []);

  return (
    <div className="auth-notice" ref={notice} tabIndex={-1}>
      <p className="auth-notice-title">{t('signupClosed.title')}</p>
      <SignupClosedSupport address={address} />
    </div>
  );
}

export function PreviewResetContent({ address }: { address: string }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const title = t('signupClosed.title');
  usePageTitle(pageTitle(t, [title]));

  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <div className="signup-closed-heading">
      <h1 tabIndex={-1} ref={heading}>
        {title}
      </h1>
      <SignupClosedSupport address={address} />
    </div>
  );
}

/** Where every way to a password reset ends in preview, an emailed link included. */
export function PreviewResetPage() {
  const signedIn = useSessionState().status === 'signedIn';

  return (
    <AuthPage bare end={signedIn ? null : <HaveAccount />}>
      <PreviewResetContent address={config().supportAddress} />
    </AuthPage>
  );
}
