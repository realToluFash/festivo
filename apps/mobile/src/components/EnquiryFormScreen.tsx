import {
  ApiUnreachableError,
  ENQUIRY_REACHES,
  ENQUIRY_SOURCES,
  type Enquiry,
  type EnquiryPerson,
  type Membership,
  type SameClientMatch,
} from '@soirely/api-client';
import {
  ENQUIRY_NOTE_MOST,
  type EnquiryField,
  countryChoices,
  enquiryLength,
  enquiryProblems,
  enquiryToday,
  formatEventDate,
  heldFirstCurrencyChoices,
} from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { asksBeforeLeaving } from '../kit/enquiryDraft.ts';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { api } from '../api.ts';
import { currentLocale, dateLocale } from '../i18n/index.ts';
import {
  BEST_WAY_KEYS,
  type EnquiryForm,
  type Refusals,
  SOURCE_KEYS,
  apiRefusals,
  blankForm,
  enquiryEditOf,
  firstRefused,
  formOf,
  newEnquiryInput,
  personWords,
  refusalWords,
  refusalsOf,
  sameClientAsked,
  sameClientWords,
} from '../kit/enquiries.ts';
import { untilAnswered } from '../kit/untilAnswered.ts';
import { useAccessibilitySizes } from '../layout/useLayout.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { CountryPicker } from './CountryPicker.tsx';
import { Chips } from './EnquiryParts.tsx';
import {
  Choices,
  CurrencyView,
  NoteBox,
  SelectBox,
  TypeChoices,
  useEditGap,
} from './EventEdits.tsx';
import { Field, TextField, focusChecked } from './Field.tsx';
import { Legend, SheetBody, SheetLayer } from './FormLayers.tsx';
import { useFocusedFieldInSight } from './focusedFieldInSight.ts';
import { type Picking, PickerLayer, pick, rememberOpener } from './MomentPick.tsx';
import { Notice } from './Notice.tsx';
import { PhoneCountryRow } from './PhoneCountryRow.tsx';
import { useSendingWords } from './ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Pill } from './SettingsParts.tsx';
import { FocusedScreen, TextAction } from './Summary.tsx';
import { enquiryLeaveAsk } from './enquiryLeaveAsk.ts';
import { useLeaveAsk } from './useLeaveAsk.ts';

/** The counter shows once a note nears its limit. */
const NOTE_COUNTER_FROM = 4500;

type Status = 'editing' | 'saving' | 'noConnection' | 'failed';
type ListOpen = 'type' | 'currency' | 'assigned';
type Same = Partial<Record<'phone' | 'email', SameClientMatch | null>>;

/** New enquiry, or Edit enquiry filled from the page (sc-31226): Save checks every field before it sends, and the API's own refusals land on the fields they name. */
export function EnquiryFormScreen({
  open,
  organisation,
  assigns,
  editing,
  opener,
  onClose,
  onSaved,
  onOpenSame,
}: {
  open: boolean;
  organisation: Membership;
  /** An Owner or an Admin: Assigned to is on the form. */
  assigns: boolean;
  editing: Enquiry | null;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onSaved: (enquiry: Enquiry) => void;
  onOpenSame: (id: string) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const gap = useEditGap();
  const { account } = useSignedIn();
  const locale = dateLocale();
  const savedDate = editing?.date ?? null;
  const [was] = useState<EnquiryForm>(() =>
    editing == null ? blankForm(organisation, null) : formOf(editing, organisation),
  );
  const [typed, setTyped] = useState<EnquiryForm>(was);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [flagged, setFlagged] = useState<ReadonlySet<EnquiryField>>(new Set());
  const [refused, setRefused] = useState<Refusals>({});
  const [status, setStatus] = useState<Status>('editing');
  const [sendOnce] = useState(untilAnswered);
  const [same, setSame] = useState<Same>({});
  const [assignees, setAssignees] = useState<readonly EnquiryPerson[]>([]);
  const [list, setList] = useState<ListOpen | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [target, setTarget] = useState<{ field: EnquiryField } | null>(null);
  const nameRef = useRef<TextInputInstance>(null);
  const numberRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const mindRef = useRef<TextInputInstance>(null);
  const guestsRef = useRef<TextInputInstance>(null);
  const whereRef = useRef<TextInputInstance>(null);
  const amountRef = useRef<TextInputInstance>(null);
  const dateRef = useRef<ViewInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const atAccessibilitySizes = useAccessibilitySizes();
  const offset = useRef(0);
  useFocusedFieldInSight(scroll, offset);

  useEffect(() => {
    if (!assigns) return;
    let live = true;

    api.enquiryAssignees(organisation.id).then(
      (people) => {
        if (!live) return;
        setAssignees(people);
        if (editing == null) {
          const own = people.find((person) => person.you)?.membershipId ?? null;
          setTyped((before) =>
            before.assignedTo == null ? { ...before, assignedTo: own } : before,
          );
        }
      },
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, [assigns, organisation.id, editing]);

  const busy = status === 'saving';
  const [leaving, setLeaving] = useState(false);
  const leaves = useLeaveAsk(
    open && asksBeforeLeaving(typed, editing != null),
    () => setLeaving(true),
    onClose,
    busy,
  );
  const cancel = () => leaves.leave();
  const ask = leaving
    ? enquiryLeaveAsk(
        {
          title: t('eventEdit.leaveTitle'),
          line: t('enquiries.form.leaveBody'),
          keep: t('eventEdit.keepEditing'),
          confirm: t('eventEdit.leave'),
        },
        () => {
          setLeaving(false);
          leaves.keep();
        },
        () => {
          setLeaving(false);
          leaves.discard();
        },
      )
    : null;
  const sendingSaid = useSendingWords(busy ? t('enquiries.form.saving') : undefined);
  const today = enquiryToday(account?.timezone ?? null);
  const countryName = (code: string) =>
    countryChoices(currentLocale()).find((one) => one.code === code)?.name ?? code;
  const checked = (form: EnquiryForm) =>
    refusalsOf(enquiryProblems(form, today, savedDate), (problem) =>
      refusalWords(problem, t, form.country, countryName, form.currency),
    );
  const now = checked(typed);
  const shown: Refusals = {
    ...Object.fromEntries(
      Object.entries(now).filter(([field]) => flagged.has(field as EnquiryField)),
    ),
    ...refused,
  };
  // With neither a phone nor an email, the phone is refused and takes focus, and the line is said under Email, as the demo draws it.
  const contact =
    flagged.has('phone') &&
    refused.phone == null &&
    enquiryProblems(typed, today, savedDate).some(
      (problem) => problem.field === 'phone' && problem.key === 'contactMissing',
    );
  const phoneError = contact ? undefined : shown.phone;
  const emailError = shown.email ?? (contact ? shown.phone : undefined);

  useEffect(() => {
    if (target == null) return;
    const typedIn: Partial<Record<EnquiryField, RefObject<TextInputInstance | null>>> = {
      clientName: nameRef,
      phone: numberRef,
      email: emailRef,
      mind: mindRef,
      guests: guestsRef,
      where: whereRef,
      amount: amountRef,
    };
    const input = typedIn[target.field];
    if (input != null) focusChecked(input);
    else if (target.field === 'date') moveScreenReaderFocus(dateRef.current);
  }, [target]);

  const change = (next: Partial<EnquiryForm>, fields: readonly EnquiryField[] = []) => {
    if (busy) return;
    setTyped((before) => ({ ...before, ...next }));
    if (fields.some((field) => refused[field] != null))
      setRefused((before) => {
        const left = { ...before };
        for (const field of fields) delete left[field];

        return left;
      });
  };
  const leave = (...fields: EnquiryField[]) => {
    const failing = fields.filter((field) => now[field] != null);
    if (flagged.size === 0 || failing.length === 0) return;
    setFlagged((before) => new Set([...before, ...failing]));
  };
  const askSame = (by: 'phone' | 'email') => {
    const asked = sameClientAsked(typed, by);
    if (asked == null) {
      setSame((before) => ({ ...before, [by]: null }));
      return;
    }
    api.sameClient(organisation.id, { ...asked, except: editing?.id ?? null }).then(
      (match) => setSame((before) => ({ ...before, [by]: match?.by === by ? match : null })),
      () => undefined,
    );
  };

  async function send(): Promise<void> {
    setStatus('saving');
    try {
      const saved =
        editing == null
          ? await api.createEnquiry(organisation.id, newEnquiryInput(typed, assigns))
          : await api.editEnquiry(organisation.id, editing.id, {
              ...enquiryEditOf(typed, was),
              ...(assigns && typed.assignedTo !== was.assignedTo
                ? { assignedTo: typed.assignedTo }
                : {}),
            });
      await sendingSaid();
      leaves.release();
      onSaved(saved);
    } catch (error) {
      const fields = apiRefusals(error);
      if (fields != null) {
        setRefused(fields);
        reportRefusal();
        setStatus('editing');
        const first = firstRefused(fields);
        if (first != null) setTarget({ field: first });
        return;
      }
      setStatus(error instanceof ApiUnreachableError ? 'noConnection' : 'failed');
    }
  }

  const save = () => {
    if (busy) return;
    const found = checked(typed);
    const first = firstRefused(found);
    if (first != null) {
      reportRefusal();
      setFlagged(new Set(Object.keys(found) as EnquiryField[]));
      setTarget({ field: first });
      return;
    }
    void sendOnce(send);
  };
  const closeList = () => setList(null);
  const assigned = assignees.find((person) => person.membershipId === typed.assignedTo) ?? null;
  const mindLength = enquiryLength(typed.mind);

  const over =
    picking != null
      ? {
          layer: <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />,
          onClose: () => setPicking(null),
        }
      : list != null
        ? {
            layer: (
              <SheetLayer onClose={closeList} label={t('enquiries.form.cancel')}>
                <SheetBody
                  title={
                    list === 'type'
                      ? t('enquiries.form.eventType')
                      : list === 'currency'
                        ? t('enquiries.form.currency')
                        : t('enquiries.form.assignedTo')
                  }
                  close={t('enquiries.form.cancel')}
                  onClose={closeList}
                  closeTestID="enquiry.form.sheet.close"
                >
                  {list === 'type' ? (
                    <TypeChoices
                      type={typed.eventType}
                      onPick={(type) => {
                        change({ eventType: type === typed.eventType ? null : type });
                        closeList();
                      }}
                      testID="enquiry.form.type"
                    />
                  ) : list === 'currency' ? (
                    <CurrencyView
                      code={typed.currency}
                      choices={heldFirstCurrencyChoices(
                        typed.currency,
                        currentLocale(),
                        t('eventEdit.currencyRetired'),
                      )}
                      refused={false}
                      onPick={(currency) => {
                        change({ currency }, ['amount', 'currency']);
                        closeList();
                      }}
                    />
                  ) : (
                    <Choices
                      items={assignees.map((person) => ({
                        key: person.membershipId,
                        title: personWords(person, t, true),
                      }))}
                      on={typed.assignedTo}
                      onPick={(assignedTo) => {
                        change({ assignedTo });
                        closeList();
                      }}
                      testID="enquiry.form.assigned"
                    />
                  )}
                </SheetBody>
              </SheetLayer>
            ),
            onClose: closeList,
          }
        : null;

  return (
    <FocusedScreen
      gap={gap}
      open={open}
      title={editing == null ? t('enquiries.newEnquiry') : t('enquiries.form.editEnquiry')}
      verb={null}
      waits={busy}
      onCancel={cancel}
      ask={ask}
      cancelTestID="enquiry.form.cancel"
      opener={opener}
      over={over}
      fills
      testID="enquiry.form"
    >
      <ScrollView
        ref={scroll}
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
        }}
        showsVerticalScrollIndicator={false}
      >
        {status === 'noConnection' && (
          <Notice
            tone="attention"
            mark="!"
            body={t('enquiries.form.noConnection')}
            announce
            action={{
              label: t('enquiries.form.tryAgain'),
              onPress: () => void sendOnce(send),
              testID: 'enquiry.form.tryAgain',
            }}
          />
        )}
        {status === 'failed' && (
          <Notice
            tone="broken"
            mark={tokens.marks.broken.glyph}
            body={t('enquiries.form.notSaved')}
            announce
          />
        )}
        <Field
          label={t('enquiries.form.clientName')}
          error={shown.clientName}
          errorAttempt={errorAttempt}
        >
          <TextField
            ref={nameRef}
            accessibilityLabel={t('enquiries.form.clientName')}
            value={typed.clientName}
            onChangeText={(clientName) => change({ clientName }, ['clientName'])}
            onBlur={() => leave('clientName')}
            wrong={shown.clientName != null}
            submitting={busy}
            autoCapitalize="words"
            autoComplete="name"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="next"
            onSubmitEditing={() => focusChecked(numberRef)}
            testID="enquiry.form.name"
          />
        </Field>
        <Field label={t('enquiries.form.phone')} error={phoneError} errorAttempt={errorAttempt}>
          <PhoneCountryRow
            country={typed.country}
            atAccessibilitySizes={atAccessibilitySizes}
            picker={
              <CountryPicker
                onBackAfterPicker={editing == null && !busy ? cancel : undefined}
                label={t('verifyPhone.countryLabel')}
                value={typed.country}
                onChange={(country) => change({ country }, ['phone'])}
                disabled={busy}
                withCallingCode
                testID="enquiry.form.phone.country"
              />
            }
            field={
              <TextField
                ref={numberRef}
                accessibilityLabel={t('enquiries.form.phone')}
                {...(contact && shown.phone != null ? { accessibilityHint: shown.phone } : {})}
                value={typed.phone}
                onChangeText={(phone) => change({ phone }, ['phone'])}
                onBlur={() => {
                  askSame('phone');
                  leave('phone');
                }}
                wrong={shown.phone != null}
                submitting={busy}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                returnKeyType="next"
                onSubmitEditing={() => focusChecked(emailRef)}
                testID="enquiry.form.phone.number"
              />
            }
          />
        </Field>
        <SameLine match={same.phone ?? null} onOpen={onOpenSame} />
        <Field
          label={t('enquiries.form.email')}
          error={emailError}
          errorAttempt={errorAttempt}
          help={t('enquiries.form.contactHint')}
        >
          <TextField
            ref={emailRef}
            accessibilityLabel={t('enquiries.form.email')}
            value={typed.email}
            onChangeText={(email) => change({ email }, ['email', 'phone'])}
            onBlur={() => {
              askSame('email');
              leave('email', 'phone');
            }}
            wrong={shown.email != null || contact}
            submitting={busy}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="next"
            onSubmitEditing={() => focusChecked(editing == null ? mindRef : guestsRef)}
            testID="enquiry.form.email"
          />
        </Field>
        <SameLine match={same.email ?? null} onOpen={onOpenSame} />
        {editing == null && (
          <Field
            label={t('enquiries.form.mind')}
            pill={t('enquiries.form.optional')}
            error={shown.mind}
            errorAttempt={errorAttempt}
            help={
              mindLength >= NOTE_COUNTER_FROM
                ? [
                    t('enquiries.form.mindHint'),
                    t('enquiries.form.counter', {
                      count: mindLength,
                      most: ENQUIRY_NOTE_MOST,
                    }),
                  ]
                : t('enquiries.form.mindHint')
            }
          >
            <NoteBox
              ref={mindRef}
              accessibilityLabel={t('enquiries.form.mind')}
              value={typed.mind}
              onChangeText={(mind) => change({ mind }, ['mind'])}
              wrong={shown.mind != null}
              submitting={busy}
              testID="enquiry.form.mind"
            />
          </Field>
        )}
        <View style={styles.divider}>
          <Legend text={t('enquiries.form.aboutEvent')} line={t('enquiries.form.aboutEventLine')} />
        </View>
        <Field label={t('enquiries.form.bestWay')} pill={t('enquiries.form.optional')}>
          <Chips
            items={ENQUIRY_REACHES.map((key) => ({ key, title: t(BEST_WAY_KEYS[key]) }))}
            on={typed.bestWay}
            onPick={(bestWay) => change({ bestWay })}
            off={busy}
            testID="enquiry.form.bestWay"
          />
        </Field>
        <Field label={t('enquiries.form.eventType')} pill={t('enquiries.form.optional')}>
          <SelectBox
            label={t('enquiries.form.eventType')}
            value={typed.eventType == null ? null : t(`eventTypes.${typed.eventType}`)}
            placeholder={t('enquiries.form.chooseType')}
            onPress={() => !busy && setList('type')}
            testID="enquiry.form.type"
          />
        </Field>
        <Field
          label={t('enquiries.form.date')}
          pill={t('enquiries.form.optional')}
          error={shown.date}
          errorAttempt={errorAttempt}
        >
          <SelectBox
            ref={dateRef}
            label={t('enquiries.form.date')}
            value={
              typed.date === '' ? null : formatEventDate(`${typed.date}T12:00:00Z`, 'UTC', locale)
            }
            placeholder={t('enquiries.form.chooseDate')}
            wrong={shown.date != null}
            onPress={() => {
              if (busy) return;
              rememberOpener(dateRef);
              pick(
                {
                  title: t('enquiries.form.date'),
                  mode: 'date',
                  field: { date: typed.date, time: '12:00' },
                  opensOn: { date: today, time: '12:00' },
                  take: (next) => change({ date: next.date }, ['date']),
                },
                setPicking,
              );
            }}
            testID="enquiry.form.date"
          />
        </Field>
        {typed.date !== '' && (
          <View style={styles.clear}>
            <TextAction
              label={t('enquiries.form.clearDate')}
              onPress={() => change({ date: '' }, ['date'])}
              testID="enquiry.form.date.clear"
            />
          </View>
        )}
        <Field
          label={t('enquiries.form.guests')}
          pill={t('enquiries.form.optional')}
          error={shown.guests}
          errorAttempt={errorAttempt}
        >
          <TextField
            ref={guestsRef}
            accessibilityLabel={t('enquiries.form.guests')}
            value={typed.guests}
            onChangeText={(guests) => change({ guests }, ['guests'])}
            onBlur={() => leave('guests')}
            wrong={shown.guests != null}
            submitting={busy}
            keyboardType="number-pad"
            returnKeyType="next"
            onSubmitEditing={() => focusChecked(whereRef)}
            style={styles.short}
            testID="enquiry.form.guests"
          />
        </Field>
        <Field
          label={t('enquiries.form.where')}
          pill={t('enquiries.form.optional')}
          error={shown.where}
          errorAttempt={errorAttempt}
          help={t('enquiries.form.whereHint')}
        >
          <TextField
            ref={whereRef}
            accessibilityLabel={t('enquiries.form.where')}
            value={typed.where}
            onChangeText={(where) => change({ where }, ['where'])}
            onBlur={() => leave('where')}
            wrong={shown.where != null}
            submitting={busy}
            returnKeyType="next"
            onSubmitEditing={() => focusChecked(amountRef)}
            testID="enquiry.form.where"
          />
        </Field>
        <Field
          label={t('enquiries.form.budget')}
          pill={t('enquiries.form.optional')}
          error={shown.amount ?? shown.currency}
          errorAttempt={errorAttempt}
        >
          <View style={styles.budget}>
            <TextField
              ref={amountRef}
              accessibilityLabel={t('enquiries.form.budget')}
              value={typed.amount}
              onChangeText={(amount) => change({ amount }, ['amount', 'currency'])}
              onBlur={() => leave('amount', 'currency')}
              wrong={shown.amount != null || shown.currency != null}
              submitting={busy}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={save}
              style={[styles.amount, styles.figures]}
              testID="enquiry.form.amount"
            />
            <View style={styles.currency}>
              <SelectBox
                label={t('enquiries.form.currency')}
                value={typed.currency}
                onPress={() => !busy && setList('currency')}
                testID="enquiry.form.currency"
              />
            </View>
          </View>
        </Field>
        <Field label={t('enquiries.form.foundVia')} pill={t('enquiries.form.optional')}>
          <Chips
            items={ENQUIRY_SOURCES.map((key) => ({ key, title: t(SOURCE_KEYS[key]) }))}
            on={typed.foundVia}
            onPick={(foundVia) => change({ foundVia })}
            off={busy}
            testID="enquiry.form.foundVia"
          />
        </Field>
        {assigns && (
          <Field label={t('enquiries.form.assignedTo')}>
            <SelectBox
              label={t('enquiries.form.assignedTo')}
              value={personWords(assigned, t, true)}
              onPress={() => !busy && assignees.length > 0 && setList('assigned')}
              testID="enquiry.form.assigned"
            />
          </Field>
        )}
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: Math.max(12, insets.bottom > 0 ? 12 : 34) }]}>
        <Pill
          label={
            editing == null ? t('enquiries.form.saveEnquiry') : t('enquiries.form.saveChanges')
          }
          busyLabel={t('enquiries.form.saving')}
          busy={busy}
          onPress={save}
          testID="enquiry.form.save"
        />
      </View>
    </FocusedScreen>
  );
}

/** The same client under the field that matched: named, with Open it, to someone who may see it; to anyone else, with no name. Never stops Save. */
function SameLine({
  match,
  onOpen,
}: {
  match: SameClientMatch | null;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const words = sameClientWords(match, t);
  if (match == null || words == null) return null;
  const seen = match.enquiry;

  return seen != null ? (
    <Notice
      tone="quiet"
      mark={tokens.marks.info.glyph}
      body={words}
      announce
      action={{
        label: t('enquiries.form.openIt'),
        onPress: () => onOpen(seen.id),
        testID: `enquiry.form.same.${match.by}.open`,
      }}
    />
  ) : (
    <Notice tone="quiet" mark={tokens.marks.info.glyph} body={words} announce />
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  figures: { fontVariant: ['tabular-nums'] },
  body: {
    gap: tokens.spaceXl,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  divider: {
    paddingTop: tokens.spaceXl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  clear: { flexDirection: 'row', marginTop: -tokens.spaceLg },
  short: { maxWidth: 200 },
  budget: { flexDirection: 'row', gap: tokens.spaceSm },
  amount: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  currency: { width: 128 },
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
