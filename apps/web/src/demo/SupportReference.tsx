import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../components/Glyph.tsx';
import { copyText } from './settings.ts';
import { referenceWords } from './supportReference.ts';

/** Under a refusal that sends the person to Soirely support: Reference and its eight characters, which select as text, then Copy reference, which turns into a ticked Copied said politely (sc-138902). No reference, no line. `desk` gives the control Settings' text action; the sign-in pages take their link button. */
export function SupportReference({
  reference,
  desk = false,
}: {
  reference: string | null;
  desk?: boolean;
}) {
  const { i18n } = useTranslation();
  const words = referenceWords(i18n.language);
  const [copied, setCopied] = useState(false);
  const [presses, setPresses] = useState(0);

  if (reference == null) return null;

  return (
    <div className="demo-reference">
      <p className="demo-reference-line">
        <span className="demo-reference-label">{words.reference}</span>{' '}
        <span className="demo-reference-code">{reference}</span>
      </p>
      <button
        type="button"
        className={desk ? 'desk-text' : 'link-button demo-link demo-reference-copy'}
        onClick={() =>
          void copyText(reference).then(
            () => {
              setCopied(true);
              setPresses((n) => n + 1);
            },
            () => setCopied(false),
          )
        }
      >
        <Glyph name={copied ? 'tick' : 'copy'} size={17} weight={2.3} />
        {copied ? words.copied : words.copy}
      </button>
      <span className="visually-hidden" role="status">
        <span key={presses}>{copied ? words.copied : ''}</span>
      </span>
    </div>
  );
}
