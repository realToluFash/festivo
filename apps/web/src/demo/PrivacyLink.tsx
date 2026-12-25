import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { type LegalLang, legalPath } from './legal.ts';
import './privacyLink.css';

const WORDS = { en, es, fr, pt };

/** Privacy under a signed-out form's main button (sc-206779): a new tab, as on the guest's page (sc-48788), so what was typed stays; the address says at most the language. */
export function PrivacyLink({
  lang = 'en',
  className,
}: {
  lang?: LegalLang;
  className: 'is-column' | 'is-card';
}) {
  const { privacy, privacyNewTab } = WORDS[lang].legal;

  return (
    <a
      className={`privacy-link ${className}`}
      href={legalPath('privacy', lang)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={privacyNewTab}
    >
      {privacy}
    </a>
  );
}
