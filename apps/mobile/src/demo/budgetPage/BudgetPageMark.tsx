import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  type MarkDraft,
  type MarkProblems,
  draftToMark,
  formatEventDate,
  markProblems,
  moneyLanguage,
  numberFormat,
  sentAmount,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { Platform, StyleSheet, type TextInputInstance, View } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { useReadOut, useSendingWords } from '../../components/ReadOut.tsx';
import { dayOf } from '../../kit/budgetView.ts';
import { differenceWords, markWords } from '../../kit/markPaid.ts';
import { tokens } from '../../theme/tokens.ts';
import { COLLEAGUE, TODAY } from '../budget/BudgetSample.ts';
import { DrawnField } from '../DrawnField.tsx';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { ErrorLine, LinkButton, WideButton } from '../writeToGuests/WriteParts.tsx';
import { BudgetPagePanel } from './BudgetPagePanel.tsx';
import { Card, JewelNote, MoneyRow } from './BudgetPageParts.tsx';
import { exact, shortDay } from './budgetPageLines.ts';
import type { Form, Sent } from './budgetPageRules.ts';
import { dueItemOf } from './budgetPageSums.ts';
import { useSpeech } from './BudgetPageSpeech.tsx';
import { story } from './budgetPageWords.ts';

const INK2 = tokens.colorInkSecondary;
const ACROSS = 13;
const SYMBOL = 10;
const SYMBOL_GAP = 6;
const decimal = (pence: number) => (pence / 100).toFixed(2);

export function BudgetPageMark({
  form,
  onSave,
  onClose,
}: {
  form: Form;
  onSave: (sent: Sent) => void;
  onClose: () => void;
}) {
  const speech = useSpeech();
  const { t, locale } = speech;
  const item = dueItemOf(form.id);
  const { currency } = item;
  const language = moneyLanguage(locale);
  const saving = form.phase === 'saving';
  const refused = form.phase === 'refused';
  const [draft, setDraft] = useState<MarkDraft>(() =>
    draftToMark({ amount: decimal(item.amount) }, language, currency, TODAY),
  );
  const [problems, setProblems] = useState<MarkProblems>({});
  const amount = useRef<TextInputInstance>(null);
  const reference = useRef<TextInputInstance>(null);
  useSendingWords(saving ? t('eventBudget.mark.marking') : undefined);

  const change = (part: Partial<MarkDraft>) => {
    setDraft((was) => ({ ...was, ...part }));
    setProblems((was) =>
      Object.fromEntries(Object.entries(was).filter(([field]) => !(field in part))),
    );
  };
  const submit = () => {
    const found = markProblems(markWords(t), draft, { language, currency, today: TODAY });
    setProblems(found);
    if (found.amount != null) focusChecked(amount);
    else if (found.reference != null) focusChecked(reference);
    else if (found.paidOn == null)
      onSave({
        amount: Math.round(Number(sentAmount(draft.amount, language, currency)) * 100),
        on: draft.paidOn,
      });
  };
  const difference = differenceWords(
    t,
    decimal(item.amount),
    sentAmount(draft.amount, language, currency),
    currency,
    locale,
  );

  return (
    <BudgetPagePanel
      title={t('eventBudget.markPaid')}
      about={t('eventBudget.mark.about', {
        vendor: item.vendor,
        what: item.what,
        event: item.event,
      })}
      back={t(refused ? 'eventBudget.mark.close' : 'eventBudget.mark.cancel')}
      waits={saving}
      onClose={onClose}
      foot={
        refused ? undefined : (
          <WideButton
            label={t(saving ? 'eventBudget.mark.marking' : 'eventBudget.markPaid')}
            kind="main"
            {...(saving && { glyph: 'refresh' as const })}
            busy={saving}
            onPress={submit}
            testID="demo.budget.mark.send"
          />
        )
      }
      testID="demo.budget.mark"
    >
      {refused ? (
        <JewelNote
          jewel="ruby"
          glyph="warn"
          words={story(speech, 'alreadyPaidBy', { name: COLLEAGUE })}
          alert
          testID="demo.budget.mark.refused"
        />
      ) : (
        <>
          {form.failed && (
            <JewelNote
              key={form.attempt}
              jewel="ruby"
              glyph="warn"
              words={t('eventBudget.mark.failed')}
              alert
              testID="demo.budget.mark.failed"
            />
          )}
          <Card flush foot={0}>
            <MoneyRow
              row={{
                key: 'scheduled',
                title: t('eventBudget.mark.scheduled'),
                value: exact(speech, item.amount, currency),
                line: t('eventBudget.mark.due', { date: shortDay(speech, item.due) }),
              }}
              first
              testID="demo.budget.mark.scheduled"
            />
          </Card>
          <Labelled label={t('eventBudget.mark.amountPaid')} problem={problems.amount}>
            <AmountField
              field={amount}
              start={draft.amount}
              currency={currency}
              label={t('eventBudget.mark.amountPaid')}
              problem={problems.amount}
              saving={saving}
              onChange={(typed) => change({ amount: typed })}
            />
            {difference != null && <Difference words={difference} />}
          </Labelled>
          <Labelled label={t('eventBudget.mark.datePaid')} problem={problems.paidOn}>
            <DatePaid on={draft.paidOn} off={saving} onPick={(paidOn) => change({ paidOn })} />
          </Labelled>
          <Labelled label={t('eventBudget.mark.reference')} problem={problems.reference}>
            <DrawnField
              ref={reference}
              defaultValue=""
              onChangeText={(typed) => change({ reference: typed })}
              wrong={problems.reference != null}
              submitting={saving}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={submit}
              accessibilityLabel={t('eventBudget.mark.reference')}
              testID="demo.budget.mark.reference"
            />
          </Labelled>
        </>
      )}
    </BudgetPagePanel>
  );
}

function Labelled({
  label,
  problem,
  children,
}: {
  label: string;
  problem: string | undefined;
  children: ReactNode;
}) {
  return (
    <View style={styles.labelled}>
      <Words size={15} line={1.35} weight="semibold">
        {label}
      </Words>
      {children}
      {problem != null && <ErrorLine key={problem} words={problem} />}
    </View>
  );
}

function Difference({ words }: { words: string }) {
  useReadOut(words);

  return (
    <Words size={13} line={1.4} ink={INK2} figures accessible testID="demo.budget.mark.difference">
      {words}
    </Words>
  );
}

function AmountField({
  field,
  start,
  currency,
  label,
  problem,
  saving,
  onChange,
}: {
  field: RefObject<TextInputInstance | null>;
  start: string;
  currency: string;
  label: string;
  problem: string | undefined;
  saving: boolean;
  onChange: (typed: string) => void;
}) {
  const { locale } = useSpeech();
  const [first] = useState(start);
  const [symbolWide, setSymbolWide] = useState(SYMBOL);
  const symbol =
    numberFormat(locale, { style: 'currency', currency })
      .formatToParts(0)
      .find(({ type }) => type === 'currency')?.value ?? currency;

  return (
    <View>
      <DrawnField
        ref={field}
        defaultValue={first}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        wrong={problem != null}
        submitting={saving}
        style={{ paddingLeft: ACROSS + symbolWide + SYMBOL_GAP }}
        accessibilityLabel={label}
        testID="demo.budget.mark.amount"
      />
      <View
        style={styles.symbol}
        pointerEvents="none"
        onLayout={({ nativeEvent }) => setSymbolWide(Math.ceil(nativeEvent.layout.width))}
      >
        <Words size={17} line={1.3} ink={INK2}>
          {symbol}
        </Words>
      </View>
    </View>
  );
}

/** Today to start with, and never a later day. */
function DatePaid({
  on,
  off,
  onPick,
}: {
  on: string;
  off: boolean;
  onPick: (day: string) => void;
}) {
  const { t, locale } = useSpeech();
  const [open, setOpen] = useState(false);
  const mark = useMarkSize(20);
  const words = formatEventDate(`${on}T12:00:00Z`, 'UTC', locale);
  const label = t('eventBudget.mark.datePaid');
  const take = (picked: Date) => onPick(picked.toISOString().slice(0, 10));
  const press = () => {
    if (Platform.OS !== 'android') {
      setOpen(!open);
      return;
    }
    DateTimePickerAndroid.open({
      value: dayOf(on),
      mode: 'date',
      maximumDate: dayOf(TODAY),
      timeZoneName: 'UTC',
      onChange: (event, picked) => {
        if (event.type === 'set' && picked != null) take(picked);
      },
    });
  };

  return (
    <>
      <Pressable
        onPress={press}
        disabled={off}
        style={({ pressed }) => [styles.date, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${words}`}
        accessibilityState={{ disabled: off, expanded: open }}
        testID="demo.budget.mark.date"
      >
        <Words size={17} line={1.3} figures style={styles.grow}>
          {words}
        </Words>
        <KitMark name="calendar" size={mark} ink={INK2} weight={2} />
      </Pressable>
      {open && !off && (
        <>
          <Card flush foot={0} style={styles.picker}>
            <DateTimePicker
              value={dayOf(on)}
              mode="date"
              display="inline"
              maximumDate={dayOf(TODAY)}
              timeZoneName="UTC"
              locale={locale}
              accentColor={tokens.colorAccent}
              onChange={(_event, picked) => picked != null && take(picked)}
            />
          </Card>
          <LinkButton
            label={t('eventBudget.mark.done')}
            size={17}
            onPress={() => setOpen(false)}
            style={styles.done}
            testID="demo.budget.mark.dateDone"
          />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  labelled: { gap: 6 },
  symbol: {
    position: 'absolute',
    left: ACROSS,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  date: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: 8,
    paddingHorizontal: ACROSS,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  picker: { paddingHorizontal: 8, paddingVertical: 4 },
  done: { alignSelf: 'flex-end', paddingHorizontal: 4 },
});
