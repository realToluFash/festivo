import { formatEventDate, resolvedInstant } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { laterAllowed, wallIn } from '../../kit/scheduledMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { type Picking, PickerLayer, pick, rememberOpener } from '../datePicker/MomentPick.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useArrival } from '../layerHooks.ts';
import { EventLine } from './WriteEvent.tsx';
import { type BodyHandle, LayerBody, Over } from './WriteLayer.tsx';
import { ErrorLine, HelpLine, SheetBar, WideButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import type { Act, Flow } from './writeFlow.ts';
import { missedIsWrong } from './scheduleAttempt.ts';
import { againLine, cityTimeLine, laterDate, laterTime } from './writeLines.ts';

const INK2 = tokens.colorInkSecondary;
/** How faint what was pressed, and what it was pressed with, are until the reply comes. */
export const WAITS = 0.5;

/** When it goes: Later's day and time in the event's own zone. Back and Now go where it was opened from: the check, or the edit of a scheduled message. */
export function WhenSheet({
  flow,
  act,
  opensAt,
}: {
  flow: Flow;
  act: (one: Act) => void;
  opensAt: string;
}) {
  const speech = useSpeech();
  const { t, locale, event } = speech;
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const upright = layout === 'portrait';
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const title = useArrival(false);
  const [when, setWhen] = useState(() => wallIn(opensAt, event.zone));
  const [wrong, setWrong] = useState(() => missedIsWrong(speech, flow.missed));
  /** The time a press asked for: a refusal names it, whatever is picked after. */
  const [asked, setAsked] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const body = useRef<BodyHandle>(null);
  const dateBox = useRef<ViewInstance>(null);
  const timeBox = useRef<ViewInstance>(null);
  const instant = resolvedInstant(when.date, when.time, event.zone);
  const at = instant == null ? null : new Date(instant).toISOString();
  const editing = flow.scheduled != null;
  const waits = flow.attempt != null;
  const back = () => act({ do: 'sheet', sheet: editing ? null : 'check' });
  const rule = t('eventMessages.laterRule', {
    date: laterDate(speech, event.endsAt),
    time: laterTime(speech, event.endsAt),
  });
  const schedule = () => {
    if (at == null || !laterAllowed(instant, event.endsAt, Date.parse(event.now))) {
      setWrong(true);
      return;
    }
    setAsked(at);
    act({ do: editing ? 'move' : 'schedule', goesAt: at });
  };
  const choose = (mode: 'date' | 'time') => {
    rememberOpener(mode === 'date' ? dateBox : timeBox);
    pick(
      {
        title: t('eventMessages.dateAndTime'),
        mode,
        field: when,
        written: (day) => formatEventDate(`${day}T12:00:00Z`, 'UTC', locale, false),
        take: (next) => {
          setWhen(next);
          setWrong(false);
        },
      },
      setPicking,
    );
  };
  const shown = {
    date: at == null ? '' : laterDate(speech, at),
    time: at == null ? '' : laterTime(speech, at),
  };

  useEffect(() => {
    if (!flow.refused) return undefined;
    const wait = setTimeout(() => body.current?.toEnd(), 80);

    return () => clearTimeout(wait);
  }, [flow.refused]);

  return (
    <>
      <Over
        form="panel"
        covered={picking != null}
        onClose={back}
        head={
          <>
            <SheetBar
              title={t('eventMessages.whenItGoes')}
              titleRef={title}
              back={t('frame.back')}
              onBack={back}
              stacked={stacked}
              gutter={20}
              testID="demo.write.when"
            />
            <View style={[styles.rule, !upright && styles.gone]} />
          </>
        }
        testID="demo.write.when"
      >
        <LayerBody
          handle={body}
          hugs
          foot={phone ? bottom + 24 : upright ? 33 : 24}
          testID="demo.write.when.body"
        >
          <View style={styles.side}>
            <EventLine style={styles.event} />
            <View style={styles.segments} accessibilityRole="radiogroup">
              {(['segNow', 'segLater'] as const).map((segment) => {
                const on = segment === 'segLater';

                return (
                  <Pressable
                    key={segment}
                    onPress={on ? undefined : back}
                    style={[styles.segment, on && styles.segmentOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={t(`eventMessages.${segment}`)}
                    testID={`demo.write.when.${on ? 'later' : 'now'}`}
                  >
                    <Words size={15} line={1.3} weight="semibold" ink={on ? tokens.colorInk : INK2}>
                      {t(`eventMessages.${segment}`)}
                    </Words>
                  </Pressable>
                );
              })}
            </View>
            <Words
              size={13}
              line={1.35}
              weight="semibold"
              ink={INK2}
              accessible
              style={styles.zone}
            >
              {`${t('eventMessages.dateAndTime')} · ${t('eventMessages.zoneLine', { zone: cityTimeLine(speech) })}`}
            </Words>
            <View style={[styles.boxes, stacked && styles.boxesStacked]}>
              <Box
                ref={dateBox}
                label={t('eventMessages.dateLabel')}
                value={shown.date}
                glyph="calendar"
                wrong={wrong}
                off={waits}
                stacked={stacked}
                onPress={() => choose('date')}
                testID="demo.write.when.date"
              />
              <Box
                ref={timeBox}
                label={t('eventMessages.timeLabel')}
                value={shown.time}
                glyph="clock"
                wrong={wrong}
                off={waits}
                stacked={stacked}
                onPress={() => choose('time')}
                testID="demo.write.when.time"
              />
            </View>
            <View style={styles.rules}>
              {wrong ? (
                <ErrorLine words={rule} testID="demo.write.when.error" />
              ) : (
                <HelpLine words={rule} />
              )}
              <HelpLine words={againLine(t, flow.written.channels)} />
            </View>
            <WideButton
              label={
                layout !== 'landscape' && at != null
                  ? t('eventMessages.scheduleFor', shown)
                  : t('eventMessages.schedule')
              }
              kind="main"
              tall
              dim={waits ? WAITS : undefined}
              busy={waits}
              onPress={schedule}
              testID="demo.write.when.schedule"
            />
            {flow.refused && asked != null && (
              <View style={styles.refused}>
                <Notice
                  kind="fail"
                  words={t('eventMessages.scheduleOffline', {
                    date: laterDate(speech, asked),
                    time: laterTime(speech, asked),
                  })}
                  testID="demo.write.when.refused"
                />
              </View>
            )}
          </View>
        </LayerBody>
      </Over>
      {picking != null && (
        <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
      )}
    </>
  );
}

function Box({
  ref,
  label,
  value,
  glyph,
  wrong,
  off,
  stacked,
  onPress,
  testID,
}: {
  ref: React.Ref<ViewInstance>;
  label: string;
  value: string;
  glyph: 'calendar' | 'clock';
  wrong: boolean;
  /** Schedule has gone with this time, so a change would be dropped. */
  off: boolean;
  stacked: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(19);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.box,
        !stacked && styles.grow,
        wrong && styles.boxWrong,
        off && styles.boxOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <View style={styles.grow}>
        <Words size={13} line={1.3} ink={INK2}>
          {label}
        </Words>
        <Words size={17} line={1.3} weight="semibold" figures>
          {value}
        </Words>
      </View>
      <KitMark name={glyph} size={mark} ink={INK2} weight={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  side: { paddingHorizontal: 20, paddingTop: 10 },
  gone: { display: 'none' },
  rule: { height: 1, backgroundColor: BOARD.colorHairline },
  event: { marginBottom: 13, paddingHorizontal: 4 },
  segments: { flexDirection: 'row', gap: 4, padding: 3 },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  segmentOn: { backgroundColor: tokens.colorCard, boxShadow: '0 1px 3px rgba(13,13,18,0.10)' },
  zone: { marginTop: 16, marginBottom: 9, paddingHorizontal: 4 },
  boxes: { flexDirection: 'row', gap: 10 },
  boxesStacked: { flexDirection: 'column' },
  box: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  boxOff: { opacity: WAITS },
  boxWrong: { borderColor: tokens.colorBroken },
  refused: { marginTop: 12 },
  rules: { gap: 12, marginTop: 11, marginBottom: 16, paddingHorizontal: 4 },
});
