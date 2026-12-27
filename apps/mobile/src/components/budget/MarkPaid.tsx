import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import type { DuePayment } from '@soirely/api-client';
import {
  type MarkDraft,
  type MarkProblems,
  draftToMark,
  markProblems,
  minorMoney,
  moneyLanguage,
  numberFormat,
  sentAmount,
} from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputInstance,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFieldRefusal } from '../../kit/fieldRefusal.ts';
import { dayOf, dayWords } from '../../kit/budgetView.ts';
import { differenceWords, markWords } from '../../kit/markPaid.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton } from '../Buttons.tsx';
import { Field, TextField, focusChecked } from '../Field.tsx';
import { FocusNav } from '../FocusNav.tsx';
import { Glyph } from '../Glyph.tsx';
import { MomentBox } from '../MomentPick.tsx';
import { useSendingWords } from '../ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Sheet } from '../Sheet.tsx';
import { FocusedScreen, TextAction } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { AlertBox, MoneyRow } from './BudgetParts.tsx';

// The symbol grows with the text, so the amount starts after the width it drew at (sc-31778).
const PREFIX_LEFT = 14;
const PREFIX_SYMBOL = 10;
const PREFIX_GAP = 10;

export interface MarkOpen {
  payment: DuePayment;
  phase: 'form' | 'sending' | 'refused';
  refusal: string | null;
}

export interface MarkSent {
  amount: string;
  paidOn: string;
  reference: string;
}

export interface MarkCommon {
  eventName: string;
  currency: string;
  today: string;
  locale: string;
  onClose: () => void;
  /** `sendingSaid` is awaited before the answer closes the form (sc-166076). */
  onMark: (sent: MarkSent, sendingSaid: () => Promise<void>) => void;
}

export function useMarkForm(
  payment: DuePayment,
  { currency, today, locale, onMark }: MarkCommon,
  sending: boolean,
) {
  const { t } = useTranslation();
  const sendingSaid = useSendingWords(sending ? t('eventBudget.mark.marking') : undefined);
  const language = moneyLanguage(locale);
  const [draft, setDraft] = useState<MarkDraft>(() =>
    draftToMark(payment, language, currency, today),
  );
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [problems, setProblems] = useState<MarkProblems>({});
  const amountRef = useRef<TextInputInstance>(null);
  const referenceRef = useRef<TextInputInstance>(null);
  const at = { language, currency, today };

  const set = (change: Partial<MarkDraft>) => {
    setDraft((was) => ({ ...was, ...change }));
    setProblems((was) => {
      const kept = { ...was };
      for (const key of Object.keys(change)) delete kept[key as keyof MarkProblems];
      return kept;
    });
  };
  const submit = () => {
    const found = markProblems(markWords(t), draft, at);
    setProblems(found);
    reportRefusal();
    if (found.amount != null) focusChecked(amountRef);
    else if (found.reference != null) focusChecked(referenceRef);
    else if (found.paidOn == null)
      onMark(
        {
          amount: sentAmount(draft.amount, language, currency) ?? '',
          paidOn: draft.paidOn,
          reference: draft.reference.trim(),
        },
        sendingSaid,
      );
  };

  return { draft, problems, errorAttempt, set, submit, amountRef, referenceRef, language };
}

type FormHook = ReturnType<typeof useMarkForm>;

export function MarkFields({
  open,
  hook,
  common,
}: {
  open: MarkOpen;
  hook: FormHook;
  common: MarkCommon;
}) {
  const { t } = useTranslation();
  const { payment } = open;
  const { currency, locale, today, eventName } = common;
  const { draft, problems, errorAttempt, set, submit, amountRef, referenceRef, language } = hook;
  const sending = open.phase === 'sending';
  const difference = differenceWords(
    t,
    payment.amount,
    sentAmount(draft.amount, language, currency),
    currency,
    locale,
  );
  const [symbolWidth, setSymbolWidth] = useState(PREFIX_SYMBOL);
  const symbol =
    numberFormat(locale, { style: 'currency', currency })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency;

  return (
    <View style={styles.fields}>
      <Text size={15} weight="medium" style={[styles.secondary, styles.lineHeight]}>
        {t('eventBudget.mark.about', {
          vendor: payment.vendor,
          what: payment.description,
          event: eventName,
        })}
      </Text>
      <MoneyRow
        title={t('eventBudget.mark.scheduled')}
        line={t('eventBudget.mark.due', { date: dayWords(payment.dueOn, locale) })}
        value={minorMoney(payment.amount, currency, locale)}
      />
      {open.phase === 'refused' ? (
        <AlertBox text={open.refusal ?? ''} />
      ) : (
        <>
          {open.refusal != null && <AlertBox text={open.refusal} />}
          <Field
            label={t('eventBudget.mark.amountPaid')}
            error={problems.amount ?? null}
            errorAttempt={errorAttempt}
          >
            <View>
              <TextField
                ref={amountRef}
                value={draft.amount}
                onChangeText={(amount) => set({ amount })}
                keyboardType="decimal-pad"
                wrong={problems.amount != null}
                submitting={sending}
                style={{ paddingLeft: PREFIX_LEFT + symbolWidth + PREFIX_GAP }}
                accessibilityLabel={t('eventBudget.mark.amountPaid')}
                testID="budget.mark.amount"
              />
              <View
                style={styles.prefix}
                pointerEvents="none"
                onLayout={(event) => setSymbolWidth(event.nativeEvent.layout.width)}
              >
                <Text size={16} weight="medium" accessible={false} style={styles.secondary}>
                  {symbol}
                </Text>
              </View>
            </View>
          </Field>
          {difference != null && (
            <Text size={14} weight="semibold" style={styles.lineHeight}>
              {difference}
            </Text>
          )}
          <Field
            label={t('eventBudget.mark.datePaid')}
            error={problems.paidOn ?? null}
            errorAttempt={errorAttempt}
          >
            <DatePaid
              on={draft.paidOn}
              today={today}
              locale={locale}
              onPick={(paidOn) => set({ paidOn })}
            />
          </Field>
          <Field
            label={t('eventBudget.mark.reference')}
            error={problems.reference ?? null}
            errorAttempt={errorAttempt}
          >
            <TextField
              ref={referenceRef}
              value={draft.reference}
              onChangeText={(reference) => set({ reference })}
              wrong={problems.reference != null}
              submitting={sending}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={submit}
              accessibilityLabel={t('eventBudget.mark.reference')}
              testID="budget.mark.reference"
            />
          </Field>
        </>
      )}
    </View>
  );
}

/** Today to start, from the device's own calendar: earlier allowed, never later (Decided, 7 Nov 2026). */
function DatePaid({
  on,
  today,
  locale,
  onPick,
}: {
  on: string;
  today: string;
  locale: string;
  onPick: (day: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const latest = dayOf(today);
  const take = (picked: Date) => onPick(picked.toISOString().slice(0, 10));
  const press = () => {
    if (Platform.OS !== 'android') {
      setOpen(!open);
      return;
    }
    DateTimePickerAndroid.open({
      value: dayOf(on),
      mode: 'date',
      maximumDate: latest,
      timeZoneName: 'UTC',
      onChange: (event, picked) => {
        if (event.type === 'set' && picked != null) take(picked);
      },
    });
  };

  return (
    <View style={styles.date}>
      <MomentBox
        label={t('eventBudget.mark.datePaid')}
        mode="date"
        value={on}
        locale={locale}
        height={48}
        onPress={press}
        testID="budget.mark.date"
      />
      {open && (
        <>
          <DateTimePicker
            value={dayOf(on)}
            mode="date"
            display="inline"
            maximumDate={latest}
            timeZoneName="UTC"
            locale={locale}
            onChange={(_event, picked) => picked != null && take(picked)}
          />
          <TextAction
            label={t('eventBudget.mark.done')}
            onPress={() => setOpen(false)}
            testID="budget.mark.dateDone"
          />
        </>
      )}
    </View>
  );
}

/** sc-88's form as each layout draws it: a sheet on the iPhone, a centred 540 upright, docked on the right on its side. */
export function MarkPaid({
  open,
  kind,
  opener,
  ...common
}: MarkCommon & {
  open: MarkOpen | null;
  kind: LayoutKind;
  opener: RefObject<ScreenReaderTarget | null>;
}) {
  const [last, setLast] = useState<MarkOpen | null>(open);
  if (open != null && open !== last) setLast(open);
  const showing = open ?? last;

  if (kind === 'tabletLandscape')
    return open == null ? null : <Docked key={open.payment.id} open={open} common={common} />;
  if (showing == null) return null;

  return (
    <OpenForm
      key={showing.payment.id}
      open={open}
      showing={showing}
      kind={kind}
      opener={opener}
      common={common}
    />
  );
}

function OpenForm({
  open,
  showing,
  kind,
  opener,
  common,
}: {
  open: MarkOpen | null;
  showing: MarkOpen;
  kind: LayoutKind;
  opener: RefObject<ScreenReaderTarget | null>;
  common: MarkCommon;
}) {
  const { t } = useTranslation();
  const sending = open?.phase === 'sending';
  const hook = useMarkForm(showing.payment, common, sending);
  const refused = showing.phase === 'refused';
  const { onClose } = common;

  if (kind === 'phone')
    return (
      <Sheet
        open={open != null}
        onClose={sending ? () => undefined : onClose}
        scrimLabel={t('eventBudget.mark.close')}
        held={sending}
        opener={opener}
        headingTakesFocus
        testID="budget.mark"
      >
        <ScrollView
          contentContainerStyle={styles.sheet}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SheetHead title={t('eventBudget.markPaid')} onClose={onClose} off={sending} />
          <MarkFields open={showing} hook={hook} common={common} />
          {refused ? (
            <TextAction
              label={t('eventBudget.mark.close')}
              onPress={onClose}
              testID="budget.mark.close"
            />
          ) : (
            <PrimaryButton
              label={t('eventBudget.markPaid')}
              busyLabel={t('eventBudget.mark.marking')}
              busy={sending}
              onPress={hook.submit}
              testID="budget.mark.send"
            />
          )}
        </ScrollView>
      </Sheet>
    );

  return (
    <FocusedScreen
      open={open != null}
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
      <MarkFields open={showing} hook={hook} common={common} />
    </FocusedScreen>
  );
}

export function SheetHead({
  title,
  onClose,
  off,
}: {
  title: string;
  onClose: () => void;
  off: boolean;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.head}>
      <Text
        size={22}
        weight="bold"
        accessibilityRole="header"
        style={[styles.grow, styles.headTitle]}
      >
        {title}
      </Text>
      <Pressable
        onPress={off ? undefined : onClose}
        disabled={off}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('eventBudget.mark.close')}
        accessibilityState={{ disabled: off }}
        testID="budget.sheet.close"
      >
        <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
      </Pressable>
    </View>
  );
}

/** On its side: docked on the right with no scrim, the list beside it still readable. */
function Docked({ open, common }: { open: MarkOpen; common: MarkCommon }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const sending = open.phase === 'sending';
  const hook = useMarkForm(open.payment, common, sending);
  const head = useRef<TextHandle>(null);
  const refused = open.phase === 'refused';
  const { onClose } = common;
  useEffect(() => {
    const timer = setTimeout(() => moveScreenReaderFocus(head.current), 300);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View
      style={[styles.docked, { top: insets.top + tokens.spaceXl }]}
      accessibilityViewIsModal={false}
      onAccessibilityEscape={sending ? undefined : onClose}
      testID="budget.mark"
    >
      <FocusNav
        title={t('eventBudget.markPaid')}
        titleRef={head}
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
        back={undefined}
        cancels={!refused}
        cancelLabel={t('eventBudget.mark.cancel')}
        waits={sending}
        onCancel={onClose}
        cancelTestID="budget.mark.cancel"
      />
      <ScrollView
        contentContainerStyle={styles.dockedBody}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <MarkFields open={open} hook={hook} common={common} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  pressed: { opacity: tokens.opacityPressed },
  lineHeight: { lineHeight: 15 * 1.45 },
  fields: { gap: 14 },
  date: { gap: tokens.spaceSm },
  prefix: {
    position: 'absolute',
    left: PREFIX_LEFT,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  sheet: {
    gap: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: 26,
    paddingBottom: 30,
  },
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  headTitle: { letterSpacing: 22 * -0.015, lineHeight: 22 * 1.2 },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  docked: {
    position: 'absolute',
    right: tokens.spaceMd,
    bottom: tokens.spaceMd,
    width: 400,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  dockedBody: { padding: tokens.spaceXxl, paddingBottom: tokens.space6xl },
});
