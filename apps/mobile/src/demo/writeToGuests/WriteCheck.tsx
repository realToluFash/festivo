import { type Ref, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShell } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK, Notice } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  Hairline,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { useArrival } from '../layerHooks.ts';
import { useHeldHeading } from './useHeldHeading.ts';
import { EventLine } from './WriteEvent.tsx';
import { type BodyHandle, LayerBody, Over } from './WriteLayer.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { Card, HelpLine, LinkButton, MessageMark, WideButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { type Act, type Flow, checkFor, nameAlone, writtenTo } from './writeFlow.ts';
import {
  type CheckRow,
  checkRows,
  contextLine,
  creditWords,
  explanation,
  laterDate,
  laterTime,
  reasonLine,
} from './writeLines.ts';
import { type PageOnly, excludedFrom, namesShown } from './writeRules.ts';
import { NAMED_FIRST } from './writeSample.ts';
import { MessageWords } from './WriteWords.tsx';
import { WAITS } from './WriteWhen.tsx';
import { type Attempt, attemptLine, chosenLine, missedLine } from './scheduleAttempt.ts';
import { moveFocus } from './moveFocus.ts';
import { isSendOwed } from './sendAttempt.ts';
import { useAttemptSaid } from './useAttemptSaid.ts';
import { story } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;
const WORDS_AT = 48;
/** The check may reach a little higher than the box under it, as its boards do, where that leaves the clock clear. */
const HIGHER = -21;
const CLOCK = 40;
const FOOT = 17;
const HELD_FOOT = 10;
const FADE = 22;
const SHADE = 16;

/** What sending does, before it is done: who gets what, what it uses, and what will wait. Its heading stays where the rest scrolls, as long as that leaves room to read the rest. */
export function CheckSheet({
  flow,
  act,
  billing,
  covered,
  startsAtEnd = false,
  sentAt,
}: {
  flow: Flow;
  act: (one: Act) => void;
  billing: boolean;
  covered: boolean;
  startsAtEnd?: boolean;
  sentAt: string;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const { layout, tell } = useShell();
  const { top, bottom } = useSafeAreaInsets();
  const { attempt } = flow;
  const missed = flow.missed?.passed ? null : flow.missed;
  const waits = attempt?.state === 'waiting';
  const sending = waits && attempt?.goesAt == null;
  const costs = attempt == null || sending;
  const [ledElsewhere] = useState((attempt != null && !isSendOwed(attempt)) || missed != null);
  const arrival = useArrival(covered || ledElsewhere);
  const time = useRef<TextHandle>(null);
  const status = useRef<ViewInstance>(null);
  const body = useRef<BodyHandle>(null);
  const send = useRef<ViewInstance>(null);
  const later = useRef<ViewInstance>(null);
  const changes = useRef<ViewInstance>(null);
  const [more, setMore] = useState(false);
  const [scrolls, setScrolls] = useState(false);
  const phone = layout === 'phone';
  const upright = layout === 'portrait';
  const stacked = useStacked();
  const least = Math.max(bottom, FOOT);
  const edge = phone ? 10.5 : upright ? 19.5 : 24;
  const over = attempt == null ? edge : 0;
  const fit = useHeldHeading(!stacked, {
    under: over + HELD_FOOT + 1,
    clear: upright ? 0 : bottom,
  });
  const foot = !phone ? (upright ? 28 : 24) : scrolls ? least : bottom + FOOT;
  const { written, scheduled } = flow;
  const { channels } = written;
  const check = checkFor(flow);
  const credits = creditWords(speech, check, channels);
  const paid = channels.some((channel) => channel !== 'email');
  const one = nameAlone(flow);
  const excluded = excludedFrom(writtenTo(flow), channels);
  const rows = checkRows(speech, check, channels, excluded, one != null);
  const context = contextLine(t, written, flow.saved, one);
  const at = scheduled?.goesAt ?? null;
  const close = () => act({ do: 'edit' });
  const change = t(at == null ? 'eventMessages.changeIt' : 'eventMessages.keepScheduled');

  const heading = (
    <View onLayout={fit.onWords}>
      <EventLine style={styles.event} />
      <Words
        size={13}
        line={1.35}
        weight="semibold"
        ink={INK2}
        accessible
        accessibilityLabel={context.said}
      >
        {context.shown}
      </Words>
      <Words
        ref={arrival}
        size={20}
        line={1.25}
        weight="bold"
        tracking={-0.02}
        accessible
        accessibilityRole="header"
        style={styles.heading}
      >
        {attempt == null
          ? story(t, 'cannotUndo', { count: check.people })
          : t('briefing.checkTitle')}
      </Words>
    </View>
  );

  const led = useRef(false);
  const showFocused = (view: ViewInstance | null) => {
    if (!led.current) body.current?.show(view);
  };
  useAttemptSaid({ attempt, missed }, { time, status, later }, (view) => {
    led.current = true;
    moveFocus(view);
    led.current = false;
    body.current?.toEnd();
  });

  const ends = flow.refused || missed != null || attempt != null;
  useEffect(() => {
    if (!ends) return undefined;
    const wait = setTimeout(() => body.current?.toEnd(), 80);

    return () => clearTimeout(wait);
  }, [ends, attempt?.state, attempt?.tries, missed]);

  return (
    <Over
      form="panel"
      drop={top > CLOCK ? HIGHER : 0}
      covered={covered}
      onClose={close}
      head={
        <>
          {attempt != null && (
            <LinkButton
              label={t('outsideEvent.backTo', { name: t('eventNav.messages') })}
              size={17}
              weight="regular"
              onPress={close}
              style={[styles.back, !phone && styles.backBeside]}
              testID="demo.write.check.back"
            />
          )}
          {fit.held && (
            <>
              <View style={[styles.side, { paddingTop: over }, scrolls && styles.held]}>
                {heading}
              </View>
              {scrolls && <Hairline />}
            </>
          )}
        </>
      }
      testID="demo.write.check"
    >
      <LayerBody
        handle={body}
        hugs
        foot={foot}
        shows
        startsAtEnd={startsAtEnd || attempt != null || missed != null}
        onMore={setMore}
        onSized={(room, content) => {
          const now = content - foot + least > room;
          setScrolls(now);
          fit.onScrolls(room, now);
        }}
        testID="demo.write.check.body"
      >
        <View style={[styles.side, !fit.held && { paddingTop: over }]}>
          {!fit.held && heading}
          {attempt != null && !sending ? (
            <View style={styles.bubble}>
              <MessageWords wire={written.wire} />
            </View>
          ) : (
            <Words
              size={15}
              line={1.45}
              ink={INK2}
              accessible
              style={[
                styles.explains,
                paid && styles.explainsPaid,
                scrolls && fit.held && styles.explainsUnder,
              ]}
            >
              {at == null
                ? explanation(speech, channels, check, one != null)
                : t('eventMessages.goesNowInstead', {
                    date: laterDate(speech, at),
                    time: laterTime(speech, at),
                  })}
            </Words>
          )}
          {rows.length > 0 && (
            <Card style={[styles.card, paid && styles.cardPaid]}>
              {rows.map((row) => (
                <Row
                  key={row.mark}
                  row={row}
                  names={row.mark === 'page' ? check.plan.pageOnly : []}
                />
              ))}
              <Words
                size={17}
                line={1.3}
                weight="bold"
                tracking={-0.01}
                figures
                accessible
                style={styles.total}
              >
                {story(t, 'total', { count: check.people })}
              </Words>
            </Card>
          )}
          {costs && (credits.credits != null || credits.email != null) && (
            <View style={[styles.helps, paid && styles.helpsPaid]}>
              {credits.credits != null && <HelpLine glyph="coin" words={credits.credits} />}
              {credits.email != null && <HelpLine glyph="email" words={credits.email} />}
            </View>
          )}
          {costs && credits.waits != null && (
            <>
              <View style={styles.waits}>
                <Notice kind="heed" words={credits.waits} testID="demo.write.check.waits" />
              </View>
              {(check.without != null || !billing) && (
                <View style={styles.instead}>
                  {check.without != null && (
                    <WideButton
                      label={t(`eventMessages.${check.without.key}`)}
                      kind="tint"
                      hugs
                      dim={waits ? WAITS : undefined}
                      onPress={() =>
                        act({ do: 'confirm', at: sentAt, without: check.without?.without ?? null })
                      }
                      testID="demo.write.check.without"
                    />
                  )}
                  {!billing && (
                    <WideButton
                      label={t('eventMessages.askOwner')}
                      kind="tint"
                      hugs
                      dim={waits ? WAITS : undefined}
                      onPress={() => tell(t('eventMessages.ownersSent', { count: 1 }))}
                      testID="demo.write.check.ask"
                    />
                  )}
                </View>
              )}
              {billing && (
                <View style={styles.billing}>
                  <HelpLine glyph="info" words={t('eventMessages.creditsNotInApp')} />
                </View>
              )}
            </>
          )}
          {attempt != null && <Known ref={time} attempt={attempt} />}
          {attempt != null && !waits ? (
            <View style={styles.actions}>
              <WideButton
                ref={status}
                onFocus={() => showFocused(status.current)}
                label={t('eventMessages.checkStatus')}
                kind="main"
                tall
                dim={attempt.state === 'looking' ? WAITS : undefined}
                busy={attempt.state === 'looking'}
                onPress={() => act({ do: 'checkStatus' })}
                testID="demo.write.check.status"
              />
            </View>
          ) : (
            <View style={[styles.actions, paid && styles.actionsPaid]}>
              <WideButton
                ref={send}
                onFocus={() => body.current?.show(send.current)}
                label={story(t, 'sendTo', { count: check.people })}
                kind="main"
                tall
                dim={waits ? WAITS : undefined}
                onPress={() => act({ do: 'confirm', at: sentAt, without: null })}
                testID="demo.write.check.send"
              />
              <View style={[styles.pair, stacked && styles.pairStacked]}>
                {at == null && flow.under == null && (
                  <WideButton
                    ref={later}
                    onFocus={() => showFocused(later.current)}
                    label={t('eventMessages.later')}
                    kind="tint"
                    shares={!stacked}
                    dim={waits ? WAITS : undefined}
                    onPress={() => act({ do: 'sheet', sheet: 'when' })}
                    testID="demo.write.check.later"
                  />
                )}
                <WideButton
                  ref={changes}
                  onFocus={() => body.current?.show(changes.current)}
                  label={change}
                  kind="tint"
                  shares={!stacked}
                  dim={waits ? WAITS : undefined}
                  onPress={close}
                  testID="demo.write.check.change"
                />
              </View>
            </View>
          )}
          {flow.refused && (
            <View style={styles.refused}>
              <Notice
                kind="fail"
                words={t('eventMessages.sendOffline')}
                testID="demo.write.check.refused"
              />
            </View>
          )}
          {missed != null && (
            <View style={styles.refused}>
              <Notice
                kind="fail"
                words={missedLine(speech, missed)}
                quiet
                testID="demo.write.check.missed"
              />
            </View>
          )}
        </View>
      </LayerBody>
      {more && (
        <View style={styles.more} pointerEvents="none" testID="demo.write.check.more">
          <View style={styles.fade} />
          <View style={styles.shade} />
        </View>
      )}
    </Over>
  );
}

/** The time asked for, where there is one, and under it what is known of the message. */
function Known({ ref, attempt }: { ref: Ref<TextHandle>; attempt: Attempt }) {
  const speech = useSpeech();
  const mark = useMarkSize(17);
  const line = attemptLine(speech.t, attempt);
  const at = attempt.goesAt == null ? null : chosenLine(speech, attempt.goesAt);

  return (
    <View style={styles.chosen}>
      {at != null && (
        <View style={styles.chosenLine}>
          <AtFirstLine on words={15} line={1.4} mark={mark}>
            <KitMark name="calendar" size={mark} ink={INK2} weight={2} />
          </AtFirstLine>
          <Words
            ref={ref}
            size={15}
            line={1.4}
            weight="bold"
            figures
            accessible
            accessibilityLabel={at.said}
            style={styles.grow}
            testID="demo.write.check.chosen"
          >
            {at.shown}
          </Words>
        </View>
      )}
      {line != null && (
        <View style={styles.chosenLine}>
          <AtFirstLine on words={15} line={1.4} mark={mark}>
            <KitMark name="clock" size={mark} ink={INK2} weight={2} />
          </AtFirstLine>
          <Words
            size={15}
            line={1.4}
            weight="semibold"
            accessible
            style={styles.grow}
            testID="demo.write.check.unsure"
          >
            {line}
          </Words>
        </View>
      )}
    </View>
  );
}

function Row({ row, names }: { row: CheckRow; names: readonly PageOnly[] }) {
  const { t } = useSpeech();
  const mark = useMarkSize(19);
  const [all, setAll] = useState(false);
  const shown = namesShown(names, all, NAMED_FIRST);

  return (
    <>
      <View style={styles.row}>
        <AtFirstLine on words={17} line={1.3} mark={mark}>
          <MessageMark name={row.mark} size={mark} />
        </AtFirstLine>
        <View style={styles.grow}>
          <Words size={17} line={1.3} figures accessible accessibilityLabel={row.said}>
            {`${row.words} · `}
            <Words size={17} line={1.3} weight="bold" figures>
              {row.count}
            </Words>
          </Words>
          {row.under != null && (
            <Words size={13} line={1.4} ink={INK2} figures accessible>
              {row.under}
            </Words>
          )}
          {shown.map((one) => {
            const line = reasonLine(t, one);

            return (
              <Words
                key={one.person.id}
                size={13}
                line={1.45}
                ink={INK2}
                accessible
                accessibilityLabel={line.said}
              >
                {line.shown}
              </Words>
            );
          })}
          {shown.length < names.length && (
            <LinkButton
              label={t('eventMessages.seeAll', { count: names.length })}
              onPress={() => setAll(true)}
              style={styles.seeAll}
              testID="demo.write.check.seeAll"
            />
          )}
        </View>
      </View>
      <Hairline inset={WORDS_AT} />
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  side: { paddingHorizontal: 20 },
  back: { marginHorizontal: 20 },
  backBeside: { marginTop: 8 },
  event: { marginBottom: 3 },
  heading: { marginTop: 3 },
  held: { paddingBottom: HELD_FOOT },
  explains: { marginTop: 11.5 },
  explainsPaid: { marginTop: 8 },
  explainsUnder: { marginTop: 12 },
  card: { marginTop: 12, paddingRight: 16 },
  cardPaid: { marginTop: 8 },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 11,
    paddingLeft: 16,
  },
  seeAll: { minHeight: 44, marginTop: 2 },
  total: { paddingVertical: 14, paddingLeft: WORDS_AT },
  helps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 18,
    rowGap: 2.5,
    marginTop: 11,
  },
  helpsPaid: { marginTop: 7, paddingHorizontal: 4 },
  waits: { marginTop: 8 },
  instead: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  billing: { marginTop: 7, paddingHorizontal: 4 },
  actions: { gap: 10, marginTop: 16 },
  actionsPaid: { marginTop: 7.5 },
  pair: { flexDirection: 'row', gap: 10 },
  pairStacked: { flexDirection: 'column' },
  refused: { marginTop: 12 },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '92%',
    marginTop: 12,
    marginBottom: 4,
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#D0D0DA',
    borderRadius: 18,
    borderBottomRightRadius: 5,
    backgroundColor: tokens.colorCard,
  },
  chosen: { gap: 8, marginTop: 16, paddingHorizontal: 4 },
  chosenLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  more: { position: 'absolute', left: 0, right: 0, bottom: 0, height: FADE },
  fade: { ...StyleSheet.absoluteFill, backgroundImage: LOOK.foot },
  shade: {
    ...StyleSheet.absoluteFill,
    top: FADE - SHADE,
    backgroundImage: 'linear-gradient(180deg, rgba(13,13,18,0) 0%, rgba(13,13,18,0.18) 100%)',
  },
});
