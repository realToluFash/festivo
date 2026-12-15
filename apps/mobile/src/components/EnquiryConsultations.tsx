import {
  ApiError,
  CONSULTATION_HOWS,
  CONSULTATION_LENGTHS,
  type Consultation,
  type ConsultationHow,
  type Enquiry,
  type EnquiryPerson,
} from '@soirely/api-client';
import {
  CONSULTATION_FIELDS,
  CONSULTATION_WHERE_MOST,
  type ConsultationDraft,
  type ConsultationField,
  consultationDay,
  consultationDraft,
  consultationInput,
  consultationProblems,
  consultationTimes,
  readerZoneOf,
  skippedLine,
  timezoneLabel,
} from '@soirely/domain';
import { getCalendars } from 'expo-localization';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { ledByWords } from '../kit/enquiries.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { AskLayer } from './AskLayer.tsx';
import { PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { PagePart } from './EnquiryParts.tsx';
import { SelectBox } from './EventEdits.tsx';
import { Field, FieldError, TextField } from './Field.tsx';
import { SheetBody } from './FormLayers.tsx';
import { Glyph } from './Glyph.tsx';
import { MomentBox, PickerLayer, type Picking, pick } from './MomentPick.tsx';
import { useSendingWords } from './ReadOut.tsx';
import { useBroughtIntoViewOn } from './Screen.tsx';
import { Text } from './Text.tsx';
import { ZoneChoices } from './ZoneLists.tsx';
import { useSystemBack } from './useSystemBack.ts';

const HOW_GLYPH: Record<ConsultationHow, 'pin' | 'device' | 'phone'> = {
  in_person: 'pin',
  video_call: 'device',
  phone_call: 'phone',
};

type Problems = Partial<Record<ConsultationField, string>>;

function useReaderZone(): string {
  return readerZoneOf(useSignedIn().account?.timezone);
}

function deviceZone(): string {
  return getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The part on an enquiry's page, after Assigned to (sc-31228). */
export function ConsultationsPart({
  wide,
  enquiry,
  arrived,
  onBook,
  onChange,
  onCancel,
  onTell,
}: {
  wide: boolean;
  enquiry: Enquiry;
  arrived: string | null;
  onBook: () => void;
  onChange: (consultation: Consultation) => void;
  onCancel: (consultation: Consultation) => void;
  onTell: (consultation: Consultation) => void;
}) {
  const { t } = useTranslation();
  const list = enquiry.consultations;

  return (
    <PagePart
      wide={wide}
      title={t('enquiries.consultations.title')}
      right={
        list.length > 0 ? (
          <View style={styles.count}>
            <Text size={13} weight="semibold" style={styles.secondary}>
              {String(list.length)}
            </Text>
          </View>
        ) : undefined
      }
      testID="enquiry.consultations"
    >
      {list.length === 0 ? (
        <View style={styles.none}>
          <Text size={16} weight="semibold">
            {t('enquiries.consultations.none')}
          </Text>
          {enquiry.status === 'open' && (
            <Text size={15} weight="medium" style={styles.secondary}>
              {t('enquiries.consultations.noneLine')}
            </Text>
          )}
        </View>
      ) : (
        list.map((one, index) => (
          <ConsultationRow
            key={one.id}
            consultation={one}
            first={index === 0 || one.id === arrived}
            lit={one.id === arrived}
            client={enquiry.clientName ?? ''}
            manages={enquiry.may.chooseLeader}
            onChange={() => onChange(one)}
            onCancel={() => onCancel(one)}
            onTell={() => onTell(one)}
          />
        ))
      )}
      {enquiry.may.book && (
        <View style={styles.start}>
          <SecondaryButton
            label={t('enquiries.consultations.book')}
            onPress={onBook}
            testID="consultations.book"
          />
        </View>
      )}
    </PagePart>
  );
}

/** An erased enquiry's consultations (sc-31235): day, times, how and who led each; no place, no link, nothing to change. */
export function ErasedConsultations({ wide, enquiry }: { wide: boolean; enquiry: Enquiry }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const zone = useReaderZone();
  const list = enquiry.consultations;

  if (list.length === 0) return null;

  return (
    <PagePart
      wide={wide}
      title={t('enquiries.consultations.title')}
      testID="enquiry.erased.consultations"
    >
      {list.map((one) => {
        const words = [
          consultationDay(one, locale),
          consultationTimes(one, zone, locale),
          t(`enquiries.consultations.how.${one.how}`),
          ledByWords(one.ledBy, t),
        ].filter((part) => part != null);

        return (
          <View
            key={one.id}
            style={styles.erased}
            accessible
            accessibilityLabel={words.join(', ')}
            testID={`enquiry.erased.consultation.${one.id}`}
          >
            <Text size={16} weight="semibold" accessible={false}>
              {words[0]}
            </Text>
            <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
              {words.slice(1).join(' · ')}
            </Text>
          </View>
        );
      })}
    </PagePart>
  );
}

function ConsultationRow({
  consultation,
  first,
  lit,
  client,
  manages,
  onChange,
  onCancel,
  onTell,
}: {
  consultation: Consultation;
  first: boolean;
  lit: boolean;
  client: string;
  manages: boolean;
  onChange: () => void;
  onCancel: () => void;
  onTell: () => void;
}) {
  const { t } = useTranslation();
  const { shown, read: tell } = useBroughtIntoViewOn(lit ? 1 : 0);
  const locale = dateLocale();
  const zone = useReaderZone();
  const { status, ledBy } = consultation;
  const quiet = status === 'cancelled';

  return (
    <View
      ref={shown}
      style={[styles.row, !first && styles.rule, lit && styles.lit]}
      testID={`consultations.row.${consultation.id}`}
    >
      <View style={styles.rowTop}>
        <View style={styles.grow}>
          <Text size={16} weight="semibold" style={quiet && styles.secondary}>
            {consultationDay(consultation, locale)}
          </Text>
          <Text size={16} weight="semibold" style={[styles.figures, quiet && styles.struck]}>
            {consultationTimes(consultation, zone, locale)}
          </Text>
        </View>
        {status !== 'booked' && <StatusTag status={status} />}
      </View>
      <View style={styles.inline}>
        <Glyph name={HOW_GLYPH[consultation.how]} size={17} ink={tokens.colorInk} weight={2.2} />
        <Text size={15} weight="medium" style={quiet && styles.secondary}>
          {t(`enquiries.consultations.how.${consultation.how}`)}
        </Text>
      </View>
      {consultation.where != null && (
        <Text size={15} weight="medium" style={styles.secondary}>
          {consultation.where}
        </Text>
      )}
      {consultation.link != null && (
        <Text size={15} weight="semibold" style={styles.accent}>
          {consultation.link.replace(/^https:\/\//u, '')}
        </Text>
      )}
      {ledBy != null ? (
        <Text size={15} weight="medium" style={styles.secondary}>
          {ledByWords(ledBy, t)}
        </Text>
      ) : (
        manages && (
          <View style={styles.inline}>
            <Glyph name="warn" size={17} ink={tokens.colorAttentionText} weight={2.4} />
            <Text size={15} weight="medium" style={[styles.grow, styles.attention]}>
              {`${t('enquiries.consultations.nobodyLeading')} · ${t('enquiries.consultations.nobodyLine')}`}
            </Text>
          </View>
        )
      )}
      {consultation.may.change && (
        <View style={styles.acts}>
          <QuietButton
            label={t('enquiries.consultations.change')}
            onPress={onChange}
            testID={`consultations.change.${consultation.id}`}
          />
          <SecondaryButton
            label={t('enquiries.consultations.cancelConsultation')}
            onPress={onCancel}
            testID={`consultations.cancel.${consultation.id}`}
          />
        </View>
      )}
      {consultation.told != null && (
        <View style={styles.acts}>
          <SecondaryButton
            ref={tell}
            label={t('enquiries.tell.title', { client })}
            onPress={onTell}
            testID={`tell.open.${consultation.id}`}
          />
        </View>
      )}
    </View>
  );
}

function StatusTag({ status }: { status: 'next' | 'held' | 'cancelled' }) {
  const { t } = useTranslation();
  const next = status === 'next';

  return (
    <View style={[styles.tag, next && styles.tagNext]}>
      {next ? (
        <View style={styles.dot} />
      ) : status === 'held' ? (
        <Glyph name="tick" size={13} ink={tokens.colorInk} weight={3} />
      ) : (
        <Glyph name="x" size={13} ink={tokens.colorInk} weight={3} />
      )}
      <Text size={13} weight="semibold" style={next ? styles.accent : undefined}>
        {t(`enquiries.consultations.${status}`)}
      </Text>
    </View>
  );
}

/** A Member who only leads a consultation reads the page, and is told why. */
export function LeaderReadsNotice({ enquiry }: { enquiry: Enquiry }) {
  const { t } = useTranslation();

  return (
    <View style={styles.readOnly} testID="enquiry.readsAsLeader">
      <Glyph name="eye" size={18} ink={tokens.colorInk} weight={2.2} />
      <Text size={15} weight="medium" style={styles.grow}>
        {enquiry.assignedTo == null
          ? t('enquiries.consultations.readOnlyNobody')
          : t('enquiries.consultations.readOnly', { assignee: enquiry.assignedTo.name })}
      </Text>
    </View>
  );
}

function violationsOf(error: unknown): Problems | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const found: Problems = {};

  for (const one of error.problem.violations ?? []) {
    const field = CONSULTATION_FIELDS.find((name) => name === one.propertyPath);
    if (field != null) found[field] ??= one.message;
  }

  return found;
}

/** Book a consultation and Change, in the sheet or the dock as Close as lost is. */
export function ConsultationForm({
  organisationId,
  enquiry,
  change,
  onClose,
  onDone,
  onNotOpen,
}: {
  organisationId: string;
  enquiry: Enquiry;
  change: Consultation | null;
  onClose: () => void;
  onDone: (next: Enquiry) => void;
  onNotOpen: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const now = useServerNow();
  const viewer = useSignedIn().account?.name ?? '';
  const chooses = enquiry.may.chooseLeader;
  const [draft, setDraft] = useState<ConsultationDraft>(() =>
    consultationDraft(change, enquiry.assignedTo?.membershipId ?? null, deviceZone()),
  );
  const [touched, setTouched] = useState(false);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [pressed, setPressed] = useState(false);
  const [refused, setRefused] = useState<Problems>({});
  const [saving, setSaving] = useState(false);
  const sendingWords =
    change == null ? t('enquiries.consultations.booking') : t('enquiries.consultations.saving');
  const sendingSaid = useSendingWords(saving ? sendingWords : undefined);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [people, setPeople] = useState<EnquiryPerson[]>([]);
  useSystemBack(zonesOpen, () => setZonesOpen(false));
  const local: Problems = pressed
    ? wordsOf(consultationProblems(draft, touched, now, chooses))
    : {};
  const problems: Problems = { ...refused, ...local };
  const skip = skippedLine(draft.date, draft.time, draft.timeZone, locale, t);
  const leader = change?.ledBy ?? null;

  function wordsOf(found: ReturnType<typeof consultationProblems>): Problems {
    return Object.fromEntries(
      Object.entries(found).map(([field, problem]) => [
        field,
        t(`enquiries.consultations.${problem}`, { most: CONSULTATION_WHERE_MOST }),
      ]),
    );
  }

  useEffect(() => {
    if (!chooses) return undefined;
    let current = true;
    api.enquiryAssignees(organisationId).then(
      (found) => current && setPeople(found),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [chooses, organisationId]);

  const set = (patch: Partial<ConsultationDraft>, start = false) => {
    setDraft((was) => ({ ...was, ...patch }));
    setRefused((was) => {
      const kept = { ...was };
      for (const key of Object.keys(patch)) delete kept[key as ConsultationField];
      if (start) delete kept.time;

      return kept;
    });
    if (start) setTouched(true);
  };
  const press = () => {
    if (saving) return;
    setPressed(true);
    setFailed(false);
    const checked = consultationProblems(draft, touched, now, chooses);
    if (Object.keys(checked).length > 0) {
      reportRefusal();
      return;
    }
    setSaving(true);
    const input = consultationInput(draft, chooses);
    const send =
      change == null
        ? api.bookConsultation(organisationId, enquiry.id, input)
        : api.changeConsultation(organisationId, enquiry.id, change.id, input);
    send.then(
      async (next) => {
        await sendingSaid();
        setSaving(false);
        onDone(next);
      },
      async (error: unknown) => {
        if (change == null && error instanceof ApiError && error.status === 409) {
          await sendingSaid();
          setSaving(false);
          onNotOpen();
          return;
        }
        setSaving(false);
        const found = violationsOf(error);
        if (found == null) setFailed(true);
        else {
          setRefused(found);
          reportRefusal();
        }
      },
    );
  };
  const moment = (mode: 'date' | 'time') =>
    pick(
      {
        title:
          mode === 'date'
            ? t('enquiries.consultations.date')
            : t('enquiries.consultations.startTime'),
        mode,
        field: { date: draft.date, time: draft.time },
        take: (next) => set(next, true),
      },
      setPicking,
    );
  const choices = leaderChoices(people, leader, enquiry.assignedTo);

  return (
    <View style={styles.fill}>
      <SheetBody
        title={
          change == null
            ? t('enquiries.consultations.bookTitle')
            : t('enquiries.consultations.changeTitle')
        }
        close={t('enquiries.consultations.cancel')}
        onClose={onClose}
        closeTestID="consultations.form.close"
      >
        <Text size={15} weight="medium" style={styles.secondary}>
          {enquiry.clientName}
        </Text>
        {failed && (
          <FieldError
            message={
              change == null
                ? t('enquiries.consultations.notBooked')
                : t('enquiries.consultations.notSaved')
            }
          />
        )}
        <View style={styles.pair}>
          <View style={styles.grow}>
            <Field
              label={t('enquiries.consultations.date')}
              error={problems.date}
              errorAttempt={errorAttempt}
            >
              <MomentBox
                label={t('enquiries.consultations.date')}
                mode="date"
                value={draft.date}
                locale={locale}
                wrong={problems.date != null}
                line={problems.date ?? null}
                onPress={() => moment('date')}
                testID="consultations.form.date"
              />
            </Field>
          </View>
          <View style={styles.grow}>
            <Field
              label={t('enquiries.consultations.startTime')}
              error={problems.time}
              errorAttempt={errorAttempt}
            >
              <MomentBox
                label={t('enquiries.consultations.startTime')}
                mode="time"
                value={draft.time}
                locale={locale}
                wrong={problems.time != null}
                line={problems.time ?? null}
                onPress={() => moment('time')}
                testID="consultations.form.time"
              />
            </Field>
          </View>
        </View>
        {skip != null && problems.time == null && (
          <View style={styles.skip}>
            <Glyph name="info" size={17} ink={tokens.colorInk} weight={2.2} />
            <Text size={15} weight="medium" style={styles.grow}>
              {skip}
            </Text>
          </View>
        )}
        <Field label={t('enquiries.consultations.length')}>
          <Chips
            items={CONSULTATION_LENGTHS.map((one) => ({
              key: String(one),
              title: t(`enquiries.consultations.lengths.${one}`),
            }))}
            on={String(draft.minutes)}
            onPick={(key) => set({ minutes: Number(key) })}
            testID="consultations.form.length"
          />
        </Field>
        <Field label={t('enquiries.consultations.timeZone')}>
          <SelectBox
            label={t('enquiries.consultations.timeZone')}
            value={timezoneLabel(draft.timeZone)}
            expanded={zonesOpen}
            onPress={() => setZonesOpen(!zonesOpen)}
            testID="consultations.form.zone"
          />
        </Field>
        {zonesOpen && (
          <ZoneChoices
            held={draft.timeZone}
            value={draft.timeZone}
            onPick={(timeZone) => {
              set({ timeZone }, true);
              setZonesOpen(false);
            }}
            testID="consultations.form.zone"
          />
        )}
        <Field label={t('enquiries.consultations.howLabel')}>
          <Chips
            items={CONSULTATION_HOWS.map((how) => ({
              key: how,
              title: t(`enquiries.consultations.how.${how}`),
              glyph: HOW_GLYPH[how],
            }))}
            on={draft.how}
            onPick={(how) => set({ how })}
            testID="consultations.form.how"
          />
        </Field>
        {draft.how === 'in_person' && (
          <Field
            label={t('enquiries.consultations.where')}
            pill={t('enquiries.consultations.optional')}
            error={problems.where}
            errorAttempt={errorAttempt}
            help={t('enquiries.consultations.count', {
              typed: [...draft.where].length,
              most: CONSULTATION_WHERE_MOST,
            })}
          >
            <TextField
              accessibilityLabel={t('enquiries.consultations.where')}
              value={draft.where}
              onChangeText={(where) => set({ where })}
              multiline
              wrong={problems.where != null}
              testID="consultations.form.where"
            />
          </Field>
        )}
        {draft.how === 'video_call' && (
          <Field
            label={t('enquiries.consultations.link')}
            pill={t('enquiries.consultations.optional')}
            error={problems.link}
            errorAttempt={errorAttempt}
            help={t('enquiries.consultations.linkHint')}
          >
            <TextField
              accessibilityLabel={t('enquiries.consultations.link')}
              value={draft.link}
              onChangeText={(link) => set({ link })}
              keyboardType="url"
              autoCapitalize="none"
              placeholder={t('enquiries.consultations.linkPlaceholder')}
              wrong={problems.link != null}
              testID="consultations.form.link"
            />
          </Field>
        )}
        {draft.how === 'phone_call' && (
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('enquiries.consultations.phoneNothing')}
          </Text>
        )}
        {chooses ? (
          <Field
            label={t('enquiries.consultations.ledByLabel')}
            error={problems.ledBy}
            errorAttempt={errorAttempt}
          >
            <Chips
              items={choices.map((one) => ({
                key: one.membershipId,
                title: one.you
                  ? t('enquiries.consultations.ledByYou', { name: one.name })
                  : one.name,
              }))}
              on={draft.ledBy}
              onPick={(ledBy) => set({ ledBy })}
              testID="consultations.form.ledBy"
            />
          </Field>
        ) : (
          <Field
            label={t('enquiries.consultations.ledByLabel')}
            help={
              change == null
                ? t('enquiries.consultations.ledByMemberLine')
                : t('enquiries.consultations.ledByKeptLine')
            }
          >
            <Text size={16} weight="semibold">
              {change == null
                ? t('enquiries.consultations.ledByYou', { name: viewer })
                : leader == null
                  ? t('enquiries.consultations.nobodyLeading')
                  : leader.you
                    ? t('enquiries.consultations.ledByYou', { name: leader.name })
                    : leader.name}
            </Text>
          </Field>
        )}
        <PrimaryButton
          label={
            failed
              ? t('enquiries.consultations.tryAgain')
              : change == null
                ? t('enquiries.consultations.bookIt')
                : t('enquiries.consultations.saveChanges')
          }
          busyLabel={sendingWords}
          busy={saving}
          onPress={press}
          testID="consultations.form.go"
        />
      </SheetBody>
      {picking != null && (
        <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
      )}
    </View>
  );
}

/** The assignee first when there is one, and the leader kept even when no longer listed. */
function leaderChoices(
  people: readonly EnquiryPerson[],
  leader: EnquiryPerson | null,
  assignee: EnquiryPerson | null,
): EnquiryPerson[] {
  const listed = [...people];
  for (const held of [leader, assignee]) {
    if (held != null && !listed.some((one) => one.membershipId === held.membershipId))
      listed.unshift(held);
  }
  if (assignee == null) return listed;

  return [
    ...listed.filter((one) => one.membershipId === assignee.membershipId),
    ...listed.filter((one) => one.membershipId !== assignee.membershipId),
  ];
}

/** Cancel consultation's question; it stays on the enquiry, marked Cancelled. */
export function CancelConsultationAsk({
  organisationId,
  enquiry,
  consultation,
  onKeep,
  onDone,
}: {
  organisationId: string;
  enquiry: Enquiry;
  consultation: Consultation;
  onKeep: () => void;
  onDone: (next: Enquiry) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const zone = useReaderZone();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <AskLayer
      title={t('enquiries.consultations.cancelTitle')}
      line={t('enquiries.consultations.cancelLine', {
        day: consultationDay(consultation, locale),
        time: consultationTimes(consultation, zone, locale),
      })}
      keep={{ label: t('enquiries.consultations.keepIt'), off: busy, testID: 'consultations.keep' }}
      confirm={{
        label: t('enquiries.consultations.cancelIt'),
        removes: true,
        busy: busy ? t('enquiries.consultations.saving') : undefined,
        busyWords: t('enquiries.consultations.saving'),
        testID: 'consultations.cancelIt',
      }}
      failed={failed ? t('enquiries.consultations.notCancelled') : null}
      onKeep={onKeep}
      onConfirm={(sendingSaid) => {
        if (busy) return;
        setBusy(true);
        setFailed(false);
        api.cancelConsultation(organisationId, enquiry.id, consultation.id).then(
          async (next) => {
            await sendingSaid();
            setBusy(false);
            onDone(next);
          },
          () => {
            setBusy(false);
            setFailed(true);
          },
        );
      }}
      testID="consultations.cancelAsk"
    />
  );
}

export function Chips<Key extends string>({
  items,
  on,
  onPick,
  testID,
}: {
  items: readonly { key: Key; title: string; glyph?: 'pin' | 'device' | 'phone' }[];
  on: Key | null;
  onPick: (key: Key) => void;
  testID: string;
}) {
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {items.map((one) => {
        const lit = one.key === on;

        return (
          <Pressable
            key={one.key}
            onPress={() => onPick(one.key)}
            style={[styles.chip, lit && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: lit }}
            testID={`${testID}.${one.key}`}
          >
            {lit && <Glyph name="tick" size={14} ink={tokens.colorAccentText} weight={2.8} />}
            {one.glyph != null && (
              <Glyph
                name={one.glyph}
                size={16}
                ink={lit ? tokens.colorAccentText : tokens.colorInk}
                weight={2.2}
              />
            )}
            <Text size={15} weight="semibold" style={lit ? styles.accent : undefined}>
              {one.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  start: { alignItems: 'flex-start' },
  erased: {
    gap: 2,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  attention: { color: tokens.colorAttentionText },
  figures: { fontVariant: ['tabular-nums'] },
  struck: { color: tokens.colorInkSecondary, textDecorationLine: 'line-through' },
  readOnly: {
    flexDirection: 'row',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorNeutralFill,
  },
  count: {
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: 2,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorNeutralFill,
  },
  none: { gap: 4 },
  row: { gap: 6, paddingVertical: tokens.spaceMd },
  rule: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  lit: {
    marginHorizontal: -tokens.spaceMd,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 2,
    borderColor: tokens.colorAccent,
  },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  inline: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceMd },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorNeutralFill,
  },
  tagNext: { backgroundColor: tokens.colorAccentTint },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  skip: {
    flexDirection: 'row',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
});
