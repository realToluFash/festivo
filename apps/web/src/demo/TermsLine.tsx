import { TERMS_HREF, TERMS_WORDS as W, termsName } from './termsAtFounding.ts';
import './termsAtFounding.css';

/** The one line founding adds over its button (sc-150522): the name set apart in ink, and Terms a link to /terms in a new tab. */
export function TermsLine({ name, id }: { name: string; id?: string }) {
  const named = termsName(name);

  return (
    <p className="tf-line" id={id}>
      {W.creating}
      {named == null ? W.yours : <span className="tf-name">{named}</span>}
      {W.accept}
      <a className="tf-terms" href={TERMS_HREF} target="_blank" rel="noopener">
        {W.terms}
        <span className="visually-hidden">{W.newTab}</span>
      </a>
      {W.after}
    </p>
  );
}
