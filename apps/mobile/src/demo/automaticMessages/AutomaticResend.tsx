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
import { Measured } from '../Measured.tsx';
import { Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { FootScroll } from '../phoneFoot.tsx';
import { EventLine } from '../writeToGuests/WriteEvent.tsx';
import { useFoot } from '../writeToGuests/WriteFrame.tsx';
import { LinkButton, WideButton } from '../writeToGuests/WriteParts.tsx';
import { ChannelChip } from '../writeToGuests/ChannelChip.tsx';
import { CHANNELS } from '../writeToGuests/writeRules.ts';
import type { Act } from './automaticFlow.ts';
import { channelWords } from './automaticLines.ts';
import { type Hold, INK2 } from './AutomaticParts.tsx';
import {
  type LeftWords,
  type ResendWords,
  formsOf,
  foundWords,
  lineLeft,
  nobodyWords,
  resendWords,
} from './automaticResend.ts';
import { onPageOnly, sentOf } from './automaticReceipt.ts';
import type { Setup } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';
import type { WhoPage } from './automaticWho.ts';
import { type Resend, type Who, canBeChosen, isHeld } from './automaticWhoFlow.ts';
import { ON_ITS_WAY, Refused } from './AutomaticWhoGuest.tsx';
import { LINE_KEPT, WhoHead, useWhoInset } from './AutomaticWhoHead.tsx';

const GAP = 10;
const PAD = 14;
const EDGE = 2;
/** Names given of those who still cannot be told, before See all. */
const LEFT_NAMED = 2;
/** What a Send counts for that began while the card was being counted again. */
const NOTHING = -1;

/** The app's own review of a resend: over it how many were missed, in it who gets it, who still cannot, and the cost. */
export function ResendReview({
  resend,
  who,
  page,
  setup,
  act,
  hold,
}: {
  resend: Resend;
  who: Who;
  page: WhoPage;
  setup: Setup;
  act: (one: Act) => void;
  hold: Hold;
}) {
  const speech = useWords();
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const foot = useFoot();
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
  const { by, notice, onNotice, onTall } = useLift(scroll, body.offset, found != null);

  return (
    <FootScroll
      ref={scroll}
      foot={foot}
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
            act={act}
            hold={hold}
            usable={seen === 0 ? Infinity : seen - foot - inset.paddingTop}
          />
        </View>
      </ScreenScroll.Provider>
    </FootScroll>
  );
}

/** Takes the page up by as much as the notice over the card needs, and down as it goes, so that the card stays where it was: but no further than the notice itself, which larger text may have above what is in sight. */
function useLift(
  scroll: RefObject<ScrollViewInstance | null>,
  offset: RefObject<number>,
  noticed: boolean,
) {
  const notice = useRef<ViewInstance>(null);
  const taken = useRef(0);
  /** Where the page is still to go: it cannot until it is long enough. */
  const goes = useRef<number | null>(null);
  const tall = useRef({ page: 0, seen: 0 });
  const [high, setHigh] = useState(0);
  const by = noticed ? high : 0;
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
    const down = by - taken.current;
    if (down === 0) return;
    taken.current = by;
    const from = goes.current ?? offset.current;
    const goTo = (most: number) => {
      goes.current = Math.max(0, from + Math.min(down, most));
      go();
    };
    if (by === 0) goTo(down);
    else
      (scroll.current as unknown as ViewInstance | null)?.measureInWindow((_left, top) =>
        notice.current?.measureInWindow((_x, y) => goTo(y - top - LINE_KEPT)),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [by]);

  return {
    by,
    notice,
    onNotice: ({ nativeEvent }: LayoutChangeEvent) => setHigh(nativeEvent.layout.height + GAP),
    onTall: (part: 'page' | 'seen', height: number) => {
      tall.current[part] = height;
      go();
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
  act,
  hold,
  usable,
}: {
  resend: Resend;
  who: Who;
  setup: Setup;
  act: (one: Act) => void;
  hold: Hold;
  usable: number;
}) {
  const speech = useWords();
  const { t } = speech;
  const { opened, says, found, ticked, waits, saying, namesAll } = resend;
  const { receipt } = who;
  const nobody = says.people.length === 0 ? nobodyWords(speech, says) : null;
  const words = resendWords(speech, says, found);
  const forms = useMemo(() => formsOf(speech, receipt, opened), [speech, receipt, opened]);
  const { keeps, part, onPart } = useKept(usable);
  const sent = sentOf(setup, receipt);
  const pressedOn = useRef<number | null>(null);
  const checking = waits?.for === 'check';
  const send = () =>
    act({ do: 'who', act: { do: 'sendAll', saying: pressedOn.current ?? saying } });
  const onAll = () => act({ do: 'who', act: { do: 'namesAll' } });

  return (
    <View style={styles.card} testID="demo.automatic.resend.card">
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
              word={channelWords(t, channel)}
              on={ticked.includes(channel)}
              alone
              disabled={checking || isHeld(setup, who, channel)}
              onPress={() => act({ do: 'who', act: { do: 'tick', channel } })}
              testID={`demo.automatic.resend.by.${channel}`}
            />
          ))}
        </View>
      )}
      {nobody != null ? (
        nobody.left != null && <Left left={nobody.left} all={namesAll} onAll={onAll} />
      ) : (
        <Room forms={forms} keeps={keeps} onHigh={part.explains}>
          {(form) => (
            <Explains
              words={form ?? words}
              all={form == null && namesAll}
              onAll={onAll}
              onLists={() => act({ do: 'lists' })}
              lists={form == null ? hold('who.lists') : null}
            />
          )}
        </Room>
      )}
      <View style={styles.actions} onLayout={onPart('actions')}>
        {nobody == null && (
          <WideButton
            label={words.send}
            kind="main"
            glyph="plane"
            tall
            dim={checking ? ON_ITS_WAY : undefined}
            onPressIn={() => {
              pressedOn.current = waits == null ? saying : NOTHING;
            }}
            onPressOut={() => {
              setTimeout(() => {
                pressedOn.current = null;
              }, 0);
            }}
            onPress={send}
            testID="demo.automatic.resend.send"
          />
        )}
        <LinkButton
          label={t('eventMessages.changeIt')}
          hint={nobody?.guidance}
          onPress={() => act({ do: 'who', act: { do: 'resendBack' } })}
          testID="demo.automatic.resend.change"
        />
      </View>
    </View>
  );
}

function Explains({
  words: { people, counted, unsure, left, cost, costs },
  all,
  onAll,
  onLists,
  lists,
}: {
  words: ResendWords;
  all: boolean;
  onAll: () => void;
  onLists: () => void;
  lists: Ref<ViewInstance>;
}) {
  const { t } = useWords();

  return (
    <View style={styles.explains}>
      {people.length > 0 && (
        <View style={counted && styles.counted}>
          <View style={styles.most} testID="demo.automatic.resend.people">
            {people.map((one) => (
              <Words
                key={one}
                size={13.5}
                line={1.33}
                weight="semibold"
                figures={counted}
                accessible
              >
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
      )}
      {unsure != null && (
        <Words size={14} line={1.45} ink={INK2} figures accessible>
          {unsure}
        </Words>
      )}
      {left != null && <Left left={left} all={all} onAll={onAll} />}
      <View style={styles.cost}>
        {cost.map((one, at) => {
          const changed = at === 0 && costs === 'changed';

          return (
            <Words
              key={one}
              size={14}
              line={1.45}
              weight={changed ? 'semibold' : 'regular'}
              ink={changed ? tokens.colorInk : INK2}
              figures
              accessible
            >
              {one}
            </Words>
          );
        })}
      </View>
    </View>
  );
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
  const [highs, setHighs] = useState({ title: 0, already: 0, chips: 0, explains: 0, actions: 0 });
  type Part = keyof typeof highs;
  const { part, onPart } = useMemo(() => {
    const set = (one: Part) => (high: number) =>
      setHighs((was) => (was[one] === high ? was : { ...was, [one]: high }));

    return {
      part: { title: set('title'), explains: set('explains') },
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
    maxWidth: 520,
    gap: GAP,
    padding: PAD,
    borderWidth: EDGE,
    borderColor: tokens.colorAccent,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
  },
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
  actions: { gap: 4, paddingTop: 4 },
});
