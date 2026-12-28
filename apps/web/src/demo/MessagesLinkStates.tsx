import { useNavigate } from 'react-router';

import { TextAction, TitleRow } from '../components/SettingsParts.tsx';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { clockOf, sampleEvent } from './events.ts';
import { Switched } from './OrgSwitcher.tsx';
import './messages.css';

const REFUSED = {
  title: 'You do not have access to this',
  line: 'Your account does not have permission for this page. If you believe it should, ask an admin of this organisation.',
  back: 'Back to the dashboard',
};

/** sc-133431: a link to Messages for a role in the event's organisation that may not open it. The account has moved, so the notice runs across the area above Messages' own refusal, the product's Forbidden page as it stands; its navigation has no Messages, so no area is the current page. */
export function MessagesRefused({ id }: { id: string }) {
  const navigate = useNavigate();
  const event = sampleEvent(id);

  if (event == null) return null;

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area="messages"
          now={clockOf(null)}
          tell={tell}
          inert={covered}
          without={['messages']}
        />
      )}
    >
      {(tell) => (
        <div className="mg-linked">
          <div className="mg-linked-said">
            <Switched />
          </div>
          <div className="desk desk-page">
            <div className="desk-column" role="alert">
              <TitleRow title={REFUSED.title} bell={<DemoBell tell={tell} />} />
              <p className="desk-line">{REFUSED.line}</p>
              <TextAction label={REFUSED.back} onClick={() => void navigate('/demo/today')} />
            </div>
          </div>
        </div>
      )}
    </EventsShell>
  );
}
