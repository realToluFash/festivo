import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../components/Glyph.tsx';
import type { Card, CardRead, Read } from './supportBillingRead.ts';

export function Section({
  card,
  actions,
  children,
}: {
  card: Card;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <section className="sb-card" aria-labelledby={`sb-${card}`}>
      <div className="sb-head">
        <h2 id={`sb-${card}`} className="sb-title" tabIndex={-1}>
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
  return (
    <Section
      card={card}
      actions={state.kind === 'loaded' ? renderActions?.(state.value) : undefined}
    >
      {state.kind === 'loaded' ? (
        children(state.value)
      ) : (
        <CardState card={card} read={{ state, retry }} />
      )}
    </Section>
  );
}

export function DidNotLoad({ line, onRetry }: { line: string; onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="sb-failed" role="alert">
      <p className="sb-failed-line">
        <Glyph name="alert" size={18} weight={2.2} />
        {line}
      </p>
      <button type="button" className="button" onClick={onRetry}>
        {t('planAndBilling.tryAgain')}
      </button>
    </div>
  );
}

/** A card's read while it loads, or once it failed with Try again; nothing once it has loaded. */
export function CardState<T>({
  card,
  read: { state, retry },
}: {
  card: Card;
  read: { state: Read<T>; retry: () => void };
}) {
  const { t } = useTranslation();
  if (state.kind === 'loaded') return null;

  return (
    <>
      {state.kind === 'loading' ? (
        <p className="sb-none" role="status">
          {t(`support.billing.loading.${card}`)}
        </p>
      ) : state.kind === 'failed' ? (
        <DidNotLoad line={t(`support.billing.didNotLoad.${card}`)} onRetry={retry} />
      ) : null}
    </>
  );
}
