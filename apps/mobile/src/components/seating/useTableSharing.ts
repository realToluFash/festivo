import type { OrganisationEvent, Seating } from '@soirely/api-client';
import { NotReached, answeredWithin } from '@soirely/domain';
import { getNetworkStateAsync } from 'expo-network';
import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useReducer,
  useRef,
  useState,
} from 'react';

import { api } from '../../api.ts';
import {
  SHARING_KNOWN,
  type ShareStanding,
  type ShareStep,
  shareRefusal,
  stepEventSharing,
} from '../../kit/tableSharing.ts';
import type { ScreenReaderTarget } from '../screenReaderFocus.ts';

export interface TableSharing {
  standing: ShareStanding;
  step: (step: ShareStep) => void;
  /** Overview's Share tables opened Seating, whose card has not been landed on yet. */
  arriving: boolean;
  setArriving: (arriving: boolean) => void;
  /** seating.manage has gone, whatever the event on screen still says. */
  onRefused: () => void;
  offerTables: (from: RefObject<ScreenReaderTarget | null>, stillOpen: () => boolean) => void;
}

/** An event's sharing, kept by its screen so an answer that was lost stays unconfirmed on the way to Overview and back (sc-209020). */
export function useTableSharing({
  eventId,
  event,
  change,
  told,
}: {
  eventId: string;
  event: OrganisationEvent | null;
  change: (event: OrganisationEvent) => void;
  told: { reload: () => Promise<unknown>; offerTables: TableSharing['offerTables'] };
}): TableSharing {
  const [held, dispatch] = useReducer(stepEventSharing, { eventId, standing: SHARING_KNOWN });
  const [arriving, setArriving] = useState(false);
  const step = useCallback((next: ShareStep) => dispatch({ eventId, step: next }), [eventId]);
  const standing = held.eventId === eventId ? held.standing : SHARING_KNOWN;

  // Sharing leaves a notice to tell and stopping takes it away, so the banner is read again once either is known.
  const { said } = standing;
  const rereadTold = useEffectEvent(() => void told.reload());
  useEffect(() => {
    if (said != null && said !== 'refused') rereadTold();
  }, [said]);

  return {
    standing,
    step,
    arriving,
    setArriving,
    onRefused: () => {
      if (event != null)
        change({
          ...event,
          permissions: event.permissions.filter((one) => one !== 'seating.manage'),
        });
    },
    offerTables: told.offerTables,
  };
}

/** Sends the change the question asks for, at most one at a time. Nothing is sent again by itself. */
export function useShareSend({
  eventId,
  sharing,
  adopt,
  dropReads,
  reread,
}: {
  eventId: string;
  sharing: TableSharing;
  adopt: (seating: Seating) => void;
  /** Reads already out may answer from before the change, so none of them settles it. */
  dropReads: () => void;
  reread: () => void;
}) {
  const { standing, step, onRefused, offerTables, setArriving } = sharing;
  const sending = useRef(false);
  const here = useRef(true);
  const action = useRef<ScreenReaderTarget | null>(null);
  const setAction = useCallback((node: ScreenReaderTarget | null) => {
    action.current = node;
  }, []);

  useEffect(() => {
    here.current = true;

    return () => {
      here.current = false;
      step({ type: 'keep' });
      setArriving(false);
    };
  }, [step, setArriving]);

  const send = async (sendingSaid: () => Promise<void>) => {
    if (sending.current || standing.stage !== 'known' || standing.asking == null) return;
    const shared = standing.asking === 'share';
    sending.current = true;
    step({ type: 'send' });

    try {
      const online = await getNetworkStateAsync().then(
        (state) => state.isConnected !== false,
        () => true,
      );
      if (!online) {
        await sendingSaid();
        step({ type: 'failed' });
        return;
      }
      const seating = await answeredWithin(
        api.changeTableSharing(eventId, { shared }),
        () => new NotReached(),
      );
      await sendingSaid();
      adopt(seating);
      step({ type: 'done' });
      if (shared) offerTables(action, () => here.current);
    } catch (error) {
      const refusal = shareRefusal(error);
      await sendingSaid();
      if (refusal === 'lost') dropReads();
      step({ type: refusal });
      if (refusal === 'refused') onRefused();
      if (refusal === 'failed') reread();
    } finally {
      sending.current = false;
    }
  };

  return { send, setAction, opener: action };
}
