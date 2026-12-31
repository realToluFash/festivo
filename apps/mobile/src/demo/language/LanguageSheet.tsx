import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  LanguagePicker,
  type RenderWithLanguageTrigger,
} from '../../components/LanguageChoice.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { languageStart, lineShown } from './languageSheetModel.ts';

export function DemoLanguageChoice({
  state,
  renderWithTrigger,
}: {
  state?: string | undefined;
  renderWithTrigger: RenderWithLanguageTrigger;
}) {
  const start = languageStart(state);
  const { i18n } = useTranslation();
  const [locale, setLocale] = useState(() => start.locale ?? currentLocale());
  const { kind } = useLayout();
  const [openedIn] = useState(kind);
  const t = i18n.getFixedT(locale);

  return (
    <LanguagePicker
      current={locale}
      words={{
        title: t('language.label'),
        line: lineShown(start.lineGoes, openedIn, kind) ? t('language.follows') : '',
        done: t('countryPicker.close'),
        nameOf: (code) => t(`languageNames.${code}`),
      }}
      initiallyOpen={start.open}
      forceUnder={start.doneUnder}
      onChoose={setLocale}
      renderWithTrigger={renderWithTrigger}
      keepFocusOnTurn
    />
  );
}
