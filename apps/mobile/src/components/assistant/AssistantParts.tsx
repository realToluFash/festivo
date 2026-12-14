import {
  type AnswerBlock,
  type AnswerPart,
  againAt,
  answerBlocks,
  noticeOffersTryAgain,
  showsWorking,
  workingWords,
} from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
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

import { dateLocale } from '../../i18n/index.ts';
import {
  areaActions,
  lookedAtLabels,
  type AnswerPlace,
  noticeKey,
  partsWords,
  questionChips,
  showsStartAgain,
} from '../../kit/assistantTalk.ts';
import { tokens } from '../../theme/tokens.ts';
import { TextField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import {
  moveScreenReaderFocus,
  screenReaderHolds,
  useScreenReaderOn,
} from '../screenReaderFocus.ts';
import { CostAnswer, CostChips } from './CostCard.tsx';
import { DraftCard, OpeningChips, type SettleOn } from './DraftParts.tsx';
import {
  type AssistantTurn,
  type EventAssistantShared,
  FOCUS_AFTER_MS,
  useAssistantOpener,
  useEventAssistant,
} from './EventAssistant.tsx';
import { QuestionsOnly } from './QuestionsOnly.tsx';
import { RunCardView, RunChips, RunUndoToast } from './RunningOrderCard.tsx';
import { SeatCardView, SeatInstead, SeatOffer } from './SeatCard.tsx';

const BODY = 16;
const LINE = Math.ceil(BODY * 1.45);
/** From here the header scrolls with the conversation, so at the largest sizes nothing is cut off above the keys. */
const HEAD_SCROLLS_FROM = 1.35;
/** How often the screen reader's focus is read while Stop shows, so a turn that ends by itself knows whether Stop held it. */
const HOLDS_EVERY_MS = 250;

/** The sparkle with the word Assistant, never the icon alone, before the bell in every area's header; disabled while Unavailable, gone while Off. */
export function AssistantButton() {
  const { t } = useTranslation();
  const assistant = useEventAssistant();
  const opener = useAssistantOpener();
  if (assistant == null || assistant.off) return null;
  const label =
    assistant.area === 'seating' && assistant.form === 'panel' && assistant.seats.people > 0
      ? t('seatAssist.withProposal')
      : t('assistant.title');

  return (
    <Pill
      ref={opener}
      label={label}
      glyph="sparkle"
      kind={assistant.unavailable ? 'off' : 'secondary'}
      full={false}
      height={tokens.sizeHit}
      onPress={() => assistant.setOpen(!assistant.open)}
      accessibilityLabel={assistant.unavailable ? `${label}. ${t('assistant.unavailable')}` : label}
      testID="assistant.button"
    />
  );
}

/** Unavailable: the button disabled, with its line in a slim row under the header. */
export function AssistantUnavailableLine() {
  const { t } = useTranslation();
  const assistant = useEventAssistant();
  if (assistant == null || assistant.off || !assistant.unavailable) return null;

  return (
    <View style={styles.unavailable} testID="assistant.unavailable">
      <Glyph name="info" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
      <Text size={14} weight="medium" style={[styles.secondary, styles.grow]}>
        {t('assistant.unavailable')}
      </Text>
    </View>
  );
}

/** Plain text (OWASP LLM05) in one Text; a link follows its paragraph as its own 44 pt action, labelled as the navigation names the area, or All dates. */
/** On a tablet on its side, the bare Overview's Assistant at the top right of its pane, above the card, with Unavailable's line under it (sc-169463). */
export function AssistantAtPaneTop() {
  const assistant = useEventAssistant();
  if (assistant == null || assistant.off) return null;

  return (
    <View style={styles.paneTop}>
      <View style={styles.paneEnd}>
        <AssistantButton />
      </View>
      <AssistantUnavailableLine />
    </View>
  );
}

function Prose({
  parts,
  names,
  assistant,
}: {
  parts: readonly AnswerPart<AnswerPlace>[];
  names: Readonly<Record<string, string>>;
  assistant: EventAssistantShared;
}) {
  const { t } = useTranslation();
  const links = areaActions(parts);

  return (
    <View style={styles.prose}>
      <Text size={BODY} style={[styles.line, styles.ink]}>
        {partsWords(parts, names, t('assistant.unseen'))}
      </Text>
      {links.length > 0 && (
        <View style={styles.links}>
          {links.map((place) => {
            const label = place === 'dates' ? t('timeline.allDates') : t(`eventNav.${place}`);

            return (
              <TextAction
                key={place}
                label={label}
                after="arrow"
                accessibilityLabel={label}
                onPress={() => (place === 'dates' ? assistant.onDates() : assistant.onArea(place))}
                testID={`assistant.link.${place}`}
              />
            );
          })}
        </View>
      )}
    </View>
  );
}

function BlockView({
  block,
  names,
  assistant,
}: {
  block: AnswerBlock<AnswerPlace>;
  names: Readonly<Record<string, string>>;
  assistant: EventAssistantShared;
}) {
  if (block.kind === 'para')
    return <Prose parts={block.parts} names={names} assistant={assistant} />;

  return (
    <View style={styles.list}>
      {block.items.map((item, at) => (
        <View key={at} style={styles.item}>
          <Text size={BODY} weight="semibold" style={[styles.line, styles.secondary]}>
            •
          </Text>
          <View style={styles.grow}>
            <Prose parts={item} names={names} assistant={assistant} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Question({ text }: { text: string }) {
  const { t } = useTranslation();

  return (
    <View style={styles.question} accessible accessibilityLabel={`${t('assistant.you')}: ${text}`}>
      <Text size={BODY} weight="medium" style={[styles.line, styles.ink]}>
        {text}
      </Text>
    </View>
  );
}

/** sc-160678: Stop's square, filled on the button and an outline on a Stopped turn, so the mark never reads as a control. */
function StopSquare({ filled }: { filled: boolean }) {
  return <View style={filled ? styles.squareFilled : styles.squareOutline} />;
}

/** In Ask's place while a turn is in progress: secondary, never red and never primary, since it ends only the answer; Ask's height, so the row does not jump. */
function StopPill({ onPress, ref }: { onPress: () => void; ref: Ref<ViewInstance> }) {
  const { t } = useTranslation();

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('assistant.stop')}
      testID="assistant.stop"
    >
      <StopSquare filled />
      <Text size={16} weight="semibold" accessible={false} style={styles.ink}>
        {t('assistant.stop')}
      </Text>
    </Pressable>
  );
}

function TurnView({
  turn,
  assistant,
  again,
  settle,
}: {
  turn: AssistantTurn;
  assistant: EventAssistantShared;
  again: null | { onPress: () => void; held: boolean; offline: boolean };
  settle: SettleOn | null;
}) {
  const { t } = useTranslation();
  const draft = turn.message;
  const card = assistant.schedule != null ? (turn.schedule ?? null) : null;
  const cost = turn.cost ?? null;
  const seats = turn.seats ?? null;
  const blocks =
    card == null && draft == null && cost == null && seats == null
      ? answerBlocks(turn.answer, assistant.scope)
      : [];
  const looked = lookedAtLabels(turn.lookedAt, t('assistant.lookedAtNothing'));

  return (
    <View style={styles.turn} testID="assistant.turn">
      <Question text={turn.question} />
      <View style={styles.answer}>
        {blocks.map((block, at) => (
          <BlockView key={at} block={block} names={turn.names} assistant={assistant} />
        ))}
        {draft != null && assistant.drafts != null && (
          <DraftCard
            card={draft}
            typed={assistant.drafts.typed}
            sheet={assistant.form === 'sheet'}
            acts={assistant.drafts.acts(draft)}
            settle={settle}
          />
        )}
        {card != null && assistant.schedule != null && (
          <RunCardView card={card} schedule={assistant.schedule} />
        )}
        {cost != null && turn.end == null && <CostAnswer cost={cost} />}
        {seats != null && (
          <SeatCardView
            card={seats}
            plan={assistant.seats.plan}
            off={assistant.seats.off}
            acts={assistant.seats.acts(seats)}
          />
        )}
        {turn.end === 'stopped' && (
          <View style={styles.ended} testID="assistant.stopped">
            <StopSquare filled={false} />
            <Text size={14} weight="semibold" style={[styles.small, styles.secondary]}>
              {t('assistant.stopped')}
            </Text>
          </View>
        )}
        {turn.end === 'cutOff' && (
          <View style={styles.cut} testID="assistant.cutOff">
            <View style={styles.noticeLine}>
              <Glyph name="alert" size={18} ink={tokens.colorInk} weight={2.2} />
              <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
                {t('assistant.cutOff')}
              </Text>
            </View>
            {again != null && (
              <Pill
                label={t('assistant.tryAgain')}
                kind={again.held ? 'off' : 'secondary'}
                full={false}
                height={tokens.sizeHitPhonePrimary}
                onPress={again.onPress}
                accessibilityLabel={
                  again.offline
                    ? `${t('assistant.tryAgain')}. ${t('assistant.offline')}`
                    : t('assistant.tryAgain')
                }
                testID="assistant.cutOff.tryAgain"
              />
            )}
          </View>
        )}
        {turn.end == null && (
          <View style={styles.looked} testID="assistant.lookedAt">
            <Text size={14} weight="semibold" style={[styles.small, styles.secondary]}>
              {`${t('assistant.lookedAt')} ${looked.join(' · ')}`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

function Notice({ assistant, words }: { assistant: EventAssistantShared; words: string }) {
  const { t } = useTranslation();
  const { talk } = assistant;
  const again = talk.online && noticeOffersTryAgain(talk.notice, talk.again);

  return (
    <View style={styles.notice} testID="assistant.notice">
      <View style={styles.noticeLine}>
        <Glyph
          name={talk.online ? 'alert' : 'wifiOff'}
          size={18}
          ink={talk.online ? tokens.colorBroken : tokens.colorInkSecondary}
          weight={2.2}
        />
        <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
          {words}
        </Text>
      </View>
      {again && (
        <Pill
          label={t('assistant.tryAgain')}
          kind={talk.canRetry ? 'secondary' : 'off'}
          full={false}
          height={tokens.sizeHit}
          onPress={talk.retry}
          testID="assistant.tryAgain"
        />
      )}
    </View>
  );
}

export function AssistantBody({
  assistant,
  onClose,
  title,
  grabber = null,
}: {
  assistant: EventAssistantShared;
  onClose: () => void;
  title: Ref<TextHandle>;
  grabber?: ReactNode;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const acted = useRef<{
    line: RefObject<HostInstance | null>;
    foot: RefObject<HostInstance | null>;
  } | null>(null);
  const inSight = useRef(0);
  const input = useRef<TextInputInstance>(null);
  const [footHeight, setFootHeight] = useState(0);
  const { talk, schedule, seating } = assistant;
  const explains =
    (schedule == null || schedule.offer === 'explainsOnly') &&
    (seating == null || seating.offer === 'explainsOnly');
  const { turns } = talk.conversation;
  const notice = noticeKey(talk.notice, talk.online);
  const written = talk.asking?.written ?? '';
  const toInput = () => setTimeout(() => moveScreenReaderFocus(input.current), FOCUS_AFTER_MS);
  const stopRef = useRef<ViewInstance>(null);
  const stopHeld = useRef(false);
  const reading = useScreenReaderOn();
  const going = talk.pending != null;
  const empty = turns.length === 0 && !going;
  const questions = questionChips(assistant.area, empty);
  const drafting =
    empty && assistant.drafts != null && assistant.questionsOnly == null
      ? assistant.drafts.chips
      : [];

  const opening = useRef(true);
  useEffect(() => {
    if (opening.current) {
      opening.current = false;
      return;
    }
    acted.current = null;
    scroll.current?.scrollToEnd({ animated: true });
  }, [turns.length, talk.pending, notice, written]);

  const halfSheet = assistant.form === 'sheet' && assistant.drafts?.composing === true;
  const onLine = () => {
    const content = scroll.current?.getInnerViewRef();
    const line = acted.current?.line.current;
    if (content == null || line == null || inSight.current === 0) return;
    const settleAt = (end: number) =>
      scroll.current?.scrollTo({
        y: Math.max(0, end + tokens.spaceLg - inSight.current),
        animated: true,
      });
    line.measureLayout(content, (_x, y, _width, height) => {
      const under = acted.current?.foot.current;
      if (under == null) {
        settleAt(y + height);
        return;
      }
      under.measureLayout(content, (_ux, underY, _underWidth, underHeight) => {
        const end = underY + underHeight;
        settleAt(end - y + tokens.spaceLg <= inSight.current ? end : y + height);
      });
    });
  };
  const settle: SettleOn | null =
    assistant.form === 'sheet'
      ? (line, foot) => {
          acted.current = { line, foot };
          onLine();
        }
      : null;

  const { toCard, atCard } = assistant.seats;
  useEffect(() => {
    if (!toCard) return undefined;
    const later = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: false }),
      FOCUS_AFTER_MS,
    );
    atCard();

    return () => clearTimeout(later);
  }, [toCard, atCard]);

  const stop = () => {
    stopHeld.current = false;
    talk.stop();
    toInput();
  };

  // Read while Stop is still there: once the turn ends it has gone.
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

  useEffect(() => {
    if (schedule == null) return undefined;
    schedule.run.inputRef(input.current);

    return () => schedule.run.inputRef(null);
  }, [schedule]);

  const restart = () => {
    talk.restart();
    setTimeout(() => moveScreenReaderFocus(input.current), FOCUS_AFTER_MS);
  };

  const head = (
    <View style={styles.head}>
      {grabber}
      <View style={styles.headRow}>
        <View style={styles.mark}>
          <Glyph name="sparkle" size={20} ink={tokens.colorAccentText} weight={2} />
        </View>
        <View style={styles.titles}>
          <Text
            ref={title}
            size={18}
            weight="bold"
            accessibilityRole="header"
            style={[styles.title, styles.ink]}
          >
            {t('assistant.title')}
          </Text>
          <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
            {t('assistant.knows', {
              event: assistant.eventName,
              area: t(`eventNav.${assistant.area}`),
            })}
          </Text>
        </View>
        {showsStartAgain(turns, talk.pending) && (
          <TextAction
            label={t('assistant.startAgain')}
            onPress={restart}
            testID="assistant.startAgain"
          />
        )}
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('assistant.close')}
          testID="assistant.close"
        >
          <Glyph name="x" size={20} ink={tokens.colorInk} weight={2.2} />
        </Pressable>
      </View>
    </View>
  );
  const headScrolls = fontScale >= HEAD_SCROLLS_FROM;

  return (
    <View style={styles.body}>
      {!headScrolls && head}
      <ScrollView
        ref={scroll}
        style={styles.grow}
        onLayout={(event) => {
          inSight.current = event.nativeEvent.layout.height;
          if (halfSheet) onLine();
        }}
        contentContainerStyle={styles.talk}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {headScrolls && head}
        <View style={styles.ai} testID="assistant.aiLine">
          <Glyph name="info" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
          <Text size={14.5} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
            {t('assistant.aiLine')}
          </Text>
        </View>
        {assistant.questionsOnly == null ? (
          <>
            {explains && assistant.drafts == null && (
              <Text size={14.5} weight="medium" style={[styles.small, styles.secondary]}>
                {t('assistant.explainsOnly')}
              </Text>
            )}
            {seating != null && <SeatInstead seating={seating} />}
          </>
        ) : (
          <QuestionsOnly
            only={assistant.questionsOnly}
            event={{ id: assistant.eventId, organisationId: assistant.organisationId }}
          />
        )}
        {turns.map((turn, at) => (
          <TurnView
            key={at}
            turn={turn}
            assistant={assistant}
            settle={settle}
            again={
              againAt(turns, at, talk.pending, talk.full)
                ? {
                    onPress: () => {
                      talk.askAgain(turn.question);
                      toInput();
                    },
                    held: !talk.online || talk.held,
                    offline: !talk.online,
                  }
                : null
            }
          />
        ))}
        {talk.pending != null && (
          <View style={styles.turn}>
            <Question text={talk.pending} />
            {written === '' && showsWorking(talk.elapsed) && (
              <Text
                size={14.5}
                weight="semibold"
                style={[styles.small, styles.secondary]}
                testID="assistant.working"
              >
                {t('assistant.working', { duration: workingWords(talk.elapsed, dateLocale()) })}
              </Text>
            )}
            {written !== '' && (
              <View
                style={styles.answer}
                accessibilityState={{ busy: true }}
                testID="assistant.writing"
              >
                {answerBlocks(written, assistant.scope).map((block, at) => (
                  <BlockView
                    key={at}
                    block={block}
                    names={talk.asking?.names ?? {}}
                    assistant={assistant}
                  />
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>
      {schedule != null && (
        <RunUndoToast schedule={schedule} bottom={footHeight + tokens.spaceMd} />
      )}
      <View
        style={styles.foot}
        onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}
      >
        {talk.full ? (
          <View style={styles.notice} testID="assistant.full">
            <Text size={14.5} weight="semibold" style={[styles.small, styles.ink]}>
              {t('assistant.full')}
            </Text>
            <Pill
              label={t('assistant.startAgain')}
              kind="secondary"
              full={false}
              height={tokens.sizeHit}
              onPress={restart}
              testID="assistant.full.startAgain"
            />
          </View>
        ) : (
          <>
            {(questions.length > 0 || drafting.length > 0) && (
              <OpeningChips
                questions={questions}
                onQuestion={talk.ask}
                chips={drafting}
                cost={assistant.drafts?.cost ?? null}
                onAsk={(chip) => assistant.drafts?.ask(chip)}
                offline={!talk.online}
              />
            )}
            {notice != null && <Notice assistant={assistant} words={t(notice)} />}
            {schedule != null && <RunChips schedule={schedule} onAsk={talk.ask} />}
            {seating != null && (
              <SeatOffer
                seating={seating}
                onAsk={talk.ask}
                askable={talk.online && talk.pending == null && !talk.full}
              />
            )}
            {assistant.costChips && (
              <CostChips
                askable={talk.online && talk.pending == null && !talk.full}
                onAsk={talk.ask}
              />
            )}
            <View style={styles.form}>
              <TextField
                ref={input}
                value={talk.typed}
                onChangeText={talk.type}
                placeholder={t('assistant.input')}
                accessibilityLabel={t('assistant.input')}
                grows={4}
                style={styles.input}
                testID="assistant.input"
              />
              {talk.pending == null ? (
                <Pill
                  label={t('assistant.ask')}
                  kind={talk.canSend ? 'primary' : 'off'}
                  full={false}
                  height={tokens.sizeHitPhonePrimary}
                  onPress={talk.send}
                  testID="assistant.ask"
                />
              ) : (
                <StopPill ref={stopRef} onPress={stop} />
              )}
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
  ai: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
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
    height: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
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
  input: { flex: 1, minWidth: 0 },
  paneTop: { gap: tokens.spaceSm },
  paneEnd: { flexDirection: 'row', justifyContent: 'flex-end' },
  unavailable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
  },
});
