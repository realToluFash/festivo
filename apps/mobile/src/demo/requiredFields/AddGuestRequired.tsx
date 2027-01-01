import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { Field, TextField, focusChecked, focusRefused } from '../../components/Field.tsx';
import { DoneLine, Legend } from '../../components/FormLayers.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { FocusedBodyScroll, FocusedScreen, TextAction } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  NEEDS_FIELDS,
  NO_NEEDS,
  NW,
  type Needs,
  type NeedsField,
  needsLines,
} from '../guests/GuestNeeds.ts';
import { NeedsSection, useNeedsRefs } from '../guests/GuestNeedsParts.tsx';
import {
  type ShownErrors,
  afterChange,
  afterLeave,
  firstRefused,
  serverTakesFocus,
  shownCheck,
} from './formErrorRules.ts';
import {
  GUEST_LABELS,
  type GuestDraft,
  MOBILE_REFUSED,
  REQUIRED_WORD,
  type RequiredState,
  emptyProblem,
  guestFieldRequired,
  guestProblems,
  guestReadLine,
  guestStart,
  markOf,
  serverRefusesMobile,
  summaryOf,
} from './requiredFieldsRules.ts';
import {
  BringRefused,
  MissingSummary,
  type Refusal,
  Shown,
  TypedBox,
  choiceSheet,
  useTypedStaysInSight,
} from './RequiredParts.tsx';

const COMPANIONS_MOST = 10;
const LANGUAGES = ['English', 'Español', 'Français', 'Português'] as const;
const WORDS: Record<string, string> = {
  blank: 'Enter their full name.',
  tooLong: 'Shorten the name to 200 characters or fewer.',
  greetAsTooLong: 'Shorten the greeting to 40 characters or fewer.',
  emailShape: 'That does not look like an email address. Check it has an @ and a domain.',
  phoneTooShort: 'That number is too short for the United Kingdom.',
  phoneTooLong: 'That number is too long for the United Kingdom.',
  noCountry: 'Choose the country this number is from.',
};

type TextKey = 'fullName' | 'greetAs' | 'email' | 'mobile';

const TEXT_KEYS: readonly TextKey[] = ['fullName', 'greetAs', 'email', 'mobile'];

/** How long the demo's stand-in for the server takes to answer. */
const ANSWER_MS = 700;

const NEEDS_LABELS: Record<NeedsField, string> = {
  otherAllergy: NW.whichAllergy,
  otherDiet: NW.whichDiet,
  otherAccess: NW.whatElse,
  note: NW.privateNote,
};

/** How long an opening Needs takes to draw the field a refusal focuses. */
const NEEDS_OPEN_MS = 60;

function isNeed(key: string): key is NeedsField {
  return (NEEDS_FIELDS as readonly string[]).includes(key);
}

function orderOf(draft: GuestDraft): string[] {
  return [...TEXT_KEYS, ...NEEDS_FIELDS, ...draft.companions.map((_, at) => `companion-${at}`)];
}

function labelOf(key: string): string {
  return (
    GUEST_LABELS[key] ??
    NEEDS_LABELS[key as NeedsField] ??
    `Companion ${Number(key.slice('companion-'.length)) + 1}`
  );
}

function wordsOf(problem: unknown): string {
  if (typeof problem === 'string') return WORDS[problem] ?? problem;

  return (problem as { refused: string }).refused;
}

/** What the client checks refuse now, each as a required or a format error (sc-190501). */
function checked(draft: GuestDraft, needs: Needs): ShownErrors {
  const found: Record<string, { kind: 'required' | 'format'; line: string }> = {};
  for (const [key, problem] of Object.entries(guestProblems(draft)))
    found[key] = { kind: emptyProblem(problem) ? 'required' : 'format', line: wordsOf(problem) };
  for (const [key, line] of Object.entries(needsLines(needs)))
    found[key] = { kind: needs[key as NeedsField].trim() === '' ? 'required' : 'format', line };

  return found;
}

/** What leaving a field rechecks: its format, never its presence. */
function formatLine(draft: GuestDraft, key: string): string | null {
  const problem = guestProblems(draft)[key];

  return problem == null || emptyProblem(problem) ? null : wordsOf(problem);
}

function startErrors(start: RequiredState): ShownErrors {
  if (start === 'refused' || start === 'badEmail') return checked(guestStart(start), NO_NEEDS);
  if (start === 'serverRefused') return { mobile: { kind: 'server', line: MOBILE_REFUSED } };

  return {};
}

/** Add guest as sc-190500 marks it: the product's Field carries Required in its pill where the rules need a value, and the others carry nothing. */
export function AddGuestRequired({
  open,
  start,
  opener,
  onClose,
}: {
  open: boolean;
  start: RequiredState;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<GuestDraft>(() => guestStart(start));
  const [errors, setErrors] = useState<ShownErrors>(() => startErrors(start));
  const [attempt, setAttempt] = useState(start === 'start' ? 0 : 1);
  const [choosing, setChoosing] = useState(false);
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [needs, setNeeds] = useState<Needs>(NO_NEEDS);
  const [needsOpen, setNeedsOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useReadOut(said, { answer: attempt });
  const [views] = useState(() => ({
    inputs: new Map<string, TextInputInstance>(),
    fields: new Map<string, ViewInstance>(),
  }));
  const summaryView = useRef<ViewInstance>(null);
  const needsRefs = useNeedsRefs();
  const staysInSight = useTypedStaysInSight();
  const opening = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const answer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const order = orderOf(draft);
  const check = shownCheck(order, errors, labelOf);
  const summary = summaryOf(check);
  const words = (key: string): string | null => errors[key]?.line ?? null;
  const mark = (key: string) => markOf(guestFieldRequired(key));
  const input = (key: string) => (view: TextInputInstance | null) => keep(views.inputs, key, view);
  const field = (key: string) => (view: ViewInstance | null) => keep(views.fields, key, view);
  const refOf = <T,>(from: Map<string, T>, key: string) => ({ current: from.get(key) ?? null });
  const bring = (key: string) =>
    setRefusal({ shown: refOf(views.fields, key), keep: summaryView, settled: () => {} });
  const focusedKey = () =>
    order.find((key) => views.inputs.get(key) === TextInput.State.currentlyFocusedInput()) ?? null;
  const change = (part: Partial<GuestDraft>, key?: string) => {
    setDraft({ ...draft, ...part });
    setAdded(null);
    if (key == null) return;
    const value = (part as Record<string, unknown>)[key];
    setErrors(afterChange(errors, key, typeof value === 'string' && value.trim() !== ''));
  };
  const leave = (key: string) => setErrors(afterLeave(errors, key, formatLine(draft, key)));
  const add = () => {
    if (sending) return;
    const found = checked(draft, needs);
    setErrors(found);
    const first = firstRefused(order, found);
    if (first != null) {
      setAttempt(attempt + 1);
      setSaid(guestReadLine(shownCheck(order, found, labelOf)));
      if (isNeed(first)) {
        setNeedsOpen(true);
        clearTimeout(opening.current);
        opening.current = setTimeout(() => {
          focusChecked(needsRefs[first]);
          setRefusal({ shown: needsRefs[first], keep: summaryView, settled: () => {} });
        }, NEEDS_OPEN_MS);
        return;
      }
      focusChecked(refOf(views.inputs, first));
      bring(first);
      return;
    }
    const atSend = focusedKey();
    setSending(true);
    answer.current = setTimeout(() => {
      setSending(false);
      if (!serverRefusesMobile(draft.mobile)) {
        Keyboard.dismiss();
        setAdded(draft.fullName.trim());
        return;
      }
      setErrors({ mobile: { kind: 'server', line: MOBILE_REFUSED } });
      setAttempt((now) => now + 1);
      if (!serverTakesFocus(atSend, focusedKey())) return;
      focusRefused(refOf(views.inputs, 'mobile'));
      bring('mobile');
    }, ANSWER_MS);
  };

  /** A need's error goes as its words pass the rules, or as Other is unticked and takes its field away. */
  const changeNeeds = (next: Needs) => {
    const lines = needsLines(next);
    setNeeds(next);
    setAdded(null);
    setErrors(
      Object.fromEntries(
        Object.entries(errors).filter(([key]) => !isNeed(key) || lines[key] != null),
      ),
    );
  };

  useEffect(
    () => () => {
      clearTimeout(answer.current);
      clearTimeout(opening.current);
    },
    [],
  );

  return (
    <FocusedScreen
      open={open}
      title="Add guest"
      verb={{
        label: sending ? 'Adding…' : 'Add guest',
        on: !sending,
        onPress: add,
        testID: 'required.addGuest.add',
      }}
      onCancel={onClose}
      cancelTestID="required.addGuest.cancel"
      opener={opener}
      over={
        choosing
          ? choiceSheet(
              'Language',
              LANGUAGES,
              draft.language,
              (language) => {
                change({ language });
                setChoosing(false);
              },
              () => setChoosing(false),
            )
          : null
      }
      fills
      testID="required.addGuest"
    >
      <FocusedBodyScroll
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={staysInSight}
      >
        <BringRefused refusal={refusal} />
        {summary != null && (
          <MissingSummary summary={summary} attempt={attempt} shown={summaryView} />
        )}
        {added != null && <DoneLine text={`Added ${added}. The demo keeps the form.`} />}
        <Shown shown={field('fullName')}>
          <Field
            label="Full name"
            pill={mark('fullName')}
            error={words('fullName')}
            errorAttempt={attempt}
          >
            <TypedBox>
              <TextField
                value={draft.fullName}
                ref={input('fullName')}
                onChangeText={(fullName) => change({ fullName }, 'fullName')}
                onBlur={() => leave('fullName')}
                wrong={errors.fullName != null}
                autoCapitalize="words"
                autoCorrect={false}
                accessibilityLabel="Full name"
                testID="required.addGuest.fullName"
              />
            </TypedBox>
          </Field>
        </Shown>
        <Shown shown={field('greetAs')}>
          <Field
            label="Greet as"
            pill={mark('greetAs')}
            error={words('greetAs')}
            errorAttempt={attempt}
            help="How messages greet them, such as Auntie Bisi or Dr. Okafor. Leave it blank to use their full name."
          >
            <TypedBox>
              <TextField
                value={draft.greetAs}
                ref={input('greetAs')}
                onChangeText={(greetAs) => change({ greetAs }, 'greetAs')}
                onBlur={() => leave('greetAs')}
                wrong={errors.greetAs != null}
                autoCorrect={false}
                accessibilityLabel="Greet as"
                testID="required.addGuest.greetAs"
              />
            </TypedBox>
          </Field>
        </Shown>
        <Field label="Group">
          <SelectBox
            label="Group"
            value="No group"
            onPress={() => {}}
            testID="required.addGuest.group"
          />
        </Field>
        <Shown shown={field('email')}>
          <Field
            label="Email address"
            pill={mark('email')}
            error={words('email')}
            errorAttempt={attempt}
          >
            <TypedBox>
              <TextField
                value={draft.email}
                ref={input('email')}
                onChangeText={(email) => change({ email }, 'email')}
                onBlur={() => leave('email')}
                wrong={errors.email != null}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Email address"
                testID="required.addGuest.email"
              />
            </TypedBox>
          </Field>
        </Shown>
        <Shown shown={field('mobile')}>
          <Field
            label="Mobile number"
            pill={mark('mobile')}
            error={words('mobile')}
            errorAttempt={attempt}
            help="United Kingdom, +44"
          >
            <TypedBox>
              <TextField
                value={draft.mobile}
                ref={input('mobile')}
                onChangeText={(mobile) => change({ mobile }, 'mobile')}
                onBlur={() => leave('mobile')}
                wrong={errors.mobile != null}
                keyboardType="phone-pad"
                accessibilityLabel="Mobile number"
                testID="required.addGuest.mobile"
              />
            </TypedBox>
          </Field>
        </Shown>
        <Field label="Language">
          <SelectBox
            label="Language"
            value={draft.language}
            placeholder="Not set"
            onPress={() => setChoosing(true)}
            testID="required.addGuest.language"
          />
        </Field>
        <NeedsSection
          title={NW.needs}
          needs={needs}
          onChange={changeNeeds}
          open={needsOpen}
          onToggle={() => setNeedsOpen(!needsOpen)}
          lines={Object.fromEntries(
            NEEDS_FIELDS.flatMap((key) => (errors[key] == null ? [] : [[key, errors[key].line]])),
          )}
          marks={{ other: REQUIRED_WORD }}
          refs={needsRefs}
          testID="required.addGuest.needs"
        />
        <View style={styles.tight}>
          <Legend
            text="Companions"
            line={
              draft.companions.length === 0
                ? 'None yet'
                : `${draft.companions.length} of ${COMPANIONS_MOST}`
            }
          />
          {draft.companions.map((name, at) => {
            const label = `Companion ${at + 1}`;

            return (
              <Shown key={label} shown={field(`companion-${at}`)}>
                <Field label={label} error={words(`companion-${at}`)} errorAttempt={attempt}>
                  <View style={styles.row}>
                    <View style={styles.grow}>
                      <TypedBox>
                        <TextField
                          value={name}
                          placeholder="Unnamed place"
                          ref={input(`companion-${at}`)}
                          onChangeText={(next) =>
                            change(
                              {
                                companions: draft.companions.map((one, i) =>
                                  i === at ? next : one,
                                ),
                              },
                              `companion-${at}`,
                            )
                          }
                          onBlur={() => leave(`companion-${at}`)}
                          autoCapitalize="words"
                          autoCorrect={false}
                          wrong={errors[`companion-${at}`] != null}
                          accessibilityLabel={label}
                          testID={`required.addGuest.companion.${at}`}
                        />
                      </TypedBox>
                    </View>
                    <TextAction
                      label="Remove"
                      onPress={() =>
                        change({ companions: draft.companions.filter((_, i) => i !== at) })
                      }
                      accessibilityLabel={`Remove ${label}`}
                      testID={`required.addGuest.companion.${at}.remove`}
                    />
                  </View>
                </Field>
              </Shown>
            );
          })}
          {draft.companions.length < COMPANIONS_MOST && (
            <TextAction
              label="Add a companion"
              glyph="plus"
              onPress={() => change({ companions: [...draft.companions, ''] })}
              testID="required.addGuest.addCompanion"
            />
          )}
        </View>
      </FocusedBodyScroll>
    </FocusedScreen>
  );
}

/** Keeps a field's view by its key while it is drawn, for the refusal that focuses it. */
function keep<T>(views: Map<string, T>, key: string, view: T | null): void {
  if (view == null) views.delete(key);
  else views.set(key, view);
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  body: {
    gap: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  tight: { gap: tokens.spaceLg },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
});
