import { legalPath } from './legal.ts';
import { TERMS_WORDS as W, termsName } from './termsAtFounding.ts';
import './termsAtFounding.css';

/** The one line founding adds over its button (sc-150522): the name set apart in ink, and Terms a link to /terms in a new tab. With no name, as on A few details, it reads your organisation (pm, #153042). */
export function TermsLine({ name = '', id }: { name?: string; id?: string }) {
  const named = termsName(name);

  return (
    <p className="tf-line" id={id}>
      {W.creating}
      {named == null ? W.yours : <span className="tf-name">{named}</span>}
      {W.accept}
      <a className="tf-terms" href={legalPath('terms')} target="_blank" rel="noreferrer">
        {W.terms}
        <span className="visually-hidden">{W.newTab}</span>
      </a>
      {W.after}
    </p>
  );
}
