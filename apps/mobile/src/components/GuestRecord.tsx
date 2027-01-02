import {
  ApiError,
  ApiUnreachableError,
  GUEST_ANSWERS,
  GUEST_REPLY_HOWS,
  type Guest,
  type GuestAnswer,
  type GuestReplyHow,
  type TaggedGuest,
  repliedThemselves,
} from '@soirely/api-client';
import {
  REPLY_KEY,
  companionShown,
  holderStartsComing,
  isHousehold,
  nobodyTicked,
  replyDate,
  startTicks,
} from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { markOf } from '../kit/guestRows.ts';
import { tokens } from '../theme/tokens.ts';
import { AlertLine } from './AlertLine.tsx';
import { Amber, AmberChoices, AmberLine } from './Amber.tsx';
import { Glyph } from './Glyph.tsx';
import { GuestRecordHeading } from './GuestRecordHeading.tsx';
import { RadioMark } from './RadioMark.tsx';
import { ReplyMark } from './ReplyMark.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Quote } from './PasteReply.tsx';
import { readOut } from './ReadOut.tsx';
import { FocusedScreen } from './SummaryOverlays.tsx';
import { Text, type TextHandle } from './Text.tsx';

type Refusal = 'offline' | 'notSaved' | null;

/** Record a reply (sc-3787): nothing chosen when it opens, both answers needed before Save, the guest's own reply replaced only once asked. From a copied message, By message is chosen. */
export function GuestRecord({
  open,
  guest: given,
  message = null,
  eventId,
  timeZone,
  opener,
  onClose,
  onGone,
  onSaved,
}: {
  open: boolean;
  guest: Guest;
  /** sc-54450: the copied message it was opened from, shown above the form, with ‹ Whose reply is this? at the left. */
  message?: { quote: string } | null;
  eventId: string;
  timeZone: string;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onGone: () => void;
  onSaved: (tagged: TaggedGuest) => void;
}) {
  const { t } = useTranslation();
  const [guest, setGuest] = useState<Guest>(given);
  const [answer, setAnswer] = useState<GuestAnswer | null>(null);
  const [how, setHow] = useState<GuestReplyHow | null>(message == null ? null : 'message');
  const [ticked, setTicked] = useState(() => startTicks(given));
  const [holder, setHolder] = useState(() => holderStartsComing(given));
  const [nobody, setNobody] = useState(false);
  const [all, setAll] = useState(false);
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refusal, setRefusal] = useState<Refusal>(null);
  const [sending, setSending] = useState(false);
  const firstAnswer = useRef<ViewInstance>(null);
  const firstHow = useRef<ViewInstance>(null);
  const replace = useRef<TextHandle>(null);
  const names = guest.companions.map((one) => one.fullName);
  const household = isHousehold(guest);
  const noAnswer = tried && answer == null;
  const noHow = tried && how == null;

  const focus = (ref: RefObject<ScreenReaderTarget | null>) =>
    setTimeout(() => moveScreenReaderFocus(ref.current), 300);

  function tickWho() {
    setNobody(true);
    readOut(t('guestList.householdTickWho'), { interrupts: true });
  }

  function refuseOffline() {
    setRefusal('offline');
    readOut(`${t('guestList.offlineRefused')} ${t('guestList.offlineRefusedLine')}`, {
      interrupts: true,
    });
  }

  async function send(chosen: GuestAnswer, told: GuestReplyHow, confirmed: boolean) {
    setRefusal(null);
    setSending(true);
    try {
      onSaved(
        await api.recordGuestReply(eventId, guest.id, {
          answer: chosen,
          how: told,
          companions:
            chosen === 'coming'
              ? guest.companions.map((one) => ({ id: one.id, coming: ticked.has(one.id) }))
              : [],
          ...(household && chosen === 'coming' ? { coming: holder } : {}),
          replace: confirmed,
        }),
      );
    } catch (error) {
      if (error instanceof ApiUnreachableError) refuseOffline();
      else if (error instanceof ApiError && error.status === 404) onGone();
      else if (
        error instanceof ApiError &&
        (error.problem.violations ?? []).some((one) => one.propertyPath === 'companions')
      )
        tickWho();
      else if (error instanceof ApiError && error.is('reply_is_theirs')) {
        try {
          setGuest((await api.guest(eventId, guest.id)).guest);
          setAsking(true);
          focus(replace);
        } catch {
          setRefusal('notSaved');
        }
      } else setRefusal('notSaved');
    } finally {
      setSending(false);
    }
  }

  function save() {
    setTried(true);
    if (answer == null || how == null) {
      focus(answer == null ? firstAnswer : firstHow);
      return;
    }
    if (household && nobodyTicked(answer, ticked.size + (holder ? 1 : 0))) {
      tickWho();
      return;
    }
    if (repliedThemselves(guest)) {
      setAsking(true);
      focus(replace);
      return;
    }
    void send(answer, how, false);
  }

  return (
    <FocusedScreen
      open={open}
      title={t('guestList.recordReply')}
      verb={{
        label: t('guestList.save'),
        on: !asking && !sending,
        onPress: save,
        testID: 'guest.record.save',
      }}
      back={message == null ? undefined : t('guestList.paste.whose')}
      waits={sending}
      onCancel={onClose}
      cancelTestID="guest.record.cancel"
      opener={opener}
      docked
      gap={18}
      testID="guest.record"
    >
      <GuestRecordHeading
        name={guest.fullName}
        holderLabel={guest.companions.length > 0 ? t('guestList.invitationHolder') : undefined}
      />
      {asking && guest.repliedAt != null && (
        <Amber
          ref={replace}
          title={t('guestList.replaceAsk', {
            name: guest.fullName,
            reply: t(REPLY_KEY[guest.reply]),
            date: replyDate(guest.repliedAt, timeZone, dateLocale()),
          })}
          readsTitle={false}
          testID="guest.record.replace"
        >
          <AmberLine text={t('guestList.replaceAskLine')} />
          <AmberChoices
            primary
            first={{
              label: t('guestList.replaceTheirs'),
              busy: sending,
              onPress: () => {
                setAsking(false);
                if (answer != null && how != null) void send(answer, how, true);
              },
              testID: 'guest.record.replaceYes',
            }}
            second={{
              label: t('guestList.keepTheirs'),
              onPress: onClose,
              testID: 'guest.record.keep',
            }}
          />
        </Amber>
      )}
      {refusal === 'offline' && (
        <View style={styles.tight} testID="guest.record.offline">
          <AlertLine text={t('guestList.offlineRefused')} />
          <AmberLine text={t('guestList.offlineRefusedLine')} />
        </View>
      )}
      {refusal === 'notSaved' && <AlertLine text={t('guestList.notSaved')} />}
      {message != null && <Quote text={message.quote} all={all} onShowAll={() => setAll(true)} />}
      <Text size={tokens.typeBodyPhone.size} weight="medium" wholeLines={1.45} muted>
        {t('guestList.recordCounts')}
      </Text>
      <View style={styles.tight} accessibilityRole="radiogroup">
        <Legend text={t('guestList.theirReply')} />
        {GUEST_ANSWERS.map((one, at) => (
          <Pressable
            key={one}
            ref={at === 0 ? firstAnswer : undefined}
            onPress={() => {
              setNobody(false);
              setAnswer(one);
            }}
            style={({ pressed }) => [
              styles.answer,
              answer === one && styles.lit,
              noAnswer && styles.wrong,
              pressed && styles.pressed,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: answer === one }}
            accessibilityLabel={t(REPLY_KEY[one])}
            accessibilityHint={noAnswer && at === 0 ? t('guestList.chooseReply') : undefined}
            aria-invalid={noAnswer}
            testID={`guest.record.${one}`}
          >
            <View style={styles.answerMark}>
              <ReplyMark kind={markOf(one)} side={28} />
            </View>
            <Text
              size={17}
              weight="semibold"
              accessible={false}
              style={[styles.grow, answer === one && styles.accent]}
            >
              {t(REPLY_KEY[one])}
            </Text>
            <RadioMark on={answer === one} />
          </Pressable>
        ))}
        {noAnswer && <AlertLine text={t('guestList.chooseReply')} />}
      </View>
      <View style={styles.tight} accessibilityRole="radiogroup">
        <Legend text={t('guestList.howTold')} />
        <View style={styles.chips}>
          {GUEST_REPLY_HOWS.map((one, at) => (
            <Pressable
              key={one}
              ref={at === 0 ? firstHow : undefined}
              onPress={() => setHow(one)}
              style={({ pressed }) => [
                styles.chip,
                how === one && styles.chipOn,
                noHow && styles.wrong,
                pressed && styles.pressed,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: how === one }}
              accessibilityLabel={t(`guestList.toldHow.${one}`)}
              accessibilityHint={noHow && at === 0 ? t('guestList.chooseHow') : undefined}
              aria-invalid={noHow}
              testID={`guest.record.how.${one}`}
            >
              {how === one && (
                <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
              )}
              <Text
                size={15}
                weight="semibold"
                accessible={false}
                style={how === one ? styles.accent : undefined}
              >
                {t(`guestList.toldHow.${one}`)}
              </Text>
            </Pressable>
          ))}
        </View>
        {noHow && <AlertLine text={t('guestList.chooseHow')} />}
      </View>
      {answer === 'coming' && household && (
        <View style={styles.tight} testID="guest.record.household">
          <Legend text={t('guestList.householdWhoComing')} />
          <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
            {t('guestList.householdRecordPlaces', {
              count: ticked.size + (holder ? 1 : 0),
              people: guest.companions.length + 1,
            })}
          </Text>
          <CheckRow
            label={guest.fullName}
            line={t('guestList.invitationHolderLine', {
              reply: t(REPLY_KEY[holder ? 'coming' : 'notComing']),
            })}
            on={holder}
            onPress={() => {
              setNobody(false);
              setHolder(!holder);
            }}
            testID="guest.record.holder"
          />
          {guest.companions.map((one, at) => {
            const on = ticked.has(one.id);

            return (
              <CheckRow
                key={one.id}
                label={companionShown(t, guest.fullName, names, at)}
                line={t(REPLY_KEY[on ? 'coming' : 'notComing'])}
                on={on}
                onPress={() => {
                  setNobody(false);
                  setTicked((was) => {
                    const next = new Set(was);
                    if (on) next.delete(one.id);
                    else next.add(one.id);
                    return next;
                  });
                }}
                testID={`guest.record.companion.${at}`}
              />
            );
          })}
          {nobody && <AlertLine text={t('guestList.householdTickWho')} />}
        </View>
      )}
      {answer === 'coming' && !household && guest.companions.length > 0 && (
        <View style={styles.tight}>
          <Legend text={t('guestList.whoComing')} />
          <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
            {t('guestList.recordPlaces', {
              count: guest.companions.length,
              coming: ticked.size,
            })}
          </Text>
          {guest.companions.map((one, at) => {
            const on = ticked.has(one.id);

            return (
              <CheckRow
                key={one.id}
                label={companionShown(t, guest.fullName, names, at)}
                on={on}
                onPress={() =>
                  setTicked((was) => {
                    const next = new Set(was);
                    if (on) next.delete(one.id);
                    else next.add(one.id);
                    return next;
                  })
                }
                testID={`guest.record.companion.${at}`}
              />
            );
          })}
        </View>
      )}
      {!asking && (
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.small]}>
          {t('guestList.recordFoot', { name: guest.fullName })}
        </Text>
      )}
    </FocusedScreen>
  );
}

function CheckRow({
  label,
  line,
  on,
  onPress,
  testID,
}: {
  label: string;
  line?: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={line == null ? label : `${label}, ${line}`}
      testID={testID}
    >
      <View style={[styles.box, on && styles.boxOn]}>
        {on && <Glyph name="tick" size={15} ink={tokens.colorInkOnDark} weight={3} />}
      </View>
      <View style={styles.grow}>
        <Text size={16} weight="semibold" accessible={false}>
          {label}
        </Text>
        {line != null && (
          <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
            {line}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function Legend({ text }: { text: string }) {
  return (
    <Text size={15} weight="bold" accessibilityRole="header">
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  lines: { lineHeight: 15 * 1.45 },
  small: { lineHeight: 13.5 * 1.45 },
  tight: { gap: 6 },
  answer: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: -10,
    paddingHorizontal: 10,
    borderRadius: tokens.radiusRow,
  },
  answerMark: { width: 40, alignItems: 'center' },
  lit: { backgroundColor: tokens.colorAccentTint },
  wrong: { borderWidth: 1.5, borderColor: tokens.colorBroken },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
  },
  chipOn: { borderColor: tokens.colorAccentTint, backgroundColor: tokens.colorAccentTint },
  check: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: tokens.colorControlBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
});
