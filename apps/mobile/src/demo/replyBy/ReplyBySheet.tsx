import { replyByCheck } from '@soirely/domain';
import { type Ref, useEffect, useRef, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { type Picking, PickerLayer, pick, rememberOpener } from '../../components/MomentPick.tsx';
import { sayThenMove } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { CLOSES_AT } from '../../kit/replyBy.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { Card, ErrorLine, HelpLine, LinkButton } from '../writeToGuests/WriteParts.tsx';
import { ReplyByFrame } from './ReplyByFrame.tsx';
import {
  type ReplyByEvent,
  closeQuestion,
  fieldDay,
  haventOf,
  hintLine,
  quoteLine,
  startDayOf,
  todayOf,
} from './replyByLines.ts';
import { ReplyByQuestion } from './ReplyByQuestion.tsx';
import { type Language, type Speech, speechIn, story } from './replyByWords.ts';

const ID = 'demo.replyBy';

/** Where the sheet's owner has its save: the sheet stays open until it closes it. */
export type Saving = 'none' | 'onItsWay' | 'failed';

/** Part-way through already, for a state that opens there. */
export interface Opens {
  day: string;
  shows?: 'refused' | 'close' | 'discard';
}

/** An event's Reply by: the last day a guest can answer, in the event's own zone. */
export function ReplyBySheet({
  event,
  language,
  saving,
  opens,
  onSave,
  onClose,
}: {
  event: ReplyByEvent;
  language: Language;
  saving: Saving;
  opens?: Opens | undefined;
  /** The day that is saved, or null where replies stay open until the event starts. */
  onSave: (day: string | null) => void;
  onClose: () => void;
}) {
  const speech = speechIn(language);
  const { t, locale, i18n } = speech;
  const { saved, zone, noReply } = event;
  const [day, setDay] = useState(opens?.day ?? saved);
  const [tried, setTried] = useState(opens?.shows === 'refused');
  const [question, setQuestion] = useState(() =>
    opens?.shows === 'refused' ? null : (opens?.shows ?? null),
  );
  const [picking, setPicking] = useState<Picking | null>(null);
  const body = useRef<BodyHandle>(null);
  const box = useRef<ViewInstance>(null);
  const notice = useRef<ViewInstance>(null);
  const hush = useRef(() => {});
  const sent = useRef(false);
  const [removed, setRemoved] = useState(0);
  const waits = saving === 'onItsWay';
  const today = todayOf(event);
  const check = replyByCheck({
    next: day,
    saved,
    startDay: startDayOf(event),
    today,
    havent: haventOf(noReply),
  });
  const changed = day !== saved;
  const error = tried && check === 'tooLate' ? t('replyBy.notBefore') : null;
  const previews = day != null && day >= today && check !== 'tooLate';
  const closes =
    question === 'close' && day != null && (check === 'now' || check === 'sooner')
      ? closeQuestion(speech, check, day, event)
      : null;
  const asked =
    question === 'discard'
      ? {
          title: t('eventEdit.discardTitle'),
          line: t('eventEdit.discardLine'),
          keep: t('eventEdit.keepEditing'),
          confirm: t('eventEdit.discard'),
        }
      : closes;

  useEffect(() => () => hush.current(), []);
  useEffect(() => {
    if (removed > 0) moveScreenReaderFocus(box.current);
  }, [removed]);
  useEffect(() => {
    sent.current = saving === 'onItsWay';
    if (saving !== 'failed') return undefined;
    const shown = setTimeout(() => body.current?.show(notice.current), 80);

    return () => clearTimeout(shown);
  }, [saving]);

  const take = (next: string | null) => {
    hush.current();
    setDay(next);
    setTried(false);
  };
  const send = () => {
    setQuestion(null);
    if (sent.current) return;
    sent.current = true;
    onSave(day);
  };
  const save = () => {
    if (check === 'save') send();
    else if (check !== 'tooLate') setQuestion('close');
    else {
      setTried(true);
      body.current?.show(box.current);
      hush.current();
      hush.current = sayThenMove(t('replyBy.notBefore'), () => moveScreenReaderFocus(box.current));
    }
  };
  const back = () => {
    if (question != null) setQuestion(null);
    else if (waits) return;
    else if (changed) setQuestion('discard');
    else onClose();
  };
  const choose = () => {
    rememberOpener(box);
    pick(
      {
        title: t('replyBy.label'),
        mode: 'date',
        field: { date: day ?? today, time: CLOSES_AT },
        take: ({ date }) => take(date),
      },
      setPicking,
    );
  };
  useSystemBack(true, back);

  return (
    <I18nextProvider i18n={i18n}>
      <ReplyByFrame
        title={t('replyBy.label')}
        event={event.named}
        cancel={t('eventEdit.cancel')}
        verb={{
          label: t('eventEdit.savePart'),
          busyLabel: waits ? t('eventEdit.saving') : undefined,
          saving: t('eventEdit.saving'),
          off: !changed,
          onPress: save,
        }}
        onCancel={back}
        over={asked != null ? 'question' : picking != null ? 'picker' : null}
        body={body}
        testID={ID}
      >
        {saving === 'failed' && (
          <View ref={notice} collapsable={false}>
            <Notice kind="fail" whole words={t('eventEdit.notSaved')} testID={`${ID}.failed`} />
          </View>
        )}
        <Card style={styles.card}>
          <Words size={15} line={1.3} weight="semibold" accessible>
            {t('replyBy.label')}
          </Words>
          <DayBox ref={box} speech={speech} day={day} error={error} off={waits} onPress={choose} />
          {error == null ? (
            <HelpLine words={hintLine(speech, zone)} testID={`${ID}.hint`} />
          ) : (
            <ErrorLine words={error} testID={`${ID}.error`} />
          )}
          {day != null && (
            <LinkButton
              label={t('replyBy.remove')}
              off={waits}
              onPress={() => {
                take(null);
                setRemoved((count) => count + 1);
              }}
              style={styles.remove}
              testID={`${ID}.remove`}
            />
          )}
          {previews && (
            <View style={styles.preview} testID={`${ID}.preview`}>
              <Words
                size={13}
                line={1.3}
                weight="semibold"
                ink={tokens.colorInkSecondary}
                accessible
              >
                {story(speech, 'onGuestsPage')}
              </Words>
              <View style={styles.quote}>
                <Words size={15} line={1.4} figures accessible>
                  {quoteLine(speech, day)}
                </Words>
              </View>
            </View>
          )}
        </Card>
      </ReplyByFrame>
      {picking != null && (
        <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
      )}
      {asked != null && (
        <ReplyByQuestion
          key={question}
          {...asked}
          onKeep={back}
          onConfirm={question === 'discard' ? onClose : send}
          testID={`${ID}.${question}`}
        />
      )}
    </I18nextProvider>
  );
}

/** The day as a box to press. With none chosen it is the same box with a hint of what goes in it. */
function DayBox({
  ref,
  speech,
  day,
  error,
  off,
  onPress,
}: {
  ref: Ref<ViewInstance>;
  speech: Speech;
  day: string | null;
  error: string | null;
  off: boolean;
  onPress: () => void;
}) {
  const { t } = speech;
  const mark = useMarkSize(18);
  const chosen = day == null ? null : fieldDay(speech, day);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.box,
        error != null && styles.boxWrong,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${t('replyBy.label')}, ${chosen ?? t('eventForm.notChosen')}`}
      {...(error != null && { accessibilityHint: error })}
      accessibilityState={{ disabled: off }}
      testID={`${ID}.date`}
    >
      <Words
        size={17}
        line={1.3}
        ink={chosen == null || off ? tokens.colorInkSecondary : tokens.colorInk}
        figures
        style={styles.day}
      >
        {chosen ?? t('eventForm.date')}
      </Words>
      <KitMark name="calendar" size={mark} ink={tokens.colorInkSecondary} weight={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  card: { gap: 6, paddingTop: 15, paddingHorizontal: 15, paddingBottom: 17 },
  box: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  boxWrong: { borderWidth: 2, paddingHorizontal: 12, borderColor: tokens.colorBroken },
  day: { flex: 1, minWidth: 0 },
  remove: { marginTop: 6 },
  preview: { gap: 7, marginTop: 1 },
  quote: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: LOOK.soft,
  },
});
