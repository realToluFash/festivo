import {
  ApiError,
  ApiUnreachableError,
  guestMatchFields,
  guestToOpen,
  type Guest,
  type GuestDetails,
  type GuestMatchField,
  type TaggedGuest,
} from '@soirely/api-client';
import {
  GREET_AS_MAXIMUM,
  GUEST_NAME_MAXIMUM,
  MOST_COMPANIONS,
  type PastedGuestReview,
  NO_NEEDS,
  type NeedsField,
  type NeedsProblems,
  type NeedsTyped,
  type Problem,
  type Problems,
  type LimitRefusal,
  type ReadOnlyRefusal,
  companionFieldWords,
  firstProblem,
  limitRefusalOf,
  readOnlyRefusalOf,
  roleHolds,
  greetAsLength,
  needsFailingCount,
  needsProblemsOf,
  needsViolations,
  pastedGuestReview,
  problemsByWho,
  problemsOf,
  type PickProblem,
  pickName,
  returnPick,
  sameGroup,
  shownProblem,
  typedProblem,
  violationProblems,
  householdRefused,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type TextInputInstance, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { api } from '../api.ts';
import { phoneProblemMessage } from '../phoneProblem.ts';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { tokens } from '../theme/tokens.ts';
import { AlertLine } from './AlertLine.tsx';
import { backToField, type GoesTo } from './backToField.ts';
import { GuestIntakeStart } from './GuestIntakeWays.tsx';
import { Field, TextField, focusRefused } from './Field.tsx';
import { DoneLine } from './FormLayers.tsx';
import { LanguageField, languageOver } from './GuestLanguage.tsx';
import { PhoneEntry } from './PhoneEntry.tsx';
import { type CountedGroup, GroupField, GroupPicker, pickProblemLine } from './GuestGroup.tsx';
import { NeedsSection, useNeedsRefs } from './GuestNeeds.tsx';
import { readOut } from './ReadOut.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { useShellLayout } from './settingsShell.ts';
import { ASK_WIDTH, FocusedScreen } from './SummaryOverlays.tsx';
import { useLimitRefusalOver } from './LimitRefusal.tsx';
import { ReadOnlyRefusalLayer } from './ReadOnlyRefusal.tsx';
import { dateLocale } from '../i18n/index.ts';
import { useSignedIn } from '../signedIn.ts';
import { TextAction } from './SummaryRows.tsx';
import { Text } from './Text.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { usePickerBack } from './usePickerBack.ts';
import {
  type GuestAddAttempt,
  type Values,
  discardNameOf,
  editOf,
  prepareGuestAdd,
  typedOf,
  valuesOf,
} from './guestValues.ts';

export type GuestFormMode = { kind: 'add' } | { kind: 'edit'; tagged: TaggedGuest };

type Ask = 'duplicate' | 'discard' | GuestMatchField[] | null;

type Refusal = 'offline' | 'notSaved' | { said: string } | null;

/** Group's refusal on Save in the API's words, said as taken once the list read again has a group of the name made. */
type GroupRefusal = { made: string | null; line: string } | null;

/** Add guest and Edit (sc-1468, sc-3773) with sc-3790's Language and sc-5519's Group and Needs: refused before sending, a duplicate asked about, a colleague's change held at the top, and offline refused with nothing typed lost. */
export function GuestForm({
  open,
  mode,
  eventId,
  startCountry,
  groups,
  onGroupsStale,
  opener,
  onClose,
  onSaved,
  fromContacts = null,
  onPasted,
  onView,
  matchesGone = 0,
}: {
  open: boolean;
  mode: GuestFormMode;
  eventId: string;
  startCountry: string;
  /** The event's groups with their people, as the list last read them. */
  groups: readonly CountedGroup[];
  /** Reads the list again, so the picker lists a group a colleague made meanwhile. */
  onGroupsStale: () => void;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onSaved: (saved: { guest: Guest; tagged: TaggedGuest | null; keepAdding?: boolean }) => void;
  /** Add guest's From contacts (sc-7579); null on a build without the picker. */
  fromContacts?: { refused: boolean; onPress: () => void } | null;
  onPasted?: (list: PastedGuestReview) => void;
  /** Opens the one guest Add guest's name warning is about (sc-202199); the form closes with its draft until it is opened again. */
  onView?: (guestId: string, typed: string) => void;
  /** Counts each time the person a name warning was about turned out to be off the list, which takes the warning down. */
  matchesGone?: number;
}) {
  const { t } = useTranslation();
  const [nothingToPaste, setNothingToPaste] = useState(false);
  const acceptsPaste = useRef(false);
  useEffect(() => {
    acceptsPaste.current = open && mode.kind === 'add' && onPasted != null;
    return () => {
      acceptsPaste.current = false;
    };
  }, [open, mode.kind, onPasted]);
  const onPasteText = useCallback(
    (text: string) => {
      if (!acceptsPaste.current || onPasted == null) return;
      const list = pastedGuestReview(text, startCountry);
      const nothing = list.rows.length === 0;
      setNothingToPaste(nothing);
      if (nothing) {
        readOut(t('pastedGuests.nothing'), { interrupts: true });
      } else {
        acceptsPaste.current = false;
        onPasted(list);
      }
    },
    [onPasted, startCountry, t],
  );
  const editing = mode.kind === 'edit' ? mode.tagged : null;
  const [first] = useState(() => valuesOf(editing?.guest ?? null, startCountry));
  const [values, setValues] = useState(first);
  const [tag, setTag] = useState(editing?.tag ?? null);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [problems, setProblems] = useState<Problems>({});
  const [ask, setAsk] = useState<Ask>(null);
  const [viewable, setViewable] = useState<string | null>(null);
  const [goneSeen, setGoneSeen] = useState(matchesGone);
  if (goneSeen !== matchesGone) {
    setGoneSeen(matchesGone);
    setAsk(null);
  }
  const [refusal, setRefusal] = useState<Refusal>(null);
  const [theirs, setTheirs] = useState<GuestDetails | null>(null);
  const [sending, setSending] = useState(false);
  const submitting = useRef(false);
  const addAttempt = useRef<GuestAddAttempt | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [limited, setLimited] = useState<LimitRefusal | null>(null);
  const [refusedReadOnly, setRefusedReadOnly] = useState<ReadOnlyRefusal | null>(null);
  const { organisation } = useSignedIn();
  const [choosing, setChoosing] = useState(false);
  const { picker: picking, show: setPicking, keysBack } = usePickerBack<true>(null);
  const [typedGroup, setTypedGroup] = useState('');
  const [returned, setReturned, returnedAttempt] = useFieldRefusal<PickProblem | null>(null);
  const [groupRefusal, setGroupRefusal] = useState<GroupRefusal>(null);
  const [needsProblems, setNeedsProblems] = useState<Record<string, NeedsProblems>>({});
  const [tried, setTried] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [kept, setKept] = useState<number | null>(null);
  const [stored, setStored] = useState(editing?.guest ?? null);
  const groupField = useRef<ViewInstance>(null);
  const needsRefs = useNeedsRefs();
  const wide = useShellLayout() === 'landscape';
  const nameField = useRef<TextInputInstance>(null);
  const greetAsField = useRef<TextInputInstance>(null);
  const emailField = useRef<TextInputInstance>(null);
  const numberField = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);
  const goesTo: GoesTo = useRef(null);
  const companionFields = useRef(new Map<number, TextInputInstance>());
  const changed = JSON.stringify(values) !== JSON.stringify(first);
  const leaves = useLeaveAsk(open && changed, () => setAsk('discard'), onClose, sending);
  const chose = editing?.guest.chosenLanguage ?? null;
  const count = values.companions.length;
  const host = values.fullName.trim();
  const companionNames = values.companions.map((one) => one.name);

  function set(next: Partial<Values>) {
    setValues((was) => ({ ...was, ...next }));
    setProblems({});
    setRefusal(null);
    setKept(null);
  }

  const needsOf = (who: string): NeedsTyped =>
    who === 'guest'
      ? values.needs
      : (values.companions[Number(who.slice(1))]?.needs ?? values.needs);

  /** After the first Save, a message clears once its field is valid; nothing new is said until the field is left. */
  function setNeeds(who: string, needs: NeedsTyped) {
    if (who === 'guest') setValues((was) => ({ ...was, needs }));
    else {
      const at = Number(who.slice(1));
      setValues((was) => ({
        ...was,
        companions: was.companions.map((one, here) => (here === at ? { ...one, needs } : one)),
      }));
    }
    setRefusal(null);
    if (!tried) return;
    const now = needsProblemsOf(needs);
    setNeedsProblems((was) => ({
      ...was,
      [who]: Object.fromEntries(
        Object.entries(was[who] ?? {}).filter(([field]) => now[field as NeedsField] != null),
      ),
    }));
  }

  function checkNeeds(who: string, field: NeedsField) {
    if (!tried) return;
    const problem = needsProblemsOf(needsOf(who))[field];
    setNeedsProblems((was) => ({ ...was, [who]: { ...was[who], [field]: problem } }));
  }

  function toggle(who: string) {
    setOpened((was) => {
      const after = new Set(was);
      if (after.has(who)) after.delete(who);
      else after.add(who);
      return after;
    });
  }

  function closePicker() {
    setPicking(null);
    setTypedGroup('');
    setReturned(null);
    setTimeout(() => moveScreenReaderFocus(groupField.current), 300);
  }

  function pickGroup(group: Values['group']) {
    set({ group });
    setGroupRefusal(null);
    closePicker();
  }

  /** The form's order: name, contacts, the guest's needs, then each companion's name and needs. */
  function firstFailing(found: Problems, needs: Record<string, NeedsProblems>): string | null {
    const needsAt = (who: string) => {
      const field = (['otherAllergy', 'otherDiet', 'otherAccess', 'note'] as const).find(
        (one) => needs[who]?.[one] != null,
      );
      return field == null ? null : `needs:${who}:${field}`;
    };
    const order = [
      ...['fullName', 'greetAs', 'email', 'mobile'].map((key) => (found[key] == null ? null : key)),
      needsAt('guest'),
      ...values.companions.flatMap((_, at) => [
        found[`companion-${at}`] == null ? null : `companion-${at}`,
        needsAt(`c${at}`),
      ]),
    ];

    return order.find((key) => key != null) ?? null;
  }

  function refuse(found: Problems, needs: Record<string, NeedsProblems>) {
    setProblems(found);
    reportRefusal();
    setNeedsProblems(needs);
    setOpened((was) => new Set([...was, ...Object.keys(needs)]));
    const count = Object.keys(found).length + needsFailingCount(needs);
    if (count > 0) readOut(t('guestNeeds.toFix', { count }));
    const at = firstFailing(found, needs);
    if (at == null) return;
    if (!at.startsWith('needs:')) {
      focus(at);
      return;
    }
    const [, who, field] = at.split(':') as [string, string, NeedsField];
    setTimeout(() => focusRefused(needsRefs(who)[field]), 300);
  }

  function focus(key: string) {
    if (key === 'fullName') focusRefused(nameField);
    else if (key === 'greetAs') focusRefused(greetAsField);
    else if (key === 'email') focusRefused(emailField);
    else if (key === 'mobile') focusRefused(numberField);
    else {
      const at = Number(key.slice('companion-'.length));
      const field = companionFields.current.get(at);
      if (field != null) focusRefused({ current: field });
    }
  }

  function words(key: string): string | undefined {
    const problem: Problem | undefined = problems[key];

    if (problem == null) return undefined;
    if (typeof problem === 'object') return problem.refused;
    if (problem === 'blank') return t('guestList.blankName');
    if (problem === 'tooLong') return t('guestList.nameTooLong', { most: GUEST_NAME_MAXIMUM });
    if (problem === 'greetAsTooLong')
      return t('guestList.greetAsTooLong', { count: GREET_AS_MAXIMUM });
    if (problem === 'emailShape') return t('forms.emailShape');

    return (
      phoneProblemMessage(
        problem === 'phoneTooShort'
          ? 'tooShort'
          : problem === 'phoneTooLong'
            ? 'tooLong'
            : 'noCountry',
        values.country,
        t,
      ) ?? undefined
    );
  }

  async function save(allowDuplicate = false, over: string | null = tag) {
    if (submitting.current) return;
    const typed = typedOf(values);
    const found = problemsOf(typed);
    const needs = problemsByWho([values.needs, ...values.companions.map((one) => one.needs)]);
    setTried(true);

    if (firstProblem(found, count) != null || Object.keys(needs).length > 0) {
      refuse(found, needs);
      return;
    }
    setNeedsProblems({});
    setAsk(null);
    setRefusal(null);
    setAdded(null);
    submitting.current = true;
    setSending(true);
    try {
      if (editing == null) {
        const confirmation = allowDuplicate ? (Array.isArray(ask) ? 'contact' : 'name') : null;
        const { attempt, input } = prepareGuestAdd(
          values,
          addAttempt.current,
          confirmation,
          randomUUID,
        );
        addAttempt.current = attempt;
        const guest = await api.addGuest(eventId, input, attempt.key);
        addAttempt.current = null;
        const keepAdding = attempt.confirmation === 'contact';
        if (keepAdding) {
          setValues(first);
          setOpened(new Set());
          setTried(false);
          setProblems({});
          setGroupRefusal(null);
          setKept(null);
          setNothingToPaste(false);
          setAdded(guest.fullName);
          backToField(nameField);
        } else {
          leaves.release();
        }
        onSaved({ guest, tagged: null, keepAdding });
      } else {
        const tagged = await api.updateGuest(
          eventId,
          editing.guest.id,
          editOf(values, allowDuplicate, stored?.group ?? null),
          over ?? editing.tag,
        );
        leaves.release();
        onSaved({ guest: tagged.guest, tagged });
      }
    } catch (error) {
      const limit = limitRefusalOf(error, 'guestAdded', t, dateLocale());
      const readOnly = readOnlyRefusalOf(error, 'guestNotLive', t, organisation?.name ?? '');

      if (readOnly != null) setRefusedReadOnly(readOnly);
      else if (limit != null) setLimited(limit);
      else if (error instanceof ApiUnreachableError) setRefusal('offline');
      else if (error instanceof ApiError && error.code === 'guest_arrived')
        setRefusal(error.problem.detail == null ? 'notSaved' : { said: error.problem.detail });
      else if (error instanceof ApiError && error.code === 'guest_already_listed') {
        const fields = editing == null ? guestMatchFields(error.problem.matchedFields) : [];
        setViewable(guestToOpen(error.problem.guest));
        setAsk(fields.some((field) => field !== 'fullName') ? fields : 'duplicate');
      } else if (error instanceof ApiError && error.status === 412 && editing != null) {
        try {
          const fresh = await api.guest(eventId, editing.guest.id);
          setTheirs(fresh.guest);
          setTag(fresh.tag);
        } catch {
          setRefusal('notSaved');
        }
      } else if (error instanceof ApiError && error.code === 'validation_failed') {
        const violations = error.problem.violations ?? [];
        const household = violations.find(
          (one) => one.propertyPath === 'companions' || one.propertyPath === 'invitedAsHousehold',
        );
        if (household != null) setRefusal({ said: household.message });
        const group = violations.find((one) => one.propertyPath.startsWith('group.'));
        if (group != null) {
          const pick = values.group;
          setGroupRefusal({
            made: pick != null && 'name' in pick ? pick.name : null,
            line: group.message,
          });
          onGroupsStale();
        }
        const refused = violationProblems(violations, typed);
        const needs = needsViolations(violations, needsOf);
        if (firstProblem(refused, count) != null || Object.keys(needs).length > 0)
          refuse(refused, needs);
        else if (group != null) setTimeout(() => moveScreenReaderFocus(groupField.current), 300);
      } else setRefusal('notSaved');
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  const clash = groupRefusal?.made == null ? null : sameGroup(groups, groupRefusal.made);
  const madeProblem =
    groupRefusal?.made == null || clash != null ? null : typedProblem(groups, groupRefusal.made);
  const cancel = () => leaves.leave();
  const backFromLimit = () => {
    setLimited(null);
    focus('fullName');
  };
  const limitOver = useLimitRefusalOver(limited, {
    billing: organisation != null && roleHolds(organisation, 'billing.manage'),
    eventId,
    onGuestList: () => {
      setLimited(null);
      cancel();
    },
    onBack: backFromLimit,
    testID: 'guest.form.limit',
  });
  const backFromReadOnly = () => {
    setRefusedReadOnly(null);
    focus('fullName');
  };
  const adding = editing == null;
  const discardName = discardNameOf(first, values);
  const [firstMatch] = Array.isArray(ask) ? ask : [];
  const matchLabels = {
    fullName: 'account.fullName',
    email: 'guestList.emailAddress',
    mobile: 'guestList.mobileNumber',
  } as const;

  return (
    <FocusedScreen
      open={open}
      title={adding ? t('guestList.addGuest') : t('guestList.editGuest')}
      verb={{
        label: adding ? t('guestList.addGuest') : t('guestList.save'),
        on: !sending,
        onPress: () => void save(),
        testID: 'guest.form.save',
      }}
      waits={sending}
      onCancel={cancel}
      keysBack={keysBack(cancel)}
      cancelTestID="guest.form.cancel"
      opener={opener}
      ask={
        ask === 'discard'
          ? {
              title: t('guestList.discardTitle'),
              line:
                discardName == null
                  ? t('eventEdit.discardLine')
                  : t('guestList.discardLine', { name: discardName }),
              keep: { label: t('guestList.keepEditing'), testID: 'guest.form.keepEditing' },
              confirm: {
                label: t('guestList.discard'),
                removes: true,
                testID: 'guest.form.discard',
              },
              onKeep: () => {
                setAsk(null);
                leaves.keep();
              },
              onConfirm: () => {
                setAsk(null);
                leaves.discard();
              },
              width: ASK_WIDTH,
            }
          : ask === 'duplicate'
            ? {
                title: t('guestList.duplicate', { name: values.fullName.trim() }),
                line: t('guestList.duplicateLine'),
                body:
                  adding && viewable != null && onView != null ? (
                    <View style={styles.view}>
                      <TextAction
                        label={t('guestList.viewGuest')}
                        onPress={() => onView(viewable, values.fullName.trim())}
                        wraps
                        testID="guest.form.view"
                      />
                    </View>
                  ) : undefined,
                keep: { label: t('guestList.changeName'), testID: 'guest.form.changeName' },
                confirm: {
                  label: adding ? t('guestList.addAnyway') : t('guestList.saveAnyway'),
                  testID: 'guest.form.anyway',
                },
                onKeep: () => {
                  setAsk(null);
                  focus('fullName');
                },
                onConfirm: () => void save(true),
              }
            : firstMatch != null && Array.isArray(ask)
              ? {
                  title: t('guestList.contactMatch'),
                  line: ask.map((field) => t(matchLabels[field])).join('\n'),
                  keep: { label: t('guestList.backToEditing'), testID: 'guest.form.backToEditing' },
                  confirm: { label: t('guestList.addAnyway'), testID: 'guest.form.anyway' },
                  onKeep: () => {
                    goesTo.current = {
                      fullName: nameField,
                      email: emailField,
                      mobile: numberField,
                    }[firstMatch];
                    setAsk(null);
                  },
                  goesTo,
                  onConfirm: () => void save(true),
                  testID: 'guest.form.match',
                }
              : null
      }
      over={
        refusedReadOnly != null
          ? {
              layer: (
                <ReadOnlyRefusalLayer
                  refusal={refusedReadOnly}
                  billing={organisation != null && roleHolds(organisation, 'billing.manage')}
                  onBack={backFromReadOnly}
                  testID="guest.form.readOnly"
                />
              ),
              onClose: backFromReadOnly,
            }
          : limitOver != null
            ? limitOver
            : picking
              ? {
                  layer: (
                    <GroupPicker
                      guestName={values.fullName.trim() === '' ? null : values.fullName.trim()}
                      groups={groups}
                      pick={values.group}
                      typed={typedGroup}
                      problem={shownProblem(groups, typedGroup, returned)}
                      errorAttempt={returnedAttempt}
                      onTyped={(text) => {
                        setTypedGroup(text);
                        setReturned(null);
                      }}
                      onReturn={(text) => {
                        setTypedGroup(text);
                        const result = returnPick(groups, text);
                        if ('problem' in result) setReturned(result.problem);
                        else pickGroup(result.pick);
                      }}
                      onPick={pickGroup}
                      onClose={closePicker}
                    />
                  ),
                  onClose: closePicker,
                }
              : choosing
                ? languageOver(
                    t('language.label'),
                    t('guestList.cancel'),
                    t('guestList.languageNotSet'),
                    values.language,
                    (code) => {
                      set({ language: code });
                      setChoosing(false);
                    },
                    () => setChoosing(false),
                  )
                : null
      }
      testID="guest.form"
    >
      {added != null && <DoneLine text={t('guestList.justAdded', { name: added })} />}
      {refusal === 'offline' && (
        <View style={styles.refusal} testID="guest.form.offline">
          <AlertLine text={t('guestList.offlineRefused')} />
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('guestList.offlineRefusedLine')}
          </Text>
        </View>
      )}
      {refusal === 'notSaved' && (
        <AlertLine text={adding ? t('guestList.notAdded') : t('guestList.notSaved')} />
      )}
      {refusal != null && typeof refusal === 'object' && <AlertLine text={refusal.said} />}
      {theirs != null && (
        <View style={styles.conflict} testID="guest.form.conflict">
          <AlertLine text={t('guestList.conflict')} />
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('guestList.conflictLine')}
          </Text>
          <View style={styles.choices}>
            <TextAction
              label={t('guestList.useTheirs')}
              onPress={() => {
                setValues(valuesOf(theirs, startCountry));
                setStored(theirs);
                setKept(null);
                setTheirs(null);
              }}
              testID="guest.form.useTheirs"
            />
            <TextAction
              label={t('guestList.keepMine')}
              onPress={() => {
                setTheirs(null);
                void save(false, tag);
              }}
              testID="guest.form.keepMine"
            />
          </View>
        </View>
      )}
      {adding && onPasted != null && (
        <GuestIntakeStart
          contacts={fromContacts}
          paste={{ onText: onPasteText, nothing: nothingToPaste }}
        />
      )}
      <Field label={t('account.fullName')} error={words('fullName')} errorAttempt={errorAttempt}>
        <TextField
          ref={nameField}
          accessibilityLabel={t('account.fullName')}
          value={values.fullName}
          onChangeText={(fullName) => set({ fullName })}
          wrong={problems.fullName != null}
          submitting={sending}
          autoComplete="name"
          textContentType="name"
          testID="guest.form.fullName"
        />
      </Field>
      <View style={styles.greetAs}>
        <Field
          label={t('guestList.greetAs')}
          pill={t('eventForm.optional')}
          error={words('greetAs')}
          errorAttempt={errorAttempt}
          help={t('guestList.greetAsHint')}
        >
          <TextField
            ref={greetAsField}
            accessibilityLabel={t('guestList.greetAs')}
            value={values.greetAs}
            onChangeText={(greetAs) => set({ greetAs })}
            wrong={problems.greetAs != null}
            submitting={sending}
            autoCapitalize="words"
            autoCorrect={false}
            testID="guest.form.greetAs"
          />
        </Field>
        <Text size={13.5} weight="medium" style={styles.greetAsCount}>
          {t('guestList.greetAsCounter', {
            count: greetAsLength(values.greetAs),
            max: GREET_AS_MAXIMUM,
          })}
        </Text>
      </View>
      <GroupField
        value={pickName(groups, values.group)}
        isNew={values.group != null && 'name' in values.group}
        error={
          groupRefusal == null
            ? undefined
            : clash != null
              ? t('guestGroups.taken', { name: clash.name })
              : madeProblem != null
                ? pickProblemLine(t, madeProblem)
                : groupRefusal.line
        }
        errorAttempt={groupRefusal}
        onOpen={() => setPicking(true)}
        fieldRef={groupField}
      />
      <Field
        label={t('guestList.emailAddress')}
        pill={t('eventForm.optional')}
        error={words('email')}
        errorAttempt={errorAttempt}
      >
        <TextField
          ref={emailField}
          accessibilityLabel={t('guestList.emailAddress')}
          value={values.email}
          onChangeText={(email) => set({ email })}
          wrong={problems.email != null}
          submitting={sending}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          testID="guest.form.email"
        />
      </Field>
      <PhoneEntry
        label={t('guestList.mobileNumber')}
        pill={t('eventForm.optional')}
        help={adding ? '' : t('guestList.keepsLink')}
        country={values.country}
        number={values.number}
        error={words('mobile')}
        errorAttempt={errorAttempt}
        errorOn={problems.mobile === 'noCountry' ? 'country' : 'number'}
        submitting={sending}
        ref={numberField}
        pickerRef={picker}
        onCountry={(country) => set({ country })}
        onNumber={(number) => set({ number })}
        onSubmit={() => void save()}
        testID="guest.form.mobile"
      />
      <LanguageField value={values.language} chose={chose} onOpen={() => setChoosing(true)} />
      <NeedsSection
        title={t('guestNeeds.needs')}
        needs={values.needs}
        onChange={(next) => setNeeds('guest', next)}
        open={opened.has('guest')}
        onToggle={() => toggle('guest')}
        errorAttempt={errorAttempt}
        problems={needsProblems.guest ?? {}}
        fields={needsRefs('guest')}
        wide={wide}
        submitting={sending}
        onBlur={(field) => checkNeeds('guest', field)}
        testID="guest.form.needs"
      />
      <View style={styles.companions}>
        <View style={styles.legend}>
          <Text size={15} weight="bold" accessibilityRole="header">
            {t('guestList.companionsTitle')}
          </Text>
          <Text size={14.5} weight="medium" style={[styles.secondary, styles.figures]}>
            {count === 0
              ? t('guestList.noneYet', { most: MOST_COMPANIONS })
              : t('guestList.ofMost', { n: count, most: MOST_COMPANIONS })}
          </Text>
        </View>
        {values.companions.map((one, at) => {
          const label = t('guestList.companionName', { nth: at + 1, total: count });
          const { placeholder, removeLabel, shown } = companionFieldWords(
            t,
            host,
            companionNames,
            at,
            label,
          );
          const arrived =
            one.id != null &&
            (stored?.companions.some((was) => was.id === one.id && was.arrival != null) ?? false);

          return (
            <View key={one.id ?? `new-${at}`} style={styles.companionBlock}>
              <Field label={label} error={words(`companion-${at}`)} errorAttempt={errorAttempt}>
                <View style={styles.companion}>
                  <TextField
                    ref={(node) => {
                      if (node == null) companionFields.current.delete(at);
                      else companionFields.current.set(at, node);
                    }}
                    style={styles.grow}
                    accessibilityLabel={label}
                    value={one.name}
                    placeholder={placeholder}
                    onChangeText={(name) =>
                      set({
                        companions: values.companions.map((was, here) =>
                          here === at ? { ...was, name } : was,
                        ),
                      })
                    }
                    wrong={problems[`companion-${at}`] != null}
                    submitting={sending}
                    testID={`guest.form.companion.${at}`}
                  />
                  {!arrived && (
                    <TextAction
                      label={t('guestList.remove')}
                      accessibilityLabel={removeLabel}
                      onPress={() => {
                        const after = values.companions.filter((_, here) => here !== at);
                        if (
                          stored != null &&
                          householdRefused(stored, { household: true, companions: after })
                        ) {
                          setKept(at);
                          readOut(
                            t('guestList.householdComingWithout', {
                              name: stored.fullName,
                            }),
                            { interrupts: true },
                          );
                          return;
                        }
                        set({ companions: after });
                        setNeedsProblems({});
                        setOpened((was) => new Set([...was].filter((who) => !who.startsWith('c'))));
                      }}
                      testID={`guest.form.companion.${at}.remove`}
                    />
                  )}
                </View>
              </Field>
              {kept === at && stored != null && (
                <AlertLine
                  text={t('guestList.householdComingWithout', { name: stored.fullName })}
                />
              )}
              {arrived && (
                <DoneLine
                  text={t('guestList.companionStays', { name: shown })}
                  size={14}
                  reads={false}
                />
              )}
              <NeedsSection
                title={t('guestNeeds.theirNeeds')}
                needs={one.needs}
                onChange={(next) => setNeeds(`c${at}`, next)}
                open={opened.has(`c${at}`)}
                onToggle={() => toggle(`c${at}`)}
                errorAttempt={errorAttempt}
                problems={needsProblems[`c${at}`] ?? {}}
                fields={needsRefs(`c${at}`)}
                wide={wide}
                submitting={sending}
                onBlur={(field) => checkNeeds(`c${at}`, field)}
                testID={`guest.form.companion.${at}.needs`}
              />
            </View>
          );
        })}
        {count < MOST_COMPANIONS ? (
          <TextAction
            label={t('guestList.addCompanion')}
            glyph="plus"
            onPress={() =>
              set({ companions: [...values.companions, { id: null, name: '', needs: NO_NEEDS }] })
            }
            testID="guest.form.addCompanion"
          />
        ) : (
          <Text size={14.5} weight="medium" style={styles.secondary}>
            {t('guestList.mostCompanions', { most: MOST_COMPANIONS })}
          </Text>
        )}
      </View>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  view: { alignItems: 'flex-start' },
  grow: { flex: 1, minWidth: 0 },
  greetAs: { gap: 6 },
  greetAsCount: {
    color: tokens.colorInkSecondary,
    lineHeight: 13.5 * 1.4,
    fontVariant: ['tabular-nums'],
  },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  refusal: { gap: tokens.spaceXs },
  conflict: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionTint,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  companions: { gap: 8 },
  legend: { gap: 4 },
  companion: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  companionBlock: { gap: 10 },
});
