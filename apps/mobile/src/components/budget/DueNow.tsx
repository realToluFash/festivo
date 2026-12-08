import { ApiError, type DuePayment, type EventQuotes } from '@soirely/api-client';
import { minorMoney, paymentRefusal } from '@soirely/domain';
import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { dayWords, staleOf } from '../../kit/budgetView.ts';
import { dueNowSettled, dueNowState } from '../../kit/dueNow.ts';
import { failureWords, refusalWords, undoFailure } from '../../kit/markPaid.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton } from '../Buttons.tsx';
import { readOut, useSendingWords } from '../ReadOut.tsx';
import type { ScreenReaderTarget } from '../screenReaderFocus.ts';
import { Sheet } from '../Sheet.tsx';
import { FocusedScreen, RowList, ShapeMark, TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import { AlertBox, InfoLine, MoneyRow, OverdueTag, Strip, UndoMark } from './BudgetParts.tsx';
import { MarkFields, type MarkOpen, type MarkSent, SheetHead, useMarkForm } from './MarkPaid.tsx';

interface DueCommon {
  eventId: string;
  eventName: string;
  quotes: EventQuotes;
  /** Mark paid's rules: `budget.manage`, `vendors`, and figures that are live. */
  can: boolean;
  live: boolean;
  getting: boolean;
  /** Soirely answered the last refresh with an error, not a lost connection. */
  failed: boolean;
  /** "No connection. Payments as of …", or "The payments did not update. …" after an error, while the figures are not live. */
  asOf: string;
  currency: string;
  today: string;
  locale: string;
  kind: LayoutKind;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  /** Bring the figures up to date after a write or a refusal. */
  retry: () => void;
}

/** Everything due's Due now (sc-93): every payment still owed on the event, soonest first, each paid in one tap. What it marks reads "Marked paid" with Undo until it closes. */
export function DueNow({
  rows,
  ...common
}: DueCommon & {
  /** The rows fixed when it opened; null while closed. */
  rows: { id: number; payments: readonly DuePayment[] } | null;
}) {
  const [last, setLast] = useState(rows);
  if (rows != null && rows !== last) setLast(rows);
  const shown = rows ?? last;
  if (shown == null) return null;

  return <Opened key={shown.id} open={rows != null} payments={shown.payments} common={common} />;
}

interface Mark {
  amount: string;
  failed?: string;
}

function Opened({
  open,
  payments,
  common,
}: {
  open: boolean;
  payments: readonly DuePayment[];
  common: DueCommon;
}) {
  const { t } = useTranslation();
  const { eventId, can, currency, today, locale, kind, opener, onClose, retry } = common;
  const [marked, setMarked] = useState<Readonly<Record<string, Mark>>>({});
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<MarkOpen | null>(null);
  const sending = form?.phase === 'sending';
  const displayName = () =>
    new Intl.DisplayNames([locale], { type: 'currency' }).of(currency) ?? currency;

  const saved = (payment: DuePayment, sent: MarkSent) => {
    setMarked((was) => ({ ...was, [payment.id]: { amount: sent.amount } }));
    readOut(
      t('eventBudget.mark.saved', {
        amount: minorMoney(sent.amount, currency, locale),
        day: dayWords(sent.paidOn, locale, true),
      }),
    );
    retry();
  };

  const paid = (payment: DuePayment) => {
    if (!can || busy != null) return;
    const sent = { amount: payment.amount, paidOn: today, reference: '' };
    setBusy(payment.id);
    setRefused((was) => {
      const kept = { ...was };
      delete kept[payment.id];
      return kept;
    });
    api.markPaid(eventId, payment.id, { ...sent, currency }).then(
      () => {
        setBusy(null);
        saved(payment, sent);
      },
      (error: unknown) => {
        setBusy(null);
        const refusal = paymentRefusal(error instanceof ApiError ? error : null);
        setRefused((was) => ({
          ...was,
          [payment.id]:
            refusal == null
              ? failureWords(t, error)
              : refusalWords(t, refusal, error, displayName()),
        }));
        if (refusal != null) retry();
      },
    );
  };

  const onMark = (sent: MarkSent) => {
    if (form == null) return;
    const { payment } = form;
    setForm({ ...form, phase: 'sending' });
    api.markPaid(eventId, payment.id, { ...sent, currency }).then(
      () => {
        setForm(null);
        saved(payment, sent);
      },
      (error: unknown) => {
        const refusal = paymentRefusal(error instanceof ApiError ? error : null);
        if (refusal == null) {
          setForm({ payment, phase: 'form', refusal: failureWords(t, error) });
          return;
        }
        setForm({
          payment,
          phase: 'refused',
          refusal: refusalWords(t, refusal, error, displayName()),
        });
        retry();
      },
    );
  };

  const undo = (payment: DuePayment) => {
    if (!can) return;
    api.undoPaid(eventId, payment.id).then(
      () => {
        setMarked((was) => {
          const kept = { ...was };
          delete kept[payment.id];
          return kept;
        });
        readOut(
          t('eventBudget.mark.unmarked', { vendor: payment.vendor, what: payment.description }),
        );
        retry();
      },
      (error: unknown) => {
        const failed = undoFailure(t, error, displayName());
        setMarked((was) => {
          const mark = was[payment.id];
          return mark == null ? was : { ...was, [payment.id]: { ...mark, failed } };
        });
        readOut(failed);
      },
    );
  };

  const markCommon = {
    eventName: common.eventName,
    currency,
    today,
    locale,
    onClose: () => setForm(null),
    onMark,
  };
  const closeForm = sending ? () => undefined : () => setForm(null);
  const list = (
    <DueList
      payments={payments}
      marked={marked}
      refused={refused}
      common={common}
      on={{
        paid,
        undo,
        different: (payment) => setForm({ payment, phase: 'form', refusal: null }),
      }}
    />
  );

  if (kind === 'phone')
    return (
      <Sheet
        open={open}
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
          {form == null ? (
            <>
              <SheetHead title={t('eventBudget.dueNow.title')} onClose={onClose} off={false} />
              {list}
            </>
          ) : (
            <FormBody form={form} common={markCommon} onClose={closeForm} />
          )}
        </ScrollView>
      </Sheet>
    );

  if (form != null)
    return (
      <PadForm
        key={form.payment.id}
        open={open}
        form={form}
        common={markCommon}
        opener={opener}
        onClose={closeForm}
      />
    );

  return (
    <FocusedScreen
      open={open}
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
      {list}
    </FocusedScreen>
  );
}

type MarkCommonOf = Parameters<typeof useMarkForm>[1];

/** Paid a different amount on the iPhone: Mark paid's form in the same sheet, as the demo draws it. */
export function FormBody({
  form,
  common,
  onClose,
}: {
  form: MarkOpen;
  common: MarkCommonOf;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hook = useMarkForm(form.payment, common);
  const sending = form.phase === 'sending';
  useSendingWords(sending ? t('eventBudget.mark.marking') : undefined);

  return (
    <>
      <SheetHead title={t('eventBudget.markPaid')} onClose={onClose} off={sending} />
      <MarkFields open={form} hook={hook} common={common} />
      {form.phase === 'refused' ? (
        <TextAction
          label={t('eventBudget.mark.close')}
          onPress={onClose}
          testID="budget.mark.close"
        />
      ) : (
        <PrimaryButton
          label={sending ? t('eventBudget.mark.marking') : t('eventBudget.markPaid')}
          busy={sending}
          onPress={hook.submit}
          testID="budget.mark.send"
        />
      )}
    </>
  );
}

/** Paid a different amount on the iPad: Mark paid's focused screen, its verb Mark paid, as the demo draws it. */
export function PadForm({
  open,
  form,
  common,
  opener,
  onClose,
}: {
  open: boolean;
  form: MarkOpen;
  common: MarkCommonOf;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hook = useMarkForm(form.payment, common);
  const sending = form.phase === 'sending';
  const refused = form.phase === 'refused';
  useSendingWords(sending ? t('eventBudget.mark.marking') : undefined);

  return (
    <FocusedScreen
      open={open}
      title={t('eventBudget.markPaid')}
      cancels={!refused}
      waits={sending}
      verb={
        refused
          ? {
              label: t('eventBudget.mark.close'),
              on: true,
              onPress: onClose,
              testID: 'budget.mark.close',
            }
          : {
              label: t('eventBudget.markPaid'),
              on: !sending,
              busy: sending,
              onPress: hook.submit,
              testID: 'budget.mark.send',
            }
      }
      onCancel={onClose}
      opener={opener}
      testID="budget.mark"
    >
      <MarkFields open={form} hook={hook} common={common} />
    </FocusedScreen>
  );
}

interface RowActions {
  paid: (payment: DuePayment) => void;
  undo: (payment: DuePayment) => void;
  different: (payment: DuePayment) => void;
}

function DueList({
  payments,
  marked,
  refused,
  common,
  on,
}: {
  payments: readonly DuePayment[];
  marked: Readonly<Record<string, Mark>>;
  refused: Readonly<Record<string, string>>;
  common: DueCommon;
  on: RowActions;
}) {
  const { t } = useTranslation();
  const { quotes, can, live, getting, failed, asOf, retry } = common;
  const stale = staleOf({ live, getting, failed });
  const ids = payments.map((payment) => payment.id);
  const settled = dueNowSettled(quotes, ids, Object.keys(marked));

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
          {t('eventBudget.dueNow.nothingLeft')}
        </Text>
      )}
      {stale != null && <Strip words={asOf} />}
      {stale?.tryAgain === true && (
        <TextAction label={t('frame.tryAgain')} onPress={retry} testID="budget.payments.tryAgain" />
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
      <RowList
        items={payments.map((payment) => ({
          key: payment.id,
          selected: marked[payment.id] != null,
          row: (
            <DueNowRow
              payment={payment}
              mark={marked[payment.id] ?? null}
              refusal={refused[payment.id] ?? null}
              locked={!can}
              common={common}
              on={on}
            />
          ),
        }))}
      />
    </View>
  );
}

function DueNowRow({
  payment,
  mark,
  refusal,
  locked,
  common,
  on,
}: {
  payment: DuePayment;
  mark: Mark | null;
  refusal: string | null;
  /** Without Mark paid's rules met: no Paid, no Paid a different amount, no Undo. */
  locked: boolean;
  common: DueCommon;
  on: RowActions;
}) {
  const { t } = useTranslation();
  const { quotes, currency, locale, eventName } = common;
  const amount = minorMoney(payment.amount, currency, locale);

  if (mark != null)
    return (
      <MoneyRow
        title={payment.vendor}
        line={
          mark.failed ??
          t('eventBudget.dueNow.marked', { amount: minorMoney(mark.amount, currency, locale) })
        }
        lead={<ShapeMark kind="yes" side={22} ink={tokens.colorInkOnDark} />}
        lit
        action={
          locked ? undefined : (
            <TextAction
              label={t('eventBudget.mark.undo')}
              renderMark={(ink) => <UndoMark ink={ink} />}
              onPress={() => on.undo(payment)}
              accessibilityLabel={t('eventBudget.mark.undoFor', { vendor: payment.vendor })}
              testID={`budget.dueNow.undo.${payment.id}`}
            />
          )
        }
        testID={`budget.dueNow.${payment.id}`}
      />
    );

  const state = dueNowState(quotes, payment.id);
  const now = state.kind === 'owed' ? state.payment : payment;
  const words = {
    what: now.description,
    date: dayWords(now.dueOn, locale),
    event: eventName,
  };
  const base =
    state.kind === 'gone'
      ? t('eventBudget.dueNow.goneLine', words)
      : now.overdue
        ? t('eventBudget.dueNow.overdueLine', words)
        : t('eventBudget.dueNow.dueLine', words);
  const changed =
    state.kind === 'gone'
      ? t('eventBudget.dueNow.gone')
      : state.kind === 'cancelled'
        ? t('eventBudget.dueNow.cancelled')
        : state.kind === 'paid'
          ? state.by == null
            ? t('eventBudget.dueNow.paidOn', { date: dayWords(state.paidOn, locale) })
            : t('eventBudget.dueNow.paidBy', {
                name: state.by,
                date: dayWords(state.paidOn, locale),
              })
          : null;
  const owed = state.kind === 'owed' && !locked;

  return (
    <View>
      <MoneyRow
        title={now.vendor}
        tag={
          state.kind === 'owed' && now.overdue
            ? {
                node: <OverdueTag word={t('eventBudget.overdue')} />,
                word: t('eventBudget.overdue'),
              }
            : undefined
        }
        line={changed == null ? base : t('eventBudget.dueNow.changedLine', { line: base, changed })}
        value={state.kind === 'owed' ? minorMoney(now.amount, currency, locale) : amount}
        testID={`budget.dueNow.${payment.id}`}
      />
      {refusal != null && (
        <View style={styles.refusal}>
          <AlertBox text={refusal} />
        </View>
      )}
      {owed && (
        <View style={styles.actions}>
          <TextAction
            label={t('eventBudget.dueNow.paid')}
            onPress={() => on.paid(now)}
            accessibilityLabel={t('eventBudget.dueNow.paidFor', {
              vendor: now.vendor,
              amount: minorMoney(now.amount, currency, locale),
            })}
            testID={`budget.dueNow.paid.${payment.id}`}
          />
          <TextAction
            label={t('eventBudget.dueNow.different')}
            onPress={() => on.different(now)}
            accessibilityLabel={t('eventBudget.dueNow.differentFor', { vendor: now.vendor })}
            testID={`budget.dueNow.different.${payment.id}`}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
