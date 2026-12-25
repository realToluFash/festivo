import { wallDay } from '@soirely/domain';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useReducer,
} from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import {
  type SharePlace,
  ShareTablesAsk,
  ShareTablesCard,
} from '../../components/seating/ShareTables.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { PageToast } from '../../components/Summary.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { Seating } from '../seating/SeatingModel.ts';
import { startOf } from '../seating/SeatingStart.ts';
import {
  type ShareAction,
  type ShareState,
  noticeAfter,
  reduceShare,
  shareCounts,
  shareStart,
  sharingOf,
} from './shareTables.ts';

const ANSWER_MS = 900;

/** The event's sharing, kept by the event's page so Overview and Seating read the same one. */
export function useSharing(
  state: ShareState | null,
  now: Date,
  timeZone: string,
  onNotice: (notice: 'offer' | 'leave' | 'drop', seated: number) => void,
) {
  const { layout } = useShell();
  const [s, go] = useReducer(reduceShare, null, () => {
    const start = sharingOf(state);

    return start.seated === 0
      ? start
      : { ...start, seated: shareCounts(startOf(null, layout)).seated };
  });
  const today = wallDay(now, timeZone);
  const waits = !s.held && (s.stage === 'sending' || s.stage === 'checking');
  const land = useEffectEvent(() => {
    const action: ShareAction = { type: s.stage === 'sending' ? 'answered' : 'checked', today };
    const notice = noticeAfter(s, reduceShare(s, action));
    go(action);
    if (notice != null) onNotice(notice, s.seated);
  });
  useEffect(() => {
    if (!waits) return undefined;
    const timer = setTimeout(() => land(), ANSWER_MS);

    return () => clearTimeout(timer);
  }, [waits, s.stage]);

  return { s, go, today, oneLeft: shareStart(state).oneLeft === true };
}

export interface SharingHere extends ReturnType<typeof useSharing> {
  /** Opened from Overview's row: a screen reader lands on the card. */
  arriving: boolean;
  onArrived: () => void;
  /** What each question and Tell guests go back to: Share or Stop, or the card's heading once a refusal takes them away. */
  setAction: (node: ScreenReaderTarget | null) => void;
  opener: { readonly current: ScreenReaderTarget | null };
  onAsk: () => void;
  tell: ReactNode;
  told: string | null;
  onToldClose: () => void;
}

export const SharingContext = createContext<SharingHere | null>(null);

/** sc-209020: share and stop at the top of Seating. Nothing while the plan is loading, failed or not started. */
export function ShareCard({
  m,
  place,
  onHeight,
}: {
  m: Seating;
  place: SharePlace;
  onHeight?: (height: number) => void;
}) {
  const share = useContext(SharingContext);
  const go = share?.go;
  const refreshed = useEffectEvent(() => go?.({ type: 'check' }));
  useEffect(() => {
    if (m.refreshing) refreshed();
  }, [m.refreshing]);
  if (share == null || m.load !== 'ready') return null;
  const { s, today, arriving, onArrived, setAction, onAsk } = share;

  return (
    <ShareTablesCard
      standing={s}
      sharedOn={s.sharedOn}
      by={s.by}
      today={today}
      unseated={shareCounts(m).unseated}
      readOnly={m.readOnly || s.refused}
      offline={m.offline}
      place={place}
      arriving={arriving}
      onArrived={onArrived}
      setAction={setAction}
      onAsk={(act) => {
        onAsk();
        share.go({ type: 'ask', act });
      }}
      onCheck={() => share.go({ type: 'check' })}
      onHeight={onHeight}
    />
  );
}

/** The two questions, Tell guests after a confirmed share, and what it said once sent. */
export function ShareOverlays({ m }: { m: Seating }) {
  const share = useContext(SharingContext);
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  if (share == null) return null;
  const { s, go, opener, tell, told, onToldClose } = share;
  const { seated, unseated } = shareCounts(m);
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);

  return (
    <>
      <ShareTablesAsk
        standing={m.load === 'ready' ? s : { ...s, asking: null }}
        seated={seated}
        unseated={unseated}
        offline={m.offline}
        opener={opener}
        onKeep={() => go({ type: 'keep' })}
        onConfirm={() => go({ type: 'send', seated })}
      />
      {tell}
      {told != null && (
        <PageToast
          words={told}
          onClose={onToldClose}
          bottom={
            layout === 'phone'
              ? foot + PHONE_TAB_BAR + tokens.spaceMd
              : Math.max(insets.bottom, tokens.spaceLg)
          }
        />
      )}
    </>
  );
}
