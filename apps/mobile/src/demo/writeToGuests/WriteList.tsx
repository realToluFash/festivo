import { formatEventClock, wallDay } from '@soirely/domain';
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import { type ScrollViewInstance, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import { useLayerScroll } from '../layerHooks.ts';
import {
  AtFirstLine,
  Chevron,
  BarWords,
  Hairline,
  JewelDisc,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll } from '../phoneFoot.tsx';
import { Pressable } from '../pressedRow.tsx';
import { type Blocker, BlockedSteps } from './WriteBlocked.tsx';
import { useFoot } from './WriteFrame.tsx';
import { useHeadRoom } from './useHeadRoom.ts';
import { useWholeWindow } from './WriteLayer.tsx';
import { Card, HelpLine, SectionWord, WideButton } from './WriteParts.tsx';
import { FailedList, LoadingList } from './WriteLoad.tsx';
import { BubblesPicture } from './WritePicture.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { talkName } from './WriteTalk.tsx';
import { type Talk, newest } from './talks.ts';
import {
  type Draft,
  type Flow,
  type Item,
  type Message,
  groupsOf,
  heldNotices,
  listedDrafts,
  missedBy,
  nameAlone,
  needsYou,
  threadOf,
  writtenTo,
} from './writeFlow.ts';
import { channelNames, draftLine, reachedSaid, rowTo, titleOr, totalsLine } from './writeLines.ts';
import { MISSED_INVITATION, WRITER } from './writeSample.ts';
import { type Say, type Speech, story } from './writeWords.ts';
import { attemptLine, attemptRow, endedRow, missedLine } from './scheduleAttempt.ts';
import { unsentRow } from './unsentRow.ts';
import { type Channel, invitationReach, totalsOf } from './writeRules.ts';

const NONE: readonly never[] = [];
const INK2 = tokens.colorInkSecondary;
const DAY_MS = 86_400_000;
const INVITED_AT = '2026-10-01T10:00:00Z';
const PINS_AT = 12;
/** Where board 25 rests: the second conversation under the title that stays. */
const SCROLLED_TO = 304;

/** Words that wrap as one, until larger text needs every place to break. */
export function useUnbroken(): (words: string) => string {
  const stacked = useStacked();

  return (words) => (stacked ? words : words.replaceAll(' ', '\u00a0'));
}

const isScheduling = ({ attempt, missed }: Draft): boolean =>
  attempt?.goesAt != null || missed != null;

/** When the newest of it came: the hour today, the weekday within the week, the date before that. */
export function whenOf({ locale, event }: Speech, at: string): string {
  const { zone, now } = event;
  const day = wallDay(at, zone);
  if (day === wallDay(now, zone)) return formatEventClock(at, zone, locale);
  const days = (Date.parse(wallDay(now, zone)) - Date.parse(day)) / DAY_MS;

  return new Intl.DateTimeFormat(locale, {
    ...(days > 0 && days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
    timeZone: zone,
  }).format(new Date(at));
}

export interface ListActs {
  onNew: () => void;
  onDraft: (id: string) => void;
  onMessage: (id: string) => void;
  onTalk: (id: string) => void;
  onWaiting: () => void;
  onElse: (what: string) => void;
  /** To where the event is made live, or to what it waits for, by the button’s word. */
  onMakeLive: (what: string) => void;
}

const TITLE_ID = 'demo.write.title';
const EVENT_ID = 'demo.write.event';
const NEW_ID = 'demo.write.start';

export function MessagesList({
  flow,
  stage,
  conversations,
  sends,
  scrolled,
  selected,
  acts,
  automatic,
  inbox,
  load = null,
  onRetry,
  blocked = NONE,
  named,
  titleRef,
  newRef,
}: {
  flow: Flow;
  stage: 'planning' | 'draft';
  conversations: boolean;
  sends: boolean;
  scrolled: boolean;
  /** The row whose page is open beside the list on an iPad. */
  selected: string | null;
  acts: ListActs;
  /** The way in to Automatic messages; null for an event it has no dates or counts of. */
  automatic: ReactNode;
  /** The conversations of a later day, in place of this day's. */
  inbox?: ReactNode;
  /** Its first read, still out or failed: nothing of the event is told until it is in. */
  load?: 'loading' | 'failed' | null;
  onRetry?: () => void;
  /** What keeps a draft from being made live. */
  blocked?: readonly Blocker[];
  /** The event, over the list's title. */
  named?: ReactNode;
  titleRef: Ref<TextHandle>;
  newRef: Ref<ViewInstance>;
}) {
  const speech = useSpeech();
  const { t, locale } = speech;
  const layout = useShellLayout();
  const unbroken = useUnbroken();
  const unsent = t('eventMessages.notSentYet');
  const phone = layout === 'phone';
  const stacked = useStacked();
  const foot = useFoot();
  const room = useHeadRoom(named != null, foot);
  const scroll = useRef<ScrollViewInstance>(null);
  const placed = useRef(!scrolled);
  const [pinned, setPinned] = useState(scrolled);
  const body = useLayerScroll(scroll, {
    onTouched: () => {
      placed.current = true;
    },
    onScrolled: (y) => setPinned(y > PINS_AT),
  });
  const side = phone ? tokens.spaceXxl : 16;
  const live = stage === 'planning';
  const begun = conversations || flow.messages.length + flow.talks.length > 0;
  const starts = live && sends && begun;
  const waiting = heldNotices(flow);
  const counting = flow.messages.filter((one) => one.state === 'counting' && one.under == null);
  const scheduled = flow.messages.filter((one) => one.state === 'scheduled');
  const { needs, done } = groupsOf(flow, conversations ? INVITED_AT : null);
  const drafts = listedDrafts(flow);
  const [first = '', ...rest] = t('eventMessages.noneLine').split(/(?<=\.)\s/u);
  const start = phone
    ? { label: story(t, 'write'), glyph: 'edit' as const }
    : { label: t('eventMessages.new'), glyph: 'plus' as const };

  useEffect(() => {
    if (placed.current) return undefined;
    const wait = setTimeout(() => {
      placed.current = true;
    }, 1200);

    return () => clearTimeout(wait);
  }, []);

  const inset = room.stays ? side : 0;
  const pins = pinned && room.stays;
  const head = (
    <View
      onLayout={room.onHead}
      experimental_accessibilityOrder={
        named == null ? undefined : [TITLE_ID, EVENT_ID, ...(starts ? [NEW_ID] : [])]
      }
    >
      {named != null && (
        <View nativeID={EVENT_ID} style={{ paddingHorizontal: inset }}>
          {named}
        </View>
      )}
      <View
        style={[
          styles.head,
          stacked && styles.headStacked,
          { paddingHorizontal: inset },
          pins && styles.headPinned,
        ]}
      >
        <PillWords
          ref={titleRef}
          nativeID={TITLE_ID}
          size={pins ? 18 : phone ? 28 : 26}
          line={1.15}
          weight="bold"
          tracking={pins ? -0.01 : -0.03}
          accessible
          accessibilityRole="header"
          accessibilityLabel={t('eventNav.messages')}
          style={stacked ? styles.shrink : styles.whole}
        >
          {t('eventNav.messages')}
        </PillWords>
        {starts && (
          <Pressable
            ref={newRef}
            nativeID={NEW_ID}
            onPress={acts.onNew}
            style={({ pressed }) => [styles.new, jewelled('violet', 14), pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={start.label}
            testID="demo.write.new"
          >
            <KitMark name={start.glyph} size={18} ink={tokens.colorInkOnDark} weight={2.4} />
            <PillWords
              size={15}
              line={1.2}
              weight="semibold"
              ink={tokens.colorInkOnDark}
              style={styles.shrink}
            >
              {start.label}
            </PillWords>
          </Pressable>
        )}
      </View>
    </View>
  );

  const draftRow = (draft: Draft) => {
    const { people, saved } = flow;
    const { written, attempt, missed } = draft;
    const { title, opens, heard } = unsentRow(speech, written.title, written.wire);
    const refused = missed == null ? null : missedLine(speech, missed);
    const asked =
      refused != null
        ? { shown: refused, said: refused }
        : attempt?.goesAt == null
          ? null
          : attemptRow(speech, attempt);
    const status = (attempt && attemptLine(t, attempt)) ?? unsent;
    const line = draftLine(
      speech,
      written,
      writtenTo(flow, written).length,
      saved,
      nameAlone({ people, written }),
      status,
    );

    return (
      <Alone key={draft.id} chosen={selected === draft.id}>
        <Row
          disc={attempt?.goesAt == null ? 'edit' : 'clock'}
          title={title}
          titleLines={opens ? 2 : undefined}
          line={
            asked?.shown ??
            (attempt == null ? line.shown.replace(status, unbroken(status)) : line.shown)
          }
          lineWhole
          said={`${heard} ${asked?.said ?? line.said}`}
          chosen={selected === draft.id}
          onPress={() => acts.onDraft(draft.id)}
          testID={`demo.write.${draft.id}`}
        />
      </Alone>
    );
  };

  const itemRows = (items: readonly Item[]) =>
    items.map((item, at) => (
      <Listed key={idOf(item)} at={at}>
        {item.kind === 'talk' ? (
          <TalkRow talk={item.talk} selected={selected} onPress={() => acts.onTalk(item.talk.id)} />
        ) : item.kind === 'message' ? (
          <MessageRow message={item.message} flow={flow} selected={selected} acts={acts} />
        ) : (
          <Row
            disc="group"
            title={t('eventMessages.invite.title')}
            titleLines={0}
            when={whenOf(speech, INVITED_AT)}
            line={dotted([
              t('eventMessages.toAll'),
              ...[
                WRITER,
                t('eventMessages.email'),
                t('eventMessages.reached', invitationReach(flow.people, MISSED_INVITATION)),
              ].map(unbroken),
            ])}
            lineWhole
            onPress={() => acts.onElse(t('eventMessages.invite.title'))}
            testID="demo.write.invitation"
          />
        )}
      </Listed>
    ));

  return (
    <View style={styles.grow} onLayout={room.onFrame}>
      {room.stays && head}
      <FootScroll
        ref={scroll}
        foot={foot}
        style={styles.grow}
        contentContainerStyle={{ paddingHorizontal: side }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onContentSizeChange={() => {
          body.laidOut();
          if (!placed.current) scroll.current?.scrollTo({ y: SCROLLED_TO, animated: false });
        }}
        onLayout={body.laidOut}
        {...body.handlers}
        testID="demo.write.list"
      >
        {!room.stays && head}
        {load === 'loading' ? (
          <LoadingList />
        ) : load === 'failed' ? (
          <FailedList onRetry={() => onRetry?.()} />
        ) : (
          <>
            <Words size={15} line={1.35} weight="semibold" figures accessible>
              {totalsLine(t, totalsOf(flow.people))}
            </Words>
            {!sends && (
              <View style={styles.cannot}>
                <HelpLine glyph="info" size={14} words={t('eventMessages.onlySend')} />
              </View>
            )}
            {drafts.filter(isScheduling).map(draftRow)}
            {automatic}
            {inbox}
            {drafts.filter((one) => !isScheduling(one)).map(draftRow)}
            {counting.map((message) => (
              <Alone key={message.id} chosen={selected === message.id}>
                <MessageRow message={message} flow={flow} selected={selected} acts={acts} />
              </Alone>
            ))}
            {waiting.length > 0 && (
              <View
                style={[styles.waitingAt, styles.outlined, selected === 'waiting' && styles.open]}
              >
                <Row
                  disc="coin"
                  title={t('eventMessages.held.waitingForCredits')}
                  bold
                  line={waitingLine(t, waiting)}
                  chevron
                  onPress={acts.onWaiting}
                  testID="demo.write.waiting"
                />
              </View>
            )}
            {inbox == null && live && begun && (
              <>
                {needs.length > 0 && (
                  <Section
                    word={t('eventMessages.needsYou')}
                    count={new Intl.NumberFormat(locale).format(needs.length)}
                  >
                    {itemRows(needs)}
                  </Section>
                )}
                {scheduled.length > 0 && (
                  <Section
                    word={t('eventMessages.scheduled')}
                    count={new Intl.NumberFormat(locale).format(scheduled.length)}
                  >
                    {scheduled.map((message, at) => (
                      <Listed key={message.id} at={at}>
                        <MessageRow message={message} flow={flow} selected={selected} acts={acts} />
                      </Listed>
                    ))}
                  </Section>
                )}
                {done.length > 0 && (
                  <Section word={t('eventMessages.doneHeading')}>{itemRows(done)}</Section>
                )}
              </>
            )}
            {phone && !(live && begun) && (
              <View style={styles.startAt}>
                <StartCard
                  live={live}
                  line={first}
                  button={story(t, 'write')}
                  glyph="edit"
                  sends={sends}
                  blocked={blocked}
                  acts={acts}
                />
                {live && (
                  <>
                    <Words size={14} line={1.4} ink={INK2} accessible style={styles.ghostWords}>
                      {rest.join(' ')}
                    </Words>
                    {[0, 1].map((at) => (
                      <Ghost key={at} faint={at > 0} />
                    ))}
                  </>
                )}
              </View>
            )}
          </>
        )}
      </FootScroll>
    </View>
  );
}

const INSET = 68;

export function waitingLine(t: Say, waiting: ReturnType<typeof heldNotices>): string {
  const sms = waiting.filter((one) => one.channel === 'sms').length;
  const whatsapp = waiting.length - sms;
  if (whatsapp === 0) return t('eventMessages.held.lineSms', { count: sms });

  return sms === 0
    ? t('eventMessages.held.lineWhatsApp', { count: whatsapp })
    : t('eventMessages.held.lineBoth', { sms, whatsapp });
}

export function Listed({ at, children }: { at: number; children: ReactNode }) {
  const stacked = useStacked();

  return (
    <View>
      {at > 0 && <Hairline inset={stacked ? 15 : INSET} />}
      {children}
    </View>
  );
}

function MessageRow({
  message,
  flow,
  selected,
  acts,
}: {
  message: Message;
  flow: Flow;
  selected: string | null;
  acts: ListActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const unbroken = useUnbroken();
  const { id, state, written, told } = message;
  const to = rowTo(t, written.to, flow.saved);
  const thread = threadOf(flow, id);
  const last = thread.findLast((one) => one.state === 'sent') ?? message;
  const missed = thread.reduce((count, one) => count + missedBy(one), 0);
  const needs = needsYou(flow, message);
  const follows = thread.find((one) => one.state === 'counting');
  const parts =
    message.ended != null
      ? [endedRow(speech, message.ended)]
      : state === 'sent'
        ? [
            WRITER,
            ...(told.length === 0 ? [] : [channelNames(speech, told)]),
            follows == null
              ? reachedSaid(t, last)
              : t('eventMessages.sendingIn', { count: follows.left }),
          ].map(unbroken)
        : state === 'counting'
          ? [unbroken(t('eventMessages.sendingIn', { count: message.left }))]
          : [];
  const at = state === 'scheduled' ? message.goesAt : state === 'sent' ? last.sentAt : null;

  return (
    <Row
      disc="group"
      title={titleOr(t, written.title)}
      titleLines={state === 'sent' ? 0 : undefined}
      bold={needs}
      when={
        at == null ? undefined : state === 'scheduled' ? dateOf(speech, at) : whenOf(speech, at)
      }
      line={dotted([to.shown, ...parts])}
      lineWhole={state === 'sent'}
      missed={needs ? t('eventMessages.notReached', { count: missed }) : undefined}
      pill={state === 'scheduled' ? t('eventMessages.scheduled') : undefined}
      chosen={selected === id}
      onPress={() => acts.onMessage(id)}
      testID={`demo.write.message.${id}`}
    />
  );
}

const dateOf = ({ locale, event }: Speech, at: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: event.zone }).format(
    new Date(at),
  );

/** A dot ends its line, and never starts the next. */
const dotted = (parts: readonly string[]) => parts.join('\u00a0· ');

const idOf = (item: Item): string =>
  item.kind === 'talk' ? item.talk.id : item.kind === 'message' ? item.message.id : item.kind;

const BY: Readonly<Record<Channel, string>> = {
  email: 'eventMessages.email',
  sms: 'eventMessages.sms',
  whatsapp: 'eventMessages.whatsApp',
};

function TalkRow({
  talk,
  selected,
  onPress,
}: {
  talk: Talk;
  selected: string | null;
  onPress: () => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const last = newest(talk);
  const line =
    last == null
      ? ''
      : last.kind === 'guest'
        ? dotted([t(BY[last.by]), last.words])
        : dotted([
            t('eventMessages.onGuestPage'),
            last.kind === 'answer' ? last.words : t('eventMessages.invite.title'),
          ]);

  return (
    <Row
      unknown={talk.name == null}
      title={talkName(t, talk)}
      bold={talk.waiting}
      when={last == null ? undefined : whenOf(speech, last.at)}
      line={line}
      pill={talk.matched ? undefined : t('eventMessages.notMatched')}
      chosen={selected === talk.id}
      onPress={onPress}
      testID={`demo.write.conversation.${talk.id}`}
    />
  );
}

export function Section({
  word,
  count,
  children,
}: {
  word: string;
  count?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.sectionAt}>
      <SectionWord count={count}>{word}</SectionWord>
      <Card style={styles.clipped}>{children}</Card>
    </View>
  );
}

function Alone({ chosen, children }: { chosen: boolean; children: ReactNode }) {
  return <Card style={[styles.aloneAt, styles.clipped, chosen && styles.chosen]}>{children}</Card>;
}

type DiscGlyph = 'edit' | 'coin' | 'group' | 'clock';

export function Disc({ glyph, size = 40 }: { glyph: DiscGlyph; size?: number }) {
  return (
    <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2 }]}>
      {glyph === 'group' || glyph === 'clock' ? (
        <MessageGlyph name={glyph} size={size / 2} ink={tokens.colorAccent} weight={2} />
      ) : (
        <KitMark name={glyph} size={size / 2} ink={tokens.colorAccent} weight={2} />
      )}
    </View>
  );
}

export function Row({
  unknown = false,
  disc,
  title,
  titleLines,
  bold = false,
  when,
  line,
  lineWhole = false,
  said,
  missed,
  pill,
  chevron = false,
  chosen = false,
  onPress,
  ref,
  testID,
}: {
  /** A sender no guest was found for. */
  unknown?: boolean;
  disc?: DiscGlyph;
  title: string;
  /** However large the text; without it a title takes one line, and all it needs at larger text. */
  titleLines?: number | undefined;
  bold?: boolean;
  when?: string | undefined;
  line: string;
  lineWhole?: boolean;
  said?: string;
  /** Whom it did not reach, in a line of its own. */
  missed?: string | undefined;
  pill?: string | undefined;
  chevron?: boolean;
  chosen?: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const stacked = useStacked();
  const spoken =
    said ?? [title, when, line, missed, pill].filter((part) => part != null).join('. ');
  const wraps = disc != null && disc !== 'coin';
  const cross = useMarkSize(15);
  const face =
    disc != null ? (
      <Disc glyph={disc} />
    ) : unknown ? (
      <View style={[styles.disc, styles.unknown]}>
        <BarWords size={14} weight="bold" ink={tokens.colorInkOnDark}>
          ??
        </BarWords>
      </View>
    ) : (
      <Avatar name={title} size={40} />
    );
  const time = when != null && (
    <Words size={13} line={1.3} ink={INK2} figures style={!stacked && styles.fixed}>
      {when}
    </Words>
  );
  const status = pill != null && (
    <View style={[styles.pill, stacked && styles.pillUnder]}>
      <Words size={12} line={1.35} weight="semibold" ink={INK2}>
        {pill}
      </Words>
    </View>
  );

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        stacked && styles.rowStacked,
        chosen && styles.rowChosen,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={spoken.replaceAll(/[ \u00a0]· /gu, '. ')}
      accessibilityState={{ selected: chosen }}
      testID={testID}
    >
      {chosen && <View style={styles.edge} />}
      {stacked ? (
        <View style={styles.faceLine}>
          {face}
          {time}
          {chevron && <Chevron />}
        </View>
      ) : (
        face
      )}
      <View style={stacked ? styles.wide : styles.grow}>
        <View style={stacked ? null : styles.rowLine}>
          <Words
            size={17}
            line={1.3}
            weight={bold ? 'semibold' : 'medium'}
            numberOfLines={titleLines ?? (stacked ? undefined : disc === 'coin' ? 2 : 1)}
            style={styles.shrink}
          >
            {title}
          </Words>
          {!stacked && time}
        </View>
        <View style={stacked ? null : styles.rowLine}>
          <Words
            size={15}
            line={1.35}
            ink={INK2}
            numberOfLines={
              lineWhole ? undefined : stacked ? (disc == null ? 3 : undefined) : wraps ? 2 : 1
            }
            style={styles.shrink}
          >
            {line}
          </Words>
          {status}
        </View>
        {missed != null && (
          <View style={styles.missed}>
            <AtFirstLine on words={13} line={1.4} mark={cross}>
              <MessageGlyph name="cross" size={cross} ink={tokens.colorBroken} weight={2.2} />
            </AtFirstLine>
            <Words
              size={13}
              line={1.4}
              weight="semibold"
              ink={tokens.colorBrokenText}
              figures
              style={styles.shrink}
            >
              {missed}
            </Words>
          </View>
        )}
      </View>
      {chevron && !stacked && (
        <View style={styles.middle}>
          <Chevron />
        </View>
      )}
    </Pressable>
  );
}

export function OnMark({ word }: { word: string }) {
  return (
    <View style={styles.on}>
      <JewelDisc jewel="violet" glyph="tick" size={16} glyphSize={10} weight={3.4} />
      <Words size={15} line={1.3} weight="semibold">
        {word}
      </Words>
    </View>
  );
}

/** The room a phone needs for the picture at its full size with the button clear of the tabs. */
const ALL_IN_SIGHT = 708;

export function StartCard({
  live,
  line,
  button,
  glyph,
  sends,
  blocked = NONE,
  acts,
}: {
  live: boolean;
  line: string;
  button: string;
  glyph: 'edit' | 'plus';
  sends: boolean;
  blocked?: readonly Blocker[];
  acts: Pick<ListActs, 'onNew' | 'onMakeLive'>;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const stopped = !live && blocked.length > 0;
  const low = phone && height - top - bottom < ALL_IN_SIGHT;

  return (
    <Card style={[styles.start, low && styles.startLow]} testID="demo.write.start">
      <View style={[styles.picture, low && styles.pictureLow]}>
        <BubblesPicture size={low ? 76 : phone ? 150 : 178} />
      </View>
      {stopped ? (
        <BlockedSteps blocked={blocked} sends={sends} onWay={acts.onMakeLive} />
      ) : (
        <Words
          size={20}
          line={1.25}
          weight="bold"
          tracking={-0.02}
          accessible
          accessibilityRole="header"
          style={[styles.centredWords, low && styles.titleLow]}
        >
          {story(t, live ? 'firstMessage' : 'makeLive')}
        </Words>
      )}
      {live && (
        <Words
          size={15}
          line={1.4}
          ink={INK2}
          accessible
          style={[styles.centredWords, styles.under, !stacked && styles.narrow]}
        >
          {line}
        </Words>
      )}
      {sends && !stopped && (
        <View style={[styles.startButton, low && styles.startButtonLow]}>
          <WideButton
            label={live ? button : t('eventLive.makeLive')}
            kind="main"
            tall
            {...(live ? { glyph } : {})}
            onPress={live ? acts.onNew : () => acts.onMakeLive(t('eventLive.makeLive'))}
            testID={live ? 'demo.write.first' : 'demo.write.makeLive'}
          />
        </View>
      )}
    </Card>
  );
}

function Ghost({ faint }: { faint: boolean }) {
  return (
    <View
      style={[styles.ghost, faint && styles.ghostFaint]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.ghostDisc} />
      <View style={styles.ghostLines}>
        <View style={[styles.ghostLine, styles.ghostShort]} />
        <View style={styles.ghostLine} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  pressed: { opacity: tokens.opacityPressed },
  clipped: { overflow: 'hidden' },
  head: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    alignContent: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    rowGap: 6,
    paddingTop: 2,
    paddingBottom: 4,
  },
  headStacked: { rowGap: 12, paddingBottom: 10 },
  whole: { flexShrink: 0, maxWidth: '100%' },
  headPinned: { borderBottomWidth: 1, borderBottomColor: LOOK.soft },
  new: {
    minHeight: 44,
    flexShrink: 0,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 22,
  },
  cannot: { marginTop: 10, paddingHorizontal: 4 },
  outlined: {
    borderWidth: 1.5,
    borderColor: tokens.colorCard,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  open: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorRowSelected },
  on: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  waitingAt: { marginTop: 14 },
  aloneAt: { marginTop: 8, marginBottom: 8 },
  chosen: { backgroundColor: tokens.colorRowSelected },
  sectionAt: { marginTop: 15, gap: 11 },
  disc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  unknown: { width: 40, height: 40, borderRadius: 20, ...jewelFill('violet') },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 15,
  },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  faceLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  wide: { minWidth: 0 },
  missed: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 2 },
  rowChosen: { backgroundColor: tokens.colorRowSelected },
  rowLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  edge: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: tokens.colorAccent,
  },
  middle: { alignSelf: 'center' },
  pill: {
    flexShrink: 0,
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#EDEDF2',
  },
  pillUnder: { alignSelf: 'flex-start', marginTop: 4 },
  startAt: { marginTop: 14 },
  start: { alignItems: 'center', paddingTop: 24, paddingBottom: 16, paddingHorizontal: 16 },
  startLow: { marginTop: -6, paddingTop: 8 },
  picture: { marginBottom: 16 },
  pictureLow: { marginBottom: 8 },
  titleLow: { marginHorizontal: -6 },
  centredWords: { textAlign: 'center' },
  under: { marginTop: 6 },
  narrow: { maxWidth: 250 },
  startButton: { alignSelf: 'stretch', marginTop: 18 },
  startButtonLow: { marginTop: 12 },
  ghostWords: { marginTop: 22, marginBottom: 12, paddingHorizontal: 4 },
  ghost: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
    paddingHorizontal: 15,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#D7D7DF',
    borderRadius: LOOK.radiusCard,
  },
  ghostFaint: { opacity: 0.6 },
  ghostDisc: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EBEBF0' },
  ghostLines: { flex: 1, gap: 8 },
  ghostLine: { width: '58%', height: 8, borderRadius: 4, backgroundColor: '#EBEBF0' },
  ghostShort: { width: '38%', height: 9 },
});
