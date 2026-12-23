import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  LanguagePicker,
  type RenderWithLanguageTrigger,
} from '../../components/LanguageChoice.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { languageStart } from './languageSheetModel.ts';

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
  const t = i18n.getFixedT(locale);

  return (
    <LanguagePicker
      current={locale}
      words={{
        title: t('language.label'),
        line: t('language.follows'),
        done: t('countryPicker.close'),
        nameOf: (code) => t(`languageNames.${code}`),
      }}
      initiallyOpen={start.open}
      forceUnder={start.doneUnder}
      onChoose={setLocale}
      renderWithTrigger={renderWithTrigger}
    />
  );
}
