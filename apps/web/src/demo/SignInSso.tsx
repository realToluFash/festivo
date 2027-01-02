import type { TFunction } from 'i18next';
import { Link } from 'react-router';

import { offButton } from '../offButton.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { BREAK_GLASS_PATH, SIGN_IN_SSO as S } from './singleSignOn.ts';

/** Continue to the provider in place of the password, and what the demo does once it is pressed. */
export function SsoHandoff({
  t,
  busy,
  gone,
  onAnother,
}: {
  t: TFunction;
  busy: boolean;
  gone: boolean;
  onAnother: () => void;
}) {
  return (
    <>
      <p className="demo-text">{t('signIn.ssoLine', S.names)}</p>
      <button className="button button-primary demo-wide" type="submit" {...offButton(busy)}>
        {t('signIn.ssoContinue', S.names)}
      </button>
      {gone && <SsoGone />}
      <button className="link-button demo-link" type="button" onClick={onAnother}>
        {t('signIn.ssoAnother')}
      </button>
    </>
  );
}

export function SsoGone() {
  return (
    <DemoOnly>
      <p lang="en">{S.demoGone}</p>
      <Link className="button" lang="en" to="/demo/today">
        {S.back}
      </Link>
    </DemoOnly>
  );
}

/** Required sign-on refused the password, Google or Apple: the way through the provider instead. */
export function SsoRefusedStep({
  t,
  gone,
  onGo,
}: {
  t: TFunction;
  gone: boolean;
  onGo: () => void;
}) {
  return (
    <div className="demo-buttons">
      <button className="button button-primary demo-wide" type="button" onClick={onGo}>
        {t('signIn.ssoContinue', S.names)}
      </button>
      {gone && <SsoGone />}
    </div>
  );
}

export function BreakGlassControl() {
  return (
    <p className="demo-switch">
      {S.ownerStill}{' '}
      <Link className="link-button demo-link" to={BREAK_GLASS_PATH}>
        {S.seeEmail}
      </Link>
    </p>
  );
}
