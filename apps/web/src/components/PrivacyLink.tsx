import { useTranslation } from 'react-i18next';

import { currentLocale } from '../i18n/index.ts';
import { ExternalMark } from './ExternalMark.tsx';
import './privacyLink.css';

type Place = 'is-column' | 'is-card';

/** Privacy under a signed-out form's main button (sc-206779): a new tab, as on the guest's page (sc-48788), so what was typed stays; the address carries only the language. */
export function PrivacyLink({ className }: { className: Place }) {
  const { t } = useTranslation();

  return (
    <PrivacyAnchor
      className={className}
      href={`/privacy?lang=${currentLocale()}`}
      words={t('legal.privacy')}
      name={t('legal.privacyNewTab')}
    />
  );
}

export function PrivacyAnchor({
  className,
  href,
  words,
  name,
}: {
  className: Place;
  href: string;
  words: string;
  name: string;
}) {
  return (
    <a
      className={`privacy-link ${className}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name}
    >
      {words}
    </a>
  );
}

/** Privacy above a form's submit button (sc-23907), in a new tab so what was typed stays. */
export function FormPrivacyLink() {
  const { t } = useTranslation();

  return (
    <FormPrivacyAnchor
      href={`/privacy?lang=${currentLocale()}`}
      words={t('legal.privacy')}
      name={t('legal.privacyNewTab')}
    />
  );
}

export function FormPrivacyAnchor({
  href,
  words,
  name,
}: {
  href: string;
  words: string;
  name: string;
}) {
  return (
    <a
      className="link-button form-privacy"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name}
    >
      {words}
      <ExternalMark />
    </a>
  );
}
