import {
  DECLINE_REASON_MAX,
  type FloorRead,
  type FloorTable,
  type Freshness,
  type GuestRequestRead,
  REQUEST_KINDS,
  REQUEST_WORDS_MAX,
  type RequestField,
  type RequestAction,
  type RequestForm,
  closedRequestsAt,
  formatTimeOfDay,
  missingRequestFields,
  openRequestsAt,
  ownerLine,
  requestActions,
  takeAttempt,
  typedWithin,
  visibleLength,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { dateLocale } from '../i18n/index.ts';
import {
  type RequestLine,
  closedWords,
  refusalWords,
  routeWords,
} from '../kit/floorRequestWords.ts';
import type { RequestAdded, RequestClosing } from '../kit/useFloor.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Field, TextField, focusRefused } from './Field.tsx';
import { Glyph } from './Glyph.tsx';
import { AboveKeyboardView } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { type TextHandle, Text } from './Text.tsx';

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
    ? t('service.floor.requests.asOf', {
        line,
        time: formatTimeOfDay(freshness.asOf, dateLocale()),
      })
    : line;
}

/** A table's requests at the top of its view, under its flagged guests (sc-4023), then Closed at this table (sc-105569). */
export function RequestsPart({
  read,
  table,
  freshness,
  phone,
  lines,
  addRef,
  onAdd,
  onTake,
  onDone,
  onDecline,
  onRefused,
}: {
  read: FloorRead;
  table: FloorTable;
  freshness: Freshness;
  phone: boolean;
  /** The refusal a card or the add button shows, by the request's id or "add". */
  lines: Readonly<Record<string, RequestLine>>;
  /** Add request, where focus goes back to once the form has gone. */
  addRef: RefObject<ViewInstance | null>;
  onAdd: () => void;
  onTake: (request: GuestRequestRead) => void;
  onDone: (request: GuestRequestRead) => void;
  onDecline: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  onRefused: (request: GuestRequestRead, line: RequestLine) => void;
}) {
  const { t } = useTranslation();
  const open = openRequestsAt(read, table.key);
  const closed = closedRequestsAt(read, table.key);
  const shownOpen = [...open, ...closed.filter((one) => lines[one.id] === 'notClosed')];
  const now = new Date();
  const locale = dateLocale();
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonWrong, setReasonWrong] = useState(false);
  const reasonRef = useRef<TextInputInstance | null>(null);
  const declineRefs = useRef(new Map<string, ViewInstance | null>());

  useEffect(() => {
    if (declining != null) moveScreenReaderFocus(reasonRef.current);
  }, [declining]);

  function openDecline(request: GuestRequestRead): void {
    if (takeAttempt(freshness) === 'offline') {
      onRefused(request, 'offline');

      return;
    }
    setDeclining(request.id);
    setReason('');
    setReasonWrong(false);
  }

  function keep(request: GuestRequestRead): void {
    setDeclining(null);
    moveScreenReaderFocus(declineRefs.current.get(request.id) ?? null);
  }

  async function sendDecline(request: GuestRequestRead): Promise<void> {
    const answer = await onDecline(request, reason);
    if (answer === 'blank') {
      setReasonWrong(true);
      focusRefused(reasonRef);

      return;
    }
    if (answer !== 'offline' && answer !== 'failed') setDeclining(null);
  }

  return (
    <>
      <View style={styles.part} testID="floor.requests">
        <View style={styles.head}>
          <Text size={20} weight="bold" accessibilityRole="header">
            {t('service.floor.requests.title')}
          </Text>
          <OpenChip count={open.length} />
          <View style={styles.grow} />
          <SecondaryButton
            label={t('service.floor.requests.add')}
            tall={phone}
            ref={addRef}
            onPress={onAdd}
            testID="floor.requests.add"
          />
        </View>
        {lines.add != null && (
          <Text size={14} weight="semibold" accessibilityRole="alert" style={styles.refusal}>
            {t('service.floor.requests.offlineAdd')}
          </Text>
        )}
        {shownOpen.length === 0 && (
          <Text size={15} style={styles.secondary} testID="floor.requests.none">
            {t('service.floor.requests.none')}
          </Text>
        )}
        {shownOpen.map((request) => {
          const refusal = refusalWords(t, request, lines[request.id], locale);
          if (request.closed != null)
            return (
              <View
                key={request.id}
                accessibilityRole="alert"
                style={styles.warn}
                testID={`floor.request.first.${request.id}`}
              >
                <Glyph name="warn" ink={tokens.colorAttentionText} />
                <View style={styles.grow}>
                  <Text size={16} weight="semibold">
                    {refusal}
                  </Text>
                  <Text size={14} style={styles.secondary}>
                    {request.words}
                  </Text>
                </View>
              </View>
            );

          return (
            <View key={request.id} style={styles.card} testID={`floor.request.${request.id}`}>
              <Text size={13} weight="semibold" style={styles.kicker}>
                {request.seat == null
                  ? t(`service.floor.requests.kinds.${request.kind}`)
                  : t('service.floor.requests.seatOf', {
                      kind: t(`service.floor.requests.kinds.${request.kind}`),
                      seat: request.seat,
                    })}
              </Text>
              <Text size={18} weight="bold">
                {request.words}
              </Text>
              <Text size={14} weight="medium" style={styles.secondary}>
                {ownerWords(t, request, read, freshness, now)}
              </Text>
              {refusal != null && (
                <View accessibilityRole="alert" style={styles.warn}>
                  <Glyph name="warn" ink={tokens.colorAttentionText} />
                  <Text size={15} weight="semibold" style={styles.grow}>
                    {refusal}
                  </Text>
                </View>
              )}
              {declining === request.id ? (
                <AboveKeyboardView style={styles.decline}>
                  <Field
                    label={t('service.floor.requests.reason')}
                    error={reasonWrong ? t('service.floor.requests.sayWhy') : null}
                  >
                    <TextField
                      accessibilityLabel={t('service.floor.requests.reason')}
                      ref={reasonRef}
                      value={reason}
                      onChangeText={(typed) => {
                        const next = typedWithin(reason, typed, DECLINE_REASON_MAX);
                        setReason(next);
                        if (next.trim() !== '') setReasonWrong(false);
                      }}
                      wrong={reasonWrong}
                      testID={`floor.request.reason.${request.id}`}
                    />
                  </Field>
                  <View style={styles.buttons}>
                    <SecondaryButton
                      label={t('service.floor.requests.keep')}
                      tall={phone}
                      onPress={() => keep(request)}
                      testID={`floor.request.keep.${request.id}`}
                    />
                    <PrimaryButton
                      label={t('service.floor.requests.declineSend')}
                      onPress={() => void sendDecline(request)}
                      testID={`floor.request.declineSend.${request.id}`}
                    />
                  </View>
                </AboveKeyboardView>
              ) : (
                <RequestButtons
                  request={request}
                  phone={phone}
                  onTake={() => onTake(request)}
                  onDone={() => onDone(request)}
                  onDecline={() => openDecline(request)}
                  declineRef={(node) => declineRefs.current.set(request.id, node)}
                />
              )}
            </View>
          );
        })}
      </View>
      {closed.length > 0 && (
        <View style={styles.part} testID="floor.requests.closed">
          <Text size={17} weight="bold" accessibilityRole="header">
            {t('service.floor.requests.closedTitle')}
          </Text>
          {closed.map((request, at) => (
            <View
              key={request.id}
              style={[styles.closed, at > 0 && styles.sep]}
              testID={`floor.request.closed.${request.id}`}
            >
              <Glyph
                name={request.closed?.outcome === 'done' ? 'tick' : 'x'}
                ink={tokens.colorInkSecondary}
                size={16}
              />
              <View style={styles.grow}>
                <Text size={15} weight="semibold">
                  {request.words}
                </Text>
                <Text size={14} style={styles.secondary}>
                  {closedWords(t, request, locale)}
                </Text>
                {request.closed?.reason != null && (
                  <Text size={14} style={styles.secondary}>
                    {t('service.floor.requests.reasonLine', { reason: request.closed.reason })}
                  </Text>
                )}
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

/** "{n} open" as the demo's chip: a request bubble while any is open, a tick at none. */
function OpenChip({ count }: { count: number }) {
  const { t } = useTranslation();
  const ink = count > 0 ? tokens.colorAttentionText : tokens.colorAccentText;

  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: count > 0 ? tokens.colorAttentionTint : tokens.colorAccentTint },
      ]}
      testID="floor.requests.count"
    >
      <Glyph name={count > 0 ? 'request' : 'tick'} size={13} ink={ink} />
      <Text size={13} weight="semibold" style={{ color: ink }} numberOfLines={1}>
        {t('service.floor.requests.open', { count })}
      </Text>
    </View>
  );
}

/** A card's buttons, as the API allows them: the first is the primary unless it is Decline. */
function RequestButtons({
  request,
  phone,
  onTake,
  onDone,
  onDecline,
  declineRef,
}: {
  request: GuestRequestRead;
  phone: boolean;
  onTake: () => void;
  onDone: () => void;
  onDecline: () => void;
  declineRef: (node: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const actions = requestActions(request);
  if (actions.length === 0) return null;
  const press: Record<RequestAction, () => void> = {
    take: onTake,
    done: onDone,
    decline: onDecline,
  };

  return (
    <View style={styles.buttons}>
      {actions.map((action, at) =>
        at === 0 && action !== 'decline' ? (
          <PrimaryButton
            key={action}
            label={t(`service.floor.requests.${action}`)}
            onPress={press[action]}
            testID={`floor.request.${action}.${request.id}`}
          />
        ) : (
          <SecondaryButton
            key={action}
            label={t(`service.floor.requests.${action}`)}
            tall={phone}
            ref={action === 'decline' ? declineRef : undefined}
            onPress={press[action]}
            testID={`floor.request.${action}.${request.id}`}
          />
        ),
      )}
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
  docked,
  form,
  onForm,
}: {
  read: FloorRead;
  table: FloorTable;
  tableName: string;
  phone: boolean;
  /** Beside the table on a tablet held sideways, where no sheet moves the screen reader in. */
  docked: boolean;
  onSend: (form: RequestForm) => Promise<RequestAdded>;
  onCancel: () => void;
  /** Whether the add was refused for want of a connection. */
  offline: boolean;
  /** Held by the screen, so a turn between the docked panel and the sheet keeps what was typed. */
  form: RequestForm;
  onForm: (form: RequestForm) => void;
}) {
  const { t, i18n } = useTranslation();
  const [wrong, setWrong] = useState<RequestField[]>([]);
  const [failed, setFailed] = useState(false);
  const wordsRef = useRef<TextInputInstance | null>(null);
  const kindRef = useRef<ViewInstance | null>(null);
  const head = useRef<TextHandle | null>(null);
  useEffect(() => {
    if (!docked) return;
    const timer = setTimeout(() => moveScreenReaderFocus(head.current), 300);

    return () => clearTimeout(timer);
  }, [docked]);
  const set = (next: Partial<RequestForm>) => {
    onForm({ ...form, ...next });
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
      <Text ref={head} size={22} weight="bold" accessibilityRole="header">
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
        {routeWords(t, read, table, form, i18n.language)}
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
      {on && <Glyph name="tick" size={14} ink={tokens.colorAccentText} />}
      <Text size={15} weight="semibold">
        {word}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  part: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  chip: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  kicker: { color: tokens.colorInkSecondary, letterSpacing: 0.4 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm, alignItems: 'center' },
  secondary: { color: tokens.colorInkSecondary },
  refusal: { color: tokens.colorBrokenText },
  grow: { flex: 1 },
  decline: { gap: tokens.spaceSm },
  warn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
  },
  closed: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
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
    gap: 6,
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
