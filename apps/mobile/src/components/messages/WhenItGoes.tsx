import { cityContext, resolvedInstant, serverClock } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import { laterAllowed, wallIn } from '../../kit/scheduledMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { useZoneCity } from '../../zoneCities.ts';
import { AlertLine } from '../AlertLine.tsx';
import { MomentBox, type Picking, PickerLayer, pick, rememberOpener } from '../MomentPick.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { FocusedScreen } from '../SummaryOverlays.tsx';
import { Text } from '../Text.tsx';
import { laterParts } from './Unsent.tsx';

/** "London time (GMT)": the event's zone as Later names it. */
function zoneWords(
  t: ReturnType<typeof useTranslation>['t'],
  timeZone: string,
  city: string,
  at: string,
): string {
  const named = t('eventMessages.cityTime', { city, ...cityContext(city) });
  const name = new Intl.DateTimeFormat(currentLocale(), { timeZone, timeZoneName: 'short' })
    .formatToParts(new Date(at))
    .find((part) => part.type === 'timeZoneName')?.value;

  return name == null ? named : `${named} (${name})`;
}

/** When it goes (sc-3963's Later): Now or Later, the date and time in the event's zone, and Schedule; a refused time says the rule in red. */
export function WhenItGoes({
  open,
  phone,
  at,
  timeZone,
  endsAt,
  refused,
  busy,
  opener,
  onSchedule,
  onNow,
  onClose,
}: {
  open: boolean;
  phone: boolean;
  at: string;
  timeZone: string;
  /** When the event ends, the latest a Later time may be. */
  endsAt: string;
  /** The API's own words for a time it refused. */
  refused: string | null;
  busy: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  onSchedule: (at: string) => void;
  onNow: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const city = useZoneCity(timeZone);
  const locale = currentLocale();
  const [when, setWhen] = useState(() => wallIn(at, timeZone));
  const [wrong, setWrong] = useState(false);
  const [picking, setPicking] = useState<Picking | null>(null);
  const later = useRef<ViewInstance>(null);
  const dateBox = useRef<ViewInstance>(null);
  const timeBox = useRef<ViewInstance>(null);
  const shownWrong = wrong || refused != null;
  const ends = laterParts(endsAt, timeZone);
  const rule = refused ?? t('eventMessages.laterRule', ends);
  const instant = resolvedInstant(when.date, when.time, timeZone);
  const shown = instant == null ? null : laterParts(new Date(instant).toISOString(), timeZone);

  useEffect(() => {
    if (!open) return undefined;
    const soon = setTimeout(() => moveScreenReaderFocus(later.current), 600);

    return () => clearTimeout(soon);
  }, [open]);

  const schedule = () => {
    if (busy) return;
    if (!laterAllowed(instant, endsAt, serverClock.now().getTime()) || instant == null) {
      setWrong(true);
      moveScreenReaderFocus(timeBox.current);

      return;
    }
    onSchedule(new Date(instant).toISOString());
  };

  const choose = (mode: 'date' | 'time') => {
    rememberOpener(mode === 'date' ? dateBox : timeBox);
    pick(
      {
        title: t('eventMessages.dateAndTime'),
        mode,
        field: when,
        take: (next) => {
          setWhen(next);
          setWrong(false);
        },
      },
      setPicking,
    );
  };

  return (
    <FocusedScreen
      open={open}
      title={t('eventMessages.whenItGoes')}
      verb={
        phone
          ? null
          : {
              label: t('eventMessages.schedule'),
              on: !busy,
              onPress: schedule,
              testID: 'messages.when.go',
            }
      }
      onCancel={onClose}
      opener={opener}
      gap={14}
      over={
        picking == null
          ? null
          : {
              layer: (
                <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
              ),
              onClose: () => setPicking(null),
            }
      }
      testID="messages.when"
    >
      <View style={styles.segments} accessibilityRole="radiogroup">
        <Pressable
          onPress={onNow}
          style={styles.segment}
          accessibilityRole="radio"
          accessibilityState={{ checked: false }}
          accessibilityLabel={t('eventMessages.segNow')}
          testID="messages.when.now"
        >
          <Text size={15} weight="semibold" accessible={false} style={styles.secondary}>
            {t('eventMessages.segNow')}
          </Text>
        </Pressable>
        <Pressable
          ref={later}
          style={[styles.segment, styles.segmentOn]}
          accessibilityRole="radio"
          accessibilityState={{ checked: true }}
          accessibilityLabel={t('eventMessages.segLater')}
          testID="messages.when.later"
        >
          <Text size={15} weight="semibold" accessible={false}>
            {t('eventMessages.segLater')}
          </Text>
        </Pressable>
      </View>
      <View style={styles.block}>
        <Text size={14} weight="semibold">
          {`${t('eventMessages.dateAndTime')} · ${t('eventMessages.zoneLine', { zone: zoneWords(t, timeZone, city, at) })}`}
        </Text>
        <View style={styles.pair}>
          <MomentBox
            ref={dateBox}
            label={t('eventMessages.dateLabel')}
            mode="date"
            value={when.date}
            locale={locale}
            wrong={shownWrong}
            onPress={() => choose('date')}
            testID="messages.when.date"
          />
          <MomentBox
            ref={timeBox}
            label={t('eventMessages.timeLabel')}
            mode="time"
            value={when.time}
            locale={locale}
            width={104}
            wrong={shownWrong}
            onPress={() => choose('time')}
            testID="messages.when.time"
          />
        </View>
      </View>
      {shownWrong ? (
        <AlertLine text={rule} small />
      ) : (
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
          {rule}
        </Text>
      )}
      <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
        {t('eventMessages.laterWorkedOut')}
      </Text>
      {phone && (
        <Pill
          label={
            shown == null ? t('eventMessages.schedule') : t('eventMessages.scheduleFor', shown)
          }
          kind={busy ? 'off' : 'primary'}
          onPress={schedule}
          testID="messages.when.go"
        />
      )}
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  line: { lineHeight: 13.5 * 1.45 },
  block: { gap: 7 },
  segments: {
    flexDirection: 'row',
    padding: tokens.spaceXxs,
    gap: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    flex: 1,
    minHeight: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  segmentOn: { backgroundColor: tokens.colorCard, ...tokens.elevationNative.raised.ios },
  pair: { flexDirection: 'row', gap: tokens.spaceSm },
});
