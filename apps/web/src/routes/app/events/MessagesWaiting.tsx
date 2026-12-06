import { useTranslation } from 'react-i18next';
import { useMatch } from 'react-router';

import { CardBones } from './AutomaticMessages.tsx';
import { Bones, ListBones } from './MessagesBones.tsx';
import { MessagesFrame } from './MessagesFrame.tsx';
import './automaticMessages.css';
import './messages.css';

/** Messages' address is known before the event is, so while the event loads the frame stands where Messages will, and the bell never moves (sc-130910). New waits for the event, which says whether the person may write. */
export function MessagesWaiting() {
  const { t } = useTranslation();
  const automatic = useMatch('/app/events/:eventId/messages/automatic') != null;

  return (
    <MessagesFrame
      busy
      list={
        <>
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
        </>
      }
      pane={automatic ? <CardBones status={null} /> : <Bones bubbles={4} />}
    />
  );
}
