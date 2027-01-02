import type { OrganisationEvent } from '@soirely/api-client';
import { type LimitRefusal, type ReadOnlyRefusal, copyEndsLine, roleHolds } from '@soirely/domain';
import { router } from 'expo-router';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  type DuplicateRun,
  OPENING_AFTER,
  type Starts,
  answeredRun,
  copyLists,
  createdLine,
  duplicateEvent,
  duplicateRunOf,
  guestsToCopy,
  pickedRun,
  startsAfter,
} from '../kit/eventDuplicate.ts';
import { untilAnswered } from '../kit/untilAnswered.ts';
import { tokens } from '../theme/tokens.ts';
import { useSignedIn } from '../signedIn.ts';
import { AlertLine } from './AlertLine.tsx';
import { EventNotice } from './EventNotice.tsx';
import { useLimitRefusalOver } from './LimitRefusal.tsx';
import { ReadOnlyRefusalLayer } from './ReadOnlyRefusal.tsx';
import { MomentBox, type Picking, PickerLayer, pick } from './MomentPick.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { useShellLayout } from './settingsShell.ts';
import { CheckMark } from './SecurityTwoFactor.tsx';
import { FocusedScreen, SectionHead } from './Summary.tsx';
import { Text } from './Text.tsx';
import { useDateTitle } from '../zoneCities.ts';

type Opener = RefObject<ScreenReaderTarget | null>;
type Original = Pick<OrganisationEvent, 'name' | 'startsAt' | 'endsAt' | 'timeZone'>;

/** The box is a whole row, 44 pt on iOS and 48 dp on Android. */
const BOX_HEIGHT = Platform.OS === 'android' ? tokens.sizeHitPhonePrimary : tokens.sizeHit;

/** The copy's start, a year on from the original's, as the screen opens. */
export function firstStarts(event: Pick<OrganisationEvent, 'startsAt'>): Starts {
  return startsAfter({ date: event.startsAt.slice(0, 10), time: event.startsAt.slice(11, 16) });
}

/** An event's page > Duplicate (sc-3593, sc-22145), over the page: the API's answer in the demo's screen. */
export function DuplicateEvent({
  open,
  event,
  opener,
  onClose,
}: {
  open: boolean;
  event: OrganisationEvent;
  opener: Opener;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [run, setRun] = useState(() => duplicateRunOf(firstStarts(event)));
  const [createOnce] = useState(untilAnswered);
  const [refusals, setRefusals] = useState(0);
  const [landing, setLanding] = useState<`/events/${string}` | null>(null);
  const { organisation } = useSignedIn();
  const [listed, setListed] = useState(0);
  const [ticked, setTicked] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [refusal, setRefusal] = useState<LimitRefusal | null>(null);
  const [readOnly, setReadOnly] = useState<ReadOnlyRefusal | null>(null);
  const allowed = roleHolds(event, 'guests.manage') && roleHolds(event, 'events.create');
  const guests = guestsToCopy(listed, event);
  const copying = ticked && guests != null;

  useEffect(() => {
    if (!allowed) return undefined;
    let current = true;

    api.guests(event.id).then(
      (list) => {
        if (current) setListed(list.counts.guests);
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [allowed, event.id]);

  const closing = useRef(onClose);

  useEffect(() => {
    closing.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (landing == null) return undefined;
    const id = setTimeout(() => {
      closing.current();
      router.push(landing);
    }, OPENING_AFTER);

    return () => clearTimeout(id);
  }, [landing]);

  async function create(): Promise<void> {
    const { date, time } = run.starts;
    if (date !== '' && time !== '') setRun({ ...run, status: 'creating', error: null });
    const answer = await duplicateEvent(
      api,
      event.id,
      date,
      time,
      t,
      copying,
      dateLocale(),
      organisation?.name ?? '',
    );

    setRun((now) => answeredRun(now, answer));
    if (answer.kind === 'refused') setRefusals((count) => count + 1);
    if (answer.kind === 'limited') setRefusal(answer.refusal);
    if (answer.kind === 'readOnly') setReadOnly(answer.refusal);
    if (answer.kind === 'created') {
      setCopied(answer.copied);
      setLanding(answer.href);
    }
  }

  return (
    <DuplicateScreen
      open={open}
      event={event}
      locale={dateLocale()}
      run={run}
      refusals={refusals}
      guests={guests}
      ticked={ticked}
      copied={copied}
      refusal={refusal}
      readOnly={readOnly}
      billing={organisation != null && roleHolds(organisation, 'billing.manage')}
      eventId={event.id}
      opener={opener}
      onClose={onClose}
      onTick={() => setTicked((was) => !was)}
      onBack={() => {
        setRefusal(null);
        setReadOnly(null);
      }}
      onPick={(starts) => setRun((now) => pickedRun(now, starts))}
      onCreate={() => void createOnce(create)}
      testID="eventDuplicate"
    />
  );
}

/** Duplicate makes a draft: what is copied and what is not, and the copy's start with its end worked out. */
export function DuplicateScreen({
  open,
  event,
  locale,
  run,
  refusals,
  guests = null,
  ticked = false,
  copied = null,
  refusal = null,
  readOnly = null,
  billing = false,
  eventId,
  opener,
  onClose,
  onPick,
  onTick = () => {},
  onBack = () => {},
  onCreate,
  testID,
}: {
  open: boolean;
  event: Original;
  locale: string;
  run: DuplicateRun;
  /** Counts each refused start, so each one moves focus to the half it names. */
  refusals: number;
  /** The guests a ticked copy would bring; null hides the box. */
  guests?: number | null;
  ticked?: boolean;
  /** The count the API says it copied. */
  copied?: number | null;
  refusal?: LimitRefusal | null;
  /** New work refused while the organisation is read-only (sc-3937). */
  readOnly?: ReadOnlyRefusal | null;
  /** Holds billing.manage, so a plan limit says the plan cannot be changed here. */
  billing?: boolean;
  /** The event being duplicated, which Ask an owner's email names. */
  eventId?: string;
  opener: Opener;
  onClose: () => void;
  onPick: (starts: Starts) => void;
  onTick?: () => void;
  onBack?: () => void;
  onCreate: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const { starts, status, error } = run;
  const [picking, setPicking] = useState<Picking | null>(null);
  const limitOver = useLimitRefusalOver(refusal, {
    billing,
    eventId,
    onBack,
    testID: `${testID}.limit`,
  });
  const date = useRef<ViewInstance>(null);
  const time = useRef<ViewInstance>(null);
  const busy = status === 'creating' || status === 'created';
  const gap = useShellLayout() === 'phone' ? tokens.spaceXl : tokens.spaceLg;
  const startsLabel = t('eventDuplicate.starts');
  const lists = copyLists(guests != null && ticked, guests ?? 0, t);
  const overDate = useDateTitle(event.timeZone);
  const choose = (mode: 'date' | 'time') =>
    pick(
      {
        ...(mode === 'date'
          ? overDate(startsLabel)
          : { title: t('eventForm.timesIn', { zone: event.timeZone }) }),
        mode,
        field: starts,
        take: onPick,
      },
      setPicking,
    );

  useEffect(() => {
    if (refusals === 0 || !open) return undefined;
    const later = setTimeout(
      () => moveScreenReaderFocus((run.focus === 'time' ? time : date).current),
      SETTLED_MS,
    );

    return () => clearTimeout(later);
  }, [refusals, open, run.focus]);

  return (
    <FocusedScreen
      gap={gap}
      open={open}
      title={t('eventDuplicate.open')}
      verb={{
        label: t('eventDuplicate.create'),
        on: true,
        busy,
        onPress: () => {
          if (!busy) onCreate();
        },
        testID: `${testID}.create`,
      }}
      waits={busy}
      onCancel={onClose}
      cancelTestID={`${testID}.cancel`}
      opener={opener}
      toast={status === 'created' ? { words: createdLine(copied, t), onClose: () => {} } : null}
      over={
        readOnly != null
          ? {
              layer: (
                <ReadOnlyRefusalLayer
                  refusal={readOnly}
                  billing={billing}
                  onBack={onBack}
                  testID={`${testID}.readOnly`}
                />
              ),
              onClose: onBack,
            }
          : limitOver != null
            ? limitOver
            : picking == null
              ? null
              : {
                  layer: (
                    <PickerLayer
                      picking={picking}
                      locale={locale}
                      onClose={() => setPicking(null)}
                    />
                  ),
                  onClose: () => setPicking(null),
                }
      }
      testID={testID}
    >
      {status === 'failed' && (
        <EventNotice tone="broken" words={t('eventDuplicate.notCreated')} interrupts />
      )}
      <Text size={22} weight="bold" accessibilityRole="header" style={styles.title}>
        {t('eventDuplicate.title', { event: event.name })}
      </Text>
      <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
        {t('eventDuplicate.body')}
      </Text>
      <Listed title={t('eventDuplicate.copied')} items={lists.copied} />
      <Listed title={t('eventDuplicate.notCopied')} items={lists.notCopied} />
      <View style={styles.starts}>
        <Text size={14} weight="semibold" style={styles.label}>
          {startsLabel}
        </Text>
        <View style={styles.pair}>
          <MomentBox
            ref={date}
            label={`${startsLabel}, ${t('eventForm.date')}`}
            mode="date"
            value={starts.date}
            locale={locale}
            wrong={error != null && (starts.date === '' || run.focus === 'date')}
            onPress={() => choose('date')}
            testID={`${testID}.date`}
          />
          <MomentBox
            ref={time}
            label={`${startsLabel}, ${t('eventForm.time')}`}
            mode="time"
            value={starts.time}
            locale={locale}
            width={104}
            wrong={error != null && starts.time === ''}
            onPress={() => choose('time')}
            testID={`${testID}.time`}
          />
        </View>
        {error != null && <AlertLine text={error} />}
      </View>
      <Text size={14} weight="medium" style={[styles.secondary, styles.said]}>
        {copyEndsLine(starts.date, starts.time, event, locale, t)}
      </Text>
      {guests != null && (
        <Pressable
          style={[styles.box, { minHeight: BOX_HEIGHT }]}
          disabled={busy}
          onPress={onTick}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: ticked, disabled: busy }}
          accessibilityLabel={t('eventDuplicate.copyGuests', { count: guests })}
          accessibilityHint={t('eventDuplicate.copyGuestsHint')}
          testID={`${testID}.guests`}
        >
          <CheckMark on={ticked} />
          <View style={styles.grow}>
            <Text size={15.5} weight="semibold" accessible={false} style={styles.lines}>
              {t('eventDuplicate.copyGuests', { count: guests })}
            </Text>
            <Text size={14} accessible={false} style={[styles.secondary, styles.said]}>
              {t('eventDuplicate.copyGuestsHint')}
            </Text>
          </View>
        </Pressable>
      )}
    </FocusedScreen>
  );
}

function Listed({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <View>
      <SectionHead title={title} />
      {items.map((item) => (
        <Text key={item} size={15} weight="medium" style={styles.bullet}>
          {`• ${item}`}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  title: { letterSpacing: 22 * -0.015, lineHeight: 22 * 1.2 },
  bullet: { lineHeight: 15 * 1.45 },
  lines: { lineHeight: 15 * 1.45 },
  label: { lineHeight: 14 * 1.3 },
  said: { lineHeight: 14 * 1.45 },
  starts: { gap: 7 },
  pair: { flexDirection: 'row', gap: tokens.spaceSm },
  box: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg, paddingVertical: 10 },
  grow: { flex: 1, minWidth: 0 },
});
