import { type ReactNode, type Ref, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type HostInstance,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { DoneLine } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { useWholeWords } from '../../components/Title.tsx';
import {
  moveScreenReaderFocus,
  screenReaderHolds,
  useScreenReaderOn,
} from '../../components/screenReaderFocus.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { WW, say } from '../messages/MessagesWords.ts';
import { type Assistant, useAssistantOpener, useOwnerSentRef } from './AssistantState.tsx';
import { DraftChips, DraftDemo, DraftTurn } from './DraftParts.tsx';
import { useDraftMessage } from './DraftState.tsx';
import {
  AA,
  type Block,
  DRAFTS_BACK,
  ISSUED,
  OUTCOME_NAMES,
  type Part,
  SAMPLE_OWNERS,
  SAMPLE_TODAY,
  type Turn,
  areaActions,
  lookedAt,
  noticeLine,
  partWords,
  showsStartAgain,
  untilWords,
  workingLine,
} from './assistantModel.ts';
import { BA, type CostCard, changeOf, headlineOf, movedWords, movesNothing } from './budgetAsk.ts';
import { RunChips, RunDemo, RunTalk, RunToast, useRun } from './RunningOrder.tsx';
import { SeatDemo, SeatOffer, SeatTalk, seatDrafts, useSeatAssist } from './SeatProposal.tsx';

const LOCALE = 'en-GB';
const BODY = 16;
const LINE = Math.ceil(BODY * 1.45);
/** From here the header scrolls with the conversation, so at the largest sizes nothing is cut off above the keys, and its row and the form's stack (sc-3983, #172158). */
const HEAD_SCROLLS_FROM = 1.35;
const INPUT_LINES = 4;
const INPUT_LINES_LARGE = 2;
const TITLE = 18;
const ACTION = 15;
export const FOCUS_AFTER_MS = 250;
/** How often the screen reader's focus is read while Stop shows, so a turn that ends by itself knows whether Stop held it. */
const HOLDS_EVERY_MS = 250;

/** Where an answer's area actions go, and which areas the person's navigation shows. All dates is a page, not an area, so it has its own way there. */
export interface Areas {
  shown: readonly AreaKey[];
  onArea: (area: AreaKey) => void;
  onDates: () => void;
}

export function AssistantButton({
  assistant,
  label: given,
}: {
  assistant: Assistant;
  /** sc-147449: Assistant · proposal, in Seating on a tablet on its side while a row is pending. */
  label?: string;
}) {
  const opener = useAssistantOpener();
  const { i18n } = useTranslation();
  if (assistant.off) return null;
  const label =
    given ?? (assistant.titleIn === 'pt' ? i18n.getFixedT('pt')('assistant.title') : AA.assistant);

  return (
    <Pill
      ref={opener}
      label={label}
      glyph="sparkle"
      kind={assistant.unavailable ? 'off' : 'secondary'}
      full={false}
      height={tokens.sizeHit}
      onPress={() => assistant.setOpen(!assistant.open)}
      testID="assistant.button"
    />
  );
}

export function UnavailableLine({ assistant }: { assistant: Assistant }) {
  if (assistant.off || !assistant.unavailable) return null;

  return (
    <View style={styles.unavailable}>
      <Glyph name="info" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
      <Text size={14} weight="medium" style={[styles.secondary, styles.grow]}>
        {AA.unavailable}
      </Text>
    </View>
  );
}

/** Plain text (OWASP LLM05) in one Text; an area link follows its paragraph as its own 44 pt action, reached on its own by a screen reader. */
function Prose({ parts, areas }: { parts: readonly Part[]; areas: Areas }) {
  const links = areaActions(parts, areas.shown);

  return (
    <View style={styles.prose}>
      <Text size={BODY} style={[styles.line, styles.ink]}>
        {parts.map((part) => partWords(part, ISSUED)).join('')}
      </Text>
      {links.length > 0 && (
        <View style={styles.links}>
          {links.map((link) => (
            <TextAction
              key={link.area}
              label={link.label}
              after="arrow"
              onPress={() => (link.area === 'dates' ? areas.onDates() : areas.onArea(link.area))}
              testID={`assistant.link.${link.area}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function BlockView({ block, areas }: { block: Block; areas: Areas }) {
  if (block.kind === 'para') return <Prose parts={block.parts} areas={areas} />;

  return (
    <View style={styles.list}>
      {block.items.map((item, at) => (
        <View key={at} style={styles.item}>
          <Text size={BODY} weight="semibold" style={[styles.line, styles.secondary]}>
            •
          </Text>
          <View style={styles.grow}>
            <Prose parts={item} areas={areas} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Question({ text }: { text: string }) {
  return (
    <View style={styles.question} accessible accessibilityLabel={`${AA.you}: ${text}`}>
      <Text size={BODY} weight="medium" style={[styles.line, styles.ink]}>
        {text}
      </Text>
    </View>
  );
}

function UsedRow({ name, meta, change }: { name: string; meta: string; change: ReactNode }) {
  return (
    <View style={styles.used}>
      <View style={styles.grow}>
        <Text size={15} weight="semibold" style={[styles.small, styles.ink]}>
          {name}
        </Text>
        <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
          {meta}
        </Text>
      </View>
      {change}
    </View>
  );
}

/** sc-86's answer as it comes back (sc-108): no figure on this card is the model's. */
function CostCardView({ card }: { card: CostCard }) {
  const still = movesNothing(card);

  return (
    <View style={styles.card} testID="assistant.costCard">
      <View style={styles.headline}>
        {!still && <Glyph name="up" size={18} ink={tokens.colorInk} weight={2.4} />}
        <Text size={20} weight="bold" style={[styles.figure, styles.ink, styles.grow]}>
          {still ? headlineOf(card) : `${headlineOf(card)} · ${card.lands}`}
        </Text>
      </View>
      <View>
        <Text size={14} weight="bold" style={[styles.small, styles.secondary]}>
          {BA.askedAs}
        </Text>
        <Text size={14.5} weight="medium" style={[styles.small, styles.ink]}>
          {card.askedAs}
        </Text>
      </View>
      {still ? (
        <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
          {BA.nothingPer[card.kind]}
        </Text>
      ) : (
        <>
          <Text size={14} weight="bold" style={[styles.small, styles.secondary]}>
            {BA.whatItUsed}
          </Text>
          {card.moved.map((one) => (
            <UsedRow
              key={one.name}
              name={one.name}
              meta={movedWords(card, one)}
              change={
                <Text size={15} weight="bold" style={[styles.small, styles.ink]}>
                  {changeOf(one)}
                </Text>
              }
            />
          ))}
          {card.unknown.map((name) => (
            <UsedRow
              key={name}
              name={name}
              meta={BA.notPricedYet}
              change={
                <View style={styles.unknown}>
                  <View style={styles.ring} />
                  <Text size={14.5} weight="semibold" style={[styles.small, styles.secondary]}>
                    {BA.notKnown}
                  </Text>
                </View>
              }
            />
          ))}
          <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
            {BA.unmovedAbsent}
          </Text>
        </>
      )}
    </View>
  );
}

function CostChips({ assistant }: { assistant: Assistant }) {
  return (
    <View style={styles.chips} testID="assistant.costChips">
      {BA.costChips.map((chip, at) => (
        <Pill
          key={chip}
          label={chip}
          kind={assistant.askable(chip) ? 'secondary' : 'off'}
          full={false}
          grows
          height={tokens.sizeHit}
          onPress={() => assistant.ask(chip, 'budget')}
          testID={`assistant.costChip.${at}`}
        />
      ))}
    </View>
  );
}

/** sc-3988: Stop's square, filled on the button and an outline on a Stopped turn, so the mark never reads as a control. */
function StopSquare({ filled }: { filled: boolean }) {
  return <View style={filled ? styles.squareFilled : styles.squareOutline} />;
}

/** In Ask's place while a turn is in progress: secondary, never red and never primary, since it ends only the answer; Ask's height and growing as Ask does, so the row does not jump. */
function StopPill({ onPress, ref }: { onPress: () => void; ref: Ref<ViewInstance> }) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={AA.stop}
      testID="assistant.stop"
    >
      <StopSquare filled />
      <Text size={16} weight="semibold" accessible={false} style={styles.ink}>
        {AA.stop}
      </Text>
    </Pressable>
  );
}

function TurnView({
  turn,
  areas,
  again,
}: {
  turn: Turn;
  areas: Areas;
  again: null | { onPress: () => void; held: boolean };
}) {
  return (
    <View style={styles.turn} testID="assistant.turn">
      <Question text={turn.question} />
      <View style={styles.answer}>
        {turn.blocks.map((block, at) => (
          <BlockView key={at} block={block} areas={areas} />
        ))}
        {turn.end == null && turn.cost != null && <CostCardView card={turn.cost} />}
        {turn.end === 'stopped' && (
          <View style={styles.ended} testID="assistant.stopped">
            <StopSquare filled={false} />
            <Text size={14} weight="semibold" style={[styles.small, styles.secondary]}>
              {AA.stopped}
            </Text>
          </View>
        )}
        {turn.end === 'cutOff' && (
          <View style={styles.cut} testID="assistant.cutOff">
            <View style={styles.noticeLine}>
              <Glyph name="alert" size={18} ink={tokens.colorInk} weight={2.2} />
              <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
                {AA.cutOff}
              </Text>
            </View>
            {again != null && (
              <Pill
                label={AA.tryAgain}
                kind={again.held ? 'off' : 'secondary'}
                full={false}
                grows
                height={tokens.sizeHitPhonePrimary}
                onPress={again.onPress}
                accessibilityLabel={again.held ? `${AA.tryAgain}. ${AA.offline}` : AA.tryAgain}
                testID="assistant.cutOff.tryAgain"
              />
            )}
          </View>
        )}
        {turn.end == null && (
          <View style={styles.looked} testID="assistant.lookedAt">
            <Text size={14} weight="semibold" style={[styles.small, styles.secondary]}>
              {`${AA.lookedAt} ${lookedAt(turn.lookedAt).join(' · ')}`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

function Notice({ assistant, line, area }: { assistant: Assistant; line: string; area: AreaKey }) {
  return (
    <View style={styles.notice} testID="assistant.notice">
      <View style={styles.noticeLine}>
        <Glyph
          name={assistant.offline ? 'wifiOff' : 'alert'}
          size={18}
          ink={assistant.offline ? tokens.colorInkSecondary : tokens.colorBroken}
          weight={2.2}
        />
        <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
          {line}
        </Text>
      </View>
      {assistant.tryAgain && (
        <Pill
          label={AA.tryAgain}
          kind={assistant.retryFor > 0 ? 'off' : 'secondary'}
          full={false}
          grows
          height={tokens.sizeHit}
          onPress={() => assistant.retry(area)}
          testID="assistant.tryAgain"
        />
      )}
    </View>
  );
}

function QuestionsOnly({ assistant }: { assistant: Assistant }) {
  const only = assistant.questionsOnly;
  const sentRef = useOwnerSentRef();
  const run = useRun();
  const seat = useSeatAssist();
  if (only == null)
    return run?.drafting === true || seatDrafts(seat) ? null : (
      <Text size={14.5} weight="medium" style={[styles.small, styles.secondary]}>
        {AA.explainsOnly}
      </Text>
    );

  return (
    <View style={styles.credits} testID="assistant.questionsOnly">
      <Text size={14.5} weight="semibold" style={[styles.small, styles.ink]}>
        {AA.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE))}
      </Text>
      {only.canBuy ? (
        <Text size={14.5} weight="medium" style={[styles.small, styles.secondary]}>
          {AA.noCreditsHere}
        </Text>
      ) : only.ask === 'sent' ? (
        <View
          ref={sentRef}
          accessible
          accessibilityLabel={say.ownersAsked(SAMPLE_OWNERS)}
          testID="assistant.askSent"
        >
          <DoneLine text={say.ownersAsked(SAMPLE_OWNERS)} size={14.5} reads={false} />
        </View>
      ) : (
        <View style={styles.start}>
          <Pill
            label={WW.askOwner}
            kind="secondary"
            full={false}
            grows
            height={tokens.sizeHit}
            busy={only.ask === 'asking'}
            onPress={assistant.askOwner}
            testID="assistant.askOwner"
          />
          {only.ask === 'failed' && (
            <ReadOut
              words={WW.askFailed}
              interrupts
              accessibilityRole="alert"
              style={styles.noticeLine}
              testID="assistant.askFailed"
            >
              <Glyph name="alert" size={18} ink={tokens.colorBroken} weight={2.2} />
              <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
                {WW.askFailed}
              </Text>
            </ReadOut>
          )}
        </View>
      )}
    </View>
  );
}

function DemoControls({ assistant }: { assistant: Assistant }) {
  return (
    <DemoOnly title={AA.demoTitle}>
      <TextAction
        label={OUTCOME_NAMES[assistant.outcome]}
        after="updown"
        onPress={assistant.cycleOutcome}
        testID="assistant.demo.outcome"
      />
      <TextAction
        label={assistant.offline ? AA.demoOnline : AA.demoOffline}
        onPress={() => assistant.setOffline(!assistant.offline)}
        testID="assistant.demo.offline"
      />
    </DemoOnly>
  );
}

export function AssistantBody({
  assistant,
  eventName,
  area,
  areas,
  onClose,
  title,
  grabber = null,
  halfSheet = false,
}: {
  assistant: Assistant;
  eventName: string;
  area: AreaKey;
  areas: Areas;
  onClose: () => void;
  title: Ref<TextHandle>;
  grabber?: ReactNode;
  /** The sheet at half height over New message (sc-3994): the conversation ends on the card's line, not on the demo's box under it. */
  halfSheet?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const cardLine = useRef<HostInstance>(null);
  const cardFoot = useRef<HostInstance>(null);
  const inSight = useRef(0);
  const offersAt = useRef<HostInstance>(null);
  const line = noticeLine(assistant.notice, assistant.offline);
  const input = useRef<TextInputInstance>(null);
  const shared = useDraftMessage();
  const draft = shared != null && (area === 'messages' || area === 'overview') ? shared : null;
  const run = useRun();
  const seat = useSeatAssist();
  const [footHeight, setFootHeight] = useState(0);
  const restartable =
    showsStartAgain(assistant.turns, assistant.pending) ||
    draft?.asked != null ||
    (run != null && run.asked != null) ||
    (seat != null && seat.asked != null);
  const restart = () => {
    assistant.restart();
    draft?.restart();
    run?.restart();
    seat?.restart();
    setTimeout(() => moveScreenReaderFocus(input.current), FOCUS_AFTER_MS);
  };

  const send = () => {
    if (run?.typedAsk(assistant.typed) === true || seat?.typedAsk(assistant.typed) === true)
      assistant.type('');
    else assistant.send(area);
  };

  useEffect(() => {
    run?.setInputFocus(() => moveScreenReaderFocus(input.current));
  }, [run]);

  const toInput = () => setTimeout(() => moveScreenReaderFocus(input.current), FOCUS_AFTER_MS);
  const stopRef = useRef<ViewInstance>(null);
  const stopHeld = useRef(false);
  const reading = useScreenReaderOn();
  const going = assistant.pending != null;

  const stop = () => {
    stopHeld.current = false;
    assistant.stop();
    toInput();
  };

  const askAgain = (question: string) => {
    assistant.askAgain(question, area);
    toInput();
  };

  // Read while Stop is still there: once the turn ends it has gone, and so has the answer.
  useEffect(() => {
    if (!reading || !going) return undefined;
    let gone = false;
    const timer = setInterval(() => {
      void screenReaderHolds(stopRef.current).then((now) => {
        if (!gone) stopHeld.current = now;
      });
    }, HOLDS_EVERY_MS);

    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [reading, going]);

  // A turn that ends by itself takes Stop away: written out, cut off, busy, refused or failed.
  useEffect(() => {
    if (going || !stopHeld.current) return;
    stopHeld.current = false;
    toInput();
  });

  const elapsedLine =
    assistant.pending == null || assistant.written != null
      ? null
      : workingLine(assistant.elapsed, LOCALE);

  const large = fontScale >= HEAD_SCROLLS_FROM;
  const noticeWins = large && line != null;

  const onLine = () => {
    const content = scroll.current?.getInnerViewRef();
    const at = cardLine.current;
    const after = assistant.turns.length > 0 || assistant.pending != null;
    if (content == null || at == null || after || inSight.current === 0) return false;
    const settle = (end: number) =>
      scroll.current?.scrollTo({
        y: Math.max(0, end + tokens.spaceLg - inSight.current),
        animated: true,
      });
    at.measureLayout(content, (_x, y, _width, height) => {
      const under = cardFoot.current;
      if (under == null) {
        settle(y + height);
        return;
      }
      under.measureLayout(content, (_ux, underY, _underWidth, underHeight) => {
        const end = underY + underHeight;
        settle(end - y + tokens.spaceLg <= inSight.current ? end : y + height);
      });
    });
    return true;
  };

  const onOffers = () => {
    const content = scroll.current?.getInnerViewRef();
    const at = offersAt.current;
    if (content == null || at == null || inSight.current === 0) return false;
    at.measureLayout(content, (_x, y, _width, height) =>
      scroll.current?.scrollTo({
        y: Math.max(0, y + height + tokens.spaceLg - inSight.current),
        animated: true,
      }),
    );
    return true;
  };

  const toEnd = useEffectEvent(() => {
    if (halfSheet && !noticeWins && onLine()) return;
    if (onOffers()) return;
    scroll.current?.scrollToEnd({ animated: true });
  });

  useEffect(() => {
    toEnd();
  }, [
    assistant.turns.length,
    assistant.pending,
    assistant.written,
    line,
    draft?.card,
    draft?.working,
    seat?.card,
    seat?.said,
  ]);

  const titleWords = useWholeWords(TITLE, TITLE * fontScale, [AA.assistant], { weight: 'bold' });
  const startWords = useWholeWords(ACTION, ACTION * fontScale, [AA.startAgain], {
    weight: 'semibold',
  });
  const startAgain = restartable && (
    <TextAction
      label={AA.startAgain}
      onPress={restart}
      wraps={large}
      maxFontSizeMultiplier={large ? startWords.maxFontSizeMultiplier : undefined}
      testID="assistant.startAgain"
    />
  );
  const offering =
    !assistant.full &&
    (draft != null ||
      line != null ||
      (assistant.costChips && area === 'budget') ||
      run != null ||
      seat != null);
  const offers = !assistant.full && (
    <>
      {draft != null && (
        <DraftChips
          draft={draft}
          talked={assistant.turns.length > 0 || assistant.pending != null}
          offline={assistant.offline}
        />
      )}
      {line != null && <Notice assistant={assistant} line={line} area={area} />}
      {assistant.costChips && area === 'budget' && <CostChips assistant={assistant} />}
      {run != null && <RunChips run={run} />}
      {seat != null && <SeatOffer seat={seat} />}
    </>
  );
  const head = (
    <View style={[styles.head, large && styles.headInTalk]}>
      {grabber}
      <View style={[styles.headRow, large && styles.headRowLarge]}>
        <View style={styles.mark}>
          <Glyph name="sparkle" size={20} ink={tokens.colorAccentText} weight={2} />
        </View>
        <View
          style={styles.titles}
          onLayout={
            large
              ? (event) => {
                  titleWords.room(event.nativeEvent.layout.width);
                  startWords.room(event.nativeEvent.layout.width);
                }
              : undefined
          }
        >
          {large && titleWords.measure}
          {large && startWords.measure}
          <Text
            ref={title}
            size={TITLE}
            weight="bold"
            accessibilityRole="header"
            maxFontSizeMultiplier={large ? titleWords.maxFontSizeMultiplier : undefined}
            style={[styles.title, styles.ink]}
          >
            {AA.assistant}
          </Text>
          <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
            {AA.knows(eventName, AREA_WORDS[area])}
          </Text>
          {large && <View style={styles.start}>{startAgain}</View>}
        </View>
        {!large && startAgain}
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={AA.close}
          testID="assistant.close"
        >
          <Glyph name="x" size={20} ink={tokens.colorInk} weight={2.2} />
        </Pressable>
      </View>
    </View>
  );
  return (
    <View style={styles.body}>
      {!large && head}
      <ScrollView
        ref={scroll}
        style={styles.grow}
        onLayout={(event) => {
          inSight.current = event.nativeEvent.layout.height;
          if (halfSheet) (noticeWins ? onOffers : onLine)();
        }}
        contentContainerStyle={styles.talk}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {large && head}
        <View style={styles.ai} testID="assistant.aiLine">
          <Glyph name="info" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
          <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
            {AA.aiLine}
          </Text>
        </View>
        {!(draft?.manage === true && draft.draftingOn) && <QuestionsOnly assistant={assistant} />}
        {run != null && <RunTalk run={run} />}
        {seat != null && <SeatTalk seat={seat} />}
        {draft != null && <DraftTurn draft={draft} line={cardLine} foot={cardFoot} />}
        {assistant.turns.map((turn, at) => (
          <TurnView
            key={at}
            turn={turn}
            areas={areas}
            again={
              assistant.againAt(at)
                ? { onPress: () => askAgain(turn.question), held: assistant.offline }
                : null
            }
          />
        ))}
        {assistant.pending != null && (
          <View style={styles.turn}>
            <Question text={assistant.pending} />
            {elapsedLine != null && (
              <Text
                size={14.5}
                weight="semibold"
                style={[styles.small, styles.secondary]}
                testID="assistant.working"
              >
                {elapsedLine}
              </Text>
            )}
            {assistant.written != null && (
              <View style={styles.answer} aria-busy testID="assistant.writing">
                {assistant.written.blocks.map((block, at) => (
                  <BlockView key={at} block={block} areas={areas} />
                ))}
              </View>
            )}
          </View>
        )}
        {large && offering && (
          <View ref={offersAt} style={styles.offers}>
            {offers}
          </View>
        )}
        {run != null && <RunDemo run={run} />}
        {seat != null && <SeatDemo seat={seat} />}
        {draft == null ? <DemoControls assistant={assistant} /> : <DraftDemo draft={draft} />}
      </ScrollView>
      {run != null && <RunToast run={run} bottom={footHeight + tokens.spaceMd} />}
      <View
        style={styles.foot}
        onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}
      >
        {assistant.full ? (
          <View style={styles.notice} testID="assistant.full">
            <Text size={14.5} weight="semibold" style={[styles.small, styles.ink]}>
              {AA.full}
            </Text>
            <Pill
              label={AA.startAgain}
              kind="secondary"
              full={false}
              grows
              height={tokens.sizeHit}
              onPress={restart}
              testID="assistant.full.startAgain"
            />
          </View>
        ) : (
          <>
            {!large && offers}
            <View style={large ? styles.formLarge : styles.form}>
              <TextField
                ref={input}
                value={assistant.typed}
                onChangeText={assistant.type}
                placeholder={AA.input}
                accessibilityLabel={AA.input}
                grows={large ? INPUT_LINES_LARGE : INPUT_LINES}
                style={large ? styles.inputLarge : styles.input}
                testID="assistant.input"
              />
              <View style={styles.send}>
                {assistant.pending == null ? (
                  <Pill
                    label={AA.ask}
                    kind={assistant.canSend ? 'primary' : 'off'}
                    full={false}
                    grows
                    height={tokens.sizeHitPhonePrimary}
                    onPress={send}
                    testID="assistant.ask"
                  />
                ) : (
                  <StopPill ref={stopRef} onPress={stop} />
                )}
              </View>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { flex: 1, minHeight: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  line: { lineHeight: LINE },
  small: { lineHeight: 14.5 * 1.4 },
  pressed: { opacity: tokens.opacityPressed },
  head: {
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  headInTalk: { paddingHorizontal: 0 },
  headRowLarge: { alignItems: 'flex-start' },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  titles: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  title: { lineHeight: 18 * 1.25 },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  talk: {
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
    gap: tokens.spaceXl,
  },
  offers: { gap: tokens.spaceXl },
  ai: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  credits: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionWash,
  },
  start: { alignItems: 'flex-start' },
  turn: { gap: tokens.spaceMd },
  question: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  answer: { gap: tokens.spaceMd },
  prose: { gap: tokens.spaceXxs },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  list: { gap: tokens.spaceXxs },
  item: { flexDirection: 'row', gap: tokens.spaceSm, paddingLeft: tokens.spaceXxs },
  looked: { paddingTop: tokens.spaceXxs },
  ended: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceXxs,
  },
  cut: {
    gap: tokens.spaceSm,
    alignItems: 'flex-start',
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionTint,
  },
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.radiusPill,
    paddingVertical: tokens.spaceXs,
    paddingLeft: 14,
    paddingRight: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  squareFilled: { width: 10, height: 10, borderRadius: 2, backgroundColor: tokens.colorInk },
  squareOutline: {
    width: 9,
    height: 9,
    borderRadius: 2,
    borderWidth: 1.5,
    borderColor: tokens.colorInkSecondary,
  },
  foot: {
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceMd,
    paddingBottom: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  notice: { gap: tokens.spaceSm, alignItems: 'flex-start' },
  noticeLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.spaceSm },
  formLarge: { gap: tokens.spaceSm },
  send: { alignSelf: 'flex-end' },
  input: { flex: 1, minWidth: 0 },
  inputLarge: { alignSelf: 'stretch' },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  headline: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  figure: { lineHeight: 20 * 1.3 },
  used: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  unknown: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  ring: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  unavailable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
  },
});
