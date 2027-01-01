import { type ReactNode, useMemo } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

/** The product's own words from es.json, whatever language the device is in. */
export function InSpanish({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const spanish = useMemo(() => i18n.cloneInstance({ lng: 'es', initAsync: false }), [i18n]);

  return <I18nextProvider i18n={spanish}>{children}</I18nextProvider>;
}
