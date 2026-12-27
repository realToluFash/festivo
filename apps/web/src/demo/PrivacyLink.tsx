import { PrivacyAnchor } from '../components/PrivacyLink.tsx';
import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { ExternalMark } from './ExternalMark.tsx';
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

/** Privacy above a form's submit button (sc-23907): the same link, with a mark that shows the new tab before it is pressed. */
export function FormPrivacyLink() {
  const { privacy, privacyNewTab } = WORDS.en.legal;

  return (
    <a
      className="link-button demo-form-privacy"
      href={legalPath('privacy')}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={privacyNewTab}
    >
      {privacy}
      <ExternalMark />
    </a>
  );
}
