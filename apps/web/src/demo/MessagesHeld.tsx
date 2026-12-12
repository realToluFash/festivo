import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import type { SampleEvent } from './events.ts';
import { MW } from './messages.ts';
import {
  type Held,
  HW,
  channelOf,
  heldBillingOf,
  heldCounts,
  heldOwnersOf,
} from './messagesHeld.ts';
import { DeliveryMark } from './DeliveryMark.tsx';
import { LeadMark } from './MessagesParts.tsx';
import { Head } from './MessagesThread.tsx';
import { AskOwner } from './MessagesWaits.tsx';
import './messagesHeld.css';

export const BILLING_AT = '/demo/settings/plan-and-billing';

/** Waiting for credits, pinned under Automatic messages while anything waits (sc-3932); not a conversation, so J and K skip it. */
export function HeldRow({
  list,
  on,
  mesh,
  onOpen,
}: {
  list: readonly Held[];
  on: boolean;
  mesh: SampleEvent['mesh'];
  onOpen: () => void;
}) {
  const line = heldCounts(list);

  return (
    <ul className="mg-rows">
      <li>
        <button
          type="button"
          className={['mg-row', 'mg-held-row', on && 'is-on'].filter(Boolean).join(' ')}
          aria-label={`${HW.waitingForCredits}, ${line}`}
          aria-current={on ? 'true' : undefined}
          data-focus="row:held"
          onClick={onOpen}
        >
          <span className={`mg-group today-cover is-${mesh} is-40`} aria-hidden="true">
            <Glyph name="clock" size={20} weight={2.1} />
          </span>
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className="desk-row-name">{HW.waitingForCredits}</span>
            </span>
            <span className="desk-row-line">{line}</span>
          </span>
        </button>
      </li>
    </ul>
  );
}

export function HeldPane({ list, state }: { list: readonly Held[]; state: string | null }) {
  const billing = heldBillingOf(state);

  return (
    <div className="mg-in mg-held">
      <Head
        lead={<LeadMark lead={{ kind: 'auto' }} size={44} />}
        title={HW.waitingForCredits}
        line={heldCounts(list)}
      />
      <div className="mg-held-body">
        <p className="mg-held-order">{HW.inOrder}</p>
        <div className="mg-held-past">
          {billing === 'add' ? (
            <Link className="button mg-held-add" to={BILLING_AT}>
              {MW.addCredits}
            </Link>
          ) : (
            <AskOwner start={billing} owners={heldOwnersOf(state)} />
          )}
        </div>
        <ol className="mg-people mg-held-list" aria-label={HW.waitingForCredits}>
          {list.map((one) => (
            <li key={one.id} className="mg-person">
              <span className="mg-avatar is-40" aria-hidden="true">
                {one.initials}
              </span>
              <div className="mg-person-words">
                <p className="mg-person-name">{one.name}</p>
                <p className="mg-held-line">
                  <DeliveryMark kind="held" />
                  <span>
                    <strong>{channelOf(one.channel)}</strong> · {one.message}
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
