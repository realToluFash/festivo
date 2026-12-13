import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../components/Glyph.tsx';
import type { Card, CardRead } from './supportBillingRead.ts';

export function Section({
  card,
  actions,
  children,
}: {
  card: Card | 'overrides';
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <section className="sb-card" aria-labelledby={`sb-${card}`}>
      <div className="sb-head">
        <h2 id={`sb-${card}`} className="sb-title">
          {t(`support.billing.sections.${card}`)}
        </h2>
        {actions != null && <div className="sb-actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function CardOf<T>({
  card,
  read: { state, retry },
  renderActions,
  children,
}: {
  card: Card;
  read: CardRead<T>;
  /** In the card's head once it has loaded, as Credits' Grant credits… is. */
  renderActions?: (value: T) => ReactNode;
  children: (value: T) => ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <Section
      card={card}
      actions={state.kind === 'loaded' ? renderActions?.(state.value) : undefined}
    >
      {state.kind === 'loading' ? (
        <p className="sb-none" role="status">
          {t(`support.billing.loading.${card}`)}
        </p>
      ) : state.kind === 'failed' ? (
        <div className="sb-failed" role="alert">
          <p className="sb-failed-line">
            <Glyph name="alert" size={18} weight={2.2} />
            {t(`support.billing.didNotLoad.${card}`)}
          </p>
          <button type="button" className="button" onClick={retry}>
            {t('planAndBilling.tryAgain')}
          </button>
        </div>
      ) : (
        children(state.value)
      )}
    </Section>
  );
}
