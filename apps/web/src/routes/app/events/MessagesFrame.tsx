import { type ReactNode, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { useOnePane } from './messagesOnePane.ts';
import { PaneBell } from './MessagesBellRow.tsx';

/** Messages and its waiting frame both stand in this one shell, so swapping one for the other moves nothing on the page (sc-130910). From 641 to 1023 px it is one pane, the list or what is open under ‹ Messages (sc-131250). */
export function MessagesFrame({
  root,
  listBody,
  busy = false,
  open = false,
  onBack,
  actions,
  notice,
  moved = null,
  banners,
  list,
  foot,
  pane,
  children,
}: {
  root?: RefObject<HTMLDivElement | null>;
  listBody?: RefObject<HTMLDivElement | null>;
  busy?: boolean;
  open?: boolean;
  onBack?: (() => void) | undefined;
  actions?: ReactNode;
  notice?: ReactNode;
  /** Now working in ‹name›. across both panes, or under the title where one pane shows (sc-133431). */
  moved?: ReactNode;
  /** The credits warnings, first in the card and above both panes (sc-163882). */
  banners?: ReactNode;
  list: ReactNode;
  /** Under the list: the single-key shortcuts and Turn off (sc-3976). */
  foot?: ReactNode;
  pane: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const { layers, covered, setHost } = useDeskLayers();
  const onePane = useOnePane();

  return (
    <LayersContext value={layers}>
      <div ref={root} className="desk ev desk-page ev-msgs">
        {moved != null && !onePane && <div className="mg-moved">{moved}</div>}
        {banners}
        <div
          className={onePane ? (open ? 'mg is-one is-open' : 'mg is-one') : 'mg'}
          inert={covered}
          aria-busy={busy || undefined}
        >
          <section className="mg-list" aria-labelledby={titleId}>
            <div className="mg-list-top">
              <h1 id={titleId} className="mg-title" tabIndex={-1} data-focus="title">
                {t('eventNav.messages')}
              </h1>
              {actions}
              {onePane && !open && <PaneBell top />}
            </div>
            {notice}
            {onePane && moved}
            <div ref={listBody} className="mg-list-body">
              {list}
            </div>
            {foot}
          </section>
          {onePane && open && onBack != null && (
            <div className="mg-one-top">
              <button type="button" className="desk-back" onClick={onBack}>
                <Glyph name="back" size={17} weight={2.4} />
                {t('eventNav.messages')}
              </button>
              <PaneBell top />
            </div>
          )}
          <section className="mg-pane">{pane}</section>
          {children}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}
