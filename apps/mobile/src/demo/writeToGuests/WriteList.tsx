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
  Chevron,
  BarWords,
  Hairline,
  JewelDisc,
  PillWords,
  Words,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll } from '../phoneFoot.tsx';
import { Pressable } from '../pressedRow.tsx';
import { useFoot } from './WriteFrame.tsx';
import { useHeadRoom } from './useHeadRoom.ts';
import { useWholeWindow } from './WriteLayer.tsx';
import { Card, HelpLine, SectionWord, WideButton } from './WriteParts.tsx';
import { BubblesPicture } from './WritePicture.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import {
  type Draft,
  type Flow,
  type Message,
  doneMessages,
  heldNotices,
  listedDrafts,
  nameAlone,
  writtenTo,
} from './writeFlow.ts';
import { draftLine, laterTime, reachedSaid, rowTo, titleOr, totalsLine } from './writeLines.ts';
import { MISSED_INVITATION } from './writeSample.ts';
import { type Say, story } from './writeWords.ts';
import { attemptLine, attemptRow, endedRow, missedLine } from './scheduleAttempt.ts';
import { unsentRow } from './unsentRow.ts';
import { invitationReach, totalsOf } from './writeRules.ts';

const INK2 = tokens.colorInkSecondary;
const GUEST_TALK = 'A guest’s conversation';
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

const day = (locale: string, at: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${at}T12:00:00Z`),
  );
const weekday = (locale: string, at: string) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${at}T12:00:00Z`),
  );

/** What each guest wrote stays as they wrote it, whatever language the team reads the app in. */
const ANSWERED = [
  {
    name: 'Kwame Mensah',
    at: '2026-10-02',
    by: 'whatsApp',
    words: 'Thank you, see you both there!',
  },
  {
    name: 'Ifeoma Nwosu',
    at: '2026-10-02',
    by: 'email',
    words: 'We will be there, all four of us.',
  },
  { name: 'João Almeida', at: '2026-10-01', by: 'email', words: 'Obrigado! Até lá.' },
  { name: 'Laila Rahman', at: '2026-10-01', by: 'sms', words: 'Lovely, thank you both.' },
  {
    name: 'Imani Njoroge',
    at: '2026-10-01',
    by: 'email',
    words: 'Can’t wait. See you in November!',
  },
] as const;
/** The rest of Done, further down the list than the boards that rest at its top draw. */
const FIRST_ANSWERED = 1;

export interface ListActs {
  onNew: () => void;
  onDraft: (id: string) => void;
  onMessage: (id: string) => void;
  onWaiting: () => void;
  onElse: (what: string) => void;
  onMakeLive: () => void;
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
  longer,
  selected,
  acts,
  automatic,
  inbox,
  named,
  titleRef,
  newRef,
}: {
  flow: Flow;
  stage: 'planning' | 'draft';
  conversations: boolean;
  sends: boolean;
  scrolled: boolean;
  /** Every conversation of the event, for the boards that scroll. */
  longer: boolean;
  /** The row whose page is open beside the list on an iPad. */
  selected: string | null;
  acts: ListActs;
  /** The way in to Automatic messages; null for an event it has no dates or counts of. */
  automatic: ReactNode;
  /** The conversations of a later day, in place of this day's. */
  inbox?: ReactNode;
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
  const begun = conversations || flow.messages.length > 0;
  const starts = live && sends && begun;
  const waiting = heldNotices(flow);
  const counting = flow.messages.filter((one) => one.state === 'counting');
  const scheduled = flow.messages.filter((one) => one.state === 'scheduled');
  const sent = doneMessages(flow);
  const drafts = listedDrafts(flow);
  const answered = ANSWERED.slice(0, longer ? ANSWERED.length : FIRST_ANSWERED);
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
          <View style={[styles.waitingAt, styles.outlined, selected === 'waiting' && styles.open]}>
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
            {conversations && (
              <Section word={t('eventMessages.needsYou')} count="2">
                <Row
                  title="Amara Okafor"
                  bold
                  when="09:12"
                  line={`${t('eventMessages.email')} · Can we bring our daughter? She is four.`}
                  onPress={() => acts.onElse(GUEST_TALK)}
                  testID="demo.write.conversation.amara"
                />
                <Hairline inset={INSET} />
                <Row
                  unknown
                  title={t('eventMessages.unknownSender')}
                  bold
                  when={weekday(locale, '2026-10-21')}
                  line={`${t('eventMessages.sms')} · Is there parking at the venue?`}
                  pill={t('eventMessages.notMatched')}
                  onPress={() => acts.onElse(GUEST_TALK)}
                  testID="demo.write.conversation.unknown"
                />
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
            {(conversations || sent.length > 0) && (
              <Section word={t('eventMessages.doneHeading')}>
                {sent.map((message, at) => (
                  <Listed key={message.id} at={at}>
                    <MessageRow message={message} flow={flow} selected={selected} acts={acts} />
                  </Listed>
                ))}
                {conversations && (
                  <>
                    {sent.length > 0 && <Hairline inset={INSET} />}
                    <Row
                      disc="group"
                      title={t('eventMessages.invite.title')}
                      when={day(locale, '2026-10-01')}
                      line={`${t('eventMessages.toAll')} · ${unbroken(t('eventMessages.reached', invitationReach(flow.people, MISSED_INVITATION)))}`}
                      onPress={() => acts.onElse(t('eventMessages.invite.title'))}
                      testID="demo.write.invitation"
                    />
                    {answered.map((one) => (
                      <View key={one.name}>
                        <Hairline inset={INSET} />
                        <Row
                          title={one.name}
                          when={day(locale, one.at)}
                          line={`${t(`eventMessages.${one.by}`)} · ${one.words}`}
                          onPress={() => acts.onElse(GUEST_TALK)}
                          testID={`demo.write.conversation.${one.name.split(' ')[0]?.toLowerCase() ?? ''}`}
                        />
                      </View>
                    ))}
                  </>
                )}
              </Section>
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
  return (
    <View>
      {at > 0 && <Hairline inset={INSET} />}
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
  const { t, locale } = speech;
  const unbroken = useUnbroken();
  const { id, state, written, onItsWay } = message;
  const to = rowTo(t, written.to, flow.saved);
  const said =
    message.ended != null
      ? endedRow(speech, message.ended)
      : state === 'sent'
        ? reachedSaid(t, message)
        : state === 'counting'
          ? t('eventMessages.sendingIn', { count: message.left })
          : null;
  const done = said == null || onItsWay || message.ended != null ? said : unbroken(said);
  const when =
    state === 'scheduled'
      ? new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: speech.event.zone,
        }).format(new Date(message.goesAt ?? ''))
      : state === 'sent' && message.sentAt != null
        ? laterTime(speech, message.sentAt)
        : undefined;

  return (
    <Row
      disc="group"
      title={titleOr(t, written.title)}
      titleLines={state === 'sent' ? 0 : undefined}
      when={when}
      line={done == null ? to.shown : `${to.shown} · ${done}`}
      pill={state === 'scheduled' ? t('eventMessages.scheduled') : undefined}
      chosen={selected === id}
      onPress={() => acts.onMessage(id)}
      testID={`demo.write.message.${id}`}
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
  pill?: string | undefined;
  chevron?: boolean;
  chosen?: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const stacked = useStacked();
  const spoken = said ?? [title, when, line, pill].filter((part) => part != null).join('. ');
  const wraps = stacked || (disc != null && disc !== 'coin');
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
      accessibilityLabel={spoken.replaceAll(' · ', '. ')}
      accessibilityState={{ selected: chosen }}
      testID={testID}
    >
      {chosen && <View style={styles.edge} />}
      {disc != null ? (
        <Disc glyph={disc} />
      ) : unknown ? (
        <View style={[styles.disc, styles.unknown]}>
          <BarWords size={14} weight="bold" ink={tokens.colorInkOnDark}>
            ??
          </BarWords>
        </View>
      ) : (
        <Avatar name={title} size={40} />
      )}
      <View style={styles.grow}>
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
          {time}
        </View>
        <View style={stacked ? null : styles.rowLine}>
          <Words
            size={15}
            line={1.35}
            ink={INK2}
            numberOfLines={stacked || lineWhole ? undefined : wraps ? 2 : 1}
            style={styles.shrink}
          >
            {line}
          </Words>
          {status}
        </View>
      </View>
      {chevron && (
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
  acts,
}: {
  live: boolean;
  line: string;
  button: string;
  glyph: 'edit' | 'plus';
  sends: boolean;
  acts: Pick<ListActs, 'onNew' | 'onMakeLive'>;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const low = phone && height - top - bottom < ALL_IN_SIGHT;

  return (
    <Card style={[styles.start, low && styles.startLow]} testID="demo.write.start">
      <View style={[styles.picture, low && styles.pictureLow]}>
        <BubblesPicture size={low ? 76 : phone ? 150 : 178} />
      </View>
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
      {sends && (
        <View style={[styles.startButton, low && styles.startButtonLow]}>
          <WideButton
            label={live ? button : t('eventLive.makeLive')}
            kind="main"
            tall
            {...(live ? { glyph } : {})}
            onPress={live ? acts.onNew : acts.onMakeLive}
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
  waitingAt: { marginTop: 8 },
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
  rowStacked: { alignItems: 'flex-start' },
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
