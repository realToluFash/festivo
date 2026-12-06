import { useTranslation } from 'react-i18next';
import { useMatch } from 'react-router';

import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { CardBones } from './AutomaticMessages.tsx';
import { Bones, ListBones } from './MessagesBones.tsx';
import './automaticMessages.css';
import './messages.css';

/** Messages' address is known before the event is, so while the event loads the frame stands where Messages will, and the bell never moves (sc-130910). New waits for the event, which says whether the person may write. */
export function MessagesWaiting() {
  const { t } = useTranslation();
  const automatic = useMatch('/app/events/:eventId/messages/automatic') != null;
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-msgs">
        <div className="mg" inert={covered} aria-busy="true">
          <section className="mg-list" aria-labelledby="mg-waiting-title">
            <div className="mg-list-top">
              <h1 id="mg-waiting-title" className="mg-title">
                {t('eventNav.messages')}
              </h1>
            </div>
            <div className="mg-list-body">
              <ul className="mg-rows" aria-hidden="true">
                <li className="mg-bones b0" data-bone="automatic">
                  <span className="mg-bone-face" />
                  <span className="mg-bone-words">
                    <span className="mg-bone-title" />
                    <span className="mg-bone-line" />
                  </span>
                </li>
              </ul>
              <ListBones words={t('eventPage.loading')} />
            </div>
          </section>
          <section className="mg-pane">
            {automatic ? <CardBones status={null} /> : <Bones bubbles={4} />}
          </section>
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}
