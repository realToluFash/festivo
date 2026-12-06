import { type ReactNode, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { LayersContext, useDeskLayers } from '../../../layers.ts';

/** Messages and its waiting frame both stand in this one shell, so swapping one for the other moves nothing on the page (sc-130910). */
export function MessagesFrame({
  root,
  busy = false,
  actions,
  notice,
  list,
  pane,
  children,
}: {
  root?: RefObject<HTMLDivElement | null>;
  busy?: boolean;
  actions?: ReactNode;
  notice?: ReactNode;
  list: ReactNode;
  pane: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div ref={root} className="desk ev desk-page ev-msgs">
        <div className="mg" inert={covered} aria-busy={busy || undefined}>
          <section className="mg-list" aria-labelledby={titleId}>
            <div className="mg-list-top">
              <h1 id={titleId} className="mg-title" tabIndex={-1} data-focus="title">
                {t('eventNav.messages')}
              </h1>
              {actions}
            </div>
            {notice}
            <div className="mg-list-body">{list}</div>
          </section>
          <section className="mg-pane">{pane}</section>
          {children}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}
