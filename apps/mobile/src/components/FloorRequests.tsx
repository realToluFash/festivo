import {
  type FloorRead,
  type FloorTable,
  type Freshness,
  type GuestRequestRead,
  REQUEST_KINDS,
  REQUEST_WORDS_MAX,
  type RequestField,
  type RequestForm,
  EMPTY_REQUEST_FORM,
  missingRequestFields,
  ownerLine,
  visibleLength,
  requestsAt,
  routeLine,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { type RefObject, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { dateLocale } from '../i18n/index.ts';
import type { RequestAdded } from '../kit/useFloor.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Field, TextField, focusRefused } from './Field.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';

function clock(at: Date): string {
  return at.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** The line a request's owner reads as: nobody, you, somebody, or the lead's for a moment; "as of" when the device has no connection (sc-4028). */
export function ownerWords(
  t: TFunction,
  request: GuestRequestRead,
  read: FloorRead,
  freshness: Freshness,
  now: Date,
): string {
  const owner = ownerLine(request, read, freshness, now);
  const line =
    owner.kind === 'lead'
      ? t('service.floor.requests.lead', { lead: owner.lead ?? '', minutes: owner.minutes })
      : t(`service.floor.requests.${owner.kind}`, {
          name: owner.kind === 'other' ? owner.name : '',
          minutes: owner.minutes,
        });

  return freshness.state === 'noConnection' && freshness.asOf != null
    ? t('service.floor.requests.asOf', { line, time: clock(freshness.asOf) })
    : line;
}

export function routeWords(
  t: TFunction,
  read: FloorRead,
  table: FloorTable,
  form: RequestForm,
): string {
  const route = routeLine(read, table, form.kind);
  if (route.kind === 'section')
    return t('service.floor.requests.toSection', {
      section: route.section,
      people: route.people.join(', '),
    });
  if (route.kind === 'moment')
    return t('service.floor.requests.toLeadOnly', { lead: route.lead ?? '' });

  return t('service.floor.requests.toLead', {
    lead: route.lead ?? '',
    section: route.section ?? '',
  });
}

/** A table's requests at the top of its view, under its flagged guests (sc-4023). */
export function RequestsPart({
  read,
  table,
  freshness,
  phone,
  lines,
  onAdd,
  onTake,
}: {
  read: FloorRead;
  table: FloorTable;
  freshness: Freshness;
  phone: boolean;
  /** The refusal a card or the add button shows, by the request's id or "add". */
  lines: Readonly<Record<string, 'offline' | 'notTaken'>>;
  onAdd: () => void;
  onTake: (request: GuestRequestRead) => void;
}) {
  const { t } = useTranslation();
  const requests = requestsAt(read, table.key);
  const now = new Date();

  return (
    <View style={styles.part} testID="floor.requests">
      <View style={styles.head}>
        <Text size={15} weight="bold" style={styles.secondary} accessibilityRole="header">
          {t('service.floor.requests.title')}
        </Text>
        <Text size={14} weight="semibold" style={styles.secondary} testID="floor.requests.count">
          {t('service.floor.requests.open', { count: requests.length })}
        </Text>
      </View>
      {requests.map((request) => (
        <View key={request.id} style={styles.card} testID={`floor.request.${request.id}`}>
          <Text size={15} weight="bold">
            {request.seat == null
              ? t(`service.floor.requests.kinds.${request.kind}`)
              : t('service.floor.requests.seatOf', {
                  kind: t(`service.floor.requests.kinds.${request.kind}`),
                  seat: request.seat,
                })}
          </Text>
          <Text size={16}>{request.words}</Text>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {ownerWords(t, request, read, freshness, now)}
          </Text>
          {lines[request.id] != null && (
            <Text size={14} weight="semibold" accessibilityRole="alert" style={styles.refusal}>
              {lines[request.id] === 'offline'
                ? t('service.floor.requests.offlineTake')
                : takenLine(t, request)}
            </Text>
          )}
          {request.canTake && (
            <SecondaryButton
              label={t('service.floor.requests.take')}
              tall={phone}
              onPress={() => onTake(request)}
              testID={`floor.request.take.${request.id}`}
            />
          )}
        </View>
      ))}
      {lines.add != null && (
        <Text size={14} weight="semibold" accessibilityRole="alert" style={styles.refusal}>
          {t('service.floor.requests.offlineAdd')}
        </Text>
      )}
      <SecondaryButton
        label={t('service.floor.requests.add')}
        tall={phone}
        onPress={onAdd}
        testID="floor.requests.add"
      />
    </View>
  );
}

/** Add request (sc-4023): who asked, a kind, the words, and the line saying where it goes. Nothing is sent with a field missing. */
export function AddRequestForm({
  read,
  table,
  tableName,
  phone,
  onSend,
  onCancel,
  offline,
}: {
  read: FloorRead;
  table: FloorTable;
  tableName: string;
  phone: boolean;
  onSend: (form: RequestForm) => Promise<RequestAdded>;
  onCancel: () => void;
  /** Whether the add was refused for want of a connection. */
  offline: boolean;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<RequestForm>(EMPTY_REQUEST_FORM);
  const [wrong, setWrong] = useState<RequestField[]>([]);
  const [failed, setFailed] = useState(false);
  const wordsRef = useRef<TextInputInstance | null>(null);
  const kindRef = useRef<ViewInstance | null>(null);
  const set = (next: Partial<RequestForm>) => {
    setForm({ ...form, ...next });
    if ('kind' in next) setWrong((was) => was.filter((field) => field !== 'kind'));
    if (next.words?.trim()) setWrong((was) => was.filter((field) => field !== 'words'));
  };
  const hasError = (field: RequestField) => wrong.includes(field);

  async function send(): Promise<void> {
    setFailed(false);
    const missing = missingRequestFields(form);
    if (missing.length > 0) {
      setWrong(missing);
      if (missing[0] === 'kind') moveScreenReaderFocus(kindRef.current);
      if (missing[0] === 'words') focusRefused(wordsRef);

      return;
    }
    const answer = await onSend(form);
    if (answer.kind === 'failed') setFailed(true);
  }

  const seatChoices = [
    { seat: null, label: t('service.floor.requests.wholeTable'), id: 'table' },
    ...table.guests.map((guest) => ({
      seat: String(guest.seat),
      label: t('service.floor.seat', { seat: guest.seat }),
      id: String(guest.seat),
    })),
  ];

  return (
    <View style={styles.form} testID="floor.requests.form">
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('service.floor.requests.formTitle', { table: tableName })}
      </Text>
      <Field
        label={t('service.floor.requests.kind')}
        error={hasError('kind') ? t('service.floor.requests.chooseKind') : null}
      >
        <View style={styles.choices} accessibilityRole="radiogroup">
          {REQUEST_KINDS.map((kind, at) => (
            <Choice
              key={kind}
              ref={at === 0 ? kindRef : undefined}
              word={t(`service.floor.requests.kinds.${kind}`)}
              on={form.kind === kind}
              phone={phone}
              onPress={() => set({ kind })}
              testID={`floor.requests.kind.${kind}`}
            />
          ))}
        </View>
      </Field>
      <Field label={t('service.floor.requests.who')}>
        <View style={styles.choices} accessibilityRole="radiogroup">
          {seatChoices.map((choice) => (
            <Choice
              key={choice.id}
              word={choice.label}
              on={form.seat === choice.seat}
              phone={phone}
              onPress={() => set({ seat: choice.seat })}
              testID={`floor.requests.who.${choice.id}`}
            />
          ))}
        </View>
      </Field>
      <Field
        label={t('service.floor.requests.words')}
        error={hasError('words') ? t('service.floor.requests.sayWhat') : null}
        help={t('service.floor.requests.wordsCount', {
          count: visibleLength(form.words),
          max: REQUEST_WORDS_MAX,
        })}
      >
        <TextField
          accessibilityLabel={t('service.floor.requests.words')}
          ref={wordsRef}
          value={form.words}
          onChangeText={(words) => set({ words })}
          multiline
          wrong={hasError('words')}
          testID="floor.requests.words"
        />
      </Field>
      <Text size={14} style={styles.secondary} testID="floor.requests.route">
        {routeWords(t, read, table, form)}
      </Text>
      {(offline || failed) && (
        <Text size={14} weight="semibold" accessibilityRole="alert" style={styles.refusal}>
          {offline ? t('service.floor.requests.offlineAdd') : t('service.floor.requests.failed')}
        </Text>
      )}
      <View style={phone ? styles.stacked : styles.row}>
        {!phone && (
          <SecondaryButton
            label={t('service.floor.cancel')}
            paired
            onPress={onCancel}
            testID="floor.requests.cancel"
          />
        )}
        <PrimaryButton
          label={t('service.floor.requests.add')}
          paired={!phone}
          onPress={() => void send()}
          testID="floor.requests.send"
        />
        {phone && (
          <SecondaryButton
            label={t('service.floor.cancel')}
            stacked
            onPress={onCancel}
            testID="floor.requests.cancel"
          />
        )}
      </View>
    </View>
  );
}

function Choice({
  word,
  on,
  phone,
  onPress,
  testID,
  ref,
}: {
  ref?: RefObject<ViewInstance | null> | undefined;
  word: string;
  on: boolean;
  phone: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[styles.choice, phone && styles.phoneHit, on && styles.choiceOn]}
      testID={testID}
    >
      <Text size={15} weight="semibold">
        {word}
      </Text>
    </Pressable>
  );
}

export function takenLine(t: TFunction, request: GuestRequestRead | undefined): string | null {
  if (request?.takenBy == null || request.takenAt == null) return null;

  return t('service.floor.requests.notTaken', {
    name: request.takenBy.name,
    time: clock(new Date(request.takenAt)),
  });
}

const styles = StyleSheet.create({
  part: { gap: tokens.spaceSm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  secondary: { color: tokens.colorInkSecondary },
  refusal: { color: tokens.colorBrokenText },
  card: {
    gap: 4,
    padding: tokens.spaceLg,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
  },
  form: { gap: tokens.spaceLg, paddingBottom: tokens.spaceLg },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  choice: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: 16,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
    flexDirection: 'row',
    alignItems: 'center',
  },
  choiceOn: {
    borderColor: tokens.colorAccent,
    borderWidth: 2,
    backgroundColor: tokens.colorAccentTint,
  },
  phoneHit: { minHeight: tokens.sizeHitPhonePrimary },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceSm },
  stacked: { gap: tokens.spaceSm },
});
