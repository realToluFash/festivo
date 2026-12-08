import { ApiError, type DueNowEvent, type DueNowRow } from '@soirely/api-client';
import { minorMoney, paymentRefusal } from '@soirely/domain';
import { type Href, router } from 'expo-router';
import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { ageWords, asOfTime } from '../../kit/budgetAge.ts';
import { dayWords, staleOf } from '../../kit/budgetView.ts';
import { EVENT_AREA, OPENS_DUE } from '../../kit/eventNav.ts';
import { failureWords, refusalWords, undoFailure } from '../../kit/markPaid.ts';
import {
  duePaymentOf,
  monthDay,
  reminderRowState,
  reminderSettled,
  stillMarked,
  withPaid,
} from '../../kit/reminderDue.ts';
import { type ReminderDueSeen, useReminderDue } from '../../kit/useReminderDue.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { tokens } from '../../theme/tokens.ts';
import { readOut } from '../ReadOut.tsx';
import type { ScreenReaderTarget } from '../screenReaderFocus.ts';
import { Sheet } from '../Sheet.tsx';
import { FocusedScreen, Line, RowList, RowShapes, ShapeMark, TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import {
  AlertBox,
  InfoLine,
  MoneyRow,
  OverdueTag,
  PlanLine,
  Strip,
  UndoMark,
} from './BudgetParts.tsx';
import { FormBody, PadForm } from './DueNow.tsx';
import { type MarkCommon, type MarkOpen, type MarkSent, SheetHead } from './MarkPaid.tsx';

type Opener = RefObject<ScreenReaderTarget | null>;

interface Marking extends MarkOpen {
  event: DueNowEvent;
}

/** What one tap on a row did: a refusal's words under it, or an Undo that did not go through. */
type Said = Readonly<Record<string, string>>;

/** A payment reminder's Due now in the app (sc-102309): the payments it named, as they are now, each paid in one tap, and no total. Nothing read here stays on the device once it closes. */
export function ReminderDueNow({
  reminderId,
  kind,
  now,
  onClose,
}: {
  reminderId: string;
  kind: LayoutKind;
  now: Date;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { seen, read, answered } = useReminderDue(reminderId);
  const [markedHere, setMarkedHere] = useState<ReadonlySet<string>>(new Set());
  const [refused, setRefused] = useState<Said>({});
  const [undoFailed, setUndoFailed] = useState<Said>({});
  const [planGone, setPlanGone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<Marking | null>(null);
  const [opener] = useState<Opener>(() => ({ current: null }));
  const sending = form?.phase === 'sending';

  const shown = seen.kind === 'shown' ? seen : null;
  if (shown != null && shown.live && !shown.getting) {
    const kept = stillMarked(shown.sheet, markedHere);
    if (kept !== markedHere) setMarkedHere(kept);
  }
  const readOnly = shown == null || shown.sheet.readOnly || planGone;
  const can = shown != null && shown.live && !readOnly;

  const currencyName = (event: DueNowEvent) =>
    new Intl.DisplayNames([locale], { type: 'currency' }).of(event.currency) ?? event.currency;
  const forget = (from: Said, id: string): Said => {
    const kept = { ...from };
    delete kept[id];
    return kept;
  };

  const marked = (row: DueNowRow, event: DueNowEvent, sent: MarkSent) => {
    setMarkedHere((was) => new Set([...was, row.paymentId]));
    setRefused((was) => forget(was, row.paymentId));
    setUndoFailed((was) => forget(was, row.paymentId));
    answered((sheet) =>
      withPaid(sheet, row.paymentId, {
        amount: sent.amount,
        paidOn: sent.paidOn,
        reference: sent.reference === '' ? null : sent.reference,
        at: new Date().toISOString(),
        by: null,
        difference: '0',
      }),
    );
    readOut(
      t('eventBudget.mark.saved', {
        amount: minorMoney(sent.amount, event.currency, locale),
        day: dayWords(sent.paidOn, locale, true),
      }),
    );
    read();
  };

  const refuse = (row: DueNowRow, event: DueNowEvent, error: unknown): string => {
    const refusal = paymentRefusal(error instanceof ApiError ? error : null);
    if (refusal === 'plan') setPlanGone(true);
    if (refusal != null) read();

    return refusal == null
      ? failureWords(t, error)
      : refusalWords(t, refusal, error, currencyName(event));
  };

  const paid = (row: DueNowRow, event: DueNowEvent) => {
    const payment = row.payment;
    if (!can || busy != null || payment == null) return;
    const sent = { amount: payment.amount, paidOn: event.today, reference: '' };
    setBusy(row.paymentId);
    setRefused((was) => forget(was, row.paymentId));
    api.markPaid(event.id, row.paymentId, { ...sent, currency: event.currency }).then(
      () => {
        setBusy(null);
        marked(row, event, sent);
      },
      (error: unknown) => {
        setBusy(null);
        const words = refuse(row, event, error);
        setRefused((was) => ({ ...was, [row.paymentId]: words }));
      },
    );
  };

  const undo = (row: DueNowRow, event: DueNowEvent) => {
    if (!can || busy != null) return;
    setBusy(row.paymentId);
    api.undoPaid(event.id, row.paymentId).then(
      () => {
        setBusy(null);
        setMarkedHere((was) => new Set([...was].filter((id) => id !== row.paymentId)));
        setUndoFailed((was) => forget(was, row.paymentId));
        answered((sheet) => withPaid(sheet, row.paymentId, null));
        readOut(t('eventBudget.mark.unmarked', { vendor: row.vendor, what: row.description }));
        read();
      },
      (error: unknown) => {
        setBusy(null);
        const words = undoFailure(t, error, currencyName(event));
        if (paymentRefusal(error instanceof ApiError ? error : null) === 'plan') setPlanGone(true);
        setUndoFailed((was) => ({ ...was, [row.paymentId]: words }));
        readOut(words);
      },
    );
  };

  const different = (row: DueNowRow, event: DueNowEvent) => {
    const payment = duePaymentOf(row);
    if (!can || payment == null) return;
    setForm({ payment, event, phase: 'form', refusal: null });
  };

  const onMark = (sent: MarkSent) => {
    if (form == null) return;
    const { payment, event } = form;
    const row = shown?.sheet.rows.find((one) => one.paymentId === payment.id);
    setForm({ ...form, phase: 'sending' });
    api.markPaid(event.id, payment.id, { ...sent, currency: event.currency }).then(
      () => {
        setForm(null);
        if (row != null) marked(row, event, sent);
      },
      (error: unknown) => {
        const refusal = paymentRefusal(error instanceof ApiError ? error : null);
        if (refusal == null) {
          setForm({ ...form, phase: 'form', refusal: failureWords(t, error) });
          return;
        }
        if (refusal === 'plan') setPlanGone(true);
        setForm({
          ...form,
          phase: 'refused',
          refusal: refusalWords(t, refusal, error, currencyName(event)),
        });
        read();
      },
    );
  };

  const closeForm = sending ? () => undefined : () => setForm(null);
  const markCommon: MarkCommon | null =
    form == null
      ? null
      : {
          eventName: form.event.name,
          currency: form.event.currency,
          today: form.event.today,
          locale,
          onClose: () => setForm(null),
          onMark,
        };

  const body = (
    <DueBody
      seen={seen}
      now={now}
      locale={locale}
      markedHere={markedHere}
      refused={refused}
      undoFailed={undoFailed}
      readOnly={readOnly}
      can={can}
      on={{ paid, undo, different, retry: read }}
    />
  );

  if (kind === 'phone')
    return (
      <Sheet
        open
        onClose={form == null ? onClose : closeForm}
        scrimLabel={t('eventBudget.mark.close')}
        held={sending}
        opener={opener}
        headingTakesFocus
        testID="budget.dueNow"
      >
        <ScrollView
          contentContainerStyle={styles.sheet}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {form == null || markCommon == null ? (
            <>
              <SheetHead title={t('eventBudget.dueNow.title')} onClose={onClose} off={false} />
              {body}
            </>
          ) : (
            <FormBody form={form} common={markCommon} onClose={closeForm} />
          )}
        </ScrollView>
      </Sheet>
    );

  if (form != null && markCommon != null)
    return (
      <PadForm
        key={form.payment.id}
        open
        form={form}
        common={markCommon}
        opener={opener}
        onClose={closeForm}
      />
    );

  return (
    <FocusedScreen
      open
      title={t('eventBudget.dueNow.title')}
      cancels={false}
      verb={{
        label: t('eventBudget.mark.close'),
        on: true,
        onPress: onClose,
        testID: 'budget.dueNow.close',
      }}
      onCancel={onClose}
      opener={opener}
      testID="budget.dueNow"
    >
      {body}
    </FocusedScreen>
  );
}

interface RowActions {
  paid: (row: DueNowRow, event: DueNowEvent) => void;
  undo: (row: DueNowRow, event: DueNowEvent) => void;
  different: (row: DueNowRow, event: DueNowEvent) => void;
}

function DueBody({
  seen,
  now,
  locale,
  markedHere,
  refused,
  undoFailed,
  readOnly,
  can,
  on,
}: {
  seen: ReminderDueSeen;
  now: Date;
  locale: string;
  markedHere: ReadonlySet<string>;
  refused: Said;
  undoFailed: Said;
  readOnly: boolean;
  can: boolean;
  on: RowActions & { retry: () => void };
}) {
  const { t } = useTranslation();

  if (seen.kind === 'loading')
    return (
      <View style={styles.list}>
        <Line text={t('eventBudget.reminder.loading')} />
        <RowShapes count={4} />
      </View>
    );

  if (seen.kind === 'failed')
    return (
      <View style={styles.list}>
        <AlertBox text={t('eventBudget.reminder.notLoaded')} />
        <TextAction label={t('frame.tryAgain')} onPress={on.retry} testID="budget.dueNow.retry" />
      </View>
    );

  if (seen.kind === 'notFound')
    return (
      <View style={styles.list}>
        <Text size={16} weight="medium" accessibilityRole="header" style={styles.doneTitle}>
          {t('eventBudget.reminder.notFound')}
        </Text>
        <TextAction
          label={t('eventBudget.reminder.goToEvents')}
          onPress={() => router.replace('/events')}
          testID="budget.dueNow.events"
        />
      </View>
    );

  const { sheet } = seen;
  const stale = staleOf(seen);
  const settled = reminderSettled(sheet, markedHere);
  const across = sheet.events.length > 1;

  return (
    <View style={styles.list}>
      {settled && (
        <Text
          size={20}
          weight="bold"
          accessibilityRole="header"
          style={styles.doneTitle}
          testID="budget.dueNow.settled"
        >
          {t('eventBudget.reminder.settled')}
        </Text>
      )}
      <Text size={15} weight="medium" style={styles.secondary}>
        {t(across ? 'eventBudget.reminder.sublineAcross' : 'eventBudget.reminder.subline', {
          day: monthDay(sheet.sentOn, locale),
          count: sheet.rows.length,
          events: sheet.events.length,
        })}
      </Text>
      {stale != null && (
        <Strip
          words={t(stale.notUpdated ? 'eventBudget.dueNow.notUpdated' : 'eventBudget.dueNow.asOf', {
            time: asOfTime(seen.at, '', locale),
            age: ageWords(seen.at, now, locale),
          })}
        />
      )}
      {stale?.tryAgain === true && (
        <TextAction label={t('frame.tryAgain')} onPress={on.retry} testID="budget.dueNow.refresh" />
      )}
      {stale?.getting === true && (
        <InfoLine text={t('eventBudget.dueNow.reconnecting')} glyph="refresh" status />
      )}
      {stale != null && (stale.notUpdated || !stale.getting) && (
        <InfoLine
          text={t(
            stale.notUpdated
              ? 'eventBudget.dueNow.whenCurrent'
              : 'eventBudget.dueNow.needsConnection',
          )}
          status={!stale.notUpdated}
        />
      )}
      {readOnly && <PlanLine text={t('eventBudget.readOnly')} />}
      <RowList
        items={sheet.rows.flatMap((row) => {
          const event = sheet.events.find((one) => one.id === row.eventId);
          if (event == null) return [];

          return [
            {
              key: row.paymentId,
              selected: reminderRowState(row, markedHere) === 'marked',
              row: (
                <ReminderRow
                  row={row}
                  event={event}
                  markedHere={markedHere}
                  refusal={refused[row.paymentId] ?? null}
                  undoFailed={undoFailed[row.paymentId] ?? null}
                  can={can}
                  locale={locale}
                  on={on}
                />
              ),
            },
          ];
        })}
      />
      {settled &&
        sheet.events.map((event) => (
          <TextAction
            key={event.id}
            label={t('eventBudget.reminder.everythingDue', { event: event.name })}
            onPress={() =>
              router.replace(`/events/${event.id}?${EVENT_AREA}=budget&${OPENS_DUE}=1` as Href)
            }
            testID={`budget.dueNow.everything.${event.id}`}
          />
        ))}
    </View>
  );
}

function ReminderRow({
  row,
  event,
  markedHere,
  refusal,
  undoFailed,
  can,
  locale,
  on,
}: {
  row: DueNowRow;
  event: DueNowEvent;
  markedHere: ReadonlySet<string>;
  refusal: string | null;
  undoFailed: string | null;
  /** Live and not read only: Paid, Paid a different amount and Undo are offered. */
  can: boolean;
  locale: string;
  on: RowActions;
}) {
  const { t } = useTranslation();
  const state = reminderRowState(row, markedHere);
  const payment = row.payment;
  const amount = minorMoney(payment?.amount ?? row.amount, event.currency, locale);

  if (state === 'marked' && payment?.paid != null)
    return (
      <MoneyRow
        title={row.vendor}
        line={
          undoFailed ??
          t('eventBudget.dueNow.marked', {
            amount: minorMoney(payment.paid.amount, event.currency, locale),
          })
        }
        lead={<ShapeMark kind="yes" side={22} ink={tokens.colorInkOnDark} />}
        lit
        action={
          can ? (
            <TextAction
              label={t('eventBudget.mark.undo')}
              renderMark={(ink) => <UndoMark ink={ink} />}
              onPress={() => on.undo(row, event)}
              accessibilityLabel={t('eventBudget.mark.undoFor', { vendor: row.vendor })}
              testID={`budget.dueNow.undo.${row.paymentId}`}
            />
          ) : undefined
        }
        testID={`budget.dueNow.${row.paymentId}`}
      />
    );

  const words = {
    what: payment?.description ?? row.description,
    date: payment == null ? '' : dayWords(payment.dueOn, locale),
    event: event.name,
  };
  const overdue = state === 'owed' && payment?.overdue === true;
  const base =
    state === 'removed'
      ? t('eventBudget.dueNow.goneLine', words)
      : payment?.overdue === true
        ? t('eventBudget.dueNow.overdueLine', words)
        : t('eventBudget.dueNow.dueLine', words);
  const changed =
    state === 'removed'
      ? t('eventBudget.dueNow.gone')
      : state === 'cancelled'
        ? t('eventBudget.dueNow.cancelled')
        : state === 'paid' && payment?.paid != null
          ? payment.paid.by == null
            ? t('eventBudget.dueNow.paidOn', { date: monthDay(payment.paid.paidOn, locale) })
            : t('eventBudget.dueNow.paidBy', {
                name: payment.paid.by.name,
                date: monthDay(payment.paid.paidOn, locale),
              })
          : null;

  return (
    <View>
      <MoneyRow
        title={row.vendor}
        tag={
          overdue
            ? {
                node: <OverdueTag word={t('eventBudget.reminder.overdueLast')} />,
                word: t('eventBudget.reminder.overdueLast'),
              }
            : undefined
        }
        line={changed == null ? base : t('eventBudget.dueNow.changedLine', { line: base, changed })}
        value={amount}
        testID={`budget.dueNow.${row.paymentId}`}
      />
      {refusal != null && (
        <View style={styles.refusal}>
          <AlertBox text={refusal} />
        </View>
      )}
      {state === 'owed' && can && refusal == null && (
        <View style={styles.actions}>
          <TextAction
            label={t('eventBudget.dueNow.paid')}
            onPress={() => on.paid(row, event)}
            accessibilityLabel={t('eventBudget.dueNow.paidFor', { vendor: row.vendor, amount })}
            testID={`budget.dueNow.paid.${row.paymentId}`}
          />
          <TextAction
            label={t('eventBudget.dueNow.different')}
            onPress={() => on.different(row, event)}
            accessibilityLabel={t('eventBudget.dueNow.differentFor', { vendor: row.vendor })}
            testID={`budget.dueNow.different.${row.paymentId}`}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  sheet: {
    gap: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: 26,
    paddingBottom: 30,
  },
  list: { gap: tokens.spaceMd },
  refusal: { paddingBottom: tokens.spaceSm },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXl,
    paddingBottom: tokens.spaceXs,
  },
  doneTitle: { lineHeight: 20 * 1.25 },
});
