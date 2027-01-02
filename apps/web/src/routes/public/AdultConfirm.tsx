import { useTranslation } from 'react-i18next';

import { ADULT_ID } from './redeemEntry.ts';
import { Says } from './RedeemPhone.tsx';

/** The required 18-or-older box over Send code, for anyone signing in from a staff link or a door code (sc-206778): never ticked in advance. */
export function AdultConfirm({
  on,
  wrong,
  busy,
  onChange,
}: {
  on: boolean;
  wrong: boolean;
  busy: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t } = useTranslation();

  return (
    <div>
      <label className="rd-adult">
        <input
          id={ADULT_ID}
          type="checkbox"
          required
          checked={on}
          aria-invalid={wrong}
          aria-describedby={wrong ? `${ADULT_ID}-line` : undefined}
          onChange={(event) => {
            if (!busy) onChange(event.target.checked);
          }}
        />
        <span>{t('staffAge.confirm')}</span>
      </label>
      <Says id={`${ADULT_ID}-line`} alert>
        {wrong ? t('staffAge.blank') : null}
      </Says>
    </div>
  );
}
