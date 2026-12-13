import {
  ApiError,
  type DueNowEvent,
  type DuePayment,
  type EventQuotes,
  type PaymentPaid,
} from '@soirely/api-client';
import { minorMoney, paymentRefusal } from '@soirely/domain';
import { type ReactNode, type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { dayWords, staleOf } from '../../kit/budgetView.ts';
import {
  type DueRow,
  dueNowSettled,
  keptMarks,
  monthDay,
  quoteRows,
  type RowSaid,
  rowPays,
} from '../../kit/dueNow.ts';
import { failureWords, refusalWords, undoFailure } from '../../kit/markPaid.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton } from '../Buttons.tsx';
import { readOut, useSendingWords } from '../ReadOut.tsx';
import type { ScreenReaderTarget } from '../screenReaderFocus.ts';
import { Sheet } from '../Sheet.tsx';
import { FocusedScreen, RowList, ShapeMark, TextAction } from '../Summary.tsx';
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
import {
  type MarkCommon,
  MarkFields,
  type MarkOpen,
  type MarkSent,
  SheetHead,
  useMarkForm,
} from './MarkPaid.tsx';

/** Where Due now's rows come from, and what they read around them: Everything due (sc-93) or a reminder (sc-102309). */
export interface DueNowFrom {
  /** Null while there are no rows to show; `instead` takes the list's place. */
  rows: readonly DueRow[] | null;
  instead?: ReactNode;
  /** Mark paid's rules: `budget.manage`, `vendors`, and figures that are live. */
  can: boolean;
  /** The plan no longer has payment schedules: the plan line shows, and nothing marks or unmarks. */
  readOnly: boolean;
  /** Read since the last write: a mark whose row is no longer paid drops. */
  confirmed: boolean;
  live: boolean;
  getting: boolean;
  /** Soirely answered the last refresh with an error, not a lost connection. */
  failed: boolean;
  /** "No connection. Payments as of …", or "The payments did not update. …" after an error, while the figures are not live. */
  asOf: string;
  overdueWord: string;
  settledWords: string;
  above?: ReactNode;
  below?: ReactNode;
  /** Bring the figures up to date after a write or a refusal. */
  retry: () => void;
  /** The paid state a write was answered with, before the read that follows. */
  wrote?: (paymentId: string, paid: PaymentPaid | null) => void;
}

interface DueEverything {
  eventId: string;
  eventName: string;
  quotes: EventQuotes;
  can: boolean;
  live: boolean;
  getting: boolean;
  failed: boolean;
  asOf: string;
  currency: string;
  today: string;
  locale: string;
  kind: LayoutKind;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  retry: () => void;
}

/** Everything due's Due now (sc-93): every payment still owed on the event, soonest first, each paid in one tap. What it marks reads "Marked paid" with Undo until it closes. */
export function DueNow({
  rows,
  ...on
}: DueEverything & {
  /** The rows fixed when it opened; null while closed. */
  rows: { id: number; payments: readonly DuePayment[] } | null;
}) {
  const { t } = useTranslation();
  const [last, setLast] = useState(rows);
  if (rows != null && rows !== last) setLast(rows);
  const shown = rows ?? last;
  if (shown == null) return null;
  const event = { id: on.eventId, name: on.eventName, currency: on.currency, today: on.today };

  return (
    <DueNowSheet
      key={shown.id}
      open={rows != null}
      from={{
        rows: quoteRows(on.quotes, shown.payments, event),
        can: on.can,
        readOnly: false,
        confirmed: false,
        live: on.live,
        getting: on.getting,
        failed: on.failed,
        asOf: on.asOf,
        overdueWord: t('eventBudget.overdue'),
        settledWords: t('eventBudget.dueNow.nothingLeft'),
        retry: on.retry,
      }}
      kind={on.kind}
      locale={on.locale}
      opener={on.opener}
      onClose={on.onClose}
    />
  );
}

interface Mark {
  amount: string;
  failed?: string;
}

interface Marking extends MarkOpen {
  event: DueNowEvent;
}

export function DueNowSheet({
  open,
  from,
  kind,
  locale,
  opener,
  onClose,
}: {
  open: boolean;
  from: DueNowFrom;
  kind: LayoutKind;
  locale: string;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { retry } = from;
  const [marked, setMarked] = useState<Readonly<Record<string, Mark>>>({});
  const [said, setSaid] = useState<Readonly<Record<string, RowSaid>>>({});
  const [planGone, setPlanGone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<Marking | null>(null);
  const sending = form?.phase === 'sending';
  const readOnly = from.readOnly || planGone;
  const can = from.can && !readOnly;

  if (from.confirmed && from.rows != null) {
    const kept = keptMarks(from.rows, marked);
    if (kept !== marked) setMarked(kept);
  }

  const currencyName = (event: DueNowEvent) =>
    new Intl.DisplayNames([locale], { type: 'currency' }).of(event.currency) ?? event.currency;
  const forget = <T,>(said: Readonly<Record<string, T>>, id: string) => {
    const kept = { ...said };
    delete kept[id];
    return kept;
  };
  const refusalOf = (error: unknown) => {
    const refusal = paymentRefusal(error instanceof ApiError ? error : null);
    if (refusal === 'plan') setPlanGone(true);

    return refusal;
  };

  const saved = (id: string, event: DueNowEvent, sent: MarkSent) => {
    setMarked((was) => ({ ...was, [id]: { amount: sent.amount } }));
    setSaid((was) => forget(was, id));
    from.wrote?.(id, {
      amount: sent.amount,
      paidOn: sent.paidOn,
      reference: sent.reference === '' ? null : sent.reference,
      at: new Date().toISOString(),
      by: null,
      difference: '0',
    });
    readOut(
      t('eventBudget.mark.saved', {
        amount: minorMoney(sent.amount, event.currency, locale),
        day: dayWords(sent.paidOn, locale, true),
      }),
    );
    retry();
  };

  const paid = (row: DueRow) => {
    if (!can || busy != null || row.state.kind !== 'owed') return;
    const { event } = row;
    const sent = { amount: row.state.payment.amount, paidOn: event.today, reference: '' };
    setBusy(row.id);
    setSaid((was) => forget(was, row.id));
    api.markPaid(event.id, row.id, { ...sent, currency: event.currency }).then(
      () => {
        setBusy(null);
        saved(row.id, event, sent);
      },
      (error: unknown) => {
        setBusy(null);
        const refusal = refusalOf(error);
        setSaid((was) => ({
          ...was,
          [row.id]:
            refusal == null
              ? { words: failureWords(t, error), refused: false }
              : { words: refusalWords(t, refusal, error, currencyName(event)), refused: true },
        }));
        if (refusal != null) retry();
      },
    );
  };

  const onMark = (sent: MarkSent) => {
    if (form == null) return;
    const { payment, event } = form;
    setForm({ ...form, phase: 'sending' });
    api.markPaid(event.id, payment.id, { ...sent, currency: event.currency }).then(
      () => {
        setForm(null);
        saved(payment.id, event, sent);
      },
      (error: unknown) => {
        const refusal = refusalOf(error);
        if (refusal == null) {
          setForm({ ...form, phase: 'form', refusal: failureWords(t, error) });
          return;
        }
        setForm({
          ...form,
          phase: 'refused',
          refusal: refusalWords(t, refusal, error, currencyName(event)),
        });
        retry();
      },
    );
  };

  const undo = (row: DueRow) => {
    if (!can || busy != null) return;
    setBusy(row.id);
    api.undoPaid(row.event.id, row.id).then(
      () => {
        setBusy(null);
        setMarked((was) => forget(was, row.id));
        from.wrote?.(row.id, null);
        readOut(t('eventBudget.mark.unmarked', { vendor: row.vendor, what: row.was.description }));
        retry();
      },
      (error: unknown) => {
        setBusy(null);
        refusalOf(error);
        const failed = undoFailure(t, error, currencyName(row.event));
        setMarked((was) => {
          const mark = was[row.id];
          return mark == null ? was : { ...was, [row.id]: { ...mark, failed } };
        });
        readOut(failed);
      },
    );
  };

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
  const closeForm = sending ? () => undefined : () => setForm(null);
  const list =
    from.rows == null ? (
      <View style={styles.list}>{from.instead}</View>
    ) : (
      <DueList
        rows={from.rows}
        marked={marked}
        said={said}
        from={from}
        readOnly={readOnly}
        locked={!can}
        locale={locale}
        on={{
          paid,
          undo,
          different: (row) => {
            if (can && row.state.kind === 'owed')
              setForm({
                payment: row.state.payment,
                event: row.event,
                phase: 'form',
                refusal: null,
              });
          },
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
          {form == null || markCommon == null ? (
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

  if (form != null && markCommon != null)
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

/** Paid a different amount on the iPhone: Mark paid's form in the same sheet, as the demo draws it. */
function FormBody({
  form,
  common,
  onClose,
}: {
  form: MarkOpen;
  common: MarkCommon;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hook = useMarkForm(form.payment, common);
  const sending = form.phase === 'sending';
  useSendingWords(sending ? t('eventBudget.mark.marking') : undefined, {
    pressedInPlace: hook.pressed,
  });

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
          onPress={hook.press}
          testID="budget.mark.send"
        />
      )}
    </>
  );
}

/** Paid a different amount on the iPad: Mark paid's focused screen, its verb Mark paid, as the demo draws it. */
function PadForm({
  open,
  form,
  common,
  opener,
  onClose,
}: {
  open: boolean;
  form: MarkOpen;
  common: MarkCommon;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hook = useMarkForm(form.payment, common);
  const sending = form.phase === 'sending';
  const refused = form.phase === 'refused';
  useSendingWords(sending ? t('eventBudget.mark.marking') : undefined, {
    pressedInPlace: hook.pressed,
  });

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
  paid: (row: DueRow) => void;
  undo: (row: DueRow) => void;
  different: (row: DueRow) => void;
}

function DueList({
  rows,
  marked,
  said,
  from,
  readOnly,
  locked,
  locale,
  on,
}: {
  rows: readonly DueRow[];
  marked: Readonly<Record<string, Mark>>;
  said: Readonly<Record<string, RowSaid>>;
  from: DueNowFrom;
  readOnly: boolean;
  locked: boolean;
  locale: string;
  on: RowActions;
}) {
  const { t } = useTranslation();
  const { live, getting, failed, asOf, retry } = from;
  const stale = staleOf({ live, getting, failed });
  const settled = dueNowSettled(rows, Object.keys(marked));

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
          {from.settledWords}
        </Text>
      )}
      {from.above}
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
      {readOnly && <PlanLine text={t('eventBudget.readOnly')} />}
      <RowList
        items={rows.map((row) => ({
          key: row.id,
          selected: marked[row.id] != null,
          row: (
            <DueNowRow
              row={row}
              mark={marked[row.id] ?? null}
              said={said[row.id] ?? null}
              locked={locked}
              overdueWord={from.overdueWord}
              locale={locale}
              on={on}
            />
          ),
        }))}
      />
      {settled && from.below}
    </View>
  );
}

function DueNowRow({
  row,
  mark,
  said,
  locked,
  overdueWord,
  locale,
  on,
}: {
  row: DueRow;
  mark: Mark | null;
  said: RowSaid | null;
  /** Without Mark paid's rules met: no Paid, no Paid a different amount, no Undo. */
  locked: boolean;
  overdueWord: string;
  locale: string;
  on: RowActions;
}) {
  const { t } = useTranslation();
  const { state, event } = row;
  const { currency } = event;

  if (mark != null)
    return (
      <MoneyRow
        title={row.vendor}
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
              onPress={() => on.undo(row)}
              accessibilityLabel={t('eventBudget.mark.undoFor', { vendor: row.vendor })}
              testID={`budget.dueNow.undo.${row.id}`}
            />
          )
        }
        testID={`budget.dueNow.${row.id}`}
      />
    );

  const now = state.kind === 'owed' ? state.payment : row.was;
  const amount = minorMoney(now.amount, currency, locale);
  const words = {
    what: now.description,
    date: now.dueOn == null ? '' : dayWords(now.dueOn, locale),
    event: event.name,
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
            ? t('eventBudget.dueNow.paidOn', { date: monthDay(state.paidOn, locale) })
            : t('eventBudget.dueNow.paidBy', {
                name: state.by,
                date: monthDay(state.paidOn, locale),
              })
          : null;
  const owed = rowPays(state, locked, said);

  return (
    <View>
      <MoneyRow
        title={row.vendor}
        tag={
          state.kind === 'owed' && now.overdue
            ? { node: <OverdueTag word={overdueWord} />, word: overdueWord }
            : undefined
        }
        line={changed == null ? base : t('eventBudget.dueNow.changedLine', { line: base, changed })}
        value={amount}
        testID={`budget.dueNow.${row.id}`}
      />
      {said != null && (
        <View style={styles.refusal}>
          <AlertBox text={said.words} />
        </View>
      )}
      {owed && (
        <View style={styles.actions}>
          <TextAction
            label={t('eventBudget.dueNow.paid')}
            onPress={() => on.paid(row)}
            accessibilityLabel={t('eventBudget.dueNow.paidFor', { vendor: row.vendor, amount })}
            testID={`budget.dueNow.paid.${row.id}`}
          />
          <TextAction
            label={t('eventBudget.dueNow.different')}
            onPress={() => on.different(row)}
            accessibilityLabel={t('eventBudget.dueNow.differentFor', { vendor: row.vendor })}
            testID={`budget.dueNow.different.${row.id}`}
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
