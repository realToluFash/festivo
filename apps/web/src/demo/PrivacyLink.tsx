import { FormPrivacyAnchor, PrivacyAnchor } from '../components/PrivacyLink.tsx';
import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { type LegalLang, legalPath } from './legal.ts';

const WORDS = { en, es, fr, pt };

/** The product's Privacy link (sc-206779), to the demo's own privacy page and in the language the page is shown in. */
export function PrivacyLink({
  lang = 'en',
  className,
}: {
  lang?: LegalLang;
  className: 'is-column' | 'is-card';
}) {
  const { privacy, privacyNewTab } = WORDS[lang].legal;

  return (
    <PrivacyAnchor
      className={className}
      href={legalPath('privacy', lang)}
      words={privacy}
      name={privacyNewTab}
    />
  );
}

export function FormPrivacyLink() {
  const { privacy, privacyNewTab } = WORDS.en.legal;

  return <FormPrivacyAnchor href={legalPath('privacy')} words={privacy} name={privacyNewTab} />;
}
