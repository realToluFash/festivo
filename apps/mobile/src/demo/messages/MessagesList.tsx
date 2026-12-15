import { changeTitle } from './TellKinds.ts';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { EventThumb } from '../../components/EventThumb.tsx';
import { meshFor } from '../../kit/today.ts';
import { Avatar, Pill } from '../../components/SettingsParts.tsx';
import {
  type ListItem,
  Row,
  RowList,
  type RowTag,
  RowShapes,
  TextAction,
} from '../../components/Summary.tsx';
import { TopPrimary, usePrimaryLabel } from '../../components/TopPrimary.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { actionsUnder } from '../../layout/titleFit.ts';
import { titleSize } from '../../layout/textSize.ts';
import { useAssistant } from '../assistant/AssistantState.tsx';
import { usePaneAssistant } from '../events/EventFrame.tsx';
import { WhyNot } from './Composers.tsx';
import { MessageGlyph } from './MessageMarks.tsx';
import {
  type Messages,
  type RowId,
  draftLine,
  isAway,
  ownRowTime,
  draftTitle,
  isScheduled,
  justNow,
  ownThreads,
  rowDay,
  sectionsOf,
} from './MessagesModel.ts';
import {
  NOW,
  PARKING,
  READER,
  SAMPLE_EVENT_ID,
  DAYS,
  RECEIPTS,
  AUTO_SENT,
} from './MessagesSample.ts';
import { CHANNEL_WORD, W, say } from './MessagesWords.ts';
import { parkingReachOf } from './ReasonsSample.ts';
import { STW } from './SoirelyStop.ts';
import { addressesHidden, caseFor, guestOf, nameOf, readsOnly } from './NoticeStates.ts';
import { NW } from './NoticeWords.ts';
import { tapRowOf } from './TapStates.ts';
import { AW } from './AutomaticModel.ts';
import { AUTO_SENT_TITLE, AutoTile } from './AutomaticSent.tsx';
import { HW } from './Held.ts';
import { autoSentLine } from './AutoSentBoth.ts';
import { beforeSentOf } from './BeforeSent.ts';
import { inviteRowLineOf, parkingLeftOf, reachViewOf } from './Reach.ts';

export type { RowId };

export function sameOpen(m: Messages, id: RowId): boolean {
  const open = m.open;
  if (open == null) return false;
  if (open.kind === 'reached')
    return open.of === 'draft'
      ? id.kind === 'draft' && m.thread?.id === id.id
      : id.kind === 'many' && id.key === (open.of === 'before' ? 'auto' : open.of);
  if (open.kind === 'draft' || id.kind === 'draft')
    return open.kind === id.kind && id.kind === 'draft' && m.thread?.id === id.id;

  return open.kind === id.kind && open.key === id.key;
}

export function rowName(id: RowId): string {
  return id.kind === 'draft' ? id.id : id.key;
}

/** A message to many leads with a tile in the event's own Confetti and the group mark. */
export function GroupTile({ side = 40 }: { side?: number }) {
  return (
    <View style={{ width: side, height: side }}>
      <EventThumb
        event={{ id: SAMPLE_EVENT_ID, mesh: meshFor(SAMPLE_EVENT_ID), photo: null }}
        side={side}
        radius={12}
      />
      <View
        style={[styles.groupMark, { borderRadius: 12 }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <MessageGlyph
          name="group"
          size={Math.round(side * 0.5)}
          ink={tokens.colorInkOnDark}
          weight={2.1}
        />
      </View>
    </View>
  );
}

/** The way in to Automatic messages (sc-3974, #107681): one row pinned above every conversation, there with none and while the list loads. Not a conversation, so it has no time. */
export interface AutomaticEntry {
  line: string;
  selected: boolean;
  onPress: () => void;
}

function AutomaticRow({
  entry,
  refFor,
  name = 'automatic',
  title = AW.heading,
}: {
  entry: AutomaticEntry;
  refFor: (key: string) => (node: ViewInstance | null) => void;
  name?: string;
  title?: string;
}) {
  return (
    <View style={styles.bleed}>
      <RowList
        gutter={10}
        items={[
          {
            key: name,
            inset: 52,
            selected: entry.selected,
            row: (
              <Row
                ref={refFor(`row.${name}`)}
                title={title}
                line={entry.line}
                lead={<AutoTile />}
                selected={entry.selected}
                gutter={10}
                onPress={entry.onPress}
                accessibilityRole="link"
                accessibilityLabel={`${title}, ${entry.line}`}
                accessibilityState={{ selected: entry.selected }}
                testID={`messages.row.${name}`}
              />
            ),
          },
        ]}
      />
    </View>
  );
}

interface Shown {
  title: string;
  titleLines?: number;
  line: string;
  time: string;
  lead: ReactNode;
  tag?: RowTag | undefined;
}

function shownRow(m: Messages, id: RowId, locale: string): Shown {
  if (id.kind === 'draft') {
    const own = ownThreads(m).find((one) => one.id === id.id);
    const draft = own?.draft;
    const away = isAway(m, id.id);
    const tag: RowTag | undefined =
      draft == null
        ? undefined
        : away
          ? { kind: 'ended', word: W.cancelledTag }
          : draft.step === 'failed' || draft.going === 'offline' || draft.going === 'refused'
            ? { kind: 'notyet', word: W.notSent }
            : draft.caught === true
              ? { kind: 'ended', word: STW.rowStatus }
              : draft.step === 'cancelled'
                ? { kind: 'ended', word: W.cancelledTag }
                : draft.outcome === 'tooLate'
                  ? { kind: 'ended', word: W.tooLate }
                  : isScheduled(draft)
                    ? { kind: 'notyet', word: W.scheduled }
                    : undefined;
    return {
      title:
        own == null
          ? W.newMessage
          : away
            ? own.draft.subject.trim() || W.newMessage
            : draftTitle(own.draft, own.thread),
      titleLines: 1,
      line: own == null ? '' : draftLine(own.draft, own.thread, locale),
      time: ownRowTime(m, id.id, draft, locale),
      lead: <GroupTile />,
      tag,
    };
  }
  if (id.kind === 'many') {
    if (id.key === 'auto')
      return {
        ...(m.autoBefore == null
          ? {
              title: AUTO_SENT_TITLE,
              line: autoSentLine(m.autoBoth === true),
              time: AUTO_SENT.row,
            }
          : {
              title: beforeSentOf(m.autoBefore).title,
              line: `${beforeSentOf(m.autoBefore).channels} · ${reachViewOf(m, 'before').title}`,
              time: beforeSentOf(m.autoBefore).row,
            }),
        lead: <AutoTile />,
      };
    const change = m.changeRow;
    if (id.key === 'change' && change != null) {
      const missed = change.of - change.reached;

      return {
        title: changeTitle(change.what),
        line: `${change.to} · ${
          missed > 0 ? say.didntGetIt(missed) : say.reached(change.reached, change.of)
        }`,
        time: NOW,
        lead: <GroupTile />,
        tag:
          missed > 0 && m.manyDone.change == null
            ? { kind: 'waiting', word: say.notReached(missed) }
            : undefined,
      };
    }
    if (id.key === 'parking')
      return {
        title: PARKING,
        line: `${W.toAllGuests} · ${
          parkingLeftOf(m) === 0
            ? W.noRecipientsLeft
            : say.didntGetIt(parkingReachOf(m.sample).notReached)
        }`,
        time: rowDay(DAYS.parking, '', locale),
        lead: <GroupTile />,
        tag:
          m.manyDone.parking == null
            ? { kind: 'waiting', word: say.notReached(parkingReachOf(m.sample).notReached) }
            : undefined,
      };
    if (id.key === 'receipts')
      return {
        title: PARKING,
        line: `${W.toAllGuests} · ${say.didntGetIt(RECEIPTS.cant)}`,
        time: rowDay(DAYS.parking, '', locale),
        lead: <GroupTile />,
        tag:
          m.manyDone.receipts == null
            ? { kind: 'waiting', word: say.notReached(RECEIPTS.cant) }
            : undefined,
      };
    return {
      title: W.invitation,
      line: inviteRowLineOf(m),
      time: rowDay(DAYS.invite, '', locale),
      lead: <GroupTile />,
    };
  }
  const guest = guestOf(m, id.key);
  const later = caseFor(m, id.key)?.extras?.find((one) => one.kind === 'later');
  const answer = m.answers[id.key];
  const tap = tapRowOf(m, id.key);
  const done = m.done.includes(id.key) || id.key === 'marta';
  const where = guest.asked.where === 'page' ? W.onTheirPage : CHANNEL_WORD[guest.asked.where];
  const asked =
    id.key === 'marta'
      ? `${guest.asked.text} · ${say.doneByShort(READER)}`
      : later?.kind === 'later'
        ? later.text
        : guest.asked.text;

  const unmatched = id.key === 'unknown' && m.matched == null;
  const name =
    id.key === 'unknown' && m.matched != null
      ? m.matched
      : unmatched && addressesHidden(m)
        ? NW.unknownSender
        : nameOf(guest);
  const initials =
    id.key === 'unknown' && m.matched != null
      ? m.matched
          .split(' ')
          .map((part) => part[0] ?? '')
          .join('')
      : guest.initials;

  return {
    title: name,
    line:
      answer != null
        ? say.where(W.onTheirPage, say.you(answer.text))
        : (tap?.line ?? say.where(where, asked)),
    time:
      answer?.time ??
      tap?.time ??
      (later?.kind === 'later'
        ? later.time
        : id.key === 'lucia' && m.arrived
          ? justNow(locale)
          : rowDay(guest.asked.day, guest.asked.time, locale)),
    lead: (
      <Avatar
        initials={initials}
        side={40}
        tone={done ? 4 : 0}
        glyph={initials === '' ? 'person' : undefined}
      />
    ),
    tag: unmatched ? { kind: 'notyet', word: W.notMatched } : undefined,
  };
}

/** A row that has just arrived: it slides in from 8 above, and its Tint wash fades over two seconds (at once after two with Reduce Motion). */
function Arriving({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(reduced ? 0 : -8));
  const [wash] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduced) {
      const gone = setTimeout(() => wash.setValue(0), 2000);
      return () => clearTimeout(gone);
    }
    const run = Animated.parallel([
      Animated.timing(rise, {
        toValue: 0,
        duration: tokens.motionBase,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(wash, {
        toValue: 0,
        duration: 2000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ]);
    run.start();

    return () => run.stop();
  }, [reduced, rise, wash]);

  return (
    <Animated.View style={{ transform: [{ translateY: rise }] }}>
      <Animated.View style={[styles.wash, { opacity: wash }]} pointerEvents="none" />
      {children}
    </Animated.View>
  );
}

function SectionTitle({ word, count }: { word: string; count?: number }) {
  return (
    <View
      style={styles.sectionHead}
      accessible
      accessibilityRole="header"
      accessibilityLabel={count == null ? word : say.section(word, count)}
    >
      <Text size={15} weight="bold" accessible={false}>
        {word}
      </Text>
      {count != null && (
        <Text
          size={15}
          weight="semibold"
          accessible={false}
          style={[styles.secondary, styles.figures]}
        >
          {` · ${count}`}
        </Text>
      )}
    </View>
  );
}

/** Not told yet (sc-4330): each untold change on its own line, under the cover on Overview and at the head of Messages. */
export function Untold({
  what,
  onTell,
  onDismiss,
}: {
  what: readonly string[];
  onTell: () => void;
  onDismiss: () => void;
}) {
  return (
    <View style={styles.untold}>
      <View style={styles.untoldHead}>
        <Glyph name="alert" size={16} ink={tokens.colorAttention} weight={2.2} />
        <Text size={15.5} weight="bold" accessibilityRole="header" style={styles.grow}>
          {W.notTold}
        </Text>
      </View>
      <View style={styles.untoldLine}>
        {what.map((item) => (
          <Text key={item} size={14} weight="medium" style={styles.secondary}>
            {item}
          </Text>
        ))}
      </View>
      <View style={styles.untoldActions}>
        <TextAction label={W.tellThem} onPress={onTell} testID="messages.untold.tell" />
        <TextAction label={W.dismiss} plain onPress={onDismiss} testID="messages.untold.dismiss" />
      </View>
    </View>
  );
}

/** The round + where New does not fit, off on an event that cannot send: no fill of its own, a tap opens nothing (sc-107762). */
function OffRound({ name }: { name: string }) {
  return (
    <Pressable
      disabled
      style={styles.round}
      accessibilityRole="button"
      accessibilityState={{ disabled: true }}
      accessibilityLabel={name}
      testID="messages.new"
    >
      <Glyph name="plus" size={20} ink={tokens.colorInkSecondary} weight={2.6} />
    </Pressable>
  );
}

/** The list of conversations: Messages, then Needs you, Scheduled and Done; the open one lit in Tint, reaching 10 past the row. */
export function MessagesList({
  m,
  wide,
  locale,
  head,
  refFor,
  onOpen,
  onNew,
  onTell,
  onDismiss,
  closed = null,
  automatic = null,
  held = null,
  onLoadAgain,
  said = null,
}: {
  m: Messages;
  wide: boolean;
  locale: string;
  /** Why this event can't send: New is unavailable, with this beside it. */
  closed?: string | null;
  head?: ReactNode;
  refFor: (key: string) => (node: ViewInstance | null) => void;
  onOpen: (id: RowId) => void;
  onNew: () => void;
  onTell: () => void;
  onDismiss: () => void;
  automatic?: AutomaticEntry | null;
  /** sc-3932: Waiting for credits, under Automatic messages while anything waits. */
  held?: AutomaticEntry | null;
  onLoadAgain?: () => void;
  /** Now working in ‹name›. after a link moved the account (sc-133431): under the title row on a phone; on an iPad on its side, above the title in the row the bell ends, to its left. */
  said?: ReactNode;
}) {
  const { i18n } = useTranslation();
  const french = useMemo(() => i18n.getFixedT('fr'), [i18n]);
  const portuguese = useMemo(() => i18n.getFixedT('pt'), [i18n]);
  const inFrench = m.titleIn === 'fr';
  const inPortuguese = useAssistant()?.titleIn === 'pt';
  const heading = inFrench
    ? french('eventNav.messages')
    : inPortuguese
      ? portuguese('eventNav.messages')
      : W.messages;
  const newWord = inFrench
    ? french('eventMessages.new')
    : inPortuguese
      ? portuguese('eventMessages.new')
      : W.newButton;
  const why =
    closed == null || !inFrench
      ? closed
      : french(m.closed === 'draft' ? 'eventMessages.closedDraft' : 'eventMessages.closedEnded');
  const writes = wide && !readsOnly(m);
  const size = wide ? 26 : 30;
  // sc-51444's rule reaching Messages (sc-107762): New keeps its label only where Messages at its size, it and the bell all fit on the row's one line.
  const label = usePrimaryLabel({
    title: heading,
    size,
    style: styles.title,
    label: writes ? newWord : undefined,
    gap: tokens.spaceMd,
    labelled: wide,
  });
  // With the assistant on, an iPad on its side: Assistant counts in the row's fit, and where Messages, the round +, Assistant and the bell cannot share a line, the + and Assistant go under the title, the bell staying at its end (sc-3983, Decided 13 Dec; sc-68417's rule). While Now working in shows, the bell stands alone beside the notice and the row fits without it.
  const pane = usePaneAssistant();
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const [assistantWidth, setAssistantWidth] = useState(0);
  const besideAssistant = pane != null && head != null;
  const bellInRow = said == null;
  const actionsBelow =
    besideAssistant &&
    actionsUnder({
      room,
      title: titleWidth,
      extra: 0,
      plus: writes ? tokens.sizeHit : 0,
      bell: bellInRow ? tokens.sizeHit + tokens.spaceSm + assistantWidth : assistantWidth,
      gap: tokens.spaceMd,
    });
  const labelWide = label.wide && !actionsBelow;
  const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
    set(Math.ceil(event.nativeEvent.layout.width));
  const assistant = besideAssistant && (
    <View onLayout={widthOf(setAssistantWidth)}>{pane.assistant}</View>
  );
  const newName = why == null ? newWord : `${newWord}, ${why}`;
  const sections = sectionsOf(m);
  const auto = (
    <>
      {automatic != null && <AutomaticRow entry={automatic} refFor={refFor} />}
      {held != null && (
        <AutomaticRow entry={held} refFor={refFor} name="held" title={HW.waitingForCredits} />
      )}
    </>
  );
  const lit = (id: RowId) => wide && sameOpen(m, id);
  const item = (id: RowId): ListItem => {
    const shown = shownRow(m, id, locale);
    const selected = lit(id);
    const label = [shown.title, shown.line, shown.time, shown.tag?.word].filter(Boolean).join(', ');
    const row = (
      <Row
        ref={refFor(`row.${rowName(id)}`)}
        title={shown.title}
        titleLines={shown.titleLines}
        line={shown.line}
        lead={shown.lead}
        value={shown.time === '' ? undefined : shown.time}
        tag={shown.tag}
        selected={selected}
        gutter={10}
        onPress={() => onOpen(id)}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        testID={`messages.row.${rowName(id)}`}
      />
    );

    return {
      key: rowName(id),
      inset: 52,
      selected,
      row:
        id.kind === 'guest' && id.key === 'lucia' && m.arrived ? <Arriving>{row}</Arriving> : row,
    };
  };
  const titleSlot = (
    <View style={styles.grow} onLayout={label.onSlot}>
      {label.measure}
      <Text size={size} weight="bold" accessibilityRole="header" style={styles.title}>
        {heading}
      </Text>
    </View>
  );
  const newAction = (
    <>
      {writes && labelWide && (
        <Pill
          label={newWord}
          glyph="plus"
          height={tokens.sizeHit}
          full={false}
          kind={why == null ? 'primary' : 'off'}
          accessibilityLabel={newName}
          onPress={onNew}
          testID="messages.new"
        />
      )}
      {writes && !labelWide && why == null && (
        <TopPrimary label={newWord} onPress={onNew} wide={false} testID="messages.new" />
      )}
      {writes && !labelWide && why != null && <OffRound name={newName} />}
    </>
  );
  const titleRow = !besideAssistant ? (
    <View style={styles.titleRow}>
      {titleSlot}
      {newAction}
      {said == null && head}
    </View>
  ) : (
    <View
      style={actionsBelow ? styles.titleStack : styles.titleRow}
      onLayout={widthOf(setRoom)}
      testID="messages.titleRow"
    >
      <MeasuredWords
        words={[heading]}
        size={size}
        weight="bold"
        style={styles.title}
        maxFontSizeMultiplier={titleSize(size, fontScale) / size}
        onWidth={(_, width) => setTitleWidth(Math.ceil(width))}
      />
      {actionsBelow ? (
        <>
          <View style={styles.titleRow}>
            {titleSlot}
            {bellInRow && head}
          </View>
          <View style={styles.actionsRow} testID="messages.actionsRow">
            {newAction}
            {assistant}
          </View>
        </>
      ) : (
        <>
          {titleSlot}
          {newAction}
          <View style={styles.ends}>
            {assistant}
            {bellInRow && head}
          </View>
        </>
      )}
    </View>
  );
  const title = (
    <View style={styles.head}>
      {said != null && head != null ? (
        <View style={styles.bellRow}>
          <View style={styles.besideBell}>
            {said}
            {titleRow}
          </View>
          {head}
        </View>
      ) : (
        titleRow
      )}
      {wide && why != null && m.phase !== 'loading' && <WhyNot words={why} />}
    </View>
  );
  const under = said != null && head == null ? said : null;

  if (m.phase === 'loading')
    return (
      <View style={styles.list}>
        {title}
        {under}
        {auto}
        <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
          {W.loading}
        </Text>
        <RowShapes words={W.loading} />
      </View>
    );
  if (m.notLoaded)
    return (
      <View style={styles.list}>
        {title}
        {under}
        {auto}
        <View style={styles.empty} accessibilityRole="alert" testID="messages.notLoaded">
          <Text size={17} weight="bold" style={styles.centred}>
            {W.loadFailed}
          </Text>
          {onLoadAgain != null && (
            <TextAction label={W.tryAgain} onPress={onLoadAgain} testID="messages.loadAgain" />
          )}
        </View>
      </View>
    );
  if (m.phase === 'first' && ownThreads(m).length === 0)
    return (
      <View style={styles.list}>
        {title}
        {under}
        {auto}
        <View style={styles.empty}>
          <Text size={17} weight="bold" style={styles.centred}>
            {W.noneYet}
          </Text>
          <Text
            size={14.5}
            weight="medium"
            style={[styles.secondary, styles.centred, styles.emptyLine]}
          >
            {W.noneLine}
          </Text>
        </View>
      </View>
    );

  return (
    <View style={styles.list}>
      {title}
      {under}
      {auto}
      {m.untold && <Untold what={m.change.what} onTell={onTell} onDismiss={onDismiss} />}
      {sections.top.length > 0 && (
        <View style={styles.bleed}>
          <RowList items={sections.top.map(item)} gutter={10} />
        </View>
      )}
      {m.phase === 'list' && (
        <>
          {sections.needs.length > 0 && (
            <View>
              <SectionTitle word={W.needsYou} count={sections.needs.length} />
              <View style={styles.bleed}>
                <RowList items={sections.needs.map(item)} gutter={10} />
              </View>
            </View>
          )}
          {sections.scheduled.length > 0 && (
            <View>
              <SectionTitle word={W.scheduled} count={sections.scheduled.length} />
              <View style={styles.bleed}>
                <RowList items={sections.scheduled.map(item)} gutter={10} />
              </View>
            </View>
          )}
          {sections.done.length > 0 && (
            <View>
              <SectionTitle word={W.done} />
              <View style={styles.bleed}>
                <RowList items={sections.done.map(item)} gutter={10} />
              </View>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  centred: { textAlign: 'center' },
  list: { gap: tokens.spaceLg },
  head: { gap: tokens.spaceSm },
  bellRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg },
  besideBell: { flex: 1, minWidth: 0, gap: tokens.spaceMd },
  titleRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  title: { letterSpacing: -0.6 },
  titleStack: { gap: tokens.spaceSm },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  bleed: { marginHorizontal: -10 },
  sectionHead: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingBottom: tokens.spaceXxs,
  },
  groupMark: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimSheet,
  },
  wash: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  empty: { gap: tokens.spaceXs, paddingTop: tokens.space5xl },
  emptyLine: { lineHeight: 14.5 * 1.45 },
  untold: {
    gap: tokens.spaceHair,
    paddingTop: tokens.spaceLg,
    paddingHorizontal: 14,
    paddingBottom: tokens.spaceHair,
    borderRadius: 18,
    backgroundColor: tokens.colorAttentionTint,
  },
  untoldHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  untoldLine: { paddingLeft: tokens.space3xl },
  untoldActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 22 },
});
