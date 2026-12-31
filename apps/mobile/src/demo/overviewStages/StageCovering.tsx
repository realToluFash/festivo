import { useFocusEffect } from 'expo-router';
import {
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ViewInstance } from 'react-native';

import { useAnnounce } from '../../components/ReadOut.tsx';
import { W, refusedWords, undoneWords } from '../whosHere/WhosHereModel.ts';
import { type CoverProps, StageCoverPanel } from './StageCoverPanel.tsx';
import { StageCoverWindow } from './StageCoverWindow.tsx';
import { type CoverPanel, coverChanges, coverPanelOf, moveWords } from './overviewStagesPanel.ts';
import { cover, coveredWords, nameOf, undoCover } from './overviewStagesRules.ts';
import type { BarStart, Told } from './overviewStagesSample.ts';
import { type Seen, beginAgain, keepVisit, kept, visitNow } from './overviewStagesVisit.ts';

/** An event as the visit holds it, for a page of it. The page in front writes what changes; a page behind another writes nothing and, in front again, takes what the other left, or its own state afresh where another demo began the visit again. */
export function useVisitEvent(seen: Seen) {
  const { state, first } = seen;
  const { id } = seen.told.event;
  const [told, setTold] = useState(seen.told);
  const [bar, setBar] = useState<BarStart | null>(seen.bar);
  const inFront = useRef(true);

  useFocusEffect(
    useCallback(() => {
      const left = visitNow().events[id] ?? beginAgain(state, first);
      inFront.current = true;
      setTold(left.told);
      setBar(left.bar);

      return () => {
        inFront.current = false;
      };
    }, [id, state, first]),
  );

  useEffect(() => {
    if (inFront.current) keepVisit(kept(visitNow(), id, { told, bar }));
  }, [id, told, bar]);

  return { told, setTold, bar, setBar };
}

interface Covering {
  panel: CoverPanel;
  chosen: string | null;
  open: boolean;
  round: number;
  /** As it opened, so a change of text size does not swap one window for another under it. */
  fills: boolean;
}

/** Cover and its Undo, the same on the Overview and on Who's here: the panel for a station, the move, the message, and Undo or its refusal. */
export function useCovering({
  told,
  setTold,
  bar,
  setBar,
  start,
  onBarGone,
  fills = false,
  atEnd = false,
}: {
  told: Told;
  setTold: Dispatch<SetStateAction<Told>>;
  bar: BarStart | null;
  setBar: Dispatch<SetStateAction<BarStart | null>>;
  start: { station: string; chosen: string | null } | null;
  onBarGone?: () => void;
  /** Whether Cover takes the whole window, as Who's here has it on an iPad at the accessibility sizes. */
  fills?: boolean;
  atEnd?: boolean;
}): {
  opener: RefObject<ViewInstance | null>;
  /** With the button pressed where the page has one a station, for focus to go back to. */
  onCover: (station: string, from?: ViewInstance | null) => void;
  undo: () => void;
  closeBar: () => void;
  panel: ReactNode;
} {
  const say = useAnnounce();
  const opener = useRef<ViewInstance | null>(null);
  const zone = told.event.timeZone;
  const connected = told.offlineAsOf == null;
  const [covering, setCovering] = useState<Covering | null>(() => {
    const panel = start == null ? null : coverPanelOf(told.staff, start.station, told.now, zone);

    return panel == null
      ? null
      : { panel, chosen: start?.chosen ?? null, open: true, round: 0, fills };
  });

  const onCover = (station: string, from?: ViewInstance | null) => {
    if (from !== undefined) opener.current = from;
    const panel = coverPanelOf(told.staff, station, told.now, zone);
    if (panel != null)
      setCovering((last) => ({
        panel,
        chosen: null,
        open: true,
        round: (last?.round ?? 0) + 1,
        fills,
      }));
  };
  const closeCover = () => setCovering((last) => (last == null ? null : { ...last, open: false }));
  const moved = () => {
    if (covering?.chosen == null || !connected) return;
    const { station } = covering.panel;
    const move = cover(told.staff, covering.chosen, station, told.now);
    if (move == null) return;
    const name = nameOf(told.staff, covering.chosen);
    closeCover();
    setTold({ ...told, staff: move.staff });
    setBar({
      words: coveredWords(name.seen, station),
      heard: coveredWords(name.heard, station),
      move: move.move,
      since: null,
    });
  };
  const closeBar = () => {
    setBar(null);
    onBarGone?.();
  };
  const undo = () => {
    const move = bar?.move;
    if (bar == null || move == null) return;
    const answer = undoCover(bar.since ?? told.staff, move);
    const name = nameOf(answer.staff, move.id);
    setTold({ ...told, staff: answer.staff });
    if (answer.refused == null) {
      closeBar();
      say(undoneWords(name.heard, move.from));
    } else
      setBar({
        words: refusedWords(answer.refused, name.seen),
        heard: refusedWords(answer.refused, name.heard),
        move: null,
        since: null,
      });
  };

  const draw = ({ open, panel, chosen, round, fills: whole }: Covering) => {
    const props: CoverProps = {
      open,
      panel,
      chosen,
      changes: open ? coverChanges(told.staff, panel.station, chosen, told.now) : [],
      move: moveWords(told.staff, panel.station, chosen),
      connected,
      opener,
      onChoose: (id) => setCovering({ panel, chosen: id, open, round, fills: whole }),
      onMove: moved,
      onClose: closeCover,
    };

    return whole ? (
      <StageCoverWindow
        key={round}
        {...props}
        stale={told.offlineAsOf == null ? null : W.stale(told.offlineAsOf)}
        atEnd={atEnd && round === 0}
      />
    ) : (
      <StageCoverPanel key={round} {...props} />
    );
  };

  return { opener, onCover, undo, closeBar, panel: covering != null && draw(covering) };
}
