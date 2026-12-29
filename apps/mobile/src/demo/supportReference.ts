/** The refused response's `correlationId` the demo stands in with: a UUID v4, as `CorrelationIdListener` issues. */
export const SAMPLE_CORRELATION_ID = '7c9e6679-7425-40de-944b-e07fa1b2c3d4';

const LAST_EIGHT = /^[0-9a-f]{8}$/i;

/** What support can search by: the id's last eight characters, in capitals, as two groups of four (sc-138902). No id, or a tail that is not eight hex characters, gives no reference at all. */
export function referenceOf(correlationId: string | null | undefined): string | null {
  if (correlationId == null) return null;

  const tail = correlationId.trim().slice(-8);
  if (!LAST_EIGHT.test(tail)) return null;

  const upper = tail.toUpperCase();

  return `${upper.slice(0, 4)}-${upper.slice(4)}`;
}

export interface ReferenceWords {
  reference: string;
  copy: string;
  copied: string;
}

/** The three words in each language; l10n settles them when the product's screens take them. */
export const REFERENCE_WORDS: Readonly<Record<'en' | 'es' | 'fr' | 'pt', ReferenceWords>> = {
  en: { reference: 'Reference', copy: 'Copy reference', copied: 'Copied' },
  es: { reference: 'Referencia', copy: 'Copiar referencia', copied: 'Copiada' },
  fr: { reference: 'Référence', copy: 'Copier la référence', copied: 'Copiée' },
  pt: { reference: 'Referência', copy: 'Copiar referência', copied: 'Copiada' },
};

export function referenceWords(language: string | undefined): ReferenceWords {
  const base = (language ?? 'en').slice(0, 2).toLowerCase();

  return base === 'es' || base === 'fr' || base === 'pt'
    ? REFERENCE_WORDS[base]
    : REFERENCE_WORDS.en;
}
