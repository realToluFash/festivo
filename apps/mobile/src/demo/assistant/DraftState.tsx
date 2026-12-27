import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';

import { readOut } from '../../components/ReadOut.tsx';
import { useAssistant } from './AssistantState.tsx';
import { workingLine } from './assistantModel.ts';
import {
  type CardAt,
  type Chip,
  DM,
  type DraftStart,
  type Fields,
  NEXTS,
  type Next,
  type Proposed,
  arrivalWords,
  chipsIn,
  costLine,
  draftChips,
  fieldsOf,
  overviewChips,
  latchUndo,
  proposedFor,
  typedIn,
  undoableOf,
} from './draftMessageModel.ts';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;

/** New message as the event's page holds it: the message being written, whether it is on screen, and the two ways to fill it. */
export interface ComposerLink {
  fields: Fields | null;
  shown: boolean;
  /** Docked beside the assistant, not behind its sheet, so New message can take focus. */
  beside: boolean;
  open: (fields: Fields) => void;
  set: (fields: Fields) => void;
  toSubject: () => void;
  /** The sheet covers New message: its heading leaves focus on the card's line. */
  keepFocus: () => void;
}

export interface DraftMessage {
  area: 'messages' | 'overview';
  manage: boolean;
  draftingOn: boolean;
  chips: readonly Chip[];
  cost: string | null;
  asked: Chip | null;
  working: string | null;
  proposed: Proposed;
  card: CardAt;
  typed: boolean;
  overComposer: boolean;
  /** A Use it or Undo the sheet covers New message for has not yet put focus on the card's line under the draft. */
  lineWaiting: boolean;
  lineFocused: () => void;
  next: Next;
  ask: (chip: Chip) => void;
  restart: () => void;
  useIt: () => void;
  useThis: () => void;
  keepMine: () => void;
  discard: () => void;
  undo: () => void;
  cycleNext: () => void;
  register: (link: ComposerLink) => void;
}

const DraftAt = createContext<DraftMessage | null>(null);

/** Outside a provider there is no draft: the assistant draws as sc-3983 has it. */
export function useDraftMessage(): DraftMessage | null {
  return useContext(DraftAt);
}

export function DraftProvider({
  start,
  onChip,
  children,
}: {
  start: DraftStart;
  onChip: (words: string) => void;
  children: ReactNode;
}) {
  const [asked, setAsked] = useState<Chip | null>(start.asked ? start.chip : null);
  const [elapsed, setElapsed] = useState(start.working ? ANSWER_AFTER_S : 0);
  const [answering, setAnswering] = useState(start.working);
  const [frozen, setFrozen] = useState(start.working);
  const [card, setCard] = useState<CardAt>(start.card);
  const [proposed, setProposed] = useState(start.proposed);
  const [next, setNext] = useState<Next>('usable');
  const [before, setBefore] = useState<Fields | null>(start.before);
  const [used, setUsed] = useState<Fields | null>(
    start.card === 'replaced' ? start.composer : null,
  );
  const [link, setLink] = useState<ComposerLink | null>(null);
  const [armed, setArmed] = useState(false);
  const seeded = useRef(start.composer == null);
  const assistant = useAssistant();
  const [lineAsked, setLineAsked] = useState(0);
  const [lineDone, setLineDone] = useState(0);

  const { chips, cost } = useMemo(() => {
    const said = chipsIn(start);
    const drafting = draftChips(said).length > 0;

    return {
      chips: start.area === 'messages' ? draftChips(said) : overviewChips(said),
      cost: drafting ? costLine(start.allowance, LOCALE) : null,
    };
  }, [start]);
  const holding = link?.fields ?? null;

  const undoable = undoableOf({ card, used, holding, shown: link?.shown === true });
  const latched = latchUndo(card, armed, undoable);
  if (latched.armed !== armed) setArmed(latched.armed);
  if (latched.card !== card) setCard(latched.card);
  const shown: CardAt = card === 'replaced' && !undoable ? 'opened' : card;

  const seed = useEffectEvent((now: ComposerLink) => {
    if (seeded.current || start.composer == null) return;
    seeded.current = true;
    now.open(start.composer);
  });

  useEffect(() => {
    if (link != null) seed(link);
  }, [link]);

  const deliver = useEffectEvent(() => {
    setAnswering(false);
    setElapsed(0);
    setCard('card');
    readOut(arrivalWords(proposed));
  });

  useEffect(() => {
    if (!answering || frozen) return undefined;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering, frozen]);

  const value = useMemo<DraftMessage>(() => {
    const say = (words: string) => readOut(words);

    return {
      area: start.area,
      manage: start.manage,
      draftingOn: start.draftingOn,
      chips,
      cost,
      asked,
      working: answering ? workingLine(elapsed, LOCALE) : null,
      proposed,
      card: shown,
      typed: typedIn(holding) && (shown === 'card' || shown === 'kept'),
      overComposer: link?.shown === true,
      lineWaiting: lineAsked > lineDone,
      lineFocused: () => setLineDone(lineAsked),
      next,
      ask: (chip) => {
        if (chip === 'summarise' || chip === 'late') {
          if (assistant == null) onChip(DM.ownChip);
          else assistant.ask(DM[chip], start.area);
          return;
        }
        setProposed(proposedFor(chip, next));
        setAsked(chip);
        setFrozen(false);
        setAnswering(true);
        setElapsed(0);
        setCard('none');
      },
      restart: () => {
        setAsked(null);
        setCard('none');
        setAnswering(false);
        setBefore(null);
        setUsed(null);
      },
      useIt: () => {
        const filled = fieldsOf(proposed);
        if (filled == null || link == null) return;
        link.open(filled);
        setCard('opened');
        if (link.beside) {
          say(DM.opened);
          link.toSubject();
        } else {
          if (!link.shown) link.keepFocus();
          setLineAsked((asked) => asked + 1);
        }
      },
      useThis: () => {
        const filled = fieldsOf(proposed);
        if (filled == null || link == null || holding == null) return;
        setBefore(holding);
        setUsed(filled);
        link.set(filled);
        setCard('replaced');
        say(DM.replaced);
      },
      keepMine: () => {
        setCard('kept');
        say(DM.kept);
      },
      discard: () => {
        setCard('discarded');
        say(DM.discarded);
      },
      undo: () => {
        if (link == null || before == null || !undoable) return;
        link.set(before);
        setBefore(null);
        setUsed(null);
        setCard('card');
        say(DM.putBack);
        if (link.beside) link.toSubject();
        else setLineAsked((asked) => asked + 1);
      },
      cycleNext: () => setNext((now) => NEXTS[(NEXTS.indexOf(now) + 1) % NEXTS.length] ?? 'usable'),
      register: setLink,
    };
  }, [
    start.area,
    start.manage,
    start.draftingOn,
    chips,
    cost,
    asked,
    answering,
    elapsed,
    proposed,
    shown,
    holding,
    link,
    next,
    before,
    undoable,
    lineAsked,
    lineDone,
    onChip,
    assistant,
  ]);

  return <DraftAt.Provider value={value}>{children}</DraftAt.Provider>;
}
