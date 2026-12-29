import {
  type AnswerBlock,
  type AnswerPart,
  againAt,
  answerBlocks,
  noticeOffersTryAgain,
  showsWorking,
  workingWords,
} from '@soirely/domain';
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  type HostInstance,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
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
import { bottomScrollOffset } from '../../layout/scrollOffset.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import {
  moveScreenReaderFocus,
  screenReaderHolds,
  useScreenReaderOn,
} from '../screenReaderFocus.ts';
import {
  AssistantForm,
  AssistantHeader,
  HEAD_SCROLLS_FROM,
  StopPill,
  StopSquare,
} from './AssistantControls.tsx';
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
import { latestSeatCard } from './useSeatProposal.ts';

const BODY = 16;
const LINE = Math.ceil(BODY * 1.45);
/** How often the screen reader's focus is read while Stop shows, so a turn that ends by itself knows whether Stop held it. */
const HOLDS_EVERY_MS = 250;

/** The sparkle with the word Assistant, never the icon alone, before the bell in every area's header; disabled while Unavailable, gone while Off. */
export function AssistantButton({
  fitWidth,
  measure = false,
}: { fitWidth?: number | null; measure?: boolean } = {}) {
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
      ref={measure ? undefined : opener}
      label={label}
      glyph="sparkle"
      kind={assistant.unavailable ? 'off' : 'secondary'}
      full={false}
      height={tokens.sizeHit}
      grows
      fitWidth={measure ? null : fitWidth}
      focusable={!measure}
      {...(measure
        ? {}
        : { onPress: () => assistant.setOpen(!assistant.open), testID: 'assistant.button' })}
      accessibilityLabel={assistant.unavailable ? `${label}. ${t('assistant.unavailable')}` : label}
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

/** Plain text (OWASP LLM05) in one Text; a link follows its paragraph as its own 44 pt action, labelled as the navigation names the area, or All dates. */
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

function TurnView({
  turn,
  assistant,
  again,
  settle,
  proposalRef,
}: {
  turn: AssistantTurn;
  assistant: EventAssistantShared;
  again: null | { onPress: () => void; held: boolean; offline: boolean };
  settle: SettleOn | null;
  proposalRef: Ref<ViewInstance> | undefined;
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
            ref={proposalRef}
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
                grows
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

function Notice({
  assistant,
  words,
  ref,
}: {
  assistant: EventAssistantShared;
  words: string;
  ref: Ref<ViewInstance> | undefined;
}) {
  const { t } = useTranslation();
  const { talk } = assistant;
  const again = talk.online && noticeOffersTryAgain(talk.notice, talk.again);

  return (
    <View ref={ref} style={styles.notice} testID="assistant.notice">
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
          grows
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
  keysUp,
  grabber = null,
}: {
  assistant: EventAssistantShared;
  onClose: () => void;
  title: Ref<TextHandle>;
  keysUp: boolean;
  grabber?: ReactNode;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const proposal = useRef<ViewInstance>(null);
  const acted = useRef<{
    line: RefObject<HostInstance | null>;
    foot: RefObject<HostInstance | null>;
  } | null>(null);
  const inSight = useRef(0);
  const input = useRef<TextInputInstance>(null);
  const talkEnd = useRef<ViewInstance>(null);
  const composerAt = useRef<ViewInstance>(null);
  const [footHeight, setFootHeight] = useState(0);
  const { talk, schedule, seating } = assistant;
  const explains =
    (schedule == null || schedule.offer === 'explainsOnly') &&
    (seating == null || seating.offer === 'explainsOnly');
  const { turns } = talk.conversation;
  const notice = noticeKey(talk.notice, talk.online);
  const large = fontScale >= HEAD_SCROLLS_FROM;
  const noticeWins = large && notice != null && !talk.full;
  const noticeRef = useRef<ViewInstance>(null);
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

  const halfSheet = assistant.form === 'sheet' && assistant.drafts?.composing === true;
  const onLine = () => {
    const content = scroll.current?.getInnerViewRef();
    const line = acted.current?.line.current;
    if (content == null || line == null || inSight.current === 0) return;
    const settleAt = (end: number) =>
      scroll.current?.scrollTo({
        y: bottomScrollOffset(end, inSight.current),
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
  const bringUp = (at: HostInstance | null) => {
    const content = scroll.current?.getInnerViewRef();
    if (content == null || at == null || inSight.current === 0) return false;
    at.measureLayout(content, (_x, y, _width, height) =>
      scroll.current?.scrollTo({
        y: bottomScrollOffset(y + height, inSight.current),
        animated: true,
      }),
    );
    return true;
  };
  const onNotice = () => bringUp(noticeRef.current);
  const toComposer = () => {
    if (large && keysUp && input.current?.isFocused()) bringUp(composerAt.current);
  };
  const bringLatestIntoView = useEffectEvent(() => {
    if (noticeWins && onNotice()) return;
    if (large && bringUp(talkEnd.current)) return;
    scroll.current?.scrollToEnd({ animated: true });
  });

  const opening = useRef(true);
  useEffect(() => {
    if (opening.current) {
      opening.current = false;
      return;
    }
    acted.current = null;
    bringLatestIntoView();
  }, [turns.length, talk.pending, notice, written]);

  const settle: SettleOn | null =
    assistant.form === 'sheet'
      ? (line, foot) => {
          acted.current = { line, foot };
          onLine();
        }
      : null;

  const { toCard, atCard } = assistant.seats;
  const reviewedCard = toCard ? latestSeatCard(turns) : null;
  const scrollToProposal = useEffectEvent(() => {
    const scroller = scroll.current;
    const content = scroller?.getInnerViewRef();
    const card = proposal.current;
    if (scroller == null || content == null || card == null || inSight.current === 0) {
      atCard();
      return;
    }
    card.measureLayout(
      content,
      (_x, y, _width, height) => {
        if (scroll.current === scroller && proposal.current === card) {
          scroller.scrollTo({
            y: bottomScrollOffset(y + height, inSight.current),
            animated: false,
          });
        }
        atCard();
      },
      atCard,
    );
  });

  useEffect(() => {
    if (!toCard) return undefined;
    const later = setTimeout(() => scrollToProposal(), FOCUS_AFTER_MS);

    return () => clearTimeout(later);
  }, [toCard]);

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

  const offering =
    !talk.full &&
    (questions.length > 0 ||
      drafting.length > 0 ||
      notice != null ||
      schedule != null ||
      seating != null ||
      assistant.costChips);
  const offers = (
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
      {notice != null && (
        <Notice ref={large ? noticeRef : undefined} assistant={assistant} words={t(notice)} />
      )}
      {schedule != null && <RunChips schedule={schedule} onAsk={talk.ask} />}
      {seating != null && (
        <SeatOffer
          seating={seating}
          onAsk={talk.ask}
          askable={talk.online && talk.pending == null && !talk.full}
        />
      )}
      {assistant.costChips && (
        <CostChips askable={talk.online && talk.pending == null && !talk.full} onAsk={talk.ask} />
      )}
    </>
  );

  const composer = talk.full ? (
    <View style={styles.notice} testID="assistant.full">
      <Text size={14.5} weight="semibold" style={[styles.small, styles.ink]}>
        {t('assistant.full')}
      </Text>
      <Pill
        label={t('assistant.startAgain')}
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
      <AssistantForm
        large={large}
        input={input}
        value={talk.typed}
        onChangeText={talk.type}
        label={t('assistant.input')}
        action={
          talk.pending == null ? (
            <Pill
              label={t('assistant.ask')}
              kind={talk.canSend ? 'primary' : 'off'}
              full={false}
              grows
              height={tokens.sizeHitPhonePrimary}
              onPress={talk.send}
              testID="assistant.ask"
            />
          ) : (
            <StopPill label={t('assistant.stop')} ref={stopRef} onPress={stop} />
          )
        }
      />
    </>
  );

  const head = (
    <AssistantHeader
      fontScale={fontScale}
      grabber={grabber}
      title={title}
      titleLabel={t('assistant.title')}
      knows={t('assistant.knows', {
        event: assistant.eventName,
        area: t(`eventNav.${assistant.area}`),
      })}
      closeLabel={t('assistant.close')}
      restartLabel={t('assistant.startAgain')}
      restartable={showsStartAgain(turns, talk.pending)}
      onClose={onClose}
      restart={restart}
    />
  );

  return (
    <View style={styles.body}>
      {!large && head}
      <ScrollView
        ref={scroll}
        style={styles.grow}
        onLayout={(event) => {
          inSight.current = event.nativeEvent.layout.height;
          if (halfSheet) (noticeWins ? onNotice : onLine)();
          toComposer();
        }}
        onContentSizeChange={() => {
          if (!noticeWins && !going && talk.typed !== '') toComposer();
        }}
        contentContainerStyle={styles.talk}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {large && head}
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
            proposalRef={turn.seats === reviewedCard ? proposal : undefined}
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
        {large && <View ref={talkEnd} collapsable={false} />}
        {large && offering && <View style={styles.offers}>{offers}</View>}
        {large && (
          <View ref={composerAt} style={styles.composerInTalk}>
            {composer}
          </View>
        )}
      </ScrollView>
      {schedule != null && (
        <RunUndoToast schedule={schedule} bottom={(large ? 0 : footHeight) + tokens.spaceMd} />
      )}
      {!large && (
        <View
          style={styles.foot}
          onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}
        >
          {composer}
        </View>
      )}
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
  talk: {
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
    gap: tokens.spaceXl,
  },
  offers: { gap: tokens.spaceXl },
  composerInTalk: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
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
  paneTop: { gap: tokens.spaceSm },
  paneEnd: { flexDirection: 'row', justifyContent: 'flex-end' },
  unavailable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
  },
});
