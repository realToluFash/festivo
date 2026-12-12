import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import './termsLine.css';

/** The line over the button that founds an organisation (sc-150522): the name set apart in ink, and Terms opening /terms in a new tab. With no name, as on A few details, it reads your organisation. */
export function TermsLine({ id, organisation }: { id: string; organisation?: string }) {
  const terms = <TermsLink />;

  return (
    <p className="tf-line" id={id}>
      {organisation == null ? (
        <Trans i18nKey="termsAtFounding.yours" components={{ terms }} />
      ) : (
        <Trans
          i18nKey="termsAtFounding.named"
          values={{ organisation }}
          components={{ name: <span className="tf-name" />, terms }}
        />
      )}
    </p>
  );
}

function TermsLink({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();

  return (
    <a className="tf-terms" href="/terms" target="_blank" rel="noreferrer">
      {children}
      <span className="visually-hidden"> {t('termsAtFounding.newTab')}</span>
    </a>
  );
}
