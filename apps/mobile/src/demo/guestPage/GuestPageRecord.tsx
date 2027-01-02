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
  replyDate,
} from '@soirely/domain';
import { type ComponentProps, type RefObject, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { AlertLine } from '../../components/AlertLine.tsx';
import { Amber, AmberChoices, AmberLine } from '../../components/Amber.tsx';
import { GuestRecordHeading } from '../../components/GuestRecordHeading.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useFocusBack } from '../../components/Sheet.tsx';
import { FocusedScreen } from '../../components/SummaryOverlays.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { dotKept } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BringRefused, type Refusal } from '../requiredFields/RequiredParts.tsx';
import { FormLayer } from './GuestPageLayer.tsx';
import type { Told } from './guestPageRules.ts';
import { ZONE } from './guestPageSample.ts';
import { useSpeech } from './GuestPageSpeech.tsx';
import { AnswerRow, Comers, HowChips, Legend, Place, Tick, Wrong } from './RecordParts.tsx';
import {
  type PlaceAnswer,
  type PlaceAnswers,
  type Question,
  type RecordStart,
  attendanceOf,
  comingIds,
  givenIn,
  neededOf,
  placeIn,
  startAnswers,
} from './recordRules.ts';
import { placeWords, placesHelp, savedWords, sectionWords, summaryWords } from './recordWords.ts';

type Opener = RefObject<ScreenReaderTarget | null>;

/** A question is brought into sight on its own, with no summary over it. */
const NOTHING: Refusal['summary'] = { current: null };

function refusedAt(shown: RefObject<ViewInstance | null>, first: Opener): Refusal {
  return { shown, summary: NOTHING, settled: () => moveScreenReaderFocus(first.current) };
}

const NOWHERE = () => {};

/** The view a key has by the time it is wanted: a question is drawn by the same press that asks for it. */
function viewAt(views: RefObject<Map<string, ViewInstance>>, key: string) {
  return {
    get current() {
      return views.current.get(key) ?? null;
    },
  };
}

function useViews() {
  const views = useRef(new Map<string, ViewInstance>());

  return {
    views,
    placed: (key: string) => (view: ViewInstance | null) => {
      if (view == null) views.current.delete(key);
      else views.current.set(key, view);
    },
  };
}

const keyOf = (question: Question) => placeIn(question) ?? String(question);

/** The app's Record a reply as sc-190519 has it since 29 Dec: who comes with them asked straight under the reply. Nothing saves to an API. */
export function RecordSheet({
  open,
  opener,
  ...form
}: ComponentProps<typeof RecordForm> & { open: boolean; opener: Opener }) {
  useFocusBack(open, opener);

  return open ? <RecordForm {...form} /> : null;
}

function RecordForm({
  guest,
  event,
  started,
  sending,
  refused,
  theirs = false,
  starts = {},
  onClose,
  onSave,
}: {
  guest: GuestDetails;
  event: SampleEvent;
  /** The event has started, which closes the guest's link to replies. */
  started: boolean;
  sending: boolean;
  /** Sent while offline. */
  refused: boolean;
  /** They answered while the form was open, so it was not saved. */
  theirs?: boolean;
  starts?: RecordStart;
  onClose: () => void;
  /** `replaces` once the host has agreed to put it over the guest's own. */
  onSave: (told: Told, replaces?: boolean) => void;
}) {
  const speech = useSpeech();
  const { t, locale } = speech;
  const [answer, setAnswer] = useState<GuestAnswer | null>(starts.answer ?? null);
  const [how, setHow] = useState<GuestReplyHow | null>(starts.how ?? null);
  const [answers, setAnswers] = useState<PlaceAnswers>(() => ({
    ...startAnswers(guest),
    ...givenIn(guest, starts),
  }));
  const [holder, setHolder] = useState(() => holderStartsComing(guest));
  const [tried, setTried] = useState(starts.tried === true);
  const [asked, setAsked] = useState(false);
  const { views, placed } = useViews();
  const { views: firsts, placed: first } = useViews();
  const ask = useRef<ViewInstance>(null);
  const replace = useRef<TextHandle>(null);
  const failure = useRef<ViewInstance>(null);
  const household = isHousehold(guest);
  const words = savedWords(t, guest.fullName, started);
  const needed = neededOf(guest, { answer, how, answers, holder });
  const needs = (question: Question) =>
    tried && needed.some((one) => keyOf(one) === keyOf(question));
  const shows = (question: Question, settled = NOWHERE): Refusal => ({
    shown: viewAt(views, keyOf(question)),
    summary: NOTHING,
    settled,
  });
  const refusalAt = (question: Question): Refusal =>
    shows(question, () => moveScreenReaderFocus(firsts.current.get(keyOf(question)) ?? null));
  const [wanted, setWanted] = useState<Refusal | null>(() =>
    tried && needed[0] != null ? refusalAt(needed[0]) : null,
  );
  const asking = (asked || theirs) && !sending;
  const [stood, setStood] = useState({ asking: false, refused: false });
  if (stood.asking !== asking || stood.refused !== refused) {
    setStood({ asking, refused });
    if (asking && !stood.asking)
      setWanted({
        shown: ask,
        summary: NOTHING,
        settled: () => moveScreenReaderFocus(replace.current),
      });
    else if (refused && !stood.refused)
      setWanted({ shown: failure, summary: NOTHING, settled: NOWHERE });
  }
  const { coming, pending, places } = attendanceOf(guest, answers);

  const save = (replaces: boolean) => {
    setTried(true);
    const [next] = needed;
    if (next != null) setWanted(refusalAt(next));
    else if (!replaces && repliedThemselves(guest)) setAsked(true);
    else if (answer != null && how != null) {
      setAsked(false);
      setWanted(null);
      onSave({ answer, how, companions: comingIds(answers), holder }, replaces);
    }
  };
  const reply = (one: GuestAnswer) => {
    setAnswer(one);
    const [next] = neededOf(guest, { answer: one, how, answers, holder });
    if (one === 'coming' && answer !== one && placeIn(next) != null && next != null)
      setWanted(shows(next));
  };
  const put = (id: string, one: PlaceAnswer) => setAnswers((was) => ({ ...was, [id]: one }));

  return (
    <FormLayer
      title={t('guestList.recordReply')}
      event={event}
      verb={{
        label: t('guestList.save'),
        off: asking || sending,
        onPress: () => save(false),
        testID: 'demo.guestPage.record.save',
      }}
      waits={sending}
      onCancel={onClose}
      under={
        answer === 'coming' &&
        places > 0 && <Comers summary={summaryWords(speech, guest, answers, holder)} />
      }
      testID="demo.guestPage.record"
    >
      <BringRefused refusal={wanted} />
      <GuestRecordHeading
        name={guest.fullName}
        holderLabel={places > 0 ? t('guestList.invitationHolder') : undefined}
      />
      {asking && guest.repliedAt != null && (
        <View ref={ask}>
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
            <AmberLine text={words.replaces} />
            <AmberChoices
              primary
              first={{
                label: t('guestList.replaceTheirs'),
                onPress: () => save(true),
                testID: 'demo.guestPage.record.replaceYes',
              }}
              second={{
                label: t('guestList.keepTheirs'),
                onPress: onClose,
                testID: 'demo.guestPage.record.keep',
              }}
            />
          </Amber>
        </View>
      )}
      {refused && (
        <View ref={failure} style={styles.tight} testID="demo.guestPage.record.offline">
          <AlertLine text={t('guestList.offlineRefused')} />
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('guestList.offlineRefusedLine')}
          </Text>
        </View>
      )}
      <View ref={placed('reply')} style={styles.tight} accessibilityRole="radiogroup">
        <Legend text={t('guestList.theirReply')} />
        {needs('reply') && <Wrong words={t('guestList.chooseReply')} />}
        <View style={styles.answers}>
          {GUEST_ANSWERS.map((one, at) => (
            <AnswerRow
              key={one}
              {...(at === 0 && { ref: first('reply') })}
              answer={one}
              on={answer === one}
              wrong={at === 0 && needs('reply') ? t('guestList.chooseReply') : undefined}
              onPress={() => reply(one)}
            />
          ))}
        </View>
      </View>
      {answer === 'coming' && household && (
        <View ref={placed('household')} style={styles.tight}>
          <Legend text={t('guestList.householdWhoComing')} />
          {needs('household') && <Wrong words={t('guestList.householdTickWho')} />}
          <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
            {t('guestList.householdRecordPlaces', {
              count: coming + (holder ? 1 : 0),
              people: places + 1,
            })}
          </Text>
          <Tick
            ref={first('household')}
            label={guest.fullName}
            line={t('guestList.invitationHolderLine', {
              reply: t(REPLY_KEY[holder ? 'coming' : 'notComing']),
            })}
            on={holder}
            wrong={needs('household') ? t('guestList.householdTickWho') : undefined}
            onPress={() => setHolder(!holder)}
            testID="demo.guestPage.record.holder"
          />
          {guest.companions.map(({ id }, at) => {
            const on = answers[id] === 'coming';

            return (
              <Tick
                key={id}
                label={companionShown(
                  t,
                  guest.fullName,
                  guest.companions.map((one) => one.fullName),
                  at,
                )}
                line={t(REPLY_KEY[on ? 'coming' : 'notComing'])}
                on={on}
                onPress={() => put(id, on ? 'notComing' : 'coming')}
                testID={`demo.guestPage.record.companion.${at}`}
              />
            );
          })}
        </View>
      )}
      {answer === 'coming' && !household && places > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Legend text={t('guestList.whoComing')} />
            <View>
              <Words
                size={13}
                line={1.4}
                weight="semibold"
                figures
                accessible
                testID="demo.guestPage.record.places"
              >
                {dotKept(sectionWords(t, { coming, pending, places }))}
              </Words>
              <Words size={13} line={1.4} ink={tokens.colorInkSecondary} accessible>
                {placesHelp(t)}
              </Words>
            </View>
          </View>
          {guest.companions.map(({ id, state }, at) => (
            <Place
              key={id}
              shown={placed(id)}
              first={first(id)}
              words={placeWords(t, guest, at)}
              held={state === 'held'}
              answer={answers[id] ?? null}
              wrong={needs({ place: id })}
              onChoose={(one) => put(id, one)}
              testID={`demo.guestPage.record.place.${at}`}
            />
          ))}
        </View>
      )}
      <Text size={tokens.typeBodyPhone.size} weight="medium" wholeLines={1.45} muted>
        {t('guestList.recordCounts')}
      </Text>
      <HowChips
        legend={t('guestList.howTold')}
        choices={GUEST_REPLY_HOWS.map((one) => [one, t(`guestList.toldHow.${one}`)] as const)}
        value={how}
        wrong={needs('how') ? t('guestList.chooseHow') : null}
        whole={placed('how')}
        first={first('how')}
        onChoose={setHow}
        testID="demo.guestPage.record.how"
      />
      {!asking && (
        <Text size={13} weight="medium" style={[styles.secondary, styles.small]}>
          {words.foot}
        </Text>
      )}
    </FormLayer>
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
        edged
        whole={hows}
        first={first}
        onChoose={setHow}
        testID="demo.guestPage.agree.how"
      />
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 14 * 1.45 },
  line15: { lineHeight: 15 * 1.45 },
  small: { lineHeight: 13 * 1.4 },
  tight: { gap: 7 },
  answers: { gap: 2 },
  section: { gap: 8 },
  sectionHead: { gap: 6 },
});
