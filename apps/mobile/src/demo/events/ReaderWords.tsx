import { type ReactNode, useMemo } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { withReaderLines } from './Reader.ts';

/** sc-111057: what is inside reads the reader's lines where the card would say the manager's. */
export function ReaderWords({ reads, children }: { reads: boolean; children: ReactNode }) {
  const { i18n } = useTranslation();
  const words = useMemo(() => withReaderLines(i18n), [i18n]);

  return reads ? <I18nextProvider i18n={words}>{children}</I18nextProvider> : children;
}
