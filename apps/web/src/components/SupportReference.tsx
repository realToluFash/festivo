import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from './Glyph.tsx';
import './SupportReference.css';

/** Under a refusal that sends the person to Soirely support: Reference and its eight characters, selectable, then Copy reference, which turns into a ticked Copied said politely (sc-138902). No reference, no line. `desk` gives the control Settings' text action; the sign-in pages take their link button. */
export function SupportReference({
  reference,
  desk = false,
}: {
  reference: string | null;
  desk?: boolean;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [presses, setPresses] = useState(0);

  if (reference == null) return null;

  function copy(code: string): void {
    if (navigator.clipboard == null) return;

    navigator.clipboard.writeText(code).then(
      () => {
        setCopied(true);
        setPresses((n) => n + 1);
      },
      () => setCopied(false),
    );
  }

  return (
    <div className="support-reference">
      <p className="support-reference-line">
        <span className="support-reference-label">{t('supportReference.label')}</span>{' '}
        <span className="support-reference-code">{reference}</span>
      </p>
      <button
        type="button"
        className={desk ? 'desk-text' : 'link-button support-reference-copy'}
        onClick={() => copy(reference)}
      >
        <Glyph name={copied ? 'tick' : 'copy'} size={17} weight={2.3} />
        {copied ? t('supportReference.copied') : t('supportReference.copy')}
      </button>
      <span className="visually-hidden" role="status">
        <span key={presses}>{copied ? t('supportReference.copied') : ''}</span>
      </span>
    </div>
  );
}
