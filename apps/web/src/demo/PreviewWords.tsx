import { type ReactNode, useMemo } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { TransferDialog } from './GeneralDialogs.tsx';
import { type Candidate, transferWordsIn } from './general.ts';
import { previewWords } from './previewWords.ts';
import { pageLangOf } from './pricing.ts';

/** A Settings dialog as the site in preview says it, in the address's `lang`; the page behind stays in English (sc-202137). */
export function PreviewWords({ children }: { children: ReactNode }) {
  const [params] = useSearchParams();
  const lang = pageLangOf(params.get('lang') ?? 'en');
  const words = useMemo(() => previewWords(lang), [lang]);

  return (
    <I18nextProvider key={lang} i18n={words}>
      {children}
    </I18nextProvider>
  );
}

export function PreviewTransferDialog(props: {
  picked: boolean;
  wrong: boolean;
  candidates: readonly Candidate[];
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const { t } = useTranslation();

  return <TransferDialog {...props} words={transferWordsIn(t)} />;
}
