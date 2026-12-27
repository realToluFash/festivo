import { ApiError, type Provider, ProviderCancelled } from '@soirely/api-client';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

import { goToClosedSignup, isSignupClosed } from '../../signupClosed.ts';
import { Pending } from '../../components/Pending.tsx';
import {
  PROVIDER_NAMES,
  type ReturnPurpose,
  finishProviderSignIn,
  keepProviderReturn,
  returnPurpose,
} from '../../providerSignIn.ts';
import { isPreviewRefusal } from '../../sitePreview.ts';
import { ssoRequiredBy } from '../../session.ts';
import { landAfterSignIn } from '../../signedIn.ts';

const BACK_TO: Record<ReturnPurpose['kind'], string> = {
  prove: '/app/account/security',
  link: '/app/account/security',
  signOutOthers: '/app/account/security',
  makePrimary: '/app/account',
  makeOwner: '/app/settings/members',
  transfer: '/app/settings',
  deleteAccount: '/delete-account',
};

/** Where a provider sends the person back: signed in and on to where the account belongs, or back to sign-in. */
export function OAuthCallback({ provider }: { provider: Provider }) {
  const navigate = useNavigate();
  const started = useRef(false);

  useEffect(() => {
    // The attempt is spent on first use, so a second run would only ever fail.
    if (started.current) return;
    started.current = true;

    // A trip Settings started, to confirm it is you or to choose the account to link: it finishes where it began.
    const purpose = returnPurpose(provider);
    if (purpose != null) {
      keepProviderReturn(provider, window.location.href);
      navigate(BACK_TO[purpose.kind], { replace: true });

      return;
    }

    finishProviderSignIn(provider, window.location.href)
      .then((outcome) => landAfterSignIn(outcome, navigate))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.is('account_being_deleted')) return;

        if (isSignupClosed(error)) {
          goToClosedSignup(navigate);
          return;
        }

        if (isPreviewRefusal(error)) {
          navigate('/sign-in', { replace: true, state: { notOpen: true } });
          return;
        }

        const ssoRequired = error instanceof ApiError ? ssoRequiredBy(error.problem) : undefined;
        if (ssoRequired != null) {
          navigate('/sign-in', { replace: true, state: { ssoRequired } });
          return;
        }

        navigate(
          error instanceof ProviderCancelled
            ? '/sign-in'
            : `/sign-in?provider-failed=${PROVIDER_NAMES[provider]}`,
          { replace: true },
        );
      });
  }, [navigate, provider]);

  return <Pending />;
}
