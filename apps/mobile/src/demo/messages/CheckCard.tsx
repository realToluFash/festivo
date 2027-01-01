import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { ReadOutAlertLine } from '../../components/AlertLine.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { OWNER, type Waits, toldLineOf, waitsCheckOf } from './CheckWaits.ts';
import { BigButton } from '../../components/messages/BigButton.tsx';
import { ChannelTick } from './Composers.tsx';
import { UnconfirmedSend } from '../../components/messages/UnconfirmedSend.tsx';
import { REFUSED_WORDS, UNSURE_SEND_WORDS, unsureLine } from './UnsureSend.ts';
import { MessageGlyph } from './MessageMarks.tsx';
import { UNSURE_SCHEDULE_WORDS, chosenShown } from './UnsureSchedule.ts';
import type { Language } from './Unconfirmed.ts';
import {
  type Draft,
  type Moment,
  dayWords,
  quietOf,
  sendWaits,
  shownCheckOf,
} from './MessagesModel.ts';
import { BALANCE } from './MessagesSample.ts';
import { type ResendTicks, type ResendView, resendSaysOf } from './Reach.ts';
import { QuietLine } from '../../components/messages/QuietLine.tsx';
import { ChannelReach, InsteadLine, SmsNames } from './WhatsAppParts.tsx';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';
import { WaitBlock, WaysPastFor } from './WaitBlock.tsx';

export function ChannelPill({ channel, count }: { channel: ChannelKey; count: number }) {
  return (
    <View style={styles.pill} accessible accessibilityLabel={`${CHANNEL_WORD[channel]} · ${count}`}>
      {channel === 'email' ? (
        <Glyph name="mail" size={15} ink={tokens.colorInk} weight={2.2} />
      ) : (
        <MessageGlyph name={channel} size={15} ink={tokens.colorInk} weight={2.2} />
      )}
      <Text size={13.5} weight="semibold" accessible={false} style={styles.figures}>
        {`${CHANNEL_WORD[channel]} · ${count}`}
      </Text>
    </View>
  );
}

/** The card rises 12 and fades in over 240 ms; with Reduce Motion it is simply there. */
function Rising({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useEffect(() => {
    if (reduced) return;
    Animated.timing(shown, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reduced, shown]);

  return (
    <Animated.View
      style={[
        styles.card,
        {
          opacity: shown,
          transform: [
            { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function notScheduled(why: 'offline' | 'refused', at: Moment, locale: string): string {
  const day = dayWords(at.date, locale);

  return why === 'offline'
    ? say.notScheduledOffline(day, at.time)
    : say.notScheduledRefused(day, at.time);
}

/** sc-219202: the chosen time over an unanswered or unconfirmed Schedule, in the event's time zone. */
function ChosenTime({ at, language, locale }: { at: Moment; language: Language; locale: string }) {
  const words = UNSURE_SCHEDULE_WORDS[language];
  const day = dayWords(at.date, language === 'en' ? locale : language);
  const line = say.inZone(day, at.time, words.zone);

  return (
    <View
      style={styles.chosen}
      accessible
      accessibilityLabel={`${words.dateAndTime}, ${line}`}
      testID="messages.check.chosen"
    >
      <View style={styles.chosenMark}>
        <Glyph name="calendar" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <Text
        size={14}
        weight="semibold"
        accessible={false}
        style={[styles.line, styles.figures, styles.chosenLine]}
      >
        {line}
      </Text>
    </View>
  );
}

/** sc-224837: why the check is greyed, from the press until Soirely answers. */
function SendWaiting() {
  return (
    <View style={styles.chosen} testID="messages.check.waiting">
      <View style={styles.chosenMark}>
        <Glyph name="clock" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <Text size={14} weight="semibold" style={[styles.line, styles.chosenLine]}>
        {W.sendWaiting}
      </Text>
    </View>
  );
}

/** Check it before it goes: a card in the conversation, never a dialog over it. */
export function CheckCard({
  draft,
  locale,
  headRef,
  goRef,
  laterRef,
  onGo,
  onLater,
  onChange,
  onKeep,
  onChannel,
  onSeeAll,
  balance = BALANCE,
  waits,
  clock,
  onWithout,
  statusRef,
  onCheckStatus,
}: {
  draft: Draft;
  locale: string;
  balance?: number;
  clock?: string | undefined;
  waits?: Waits | undefined;
  onWithout?: (drops: readonly ChannelKey[]) => void;
  headRef?: Ref<TextHandle>;
  goRef?: Ref<ViewInstance> | undefined;
  laterRef?: Ref<ViewInstance> | undefined;
  statusRef?: Ref<ViewInstance> | undefined;
  onCheckStatus?: () => void;
  onGo: () => void;
  onLater: () => void;
  onChange: () => void;
  onKeep: () => void;
  onChannel: (key: ChannelKey) => void;
  onSeeAll: (count: number) => void;
}) {
  const waiting = draft.at == null ? waitsCheckOf(draft, balance, locale) : null;
  const check = shownCheckOf(draft, waiting);
  const at = draft.at;
  const quiet = quietOf(draft, clock);
  const answering = draft.going === 'waiting';
  const unsure = draft.unsure;
  // An unconfirmed send may already have spent, so the check stops saying what one will cost.
  const costs = unsure == null && check.told.length > 0 && check.nobody !== true;
  const chosen = chosenShown(draft);
  const notSent =
    draft.chosen != null && (draft.going === 'offline' || draft.going === 'refused')
      ? notScheduled(draft.going, draft.chosen, locale)
      : draft.going === 'offline'
        ? W.sendOffline
        : draft.going === 'refused'
          ? REFUSED_WORDS[draft.refusedIn ?? 'en']
          : null;

  return (
    <Rising>
      <Text
        ref={headRef}
        size={18}
        weight="bold"
        accessibilityRole="header"
        style={styles.sentence}
      >
        {say.cannotUndo(check.count)}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
        {at == null
          ? (waiting?.told ??
            (check.nobody === true ? W.nobodyTold : toldLineOf(draft.channels, locale)))
          : say.instead(dayWords(at.date, locale), at.time)}
      </Text>
      {at == null && (
        <View style={styles.pills}>
          {(['email', 'sms', 'wa'] as const).map((key) => (
            <ChannelTick
              key={key}
              channel={key}
              on={draft.channels[key]}
              onPress={() => onChannel(key)}
              off={answering || unsure != null}
              testID={`messages.check.${key}`}
            />
          ))}
        </View>
      )}
      {check.told.length > 0 && (
        <View style={styles.pills}>
          {check.told.map((told) => (
            <ChannelPill key={told.key} channel={told.key} count={told.count} />
          ))}
        </View>
      )}
      {check.smsReach != null && <ChannelReach channel="sms" line={check.smsReach} />}
      {check.smsNames != null && <SmsNames names={check.smsNames} />}
      {check.reach != null && <ChannelReach channel="wa" line={check.reach} />}
      {check.instead != null && <InsteadLine line={check.instead} />}
      {check.smsOff > 0 && (
        <Text size={14} weight="semibold" style={styles.line}>
          {say.smsOff(check.smsOff)}
        </Text>
      )}
      {check.cantTell > 0 && (
        <View style={styles.cant}>
          <Text size={14} weight="semibold" style={styles.figures}>
            {say.cantTell(check.cantTell)}
          </Text>
          {check.names.map((name) => (
            <Text key={name} size={13.5} weight="medium" style={[styles.secondary, styles.small]}>
              {name}
            </Text>
          ))}
          {check.seeAll && (
            <TextAction
              label={say.seeAll(check.cantTell)}
              onPress={() => onSeeAll(check.cantTell)}
              testID="messages.check.seeAll"
            />
          )}
        </View>
      )}
      {!costs ? null : waiting == null ? (
        <Text size={13.5} weight="medium" style={[styles.small, styles.figures]}>
          {check.credits > 0
            ? say.credits(check.credits, check.after, check.whatsApp)
            : W.emailFree}
        </Text>
      ) : (
        <WaitBlock
          view={waiting}
          waits={waits ?? OWNER}
          onWithout={(drops) => onWithout?.(drops)}
          off={answering}
        />
      )}
      {quiet != null && <QuietLine line={quiet} testID="messages.check.quiet" />}
      {chosen != null && <ChosenTime at={chosen.at} language={chosen.language} locale={locale} />}
      {sendWaits(draft) && <SendWaiting />}
      {unsure != null ? (
        <UnconfirmedSend
          line={unsureLine(unsure)}
          label={UNSURE_SEND_WORDS[unsure.language].check}
          looking={unsure.lookIn != null}
          statusRef={statusRef}
          onCheck={() => onCheckStatus?.()}
        />
      ) : (
        <View style={styles.actions}>
          <BigButton
            ref={goRef}
            label={say.sendTo(check.count)}
            onPress={onGo}
            dim={answering}
            testID="messages.check.go"
          />
          {at == null ? (
            <>
              <TextAction
                ref={laterRef}
                label={W.later}
                onPress={onLater}
                off={answering}
                testID="messages.check.later"
              />
              <TextAction
                label={W.changeIt}
                onPress={onChange}
                off={answering}
                testID="messages.check.change"
              />
            </>
          ) : (
            <TextAction
              label={W.keepScheduled}
              onPress={onKeep}
              off={answering}
              testID="messages.check.keep"
            />
          )}
        </View>
      )}
      {notSent != null && (
        <ReadOutAlertLine key={notSent} text={notSent} testID="messages.check.notSent" />
      )}
    </Rising>
  );
}

/** sc-3963's inline ask under a scheduled message: Keep it first and focused; Escape keeps it. */
export function CancelAsk({
  subject,
  keepRef,
  onKeep,
  onCancel,
}: {
  subject: string;
  keepRef?: Ref<ViewInstance> | undefined;
  onKeep: () => void;
  onCancel: () => void;
}) {
  return (
    <View style={styles.ask} collapsable={false} onAccessibilityEscape={onKeep}>
      <Text
        size={17}
        weight="bold"
        accessibilityRole="header"
        numberOfLines={1}
        style={styles.sentence}
      >
        {say.cancelAsk(subject)}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
        {W.cancelLine}
      </Text>
      <View style={styles.askActions}>
        <TextAction ref={keepRef} label={W.keepIt} onPress={onKeep} testID="messages.ask.keep" />
        <Pill
          label={W.cancelMessage}
          kind="dangerQuiet"
          height={tokens.sizeHit}
          full={false}
          onPress={onCancel}
          testID="messages.ask.cancel"
        />
      </View>
    </View>
  );
}

/** Resend to those not reached: the message is on their page already, so only Soirely's notice goes again. */
export function ResendCheck({
  opensWith,
  checkOf,
  balance = BALANCE,
  waits = OWNER,
  headRef,
  onGo,
  onChange,
  onSeeAll,
  onBack,
}: {
  opensWith: ResendTicks;
  /** Counted again on every tick: who can be told follows the channels ticked. */
  checkOf: (ticks: ResendTicks) => ResendView;
  balance?: number;
  /** Who reads it: short of credits, the app's line with billing.manage, Ask an owner without it; no Send without (pm, 14 Dec). */
  waits?: Waits | undefined;
  headRef?: Ref<TextHandle>;
  onGo: (count: number, ticks: ResendTicks) => void;
  onChange: () => void;
  onSeeAll: (still: number) => void;
  onBack: () => void;
}) {
  const [ticks, setTicks] = useState<ResendTicks>(opensWith);
  const [asked, setAsked] = useState(false);
  const check = checkOf(ticks);
  const says = resendSaysOf(check, ticks, balance);

  return (
    <Rising>
      <Text
        ref={headRef}
        size={18}
        weight="bold"
        accessibilityRole="header"
        style={styles.sentence}
      >
        {says.head}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
        {says.line}
      </Text>
      <View style={styles.pills}>
        {(['email', 'sms', 'wa'] as const).map((key) => (
          <ChannelTick
            key={key}
            channel={key}
            on={says.ticks[key]}
            onPress={() => setTicks((now) => ({ ...now, [key]: !now[key] }))}
            testID={`messages.resend.${key}`}
          />
        ))}
      </View>
      {says.notes.map((note) => (
        <Text key={note} size={14} weight="medium" style={styles.line}>
          {note}
        </Text>
      ))}
      {check.still > 0 && (
        <View style={styles.cant}>
          <Text size={14} weight="semibold" style={styles.figures}>
            {say.stillCantTell(check.still)}
          </Text>
          {check.names.map((name) => (
            <Text key={name} size={13.5} weight="medium" style={[styles.secondary, styles.small]}>
              {name}
            </Text>
          ))}
          {check.still > check.names.length && (
            <TextAction
              label={say.seeAll(check.still)}
              onPress={() => onSeeAll(check.still)}
              testID="messages.resend.seeAll"
            />
          )}
        </View>
      )}
      {says.waits.length > 0 && (
        <View style={styles.waits} testID="messages.resend.waits">
          {says.waits.map((wait) => (
            <Text key={wait} size={14} weight="medium" style={styles.line}>
              {wait}
            </Text>
          ))}
          <WaysPastFor
            waits={asked ? { ...waits, ask: 'sent' } : waits}
            testID="messages.resend"
            onAsked={() => setAsked(true)}
          />
        </View>
      )}
      {says.credits != null && (
        <Text size={13.5} weight="medium" style={[styles.small, styles.figures]}>
          {says.credits}
        </Text>
      )}
      <View style={styles.actions}>
        {says.go != null && (
          <BigButton
            label={says.go}
            onPress={() => onGo(check.count, ticks)}
            testID="messages.resend.go"
          />
        )}
        <TextAction
          label={says.away}
          onPress={says.go == null ? onBack : onChange}
          testID={says.go == null ? 'messages.resend.back' : 'messages.resend.change'}
        />
      </View>
    </Rising>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  card: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'flex-end',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceXl,
    paddingHorizontal: 18,
    borderRadius: tokens.space3xl,
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  sentence: { lineHeight: 18 * 1.3 },
  line: { lineHeight: 14 * 1.45 },
  small: { lineHeight: 13.5 * 1.45 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  pill: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: 9,
    paddingRight: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorInset,
  },
  cant: { gap: 3 },
  waits: { gap: tokens.spaceXs },
  chosen: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  chosenMark: { paddingTop: tokens.spaceHair },
  chosenLine: { flex: 1, minWidth: 0 },
  ask: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'flex-end',
    gap: tokens.spaceSm,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  askActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: 18,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18 },
});
