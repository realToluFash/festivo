import { type RefObject, useRef } from 'react';
import {
  AccessibilityInfo,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { heardOnly } from '../../components/heardOnly.ts';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { SETTLED_MS, ScreenScroll } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useLayerScroll } from '../layerHooks.ts';
import {
  Hairline,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { FootScroll, PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Pressable } from '../pressedRow.tsx';
import { EventLine } from '../writeToGuests/WriteEvent.tsx';
import { useFoot } from '../writeToGuests/WriteFrame.tsx';
import { Card, PRESS_ROUND } from '../writeToGuests/WriteParts.tsx';
import type { Act } from './automaticFlow.ts';
import { whenItGoes } from './automaticLines.ts';
import { FootFade } from './AutomaticPane.tsx';
import { type Hold, INK2 } from './AutomaticParts.tsx';
import { ResendReview } from './AutomaticResend.tsx';
import type { Setup } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import type { Start } from './automaticStates.ts';
import type { WhoPage } from './automaticWho.ts';
import type { Who } from './automaticWhoFlow.ts';
import type { WhoFoot } from './AutomaticWhoFoot.tsx';
import { Guest } from './AutomaticWhoGuest.tsx';
import { LINE_KEPT, WhoHead, useWhoInset } from './AutomaticWhoHead.tsx';
import { WhoMark, partFill } from './AutomaticWhoMark.tsx';
import { story } from './automaticWords.ts';
import type { AutomaticPage } from './useAutomaticPage.ts';

/** As far under the bar as a list's heading stands where the page opened on one guest. */
const HEADED = 26;

/** Who a sent message reached, and over it the review of a resend: a page of its own on a phone, beside the list on an iPad. */
export function WhoReached({
  automatic,
  who,
  page,
  standing,
  placeRef,
  onMessage,
  onElse,
}: {
  automatic: AutomaticPage;
  who: Who;
  page: WhoPage;
  standing: WhoFoot;
  /** Where the state has the page, for as long as nothing has gone there yet. */
  placeRef: RefObject<Start['place']>;
  /** Back to the message it is of, where that is open behind it. */
  onMessage?: () => void;
  onElse: (what: string) => void;
}) {
  const { flow, act, hold } = automatic;
  const { setup } = flow.live;
  const phone = useShellLayout() === 'phone';
  const foot = useFoot();
  const reviewing = who.resend != null;
  const over = standing.foot;
  const review = who.resend != null && (
    <ResendReview
      resend={who.resend}
      who={who}
      page={page}
      setup={setup}
      hold={hold}
      foot={standing}
    />
  );

  return (
    <View
      style={styles.grow}
      onLayout={({ nativeEvent }) => standing.onSeen(nativeEvent.layout.height)}
      testID="demo.automatic.who.frame"
    >
      {standing.measured}
      <Behind
        covered={reviewing}
        style={[styles.grow, reviewing && styles.behind]}
        pointerEvents={reviewing ? 'none' : 'auto'}
      >
        <Receipt
          key={who.receipt}
          who={who}
          page={page}
          setup={setup}
          act={act}
          hold={hold}
          standing={standing}
          placeRef={placeRef}
          onMessage={onMessage ?? (() => onElse(page.title))}
          onElse={onElse}
        />
      </Behind>
      {phone || !reviewing || over == null ? (
        review
      ) : (
        <PhoneFoot tall={over.tall}>
          {review}
          <TabFade image={over.image} />
        </PhoneFoot>
      )}
      {!phone && !(reviewing && over != null) && (
        <FootFade height={over?.tall ?? foot} {...(over != null && { image: over.image })} />
      )}
      {!phone && over?.children}
    </View>
  );
}

function Receipt({
  who,
  page,
  setup,
  act,
  hold,
  standing: { room, follows },
  placeRef,
  onMessage,
  onElse,
}: {
  who: Who;
  page: WhoPage;
  setup: Setup;
  act: (one: Act) => void;
  hold: Hold;
  standing: WhoFoot;
  placeRef: RefObject<Start['place']>;
  onMessage: () => void;
  onElse: (what: string) => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const inset = useWhoInset(4);
  const scroll = useRef<ScrollViewInstance>(null);
  const body = useLayerScroll(scroll, {});
  const list = useRef<ViewInstance>(null);
  const first = useRef<ViewInstance>(null);
  const name = useRef<ViewInstance>(null);
  const rule = useRef<TextHandle>(null);
  const by = (down: number) =>
    scroll.current?.scrollTo({ y: Math.max(0, body.offset.current + down), animated: false });

  const onLaidOut = () => {
    const to = placeRef.current;
    placeRef.current = undefined;
    if (to === 'end') scroll.current?.scrollToEnd({ animated: false });
    if (to === 'guest') toGuest({ scroll, list, first, name }, room, by);
  };
  const toRule = () => {
    void AccessibilityInfo.isReduceMotionEnabled().then((still) =>
      scroll.current?.scrollToEnd({ animated: !still }),
    );
    setTimeout(() => moveScreenReaderFocus(rule.current), SETTLED_MS);
  };

  return (
    <FootScroll
      ref={scroll}
      foot={room}
      style={styles.grow}
      contentContainerStyle={inset}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      scrollsToTop={phone}
      onContentSizeChange={() => {
        body.laidOut();
        onLaidOut();
      }}
      onLayout={() => {
        body.laidOut();
        body.resized();
      }}
      {...body.handlers}
      testID="demo.automatic.who"
    >
      <ScreenScroll.Provider value={body.screenScroll}>
        <View style={styles.page}>
          {phone && <EventLine style={styles.event} />}
          <WhoHead
            receipt={who.receipt}
            page={page}
            hold={hold}
            {...(who.receipt === 'before' && { onRule: toRule })}
            onMessage={onMessage}
          />
          <Sum page={page} />
          <View ref={list} collapsable={false}>
            <ListHead who={who} page={page} act={act} hold={hold} />
          </View>
          <View style={styles.groups}>
            {page.empty != null && (
              <Words size={15} line={1.45} ink={INK2} accessible style={styles.empty}>
                {page.empty}
              </Words>
            )}
            {page.groups.map(({ group, words, count, guests }, at) => (
              // With a testID, TalkBack would read the group whole and stay on it.
              <View key={group} ref={at === 0 ? first : undefined} collapsable={false}>
                <Words
                  size={15}
                  weight="bold"
                  accessible
                  accessibilityRole="header"
                  style={styles.group}
                >
                  {words}
                  <Words size={15} weight="semibold" ink={INK2} figures>
                    {` · ${count}`}
                  </Words>
                </Words>
                <Card style={styles.card}>
                  {guests.map((guest, index) => (
                    <View key={guest.id}>
                      {index > 0 && <Hairline inset={68} />}
                      <Guest
                        guest={guest}
                        who={who}
                        act={act}
                        hold={hold}
                        nameRef={at === 0 && index === 0 ? name : undefined}
                        onElse={onElse}
                      />
                    </View>
                  ))}
                </Card>
              </View>
            ))}
          </View>
          {follows}
          {who.receipt === 'before' && (
            <View style={styles.rule}>
              <Words
                ref={rule}
                size={16}
                weight="bold"
                accessible
                accessibilityRole="header"
                style={styles.starts}
              >
                {story(t, 'whenItGoes')}
              </Words>
              {whenItGoes(speech, setup, 'before').map((words) => (
                <Words key={words} size={14} line={1.45} ink={INK2} figures accessible>
                  {words}
                </Words>
              ))}
            </View>
          )}
        </View>
      </ScreenScroll.Provider>
    </FootScroll>
  );
}

/** Goes on only where what can be done for the first guest is not all in sight, and never past their name. */
function toGuest(
  {
    scroll,
    list,
    first,
    name,
  }: { scroll: RefObject<ScrollViewInstance | null> } & Record<
    'list' | 'first' | 'name',
    RefObject<ViewInstance | null>
  >,
  foot: number,
  by: (down: number) => void,
) {
  (scroll.current as unknown as ViewInstance | null)?.measureInWindow((_x, top, _w, room) =>
    list.current?.measureInWindow((_left, listY) =>
      first.current?.measureInWindow((_at, y, _wide, height) => {
        const over = y + height - (top + room - foot);
        if (over > 0)
          name.current?.measureInWindow((_from, nameY) =>
            by(Math.min(Math.max(listY - top - HEADED, over), nameY - top - LINE_KEPT)),
          );
      }),
    ),
  );
}

function Sum({ page: { sentOn, reached, sum, parts } }: { page: WhoPage }) {
  const mark = useMarkSize(16);
  const all = parts.reduce((sofar, { count }) => sofar + count, 0);

  return (
    <Card style={styles.sum} testID="demo.automatic.who.sum">
      {sentOn != null && (
        <Words size={14} line={1.4} ink={INK2} figures accessible>
          {sentOn}
        </Words>
      )}
      <Words
        size={24}
        line={1.2}
        weight="bold"
        tracking={-0.01}
        figures
        accessible
        accessibilityRole="header"
      >
        {reached}
      </Words>
      {sum !== '' && (
        <Words size={14} line={1.4} ink={INK2} figures accessible>
          {sum}
        </Words>
      )}
      <View
        style={styles.bar}
        {...heardOnly()}
        accessibilityRole="image"
        accessibilityLabel={reached}
      >
        {parts.map((part) => (
          <View
            key={part.group}
            style={[
              styles.part,
              { flexBasis: `${(100 * part.count) / all}%`, backgroundColor: partFill(part.mark) },
            ]}
          />
        ))}
      </View>
      <View style={styles.legend}>
        {parts.map((part) => (
          <View key={part.group} style={styles.named}>
            <WhoMark mark={part.mark} side={mark} />
            <Words size={14} weight="medium" figures accessible style={styles.shrink}>
              {part.words}
            </Words>
          </View>
        ))}
      </View>
    </Card>
  );
}

function ListHead({
  who,
  page,
  act,
  hold,
}: {
  who: Who;
  page: WhoPage;
  act: (one: Act) => void;
  hold: Hold;
}) {
  const { t } = useWords();
  const stacked = useStacked();
  const glyph = useMarkSize(16);
  const down = useMarkSize(14);
  const filter = t('eventMessages.who.filter');

  return (
    <View style={[styles.listHead, stacked && styles.listHeadStacked]}>
      <Words
        ref={hold('who.list')}
        size={18}
        weight="bold"
        figures
        accessible
        accessibilityRole="header"
        style={!stacked && styles.grow}
      >
        {page.head}
      </Words>
      <Pressable
        ref={hold('who.filter')}
        onPress={() => act({ do: 'filter' })}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${filter}, ${page.head}`}
        testID="demo.automatic.who.filter"
      >
        <View style={styles.pill}>
          <KitMark name="filter" size={glyph} ink={tokens.colorInk} weight={2.2} />
          <PillWords size={15} weight="semibold">
            {filter}
          </PillWords>
          <KitMark name="down" size={down} ink={INK2} weight={2.4} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  page: { gap: 10 },
  event: { paddingBottom: 2 },
  sum: { gap: 2, paddingTop: 14, paddingBottom: 16, paddingHorizontal: 16 },
  bar: { flexDirection: 'row', gap: 3, marginTop: 10 },
  part: { flexShrink: 1, minWidth: 10, height: 10, borderRadius: 5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 8 },
  named: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  listHead: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  listHeadStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  round: PRESS_ROUND,
  pill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  groups: { marginTop: -10 },
  group: { minHeight: 36, paddingTop: 10, paddingHorizontal: 4 },
  empty: { paddingTop: 10, paddingHorizontal: 4 },
  card: { overflow: 'hidden' },
  rule: { gap: 4, paddingTop: 4, paddingHorizontal: 4 },
  starts: { alignSelf: 'flex-start' },
});
