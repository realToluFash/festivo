import {
  GUEST_ANSWERS,
  GUEST_REPLY_HOWS,
  type GuestAnswer,
  type GuestDetails,
  type GuestReplyHow,
  WHATSAPP_CONSENT_HOWS,
  type WhatsAppConsentHow,
  repliedThemselves,
} from '@soirely/api-client';
import {
  REPLY_KEY,
  companionShown,
  formatPhone,
  holderStartsComing,
  isHousehold,
  nobodyTicked,
  replyDate,
  startTicks,
} from '@soirely/domain';
import { type Ref, type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { AlertLine } from '../../components/AlertLine.tsx';
import { Amber, AmberChoices, AmberLine } from '../../components/Amber.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { GuestRecordHeading } from '../../components/GuestRecordHeading.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { ReplyMark } from '../../components/ReplyMark.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { FocusedScreen } from '../../components/SummaryOverlays.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { markOf } from '../../kit/guestRows.ts';
import { tokens } from '../../theme/tokens.ts';
import { BringRefused, type Refusal } from '../requiredFields/RequiredParts.tsx';
import type { Told } from './guestPageRules.ts';
import { ZONE } from './guestPageSample.ts';
import { useSpeech } from './GuestPageSpeech.tsx';

type Opener = RefObject<ScreenReaderTarget | null>;

/** A question is brought into sight on its own, with no summary over it. */
const NOTHING: Refusal['keep'] = { current: null };

function refusedAt(shown: RefObject<ViewInstance | null>, first: Opener): Refusal {
  return { shown, keep: NOTHING, settled: () => moveScreenReaderFocus(first.current) };
}

function focusSoon(ref: Opener) {
  setTimeout(() => moveScreenReaderFocus(ref.current), SETTLED_MS);
}

/** A copy of the app's Record a reply, whose own saves to the API. */
export function RecordSheet({
  open,
  guest,
  sending,
  refused,
  opener,
  onClose,
  onSave,
}: {
  open: boolean;
  guest: GuestDetails;
  sending: boolean;
  /** Sent while offline. */
  refused: boolean;
  opener: Opener;
  onClose: () => void;
  onSave: (told: Told) => void;
}) {
  const { t, locale } = useSpeech();
  const [answer, setAnswer] = useState<GuestAnswer | null>(null);
  const [how, setHow] = useState<GuestReplyHow | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => startTicks(guest));
  const [holder, setHolder] = useState(() => holderStartsComing(guest));
  const [nobody, setNobody] = useState(false);
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const answers = useRef<ViewInstance>(null);
  const hows = useRef<ViewInstance>(null);
  const firstAnswer = useRef<ViewInstance>(null);
  const firstHow = useRef<ViewInstance>(null);
  const places = useRef<ViewInstance>(null);
  const firstPlace = useRef<ViewInstance>(null);
  const replace = useRef<TextHandle>(null);
  const names = guest.companions.map((one) => one.fullName);
  const household = isHousehold(guest);
  const noAnswer = tried && answer == null;
  const coming = ticked.size + (holder ? 1 : 0);

  const send = () => {
    if (answer != null && how != null) onSave({ answer, how, companions: ticked, holder });
  };
  const save = () => {
    setTried(true);
    if (answer == null || how == null) {
      setRefusal(answer == null ? refusedAt(answers, firstAnswer) : refusedAt(hows, firstHow));
    } else if (household && nobodyTicked(answer, coming)) {
      setNobody(true);
      setRefusal(refusedAt(places, firstPlace));
    } else if (repliedThemselves(guest)) {
      setAsking(true);
      focusSoon(replace);
    } else send();
  };
  const tick = (id: string) => {
    setNobody(false);
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);

      return next;
    });
  };

  return (
    <FocusedScreen
      open={open}
      title={t('guestList.recordReply')}
      verb={{
        label: t('guestList.save'),
        on: !asking && !sending,
        onPress: save,
        testID: 'demo.guestPage.record.save',
      }}
      waits={sending}
      onCancel={onClose}
      cancelTestID="demo.guestPage.record.cancel"
      opener={opener}
      docked
      gap={18}
      testID="demo.guestPage.record"
    >
      <BringRefused refusal={refusal} />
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
            date: replyDate(guest.repliedAt, ZONE, locale),
          })}
          readsTitle={false}
          testID="demo.guestPage.record.replace"
        >
          <AmberLine text={t('guestList.replaceAskLine')} />
          <AmberChoices
            primary
            first={{
              label: t('guestList.replaceTheirs'),
              busy: sending,
              onPress: () => {
                setAsking(false);
                send();
              },
              testID: 'demo.guestPage.record.replaceYes',
            }}
            second={{
              label: t('guestList.keepTheirs'),
              onPress: onClose,
              testID: 'demo.guestPage.record.keep',
            }}
          />
        </Amber>
      )}
      {refused && (
        <View style={styles.tight} testID="demo.guestPage.record.offline">
          <AlertLine text={t('guestList.offlineRefused')} />
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('guestList.offlineRefusedLine')}
          </Text>
        </View>
      )}
      <Text size={tokens.typeBodyPhone.size} weight="medium" wholeLines={1.45} muted>
        {t('guestList.recordCounts')}
      </Text>
      <View ref={answers} style={styles.tight} accessibilityRole="radiogroup">
        <Legend text={t('guestList.theirReply')} />
        {noAnswer && <AlertLine text={t('guestList.chooseReply')} />}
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
            testID={`demo.guestPage.record.${one}`}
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
      </View>
      <HowChips
        legend={t('guestList.howTold')}
        choices={GUEST_REPLY_HOWS.map((one) => [one, t(`guestList.toldHow.${one}`)] as const)}
        value={how}
        wrong={tried && how == null ? t('guestList.chooseHow') : null}
        whole={hows}
        first={firstHow}
        onChoose={setHow}
        testID="demo.guestPage.record.how"
      />
      {answer === 'coming' && (household || guest.companions.length > 0) && (
        <View ref={places} style={styles.tight}>
          <Legend text={t(household ? 'guestList.householdWhoComing' : 'guestList.whoComing')} />
          {nobody && <AlertLine text={t('guestList.householdTickWho')} />}
          <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
            {household
              ? t('guestList.householdRecordPlaces', {
                  count: coming,
                  people: guest.companions.length + 1,
                })
              : t('guestList.recordPlaces', {
                  count: guest.companions.length,
                  coming: ticked.size,
                })}
          </Text>
          {household && (
            <Tick
              ref={firstPlace}
              label={guest.fullName}
              line={t('guestList.invitationHolderLine', {
                reply: t(REPLY_KEY[holder ? 'coming' : 'notComing']),
              })}
              on={holder}
              wrong={nobody ? t('guestList.householdTickWho') : undefined}
              onPress={() => {
                setNobody(false);
                setHolder(!holder);
              }}
              testID="demo.guestPage.record.holder"
            />
          )}
          {guest.companions.map((one, at) => (
            <Tick
              key={one.id}
              label={companionShown(t, guest.fullName, names, at)}
              line={
                household ? t(REPLY_KEY[ticked.has(one.id) ? 'coming' : 'notComing']) : undefined
              }
              on={ticked.has(one.id)}
              onPress={() => tick(one.id)}
              testID={`demo.guestPage.record.companion.${at}`}
            />
          ))}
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

/** A copy of the app's agreement form, whose own saves to the API. */
export function AgreeSheet({
  open,
  guest,
  sending,
  refused,
  opener,
  onClose,
  onSave,
}: {
  open: boolean;
  guest: GuestDetails;
  sending: boolean;
  /** Sent while offline. */
  refused: boolean;
  opener: Opener;
  onClose: () => void;
  onSave: (how: WhatsAppConsentHow) => void;
}) {
  const { t } = useSpeech();
  const [how, setHow] = useState<WhatsAppConsentHow | null>(null);
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const hows = useRef<ViewInstance>(null);
  const first = useRef<ViewInstance>(null);

  return (
    <FocusedScreen
      open={open}
      title={t('guestList.whatsAppAgreedTitle')}
      verb={{
        label: t('guestList.save'),
        on: !sending,
        onPress: () => {
          setTried(true);
          if (how == null) setRefusal(refusedAt(hows, first));
          else onSave(how);
        },
        testID: 'demo.guestPage.agree.save',
      }}
      waits={sending}
      onCancel={onClose}
      cancelTestID="demo.guestPage.agree.cancel"
      opener={opener}
      gap={18}
      testID="demo.guestPage.agree"
    >
      <BringRefused refusal={refusal} />
      {refused && <AlertLine text={t('guestList.notSaved')} />}
      <Text size={15} weight="medium" style={[styles.secondary, styles.line15]}>
        {t('guestList.whatsAppFor', {
          name: guest.fullName,
          number: guest.mobile == null ? '' : formatPhone(guest.mobile),
        })}
      </Text>
      <HowChips
        legend={t('guestList.whatsAppHow')}
        choices={WHATSAPP_CONSENT_HOWS.map(
          (one) => [one, t(`guestList.whatsAppHowChip.${one}`)] as const,
        )}
        value={how}
        wrong={tried && how == null ? t('guestList.whatsAppChooseHow') : null}
        whole={hows}
        first={first}
        onChoose={setHow}
        testID="demo.guestPage.agree.how"
      />
    </FocusedScreen>
  );
}

function HowChips<How extends string>({
  legend,
  choices,
  value,
  wrong,
  whole,
  first,
  onChoose,
  testID,
}: {
  legend: string;
  choices: readonly (readonly [How, string])[];
  value: How | null;
  wrong: string | null;
  whole: Ref<ViewInstance>;
  first: Ref<ViewInstance>;
  onChoose: (how: How) => void;
  testID: string;
}) {
  return (
    <View ref={whole} style={styles.tight} accessibilityRole="radiogroup">
      <Legend text={legend} />
      {wrong != null && <AlertLine text={wrong} />}
      <View style={styles.chips}>
        {choices.map(([one, word], at) => {
          const on = value === one;

          return (
            <Pressable
              key={one}
              ref={at === 0 ? first : undefined}
              onPress={() => onChoose(one)}
              style={({ pressed }) => [
                styles.chip,
                on && styles.chipOn,
                wrong != null && styles.wrong,
                pressed && styles.pressed,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={word}
              accessibilityHint={at === 0 && wrong != null ? wrong : undefined}
              aria-invalid={wrong != null}
              testID={`${testID}.${one}`}
            >
              {on && <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />}
              <Text
                size={15}
                weight="semibold"
                accessible={false}
                style={[styles.shrink, on && styles.accent]}
              >
                {word}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Tick({
  ref,
  label,
  line,
  on,
  wrong,
  onPress,
  testID,
}: {
  ref?: Ref<ViewInstance>;
  label: string;
  line: string | undefined;
  on: boolean;
  wrong?: string | undefined;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={line == null ? label : `${label}, ${line}`}
      accessibilityHint={wrong}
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
  shrink: { flexShrink: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  lines: { lineHeight: 14 * 1.45 },
  line15: { lineHeight: 15 * 1.45 },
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
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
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
