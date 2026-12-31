import type { GuestDetails } from '@soirely/api-client';
import { REPLY_KEY, shownReply } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { BandFirst, useBandPlace, useKeptAsBandGoes } from '../BandPlace.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { FOOT_FADE } from '../guestList/footFade.ts';
import type { OpenGuest } from '../guestList/GuestListScreen.tsx';
import { AllergyChip, Avatar, ReplyMark } from '../guestList/GuestListParts.tsx';
import { hiddenBehind } from '../layerHooks.ts';
import { useLaid } from '../useLaid.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import {
  AtFirstLine,
  Mark,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { lineIsHeld } from '../overviewStages/overviewStagesFit.ts';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll, useEndsOver } from '../phoneFoot.tsx';
import { PageCard, markOf } from './GuestPageCards.tsx';
import { PaneBar } from './GuestPageMenu.tsx';
import {
  FittedWords,
  NoticeCard,
  type NoticeLook,
  said as sentences,
  useRoom,
} from './GuestPageParts.tsx';
import { LoadingGuest, NoGuest } from './GuestPageRead.tsx';
import {
  type Action,
  type Menu,
  type Seat,
  type Stands,
  type Standing,
  columnsOf,
  menuOf,
  noticesOf,
  offers,
  seatSaidOf,
  sectionsOf,
  shortcutOf,
} from './guestPageRules.ts';
import { CONVERSATIONS, ZONE } from './guestPageSample.ts';
import { useSpeech } from './GuestPageSpeech.tsx';
import type { Over, Read, Said } from './guestPageStates.ts';
import {
  type Notice,
  type Speech,
  actionWords,
  linkKeptWords,
  linkReplacedWords,
  needsRows,
  seatWords,
  standingWords,
  story,
  unmarkFailureWords,
} from './guestPageWords.ts';
import { usePlaceOnPage } from './usePlaceOnPage.ts';

const SECONDARY = tokens.colorInkSecondary;
const PAGE_TOP = 4;

const EVENT_ID = 'demo.guestPage.named';
const SAID_ID = 'demo.guestPage.done';
type Part = 'bar' | 'name' | 'stands' | 'reply' | 'way';
const NAME_ID = 'demo.guestPage.titled';
const STATUS_ID = 'demo.guestPage.stands';
const BODY_ID = 'demo.guestPage.body';
/** iOS takes these views once, as they are first drawn, so each stands whatever it holds. */
const READS = [SAID_ID, NAME_ID, EVENT_ID, STATUS_ID];
const READS_NOBODY = [BODY_ID, EVENT_ID];

export interface Visit {
  guest: string;
  read: Read;
  over: Over | null;
  said: Said | null;
}

export type Act = (action: Action, from: ViewInstance | null) => void;

export interface PageRefs {
  dots: RefObject<ViewInstance | null>;
  name: RefObject<TextHandle | null>;
}

export function GuestPage({
  event,
  open,
  upright,
  guest,
  seat,
  stands,
  offline,
  reported,
  visit,
  further,
  refs,
  onAction,
  onOver,
  onRetry,
  onLeft,
}: {
  event: SampleEvent;
  open: OpenGuest;
  upright: boolean;
  guest: GuestDetails;
  seat: Seat | null;
  stands: Stands;
  offline: boolean;
  reported: boolean;
  visit: Visit;
  further: boolean;
  refs: PageRefs;
  onAction: Act;
  onOver: (over: Over, from: ViewInstance | null) => void;
  onRetry: () => void;
  onLeft: (guest: string) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const marked = useRef<ViewInstance>(null);
  const invitation = useRef<ViewInstance>(null);
  const link = useRef<ViewInstance>(null);
  const [startsFurther] = useState(further && !upright);
  const read = visit.read === 'read';
  const endsOver = useEndsOver();
  const { said } = visit;
  const changed = read && said === 'linkChanged' && stands.manages;
  const brought = useBrought(changed, open.companion != null && read ? open.press : null);
  const page = usePlaceOnPage(scroll, brought.link ? invitation : marked, {
    further: startsFurther && read,
    brings: brought.by,
    upright,
    foot: open.foot - endsOver,
  });
  const conversation = CONVERSATIONS[guest.fullName] ?? null;
  const sections = sectionsOf(guest, stands, { conversation: conversation != null });
  const menu = menuOf(guest, stands);
  const [passed, setPassed] = useState(false);
  const [tall, setTall] = useState({ kept: 0, page: 0 });
  const held = lineIsHeld(tall.kept, tall.page - (upright ? 0 : FOOT_FADE - endsOver));
  const header = useRef(0);
  const { toTop, forgets, scrolling } = page;
  const [laid, onLaid] = useLaid<Part>();
  const { name: named, stands: under, reply, way } = laid;
  const first = !read
    ? way?.height
    : named && under && reply && under.y + reply.y + reply.height - named.y;
  const taken = open.pane ? (laid.bar?.height ?? 0) : upright ? 0 : FOOT_FADE;
  const band = useBandPlace(
    first == null || (open.pane && !open.alone) ? null : first + taken,
    'over',
  );
  useKeptAsBandGoes(band, page.offset, (y) => scroll.current?.scrollTo({ y, animated: false }));
  const passes = () => setPassed(page.offset.current > header.current + band.tall);
  const { language } = useSpeech();
  const room = useRoom();
  const gap = room(17);

  useEffect(() => () => onLeft(guest.id), [onLeft, guest.id]);
  useEffect(() => forgets(sections));
  const [covered] = useState(visit.over != null);
  const { name } = refs;
  useEffect(() => {
    if (covered || visit.read === 'loading') return undefined;
    const move = setTimeout(() => moveScreenReaderFocus(link.current ?? name.current), SETTLED_MS);

    return () => clearTimeout(move);
  }, [covered, name, visit.read, offline]);
  const notices = noticesOf(guest, stands, reported)
    .map(({ kind }) => kind)
    .join(' ');
  const was = useRef({ said, notices });
  useEffect(() => {
    const { current } = was;
    const speaks = said != null && said !== 'linkChanged' && said !== current.said;
    if (speaks || notices !== current.notices) toTop();
    was.current = { said, notices };
  }, [said, notices, toTop]);

  return (
    <View style={styles.grow}>
      {open.pane && (
        <View onLayout={onLaid('bar')} testID="demo.guestPage.bar">
          <PaneBar
            alone={open.alone}
            outside={open.outside}
            guest={guest.fullName}
            passed={read && passed}
            side={open.side}
            opener={refs.dots}
            open={visit.over === 'menu'}
            onClose={open.onClose}
            onActions={read && menu.length > 0 ? () => onOver('menu', refs.dots.current) : null}
          />
        </View>
      )}
      <FootScroll
        ref={scroll}
        foot={open.foot}
        covered={() => (held && !open.pane ? tall.kept : 0)}
        style={styles.grow}
        contentContainerStyle={[styles.page, { paddingHorizontal: open.side }]}
        showsVerticalScrollIndicator={false}
        testID="demo.guestPage"
        {...scrolling}
        onLayout={(event: LayoutChangeEvent) => {
          scrolling.onLayout(event);
          const { height } = event.nativeEvent.layout;
          setTall((was) => ({ ...was, page: height }));
        }}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          scrolling.onScroll(event);
          passes();
        }}
        onContentSizeChange={(width: number, height: number) => {
          scrolling.onContentSizeChange(width, height);
          passes();
        }}
      >
        <BandFirst band={band} above={PAGE_TOP} side={open.side} />
        <View
          key={read ? 'read' : 'nobody'}
          experimental_accessibilityOrder={read ? READS : READS_NOBODY}
        >
          <View nativeID={EVENT_ID} style={!open.pane && styles.event}>
            {!open.pane && (
              <TitleCap.Provider value={null}>
                <EventNamed event={event} language={language} testID="demo.guestPage.event" />
              </TitleCap.Provider>
            )}
          </View>
          {!read && (
            <View nativeID={BODY_ID}>
              {visit.read === 'loading' ? (
                <LoadingGuest upright={upright} />
              ) : (
                <NoGuest
                  gone={visit.read === 'gone'}
                  heading={refs.name}
                  onPress={visit.read === 'gone' ? open.onClose : onRetry}
                  onWay={onLaid('way')}
                />
              )}
            </View>
          )}
          {read && (
            <>
              <View nativeID={SAID_ID}>
                <SaidDone said={said} guest={guest} />
              </View>
              <View
                onLayout={({ nativeEvent }) => {
                  const { y, height } = nativeEvent.layout;
                  header.current = PAGE_TOP + y + height * 0.6;
                }}
              >
                <Who
                  guest={guest}
                  stands={stands}
                  seat={seat}
                  phone={!open.pane && !upright}
                  upright={upright}
                  heading={refs.name}
                  onLaid={onLaid}
                />
              </View>
            </>
          )}
        </View>
        {read && (
          <>
            <Chips guest={guest} stands={stands} />
            <Notices
              guest={guest}
              stands={stands}
              reported={reported}
              menu={menu}
              said={said}
              fills={!open.pane && !upright}
              pane={open.pane}
              upright={upright}
              onAction={onAction}
            />
            <View
              style={[{ gap, marginTop: room(20) }, upright && styles.columnsAcross]}
              onLayout={page.onCards}
            >
              {columnsOf(sections).map((column, at) => (
                <View
                  key={at}
                  style={[
                    { gap },
                    upright && styles.columnAcross,
                    upright && (at === 0 ? styles.first : styles.last),
                  ]}
                  onLayout={page.onColumn(at)}
                >
                  {column
                    .filter((section) => section !== 'conversation' || !sections.includes('seat'))
                    .map((section) => (
                      <View
                        key={section}
                        ref={section === 'invitation' ? invitation : undefined}
                        collapsable={false}
                        onLayout={page.onSection(section, at)}
                      >
                        <PageCard
                          section={section}
                          guest={guest}
                          stands={stands}
                          seat={seat}
                          conversation={conversation}
                          from={open.companion}
                          marked={marked}
                          changed={changed ? link : undefined}
                          onSeat={(from) => onOver('seat', from)}
                          onConversation={(from) => onOver('conversation', from)}
                        />
                      </View>
                    ))}
                </View>
              ))}
            </View>
          </>
        )}
      </FootScroll>
      {!open.pane && read && (
        <WhoKept
          name={guest.fullName}
          event={event}
          side={open.side}
          seen={passed && held}
          onTall={(kept) => setTall((was) => ({ ...was, kept }))}
        />
      )}
    </View>
  );
}

/** What the page last came to, kept once a changed link is no longer said, so that a press already answered is not answered again. */
function useBrought(changed: boolean, press: object | null): { link: boolean; by: object | null } {
  const next = (link: boolean) => ({ changed, press, link, by: link ? {} : press });
  const [brought, setBrought] = useState(() => next(changed));
  if (changed === brought.changed && press === brought.press) return brought;
  const link = changed && (!brought.changed || press == null);
  const now = link || press !== brought.press ? next(link) : { ...brought, changed };
  setBrought(now);

  return now;
}

/** As tall as the kept words are drawn, so the page under them has the screen at the largest text. */
const KEPT_MOST = 26;

/** Whose page it is and which event's, still in sight once both have scrolled away. The page has already said them. It is laid out before it is seen, so the page knows whether it leaves enough to read. */
function WhoKept({
  name,
  event,
  side,
  seen,
  onTall,
}: {
  name: string;
  event: SampleEvent;
  side: number;
  seen: boolean;
  onTall: (tall: number) => void;
}) {
  const { language } = useSpeech();

  return (
    <View
      style={[styles.kept, { paddingHorizontal: side }, !seen && styles.unseen]}
      pointerEvents="none"
      onLayout={({ nativeEvent }) => onTall(nativeEvent.layout.height)}
      {...hiddenBehind(true)}
      testID="demo.guestPage.kept"
    >
      <TitleCap.Provider value={KEPT_MOST}>
        <Words size={15} weight="bold">
          {name}
        </Words>
        <EventNamed event={event} language={language} testID="demo.guestPage.kept.event" />
      </TitleCap.Provider>
    </View>
  );
}

/** The initials over the name of a phone at the accessibility sizes, which leave it the whole line. */
const SMALL = { size: 44, letters: 20 };

function Who({
  guest,
  stands,
  seat,
  phone,
  upright,
  heading,
  onLaid,
}: {
  guest: GuestDetails;
  stands: Stands;
  seat: Seat | null;
  phone: boolean;
  upright: boolean;
  heading: RefObject<TextHandle | null>;
  onLaid: (part: Part) => (event: LayoutChangeEvent) => void;
}) {
  const { t } = useSpeech();
  const reply = shownReply(guest);
  const word = t(REPLY_KEY[reply]);
  const room = useRoom();
  const avatar = room(upright ? 64 : 56);
  const mark = useMarkSize(18);
  const alert = useMarkSize(14);
  const stacked = useStacked();
  const seated = seatSaidOf(guest, stands, seat);
  const place = seated == null ? null : seatWords(t, guest, seat).value;
  const over = phone && stacked;

  return (
    <View style={over ? styles.whoUnder : [styles.who, { gap: room(14) }]}>
      <Avatar name={guest.fullName} {...(over ? SMALL : { size: avatar })} />
      <View style={over ? styles.underWords : [styles.whoWords, { minHeight: avatar }]}>
        <View nativeID={NAME_ID} onLayout={onLaid('name')} testID="demo.guestPage.whose">
          <FittedWords
            ref={heading}
            size={upright ? 28 : 24}
            line={1.15}
            weight="bold"
            tracking={-0.02}
            accessible
            accessibilityRole="header"
            testID="demo.guestPage.name"
          >
            {guest.fullName}
          </FittedWords>
        </View>
        <View
          nativeID={STATUS_ID}
          style={styles.standing}
          onLayout={onLaid('stands')}
          accessible
          accessibilityLabel={place == null ? word : sentences([word, place])}
          testID="demo.guestPage.status"
        >
          <View
            style={styles.status}
            onLayout={onLaid('reply')}
            testID="demo.guestPage.status.reply"
          >
            <ReplyMark standing={markOf(reply)} size={18} />
            <PillWords size={16} line={1.25} weight="semibold" style={styles.shrink}>
              {word}
            </PillWords>
          </View>
          {place != null && seated === 'missing' && (
            <View
              style={[styles.missing, stacked && styles.fromTop]}
              testID="demo.guestPage.seat.missing"
            >
              <AtFirstLine on={stacked} words={13} line={1.25} mark={alert}>
                <Mark name="failed" size={alert} ink={tokens.colorInkOnDark} weight={2.4} />
              </AtFirstLine>
              <PillWords
                size={13}
                line={1.25}
                weight="bold"
                ink={tokens.colorInkOnDark}
                style={styles.shrink}
              >
                {place}
              </PillWords>
            </View>
          )}
          {place != null && seated !== 'missing' && (
            <View
              style={[styles.status, stacked && styles.fromTop]}
              testID="demo.guestPage.seat.said"
            >
              <AtFirstLine on={stacked} words={16} line={1.25} mark={mark}>
                <Mark name="seat" size={mark} ink={tokens.colorInk} weight={2.2} />
              </AtFirstLine>
              <PillWords size={16} line={1.25} weight="semibold" style={styles.shrink}>
                {place}
              </PillWords>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function Chips({ guest, stands }: { guest: GuestDetails; stands: Stands }) {
  const { t } = useSpeech();
  const allergies = stands.manages ? needsRows(t, guest).allergies : [];
  const group = guest.group?.name ?? null;
  const room = useRoom();
  if (allergies.length === 0 && group == null) return null;

  return (
    <View
      style={[styles.chips, { marginTop: room(12) }]}
      accessible
      accessibilityLabel={sentences([allergies.join(', '), group])}
      testID="demo.guestPage.chips"
    >
      {allergies.map((word) => (
        <AllergyChip key={word} word={word} large />
      ))}
      {group != null && (
        <View style={[styles.group, { minHeight: room(28) }]}>
          <PillWords size={13} line={1.25} weight="semibold" ink={SECONDARY}>
            {group}
          </PillWords>
        </View>
      )}
    </View>
  );
}

const DONE: Readonly<Partial<Record<Said, string>>> = {
  saved: 'guestList.saved',
  recorded: 'guestList.replyRecorded',
  unmarked: 'guestList.unmarked',
};

function doneOf({ t }: Speech, said: Said | null, guest: GuestDetails): Notice | null {
  if (said === 'linkReplaced') return linkReplacedWords(t, guest.linkReplacement);
  const key = said == null ? undefined : DONE[said];

  return key == null ? null : { title: t(key) };
}

function SaidDone({ said, guest }: { said: Said | null; guest: GuestDetails }) {
  const done = doneOf(useSpeech(), said, guest);
  const aloud = done?.line == null ? done?.title : sentences([done.title, done.line]);
  useReadOut(aloud ?? null);
  if (done == null) return null;

  return (
    <View style={styles.saidDone}>
      <NoticeCard look="emerald" {...done} testID="demo.guestPage.said" />
    </View>
  );
}

const FAILED: Readonly<Partial<Record<Said, string>>> = {
  notReplaced: 'guestList.notReplaced',
  notReopened: 'guestList.reopenNotSaved',
  notCopied: 'guestList.notCopied',
  offline: 'guestList.offlineRefused',
};

function failureOf(
  { t }: Speech,
  said: Said | null,
  menu: Menu,
  pane: boolean,
): { title: string; aloud?: string } | null {
  if (said === 'unmarkFailed') return { title: unmarkFailureWords(t, menu) };
  if (said === 'notReplacedOffline') return { title: story(t, 'notReplacedOffline') };
  if (said === 'linkKept')
    return linkKeptWords(t, offers(menu, 'replace') ? (pane ? 'pane' : 'menu') : null);

  const key = said == null ? undefined : FAILED[said];

  return key == null ? null : { title: t(key) };
}

const LOOKS: Record<Standing['kind'], NoticeLook> = {
  reported: 'topaz',
  closed: 'sapphire',
  reopened: 'sapphire',
};

function Notices({
  guest,
  stands,
  reported,
  menu,
  said,
  fills,
  pane,
  upright,
  onAction,
}: {
  guest: GuestDetails;
  stands: Stands;
  reported: boolean;
  menu: Menu;
  said: Said | null;
  fills: boolean;
  pane: boolean;
  upright: boolean;
  onAction: Act;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const own = useRef<ViewInstance>(null);
  const room = useRoom();
  const step = shortcutOf(guest, stands);
  const failure = failureOf(speech, said, menu, pane);
  const standing = noticesOf(guest, stands, reported);
  useReadOut(failure?.aloud ?? failure?.title ?? null);
  if (step == null && failure == null && standing.length === 0) return null;

  return (
    <View style={[styles.notices, { marginTop: room(20) }]}>
      {step != null && (
        <View style={!fills && styles.step}>
          <WideButton
            label={actionWords(t, step)}
            kind="main"
            glyph={step === 'record' ? 'inbox' : 'tick'}
            ref={own}
            onPress={() => onAction(step, own.current)}
            testID="demo.guestPage.step"
          />
        </View>
      )}
      {failure != null && <NoticeCard look="ruby" {...failure} testID="demo.guestPage.notDone" />}
      {standing.map((one) => {
        const fix = one.kind === 'reported' ? 'replace' : one.kind === 'closed' ? one.fix : null;

        return (
          <NoticeCard
            key={one.kind}
            look={LOOKS[one.kind]}
            {...standingWords(speech, one, guest.fullName, ZONE)}
            fix={
              fix == null
                ? null
                : {
                    label: actionWords(t, fix),
                    onPress: (from) => onAction(fix, from),
                    testID: `demo.guestPage.notice.${one.kind}.fix`,
                  }
            }
            beside={one.kind === 'closed' && (upright || one.fix === 'record')}
            testID={`demo.guestPage.notice.${one.kind}`}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  page: { paddingTop: PAGE_TOP },
  event: { paddingBottom: 14 },
  saidDone: { marginBottom: 16 },
  who: { flexDirection: 'row', alignItems: 'flex-start' },
  whoWords: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4 },
  whoUnder: { gap: tokens.spaceLg },
  underWords: { gap: 4 },
  standing: { alignItems: 'flex-start', gap: 5 },
  status: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 7 },
  fromTop: { alignItems: 'flex-start' },
  missing: {
    minHeight: 28,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingLeft: 9,
    paddingRight: 11,
    borderRadius: 14,
    ...jewelFill('topaz'),
  },
  kept: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingTop: 1,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: BOARD.colorHairline,
    backgroundColor: LOOK.page,
  },
  unseen: { opacity: 0 },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  group: {
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  notices: { gap: 16, marginBottom: -3 },
  step: { alignSelf: 'flex-start', minWidth: 220, maxWidth: '100%' },
  columnsAcross: { flexDirection: 'row', alignItems: 'flex-start', gap: 0 },
  // A width, not flex: after a turn, React Native keeps the size a flexed column had before it.
  columnAcross: { width: '50%' },
  first: { paddingRight: 12.5 },
  last: { paddingLeft: 12.5 },
});
