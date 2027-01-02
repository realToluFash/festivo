import {
  type ReactNode,
  type Ref,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type LayoutChangeEvent,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { ScreenScroll } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { useLayerScroll } from '../layerHooks.ts';
import { Measured } from '../../components/Measured.tsx';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { FootScroll, useEndsOver } from '../phoneFoot.tsx';
import { EventLine } from '../writeToGuests/WriteEvent.tsx';
import { LinkButton } from '../writeToGuests/WriteParts.tsx';
import { ChannelChip } from '../writeToGuests/ChannelChip.tsx';
import { unbroken } from '../writeToGuests/writeLines.ts';
import { CHANNELS } from '../writeToGuests/writeRules.ts';
import { channelWords, nameOf } from './automaticLines.ts';
import { type Hold, INK2, marksOver } from './AutomaticParts.tsx';
import { CARD_MOST, ResendEnd } from './AutomaticResendBar.tsx';
import {
  type HeldWords,
  type LeftWords,
  type ResendWords,
  formsOf,
  foundWords,
  lineLeft,
  nobodyWords,
  resendWords,
} from './automaticResend.ts';
import { heldIn, onPageOnly, sentOf } from './automaticReceipt.ts';
import type { Setup } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';
import type { WhoPage } from './automaticWho.ts';
import { type Resend, type Who, canBeChosen } from './automaticWhoFlow.ts';
import type { WhoFoot } from './AutomaticWhoFoot.tsx';
import { Refused } from './AutomaticWhoGuest.tsx';
import { LINE_KEPT, WhoHead, useWhoInset } from './AutomaticWhoHead.tsx';
import type { ReviewGuard } from './useReviewGuard.ts';

const GAP = 10;
const PAD = 14;
const EDGE = 2;
/** Names given of those who still cannot be told, before See all. */
const LEFT_NAMED = 2;
const INSET = { over: 8 - EDGE };
/** What is over a charge's label where the page ends on it. */
const LABEL_KEPT = 6;

/** The app's own review of a resend: over it how many were missed, in it who gets it, who still cannot, and the cost. */
export function ResendReview({
  resend,
  who,
  page,
  setup,
  hold,
  foot: { room, stands, tabs, guard, foot: stood },
}: {
  resend: Resend;
  who: Who;
  page: WhoPage;
  setup: Setup;
  hold: Hold;
  foot: WhoFoot;
}) {
  const speech = useWords();
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const endsOver = useEndsOver();
  const inset = useWhoInset(0);
  const { says, found } = resend;
  const scroll = useRef<ScrollViewInstance>(null);
  const headAt = useRef({ y: 0, height: 0 });
  const scale = useTextScale();
  const [line, setLine] = useState<number | null>(null);
  const [seen, setSeen] = useState(0);
  const body = useLayerScroll(scroll, {
    onScrolled: (y) => {
      setLine(lineLeft(y - headAt.current.y, headAt.current.height, scale));
    },
  });
  const { by, notice, onNotice, onTall } = useLift(scroll, body.offset, {
    noticed: found != null,
    lifts: !stands,
    under: (stood?.tall ?? 0) - endsOver,
  });
  const [end, setEnd] = useState<number | null>(null);
  const foot = end == null ? room : endRoom({ seen: seen + endsOver, end, room, tabs });

  return (
    <FootScroll
      ref={scroll}
      foot={foot}
      whole
      style={styles.grow}
      contentContainerStyle={inset}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      scrollsToTop={phone}
      onContentSizeChange={(_wide, height) => {
        body.laidOut();
        onTall('page', height);
      }}
      onLayout={({ nativeEvent }) => {
        setSeen(nativeEvent.layout.height);
        onTall('seen', nativeEvent.layout.height);
        body.laidOut();
        body.resized();
      }}
      {...body.handlers}
      testID="demo.automatic.resend"
    >
      <ScreenScroll.Provider value={body.screenScroll}>
        <View
          style={[styles.page, { minHeight: Math.max(0, seen - foot - inset.paddingTop) + by }]}
        >
          {phone && <EventLine style={styles.event} />}
          <Head
            who={who}
            page={page}
            hold={hold}
            line={found == null ? null : line}
            onLayout={({ nativeEvent: { layout } }) => {
              headAt.current = { y: layout.y + inset.paddingTop, height: layout.height };
            }}
          />
          <Words
            ref={hold('who.review')}
            size={18}
            weight="bold"
            figures
            accessible
            accessibilityRole="header"
            style={styles.missed}
          >
            {t('eventMessages.who.notReached', { count: says.people.length + says.left.length })}
          </Words>
          {found != null && (
            <View
              ref={notice}
              collapsable={false}
              onLayout={onNotice}
              style={styles.notice}
              testID="demo.automatic.resend.lift"
            >
              <Refused words={foundWords(t, says, found)} testID="demo.automatic.resend.notice" />
            </View>
          )}
          <Review
            resend={resend}
            who={who}
            setup={setup}
            named={who.receipt === 'before' ? nameOf(t, 'before') : page.title}
            guard={guard}
            stands={stands}
            hold={hold}
            usable={seen === 0 ? Infinity : seen - foot - inset.paddingTop}
            onEnd={setEnd}
          />
        </View>
      </ScreenScroll.Provider>
    </FootScroll>
  );
}

/** Brings the start of the notice over the card into sight where that is above it, or where the foot cuts any of the notice. Where the card's own end has its buttons it also `lifts` the page by as much as the notice needs, and both ways the page goes down again as it leaves, so that what is pressed stays where it was. */
function useLift(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  {
    noticed,
    lifts,
    under,
  }: {
    noticed: boolean;
    lifts: boolean;
    /** How much of the scroll's own foot is under what stands there. */
    under: number;
  },
) {
  const notice = useRef<ViewInstance>(null);
  const taken = useRef(0);
  /** Where the page is still to go: it cannot until it is long enough. */
  const goes = useRef<number | null>(null);
  const tall = useRef({ page: 0, seen: 0 });
  const [high, setHigh] = useState(0);
  const shown = noticed ? high : 0;
  const go = () => {
    const y = goes.current;
    if (y == null) return;
    scroll.current?.scrollTo({ y, animated: false });
    if (tall.current.page - tall.current.seen >= y) goes.current = null;
  };

  useLayoutEffect(() => {
    if (noticed)
      notice.current?.measureInWindow((_x, _y, _wide, height) => {
        if (height > 0) setHigh(height + GAP);
      });
  }, [noticed]);
  useLayoutEffect(() => {
    const down = shown - taken.current;
    if (down === 0) return;
    taken.current = shown;
    const from = goes.current ?? offset.current;
    const goBy = (by: number) => {
      const to = Math.max(0, from + by);
      if (to === from && goes.current == null) return;
      goes.current = to;
      go();
    };
    if (shown === 0) goBy(down);
    else
      (scroll.current as unknown as ViewInstance | null)?.measureInWindow((_left, top, _w, seen) =>
        notice.current?.measureInWindow((_x, y, _wide, height) => {
          const start = y - top - LINE_KEPT;
          const cut = y + height > top + seen - under;
          goBy(lifts ? Math.min(down, start) : cut ? start : Math.min(start, 0));
        }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  return {
    by: lifts ? shown : 0,
    notice,
    onNotice: ({ nativeEvent }: LayoutChangeEvent) => setHigh(nativeEvent.layout.height + GAP),
    onTall: (part: 'page' | 'seen', height: number) => {
      tall.current[part] = height;
      go();
      // A page too short for it ends with the notice in sight, and is not to move again later.
      if (part === 'page' && !lifts) goes.current = null;
    },
  };
}

/** The message's own head, and one line of it at its foot once the page has gone up under the bar. */
function Head({
  who,
  page,
  hold,
  line,
  onLayout,
}: {
  who: Who;
  page: WhoPage;
  hold: Hold;
  line: number | null;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const stacked = useStacked();

  return (
    <View onLayout={onLayout}>
      <View style={line != null && !stacked && styles.clear}>
        <WhoHead receipt={who.receipt} page={page} hold={hold} />
      </View>
      {line != null && line > 0 && !stacked && (
        <View
          style={[styles.short, { minHeight: line }]}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="demo.automatic.resend.short"
        >
          <Words
            size={15}
            line={1.2}
            weight="bold"
            tracking={-0.01}
            numberOfLines={1}
            style={styles.shrink}
          >
            {page.title}
          </Words>
          <View style={styles.between} />
          <Words size={14} line={1.2} ink={INK2} numberOfLines={1} style={styles.grow}>
            {page.under}
          </Words>
        </View>
      )}
    </View>
  );
}

function Review({
  resend,
  who,
  setup,
  named,
  guard,
  stands,
  hold,
  usable,
  onEnd,
}: {
  resend: Resend;
  who: Who;
  setup: Setup;
  /** The message, as its first line. */
  named: string;
  guard: ReviewGuard;
  stands: boolean;
  hold: Hold;
  usable: number;
  /** Told how tall the card's end is, from a charge of three lines down, or null where it has none. */
  onEnd: (tall: number | null) => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const over = marksOver(useTextScale());
  const { opened, says, found, ticked, waits, namesAll } = resend;
  const { receipt } = who;
  const sent = sentOf(setup, receipt);
  const nobody = says.people.length === 0 ? nobodyWords(speech, says) : null;
  const held = sent == null ? null : heldIn(setup, sent, says);
  const words = resendWords(speech, says, found, held);
  const forms = useMemo(
    () => (stands ? [] : formsOf(speech, receipt, opened)),
    [stands, speech, receipt, opened],
  );
  const { peoples, reasons } = useMemo(
    () => ({
      peoples: unlike(forms, ({ people, counted }) => [people, counted]),
      reasons: unlike(forms, ({ held, free, unsure, left, cost }) => [
        held,
        free,
        unsure,
        left,
        cost,
      ]),
    }),
    [forms],
  );
  const { keeps, part, onPart } = useKept(stands ? 0 : usable);
  const ending = useRef({ tall: 0, wraps: false });
  const tellEnd = (now: Partial<typeof ending.current>) => {
    ending.current = { ...ending.current, ...now };
    onEnd(ending.current.wraps ? ending.current.tall + (over ? INSET.over : PAD) + EDGE : null);
  };
  const { meant } = guard;
  const onAll = meant({ do: 'who', act: { do: 'namesAll' } });

  return (
    <View
      style={[styles.card, over && styles.cardOver]}
      testID="demo.automatic.resend.card"
      {...guard.touches}
    >
      <View onLayout={onPart('named')}>
        <Words size={13} line={1.3} weight="semibold" ink={INK2} accessible>
          {named}
        </Words>
      </View>
      {nobody != null ? (
        <>
          <Words
            ref={hold('who.card')}
            size={18}
            weight="bold"
            figures
            accessible
            accessibilityRole="header"
          >
            {nobody.title}
          </Words>
          <Words size={14} line={1.45} weight="medium" ink={INK2} accessible>
            {nobody.guidance}
          </Words>
        </>
      ) : (
        <>
          <Room
            forms={[...new Set(forms.map(({ title }) => title))]}
            keeps={keeps}
            onHigh={part.title}
          >
            {(title) => (
              <Words size={18} weight="bold" figures accessible accessibilityRole="header">
                {title ?? words.title}
              </Words>
            )}
          </Room>
          {(words.people.length > 0 || keeps) && (
            <Room forms={peoples} keeps={keeps} onHigh={part.people}>
              {(form) => (
                <People
                  words={form ?? words}
                  onLists={meant({ do: 'lists' })}
                  lists={form == null ? hold('who.lists') : null}
                />
              )}
            </Room>
          )}
          <View onLayout={onPart('already')}>
            <Words size={14} line={1.45} weight="medium" ink={INK2} accessible>
              {t(
                sent != null && onPageOnly(sent)
                  ? 'eventMessages.who.alreadyOnPageFirstTell'
                  : 'eventMessages.who.alreadyOnPage',
              )}
            </Words>
          </View>
        </>
      )}
      {nobody != null && !canBeChosen(setup, who) ? (
        <Words
          size={14}
          line={1.45}
          weight="medium"
          ink={INK2}
          accessible
          testID="demo.automatic.resend.chosen"
        >
          {nobody.channels}
        </Words>
      ) : (
        <View style={styles.chips} onLayout={onPart('chips')}>
          {CHANNELS.map((channel) => (
            <ChannelChip
              key={channel}
              word={unbroken(channelWords(t, channel))}
              spoken={channelWords(t, channel)}
              on={ticked.includes(channel)}
              alone
              over={over}
              reason={held?.channel === channel ? words.held?.said : undefined}
              disabled={waits?.for === 'check'}
              onPress={meant({ do: 'who', act: { do: 'tick', channel } })}
              testID={`demo.automatic.resend.by.${channel}`}
            />
          ))}
        </View>
      )}
      {nobody != null ? (
        nobody.left != null && <Left left={nobody.left} all={namesAll} onAll={onAll} />
      ) : (
        <Room forms={reasons} keeps={keeps} onHigh={part.explains}>
          {(form) => (
            <Explains
              words={form ?? words}
              all={form == null && namesAll}
              charged={stands}
              onAll={onAll}
            />
          )}
        </Room>
      )}
      {nobody != null && (
        <Words size={14} line={1.45} weight="medium" ink={INK2} accessible>
          {nobody.leads}
        </Words>
      )}
      {!stands && (
        <ResendEnd
          resend={resend}
          words={words}
          guard={guard}
          again={!keeps}
          onLayout={(event) => {
            onPart('actions')(event);
            tellEnd({ tall: event.nativeEvent.layout.height });
          }}
          onWraps={(wraps) => tellEnd({ wraps })}
        />
      )}
    </View>
  );
}

function People({
  words: { people, counted },
  onLists,
  lists,
}: {
  words: ResendWords;
  onLists: () => void;
  lists: Ref<ViewInstance>;
}) {
  const { t } = useWords();
  if (people.length === 0) return null;

  return (
    <View style={counted && styles.counted}>
      <View style={styles.most} testID="demo.automatic.resend.people">
        {people.map((one) => (
          <Words key={one} size={13.5} line={1.33} weight="semibold" figures={counted} accessible>
            {one}
          </Words>
        ))}
      </View>
      {counted && (
        <LinkButton
          ref={lists}
          label={story(t, 'viewLists')}
          onPress={onLists}
          style={styles.toLists}
          testID="demo.automatic.resend.lists"
        />
      )}
    </View>
  );
}

function Explains({
  words: { held, free, unsure, left, cost },
  all,
  charged,
  onAll,
}: {
  words: ResendWords;
  all: boolean;
  /** What it takes stands over Send in sight, so here it is only said against what it was. */
  charged: boolean;
  onAll: () => void;
}) {
  const uses = charged && !cost.changed ? null : cost.uses;

  return (
    <View style={styles.explains}>
      {held != null && <HeldLine words={held} />}
      {free != null && (
        <Words size={14} line={1.45} ink={INK2} accessible testID="demo.automatic.resend.free">
          {free}
        </Words>
      )}
      {unsure != null && (
        <Words size={14} line={1.45} ink={INK2} figures accessible>
          {unsure}
        </Words>
      )}
      {left != null && <Left left={left} all={all} onAll={onAll} />}
      {(uses != null || cost.rest.length > 0) && (
        <View style={styles.cost}>
          {uses != null && (
            <Words
              size={14}
              line={1.45}
              weight={cost.changed ? 'semibold' : 'regular'}
              ink={cost.changed ? tokens.colorInk : INK2}
              figures
              accessible
            >
              {uses}
            </Words>
          )}
          {cost.rest.map((one) => (
            <Words key={one} size={14} line={1.45} ink={INK2} figures accessible>
              {one}
            </Words>
          ))}
        </View>
      )}
    </View>
  );
}

/** Why a channel stays ticked. The channel itself says it aloud, so it is no stop of its own. */
function HeldLine({ words }: { words: HeldWords }) {
  const side = useMarkSize(16);
  const over = marksOver(useTextScale());

  return (
    <View
      style={[styles.held, over && styles.heldOver]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="demo.automatic.resend.held"
    >
      <AtFirstLine on={!over} words={14} line={1.45} mark={side}>
        <KitMark name="info" size={side} ink={INK2} weight={2.2} />
      </AtFirstLine>
      <Words size={14} line={1.45} weight="medium" style={!over && styles.grow}>
        {words.shown}
      </Words>
    </View>
  );
}

/** What the page leaves under a card whose charge takes three lines: with the label just under the bar, and Change it still clear of the tabs. */
function endRoom({
  seen,
  end,
  room,
  tabs,
}: {
  seen: number;
  end: number;
  room: number;
  tabs: number;
}): number {
  const clear = Math.max(0, seen - end - LABEL_KEPT);

  return Math.min(room, Math.max(clear, tabs + LINE_KEPT));
}

/** Who still cannot be told, and why: the first of them until See all is pressed. */
function Left({ left, all, onAll }: { left: LeftWords; all: boolean; onAll: () => void }) {
  const names = all ? left.names : left.names.slice(0, LEFT_NAMED);

  return (
    <View style={styles.left}>
      <Words size={14} line={1.4} weight="semibold" figures accessible>
        {left.head}
      </Words>
      {names.map((one) => (
        <Words key={one} size={13.5} line={1.4} weight="medium" ink={INK2} accessible>
          {one}
        </Words>
      ))}
      {names.length < left.names.length && (
        <LinkButton label={left.all} onPress={onAll} testID="demo.automatic.resend.all" />
      )}
    </View>
  );
}

/** Whether the card keeps room for its tallest form: not where that would make it taller than what is in sight. It is told from the parts, which are the same height with the room and without it. */
function useKept(usable: number) {
  const [highs, setHighs] = useState({
    named: 0,
    title: 0,
    people: 0,
    already: 0,
    chips: 0,
    explains: 0,
    actions: 0,
  });
  type Part = keyof typeof highs;
  const { part, onPart } = useMemo(() => {
    const set = (one: Part) => (high: number) =>
      setHighs((was) => (was[one] === high ? was : { ...was, [one]: high }));

    return {
      part: { title: set('title'), people: set('people'), explains: set('explains') },
      onPart:
        (one: Part) =>
        ({ nativeEvent }: LayoutChangeEvent) =>
          set(one)(nativeEvent.layout.height),
    };
  }, []);
  const parts = Object.values(highs);
  const tall =
    parts.reduce((sum, high) => sum + high, 0) + GAP * (parts.length - 1) + 2 * (PAD + EDGE);

  return { keeps: tall <= usable, part, onPart };
}

/** One of each of the forms that show something else. */
const unlike = (forms: readonly ResendWords[], shows: (form: ResendWords) => unknown) => [
  ...new Map(forms.map((form) => [JSON.stringify(shows(form)), form])).values(),
];

/** As tall as the tallest of all its forms while it `keeps` room for them, so that what stands under it stays put whichever is shown. */
function Room<Form>({
  forms,
  keeps,
  onHigh,
  children,
}: {
  forms: readonly Form[];
  keeps: boolean;
  onHigh: (high: number) => void;
  children: (form: Form | null) => ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState({ at: '', high: 0 });
  useLayoutEffect(() => onHigh(room.high), [onHigh, room.high]);

  return (
    <View style={{ minHeight: keeps ? room.high : 0 }}>
      {forms.length > 0 && (
        <View style={styles.cut} testID="demo.automatic.resend.forms">
          <Measured>
            {forms.map((form, index) => (
              <View
                key={index}
                onLayout={({ nativeEvent: { layout } }) => {
                  const at = `${fontScale}|${Math.round(layout.width)}`;
                  setRoom((was) => {
                    if (was.at === at && was.high >= layout.height) return was;

                    return { at, high: layout.height };
                  });
                }}
              >
                {children(form)}
              </View>
            ))}
          </Measured>
        </View>
      )}
      {children(null)}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  page: { gap: GAP },
  event: { paddingBottom: 2 },
  clear: { opacity: 0 },
  short: {
    position: 'absolute',
    left: 4,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  between: { width: 1, height: 16, backgroundColor: 'rgba(13,13,18,0.22)' },
  missed: { paddingTop: 2, paddingHorizontal: 4 },
  notice: { paddingHorizontal: 4 },
  card: {
    maxWidth: CARD_MOST,
    gap: GAP,
    padding: PAD,
    borderWidth: EDGE,
    borderColor: tokens.colorAccent,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
  },
  cardOver: { paddingHorizontal: INSET.over },
  held: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  heldOver: { flexDirection: 'column', gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  explains: { gap: GAP },
  counted: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  most: { maxWidth: '100%' },
  toLists: { maxWidth: '100%', alignSelf: 'center' },
  left: { alignItems: 'flex-start', gap: 3 },
  cost: { gap: 2 },
  cut: { position: 'absolute', left: 0, right: 0, top: 0, height: 0, overflow: 'hidden' },
});
