import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';
import { Platform, type ViewInstance } from 'react-native';

import { moveThenSay, readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
  moveTabletKeys,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { type Act, type Flow, covers, isInChannels, noticeOf } from './automaticFlow.ts';
import { dateSavedWords, landedSaid, noticeWords, unsavedWords } from './automaticLines.ts';
import { isMessage, messageOf, questionOf } from './automaticPaid.ts';
import type { Hold, Way } from './AutomaticParts.tsx';
import { foundWords } from './automaticResend.ts';
import type { OffQuestion, Paid, Switch } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import type { Start } from './automaticStates.ts';
import type { Scroller } from './AutomaticTimeline.tsx';
import type { Language, Say } from './automaticWords.ts';
import { useAutomatic } from './useAutomatic.ts';

export interface AutomaticPage {
  flow: Flow;
  act: (one: Act) => void;
  hold: Hold;
  title: RefObject<TextHandle | null>;
  rulesLink: RefObject<ViewInstance | null>;
  scroller: RefObject<Scroller | null>;
  question: OffQuestion | null;
  covered: boolean;
  /** What the swipe and Android's Back close here before they leave the event. */
  closes: (() => void) | null;
  /** The same for what stands over the page in front, which closes before that page does. */
  closesFirst: (() => void) | null;
  /** What did not save while the planner was away from its card. */
  notice: { paid: Paid; words: string } | null;
  /** Puts the timeline where its state has it, once its rows are there to go to. */
  onLaidOut: () => void;
  /** The timeline is in sight, beside the list or over it. */
  shown: boolean;
  over: boolean;
}

/** Where a press's own switch, or the way into its sheet, stood as its save came back: or its card's end, where that way was above the page in sight. */
interface Held {
  way: Way;
  view: ViewInstance;
  y: number;
  ends?: boolean;
}

/** Automatic messages for as long as a page of the Messages tab is open: its schedule, what is open over it, and where the screen reader goes back to. */
export function useAutomaticPage(
  start: Start,
  {
    rests,
    credits,
    away = false,
  }: {
    /** The timeline is what is beside the list whenever nothing else is. */
    rests: boolean;
    credits?: number;
    /** Something else was opened from the list, and takes the screen reader itself. */
    away?: boolean;
  },
): AutomaticPage {
  const { t, language } = useWords();
  const title = useRef<TextHandle>(null);
  const rulesLink = useRef<ViewInstance>(null);
  const scroller = useRef<Scroller>(null);
  const ways = useRef(new Map<Way, ViewInstance>());
  const held = useRef<Held | null>(null);
  const hold = useCallback<Hold>(
    (way) => (view) => {
      if (way === 'rules') rulesLink.current = view;
      if (view == null) ways.current.delete(way);
      else ways.current.set(way, view);
    },
    [],
  );
  const beforeLanding = useCallback((key: Switch, land: (seen: boolean) => void) => {
    const way = wayOf(key);
    const view = ways.current.get(way);
    if (view == null) land(false);
    else
      view.measureInWindow((_x, y, _wide, height) => {
        held.current = { way, view, y };
        if (isMessage(key) || scroller.current == null) land(false);
        else
          scroller.current.finds({ y, height }, (where) => {
            const cardWay: Way = `${messageOf(key)}.card`;
            const card = ways.current.get(cardWay);
            if (where !== 'above' || card == null) land(where === 'on');
            else
              card.measureInWindow((_left, cardY, _across, cardHeight) => {
                held.current = { way: cardWay, view: card, y: cardY + cardHeight, ends: true };
                land(false);
              });
          });
      });
  }, []);
  const showUnsaved = useCallback((paid: Paid, glides: boolean) => {
    const line = ways.current.get(`${paid}.unsaved`);
    const card = ways.current.get(`${messageOf(paid)}.card`);
    if (line != null && card != null) scroller.current?.show(line, card, glides);
  }, []);
  const { flow, act } = useAutomatic(start, beforeLanding);
  const { live, layer, screen, landed } = flow;
  const question = questionOf(live);
  const covered = layer != null || question != null;
  const untold = noticeOf(flow);
  const over = !rests && screen === 'timeline';
  const { who } = flow;

  const own = layer?.kind === 'replyBy';
  // Reply by asks before it lets a change go, so Back is the sheet's own while it is open.
  const closing = !own && (covered || over || who != null);
  const back = () => act({ do: 'back' });
  useReturns(flow, ways, title, away && who == null, saidOnReturn(flow, t, language));
  useWhoHeard(flow, ways, t);
  useEffect(() => {
    if (!flow.dated) return undefined;
    const wait = setTimeout(() => {
      const notice = ways.current.get('saved');
      if (notice != null) scroller.current?.shows(notice);
    }, SETTLED_MS);

    return () => clearTimeout(wait);
  }, [flow.dated]);
  useEffect(() => {
    if (credits != null) act({ do: 'credits', credits });
  }, [credits, act]);
  useLayoutEffect(() => {
    const was = held.current;
    held.current = null;
    if (landed == null) return;
    const view = was == null ? undefined : ways.current.get(was.way);
    if (was != null)
      view?.measureInWindow((_x, y, _wide, height) =>
        scroller.current?.by((was.ends === true ? y + height : y) - was.y),
      );
    if (!isMessage(landed.key) && landed.trouble != null) {
      if (landed.seen) showUnsaved(landed.key, true);
      if (!isInChannels(flow, landed.key)) {
        if (landed.seen) readOut(unsavedWords(t, landed.key, landed.on, landed.trouble));
        return;
      }
    }
    if (landed.trouble == null && view != null && view !== was?.view && !covered)
      setTimeout(() => moveScreenReaderFocus(view), SETTLED_MS);
    else readOut(landedSaid(t, landed.key, landed.on, landed.trouble));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  const placed = useRef(false);
  const onLaidOut = () => {
    if (placed.current) return;
    placed.current = true;
    const row = ways.current.get('before.channels');
    const line = ways.current.get('beforeTexts.unsaved') ?? row;
    if (start.place === 'row' && row != null) scroller.current?.show(row, row, false);
    else if (rests) showUnsaved('beforeTexts', false);
    else if (start.place === 'end' && line != null) scroller.current?.toEnd(line);
  };

  return {
    flow,
    act,
    hold,
    title,
    rulesLink,
    scroller,
    question,
    covered,
    closes: closing ? back : null,
    closesFirst: !own && (covered || who?.resend != null) ? back : null,
    notice: untold && {
      paid: untold,
      words: noticeWords(t, untold, live.setup.switches[untold]),
    },
    onLaidOut,
    shown: rests || over,
    over,
  };
}

const PAID_WAY = {
  remindersSms: 'reminders.channels',
  remindersWhatsApp: 'reminders.channels',
  beforeTexts: 'before.channels',
} as const;

const wayOf = (key: Switch): Way =>
  key === 'reminders' || key === 'before' ? `${key}.switch` : PAID_WAY[key];

type Page = Flow['screen'] | 'who' | 'who.review';

function pageOf({ screen, who }: Flow): Page {
  if (who == null) return screen;

  return who.resend == null ? 'who' : 'who.review';
}

function topOf(flow: Flow): Way | Page {
  const { live, layer } = flow;
  if (live.asking != null) return `${live.asking}.switch`;
  if (layer == null) return pageOf(flow);
  if (layer.kind === 'replyBy') return 'reminders.setDate';
  if ('message' in layer) return `${layer.message}.${layer.kind}`;

  return layer.kind === 'rules' ? 'rules' : `who.${layer.kind}`;
}

const PAGES: readonly string[] = ['messages', 'timeline', 'who', 'who.review'] satisfies Page[];
const isPage = (top: string): top is Page => PAGES.includes(top);

/** What opened a page, for the way back to it. The list has a row for each message, so it is named as the page closes. */
const OPENED: Readonly<Partial<Record<string, Way>>> = {
  'who>timeline': 'before.who',
  'who.review>who': 'who.resend',
};

/** What is said as a page comes back into sight, where something was saved or sent over it. */
function saidOnReturn({ dated, live, whoLanded }: Flow, t: Say, language: Language): string | null {
  if (whoLanded?.pressed === 'sendAll')
    return t('eventMessages.queued', { count: whoLanded.count });

  return dated ? dateSavedWords(language, live.setup) : null;
}

/** The screen reader goes back to what opened a layer, to a page's title as it opens, and to the way in as it closes. From a layer an iPad's keyboard goes back too: `Behind` sees to Android's. */
function useReturns(
  flow: Flow,
  ways: RefObject<ReadonlyMap<Way, ViewInstance>>,
  title: RefObject<TextHandle | null>,
  away: boolean,
  saved: string | null,
): void {
  const top = topOf(flow);
  const was = useRef(top);
  const from = flow.who?.from;
  const cameFrom = useRef(from);
  const receipt = flow.who?.receipt;
  const reported = useRef(receipt);
  const iPad = useShell().layout !== 'phone' && Platform.OS === 'ios';

  useEffect(() => {
    const before = was.current;
    was.current = top;
    // An iPad's list goes from one receipt to another with neither closed.
    const swapped =
      top === 'who' &&
      (before === 'who' || before === 'who.review') &&
      receipt !== reported.current;
    if ((before === top && !swapped) || !isPage(top) || away) return undefined;
    const sent = before === 'who.review' && saved != null && !swapped;
    // An iPad's list goes to the timeline from a receipt that its card did not open.
    const listed = before === 'who' && top === 'timeline' && cameFrom.current !== 'timeline';
    const row: Way = `inbox.${reported.current ?? 'before'}`;
    const inList = before === 'who' && top === 'messages';
    const opener = listed || swapped ? undefined : inList ? row : OPENED[`${before}>${top}`];
    const target = (): ScreenReaderTarget | null => {
      const at = (way: Way) => ways.current.get(way) ?? null;
      const page = top === 'timeline' ? title.current : at(top === 'messages' ? 'summary' : top);
      if (sent) return at('who.list') ?? page;
      if (isPage(before)) return (opener == null ? null : at(opener)) ?? page;
      const message = before.split('.')[0];

      const way = ways.current.get(before);
      // A date saved takes the button that opened the sheet away.
      if (before === 'reminders.setDate')
        return way ?? ways.current.get('reminders.heading') ?? page;

      return way ?? ways.current.get(`${message}.preview` as Way) ?? page;
    };
    const goBack = () => {
      moveScreenReaderFocus(target());
      if (iPad && !isPage(before)) moveTabletKeys(target());
    };
    if ((sent || before === 'reminders.setDate') && saved != null)
      return moveThenSay(saved, goBack);
    const wait = setTimeout(goBack, SETTLED_MS);

    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top, receipt]);
  // After the way back is chosen, which needs where the page just left was opened from.
  useEffect(() => {
    cameFrom.current = from;
    if (receipt != null) reported.current = receipt;
  }, [from, receipt]);
}

/** Who it reached says what a press came to. Its guest keeps the focus: what was pressed is no longer there. */
function useWhoHeard(flow: Flow, ways: RefObject<ReadonlyMap<Way, ViewInstance>>, t: Say): void {
  const { who, whoLanded, live } = flow;
  const over = covers(flow);
  const { says, found = null, saying = 0, ticked } = who?.resend ?? {};
  // Send had the focus and is gone. Whoever has pressed a channel since keeps it there.
  const toCard = useEffectEvent((then: typeof ticked) => {
    if (then === ticked) moveScreenReaderFocus(ways.current.get('who.card') ?? null);
  });

  useEffect(() => {
    if (whoLanded == null || whoLanded.pressed === 'sendAll') return undefined;
    const { pressed, guest, went, past } = whoLanded;
    const name = live.setup.guests.find(({ id }) => id === guest)?.name ?? '';
    const words = t(`eventMessages.who.${went ? WENT[pressed] : 'textNotSent'}`, { name });
    if (!went || over || past) return readOut(words);

    return moveThenSay(words, () =>
      moveScreenReaderFocus(
        ways.current.get(`guest.${guest}`) ?? ways.current.get('who.list') ?? null,
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whoLanded]);
  const heard = useRef({ saying, nobody: says?.people.length === 0 });
  useEffect(() => {
    const was = heard.current;
    heard.current = { saying, nobody: says?.people.length === 0 };
    if (says == null || saying === was.saying) return undefined;
    // Send is back, by a channel ticked since the last check left nobody.
    if (found == null)
      return was.nobody
        ? readOut(t('eventMessages.sendTo', { count: says.people.length }))
        : undefined;
    const words = foundWords(t, says, found);

    return says.people.length === 0 ? sayThenMove(words, () => toCard(ticked)) : readOut(words);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saying]);
}

const WENT = { send: 'sentToSaid', tell: 'markedSaid', untell: 'unmarkedSaid' } as const;
