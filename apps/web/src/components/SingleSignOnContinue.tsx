import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { holdReturn } from '../heldReturn.ts';
import { offButton } from '../offButton.ts';
import type { SsoRequired } from '../session.ts';
import { leaveForSingleSignOn } from '../ssoSignIn.ts';

/** Required sign-on's way on from a door code or a staff link (sc-610), back to the same page signed in. */
export function SingleSignOnContinue({
  refusal,
  returnTo,
}: {
  refusal: SsoRequired;
  returnTo: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  async function leave(): Promise<void> {
    setLeaving(true);
    holdReturn(returnTo);
    if (await leaveForSingleSignOn(refusal.email).catch(() => false)) return;

    void navigate('/sign-in', { state: { ssoFailed: true } });
  }

  return (
    <div className="rd-providers">
      <button
        className="button button-primary rd-provider"
        type="button"
        aria-busy={leaving || undefined}
        {...offButton(leaving, { dim: false })}
        onClick={() => void leave()}
      >
        {t('signIn.ssoContinue', { provider: refusal.provider })}
      </button>
    </div>
  );
}
