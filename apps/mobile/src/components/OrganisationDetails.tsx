import {
  ORGANISATION_FIELDS,
  type OrganisationDetails,
  type OrganisationField,
  isNotSold,
  organisationChanges,
  organisationProblem,
} from '@soirely/domain';
import { type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { checkAll, type FieldErrors } from '../kit/formChecks.ts';
import { refusedMove } from '../kit/notReleased.ts';
import { type CardSaid, cardWords, type SaveOutcome, savedWords } from '../kit/organisationSave.ts';
import { tokens } from '../theme/tokens.ts';
import { focusPicker } from './CountryPicker.tsx';
import type { KeysBackAsk } from './EscapeAsBack.tsx';
import { Refusal } from './CreateWalkParts.tsx';
import { FailureLine } from './FailureLine.tsx';
import {
  Field,
  FieldError,
  focusChecked,
  focusRefused,
  keysStayDown,
  TextField,
} from './Field.tsx';
import { Glyph } from './Glyph.tsx';
import {
  type Choices,
  choiceName,
  type Picked,
  PickerList,
  usePickers,
} from './OrganisationPicker.tsx';
import { Initials } from './Initials.tsx';
import { PickerEdge } from './PickerEdge.tsx';
import { onceSendingSaid, useReadOut } from './ReadOut.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import {
  type AskProps,
  CardSays,
  FocusedScreen,
  Line,
  OnCard,
  Row,
  RowList,
  Section,
  SectionHead,
  SummaryCard,
  TextAction,
} from './Summary.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { ZoneSearchList } from './ZoneLists.tsx';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export type DetailsOutcome =
  Exclude<SaveOutcome, { kind: 'saved' }> | { kind: 'saved'; details: OrganisationDetails };

/** What keeps a reader from changing the details: their role, or each sign-in rule that holds it back (sc-16265). */
export type HeldBack = { by: 'role'; role: string } | { by: 'rules'; rules: readonly string[] };

/** The organisation's card: its tile, name and contact, or what was just done in their place; Edit details for those who may. */
export function OrganisationCard({
  details,
  said,
  held,
  pane,
  stepRef,
  onEdit,
  onSecurity,
}: {
  details: OrganisationDetails;
  said: CardSaid | null;
  /** Null for a reader who may edit. */
  held: HeldBack | null;
  pane: boolean;
  stepRef: Ref<ViewInstance>;
  onEdit: () => void;
  onSecurity: () => void;
}) {
  const { t } = useTranslation();
  const words = cardWords(t, details, said);

  useReadOut(words.read, { quietAtMount: true });

  return (
    <SummaryCard
      height={196}
      step={
        held == null
          ? {
              label: t('orgGeneral.edit'),
              onPress: onEdit,
              testID: 'organisation.edit',
              ref: stepRef,
            }
          : null
      }
      testID="organisation.card"
    >
      {words.read != null ? (
        <>
          <CardSays text={words.says} size={pane ? 26 : 24} heading />
          <OnCard text={words.line} />
        </>
      ) : (
        <View style={styles.who}>
          <CardTile name={details.name} side={pane ? 64 : 56} />
          <View style={styles.words}>
            <CardSays text={words.says} size={pane ? 26 : 22} heading />
            <OnCard text={words.line} />
          </View>
        </View>
      )}
      {held?.by === 'role' && (
        <LockRow
          words={t('orgGeneral.readOnly', { role: held.role })}
          testID="organisation.readOnly"
        />
      )}
      {held?.by === 'rules' &&
        held.rules.map((rule) => (
          <LockRow
            key={rule}
            words={t(
              rule === 'linking'
                ? 'orgGeneral.readOnlyUntilLinked'
                : 'orgGeneral.readOnlyUntilTwoFactor',
              { organisation: details.name },
            )}
            action={{
              label: t(rule === 'linking' ? 'signInRules.unlinkedLink' : 'signInRules.gateTurnOn'),
              onPress: onSecurity,
              testID: rule === 'linking' ? 'organisation.link' : 'organisation.turnOn',
            }}
            testID={`organisation.readOnly.${rule}`}
          />
        ))}
    </SummaryCard>
  );
}

function LockRow({
  words,
  action,
  testID,
}: {
  words: string;
  action?: { label: string; onPress: () => void; testID: string };
  testID: string;
}) {
  return (
    <View style={styles.readOnly} testID={testID}>
      <View style={styles.lock} {...hidden}>
        <Glyph name="lock" size={16} ink={tokens.colorInkOnDark} weight={2.2} />
      </View>
      <View style={styles.grow}>
        <OnCard text={words} />
        {action != null && (
          <TextAction label={action.label} onPress={action.onPress} onFill testID={action.testID} />
        )}
      </View>
    </View>
  );
}

/** The organisation's tile as the Settings list draws it, white on Confetti: a rounded square, not a face. */
function CardTile({ name, side }: { name: string; side: number }) {
  return (
    <View
      style={[styles.tile, { width: side, height: side, borderRadius: Math.round(side * 0.286) }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Initials name={name} size={Math.round(side * 0.36)} weight="bold" style={styles.accent} />
    </View>
  );
}

export function DetailRows({
  details,
  choices,
}: {
  details: OrganisationDetails;
  choices: Choices;
}) {
  const { t } = useTranslation();
  const rows: [Picked, string][] = [
    ['countryCode', t('orgGeneral.country')],
    ['currency', t('orgGeneral.currency')],
    ['timezone', t('orgGeneral.timezone')],
    ['locale', t('orgGeneral.language')],
  ];

  return (
    <Section title={t('orgGeneral.details')} foot={t('orgGeneral.defaultsNote')}>
      <RowList
        items={rows.map(([field, label]) => ({
          key: field,
          row: (
            <Row
              title={choiceName(
                choices,
                field,
                details[field],
                t('orgGeneral.currencyPlaceholder'),
              )}
              line={label}
              weight="medium"
              testID={`organisation.detail.${field}`}
            />
          ),
        }))}
      />
    </Section>
  );
}

type Typed = 'name' | 'contactAddress';

/** Where a demo state opens the screen; the product always opens it fresh. */
export interface DetailsOpening {
  picking: Picked | null;
  contactWrong: string | null;
  currencyBlank: boolean;
}

export const FRESH_DETAILS: DetailsOpening = {
  picking: null,
  contactWrong: null,
  currencyBlank: false,
};

/** Editing the details on a screen of their own; a picker's list opens in the same surface and comes back on a pick. */
export function DetailsScreen({
  saved,
  choices,
  open,
  opening = FRESH_DETAILS,
  opener,
  onSave,
  onClose,
  onSaved,
}: {
  saved: OrganisationDetails;
  choices: Choices;
  open: boolean;
  opening?: DetailsOpening;
  opener: RefObject<ScreenReaderTarget | null>;
  onSave: (values: OrganisationDetails) => Promise<DetailsOutcome>;
  onClose: () => void;
  onSaved: (details: OrganisationDetails, words: string) => void;
}) {
  const { t } = useTranslation();
  const pickers = usePickers();
  const [given, setGiven] = useState<Record<Typed, string>>(() => ({
    name: saved.name,
    contactAddress: opening.contactWrong ?? saved.contactAddress,
  }));
  const typed = useRef({ ...given });
  const [picked, setPicked] = useState<Record<Picked, string>>({
    countryCode: saved.countryCode,
    currency: saved.currency,
    timezone: saved.timezone,
    locale: saved.locale,
  });
  const [picking, setPicking] = useState<Picked | null>(opening.picking);
  const [errors, setErrors] = useState<FieldErrors<OrganisationField>>(() => ({
    ...(opening.contactWrong != null && { contactAddress: t('orgGeneral.contactInvalid') }),
    ...(opening.currencyBlank && { currency: t('orgGeneral.currencyBlank') }),
  }));
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [pressed, setPressed] = useState(opening.contactWrong != null || opening.currencyBlank);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [changes, setChanges] = useState(() => changeCount(saved, picked, given));
  const [refused, setRefused] = useState<{ field: Typed } | null>(null);
  const leaves = useLeaveAsk(open && changes > 0 && !saving, () => setDiscarding(true), onClose);
  const nameRef = useRef<TextInputInstance>(null);
  const contactRef = useRef<TextInputInstance>(null);
  const rowRefs = useRef<Partial<Record<Picked, ViewInstance | null>>>({});
  const cameBack = useRef<Picked | null>(null);
  const inPicker = useRef(opening.picking != null);

  useEffect(() => {
    if (!open || opening.contactWrong == null) return;
    const focus = setTimeout(() => focusChecked(contactRef), SETTLED_MS);

    return () => clearTimeout(focus);
  }, [open, opening.contactWrong]);

  useEffect(() => {
    if (!open || !opening.currencyBlank) return;
    const focus = setTimeout(
      () => moveScreenReaderFocus(rowRefs.current.currency ?? null),
      SETTLED_MS,
    );

    return () => clearTimeout(focus);
  }, [open, opening.currencyBlank]);

  useEffect(() => {
    const field = cameBack.current;
    if (picking != null || field == null) return;
    cameBack.current = null;
    const focus = setTimeout(
      () => moveScreenReaderFocus(rowRefs.current[field] ?? null),
      SETTLED_MS,
    );

    return () => clearTimeout(focus);
  }, [picking]);

  useEffect(() => {
    if (refused != null) focusRefused(refused.field === 'name' ? nameRef : contactRef);
  }, [refused]);

  function problem(field: OrganisationField, value: string): string | null {
    const moved = field === 'countryCode' ? refusedMove(saved.countryCode, value, t) : null;
    if (moved != null) return moved;
    const found = organisationProblem(field, value);

    return found == null ? null : t(`orgGeneral.${found}`);
  }

  function setError(field: OrganisationField, message: string | null): void {
    setErrors((previous) => {
      const next = { ...previous };
      if (message == null) delete next[field];
      else next[field] = message;

      return next;
    });
  }

  function edited(field: Typed, text: string): void {
    typed.current[field] = text;
    setChanges(changeCount(saved, picked, typed.current));
    if (errors[field] != null && problem(field, text) == null) setError(field, null);
  }

  function left(field: Typed): void {
    if (pressed) setError(field, problem(field, typed.current[field]));
  }

  function backFrom(field: Picked, code?: string): void {
    cameBack.current = field;
    inPicker.current = false;
    setPicking(null);
    if (code == null) return;
    const next = { ...picked, [field]: code };
    setPicked(next);
    setChanges(changeCount(saved, next, typed.current));
    setError(field, field === 'countryCode' ? problem(field, code) : null);
  }

  async function save(): Promise<void> {
    if (saving) return;
    const values = { ...picked, ...typed.current };
    const found = checkAll(ORGANISATION_FIELDS, problem, values);
    setPressed(true);
    setErrors(found.errors);
    if (found.first === 'name') focusChecked(nameRef);
    if (found.first === 'contactAddress') focusChecked(contactRef);
    if (found.first === 'countryCode')
      focusPicker({ current: rowRefs.current.countryCode ?? null });
    if (found.first === 'currency') focusPicker({ current: rowRefs.current.currency ?? null });
    if (found.first != null) {
      reportRefusal();
      return;
    }

    keysStayDown();
    setSaving(true);
    setFailed(null);

    const outcome = await onSave(values);
    if (outcome.kind === 'saved') await onceSendingSaid(t('orgGeneral.saving'));

    setSaving(false);
    if (outcome.kind === 'saved') {
      leaves.release();
      onSaved(outcome.details, savedWords(t, outcome.details, saved));
      return;
    }
    if (outcome.kind === 'refused') {
      setErrors(outcome.errors);
      reportRefusal();
      const first = ORGANISATION_FIELDS.find((field) => outcome.errors[field] != null);
      if (first === 'name' || first === 'contactAddress') setRefused({ field: first });
      return;
    }
    setFailed(
      outcome.kind === 'forbidden'
        ? t(outcome.byRule ? 'orgGeneral.refusedByRule' : 'orgGeneral.refused')
        : t('orgGeneral.failed'),
    );
  }

  // A Back pressed with the picker's keys up, hard after a tap, is read here after that tap: one that left the picker makes it General's Back, whose ask opens once General is drawn (qa2 #194674).
  const keysBack: KeysBackAsk = {
    asks: picking != null,
    onBack: () => {
      if (!inPicker.current) setTimeout(leaves.leave, 0);
    },
  };

  const ask: AskProps | null = discarding
    ? {
        title: t('orgGeneral.discardTitle', { count: changes }),
        line: t('orgGeneral.discardLine', { organisation: saved.name }),
        keep: { label: t('orgGeneral.keepEditing'), testID: 'organisation.details.keep' },
        confirm: {
          label: t('orgGeneral.discard'),
          testID: 'organisation.details.discard',
          removes: true,
        },
        onKeep: () => {
          setDiscarding(false);
          leaves.keep();
        },
        onConfirm: () => {
          setDiscarding(false);
          leaves.discard();
        },
      }
    : null;

  if (picking != null)
    return (
      <FocusedScreen
        open={open}
        title={pickers[picking].label}
        back={t('orgGeneral.editTitle')}
        verb={null}
        onCancel={() => backFrom(picking)}
        cancelTestID={`${pickers[picking].testID}.back`}
        opener={opener}
        keysBack={keysBack}
        fills
      >
        {picking === 'timezone' ? (
          <ZoneSearchList
            held={saved.timezone}
            value={picked.timezone}
            search={pickers.timezone.search}
            testID={pickers.timezone.testID}
            onChoose={(code) => backFrom('timezone', code)}
          />
        ) : (
          <PickerList
            choices={choices[picking]}
            search={pickers[picking].search}
            testID={pickers[picking].testID}
            value={picked[picking]}
            onChoose={(code) => backFrom(picking, code)}
          />
        )}
      </FocusedScreen>
    );

  const pickerRow = (field: Picked) => {
    const { label, testID } = pickers[field];
    const chosen = choiceName(choices, field, picked[field], t('orgGeneral.currencyPlaceholder'));
    const error = errors[field];
    const notAvailable = field === 'countryCode' && error != null && isNotSold(picked[field]);

    return (
      <View>
        <PickerEdge wrong={error != null} flat>
          <Row
            ref={(row) => {
              rowRefs.current[field] = row;
            }}
            title={chosen}
            line={label}
            opens
            invalid={error != null}
            onPress={() => {
              setGiven({ ...typed.current });
              inPicker.current = true;
              setPicking(field);
            }}
            accessibilityLabel={
              notAvailable ? `${label}, ${chosen}, ${error}` : `${label}, ${chosen}`
            }
            testID={testID}
          />
        </PickerEdge>
        {notAvailable ? (
          <View style={styles.notAvailable}>
            <Refusal
              words={error}
              size={13.5}
              answer={picked.countryCode}
              testID="orgGeneral.country.notAvailable"
            />
          </View>
        ) : (
          error != null && <FieldError message={error} attempt={errorAttempt} />
        )}
      </View>
    );
  };

  return (
    <FocusedScreen
      open={open}
      title={t('orgGeneral.editTitle')}
      verb={{
        label: t('orgGeneral.saveVerb'),
        busy: saving,
        busyLabel: t('orgGeneral.saving'),
        marked: false,
        on: changes > 0 && !saving,
        onPress: () => void save(),
        testID: 'organisation.details.save',
      }}
      onCancel={() => leaves.leave()}
      waits={saving}
      cancelTestID="organisation.details.cancel"
      opener={opener}
      ask={ask}
      keysBack={keysBack}
      testID="organisation.details"
    >
      {failed != null && <FailureLine words={failed} testID="organisation.details.failed" />}
      <Field label={t('orgGeneral.name')} error={errors.name} errorAttempt={errorAttempt}>
        <TextField
          ref={nameRef}
          defaultValue={given.name}
          onChangeText={(text) => edited('name', text)}
          onBlur={() => left('name')}
          wrong={errors.name != null}
          submitting={saving}
          autoCapitalize="words"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="next"
          onSubmitEditing={() => contactRef.current?.focus()}
          submitBehavior="submit"
          accessibilityLabel={t('orgGeneral.name')}
          testID="organisation.name"
        />
      </Field>
      {pickerRow('countryCode')}
      <Field
        label={t('orgGeneral.contact')}
        error={errors.contactAddress}
        errorAttempt={errorAttempt}
      >
        <TextField
          ref={contactRef}
          defaultValue={given.contactAddress}
          onChangeText={(text) => edited('contactAddress', text)}
          onBlur={() => left('contactAddress')}
          wrong={errors.contactAddress != null}
          submitting={saving}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          accessibilityLabel={t('orgGeneral.contact')}
          testID="organisation.contact"
        />
      </Field>
      <View style={styles.group}>
        <SectionHead title={t('orgGeneral.defaults')} />
        <RowList
          items={(['currency', 'timezone'] as const).map((field) => ({
            key: field,
            row: pickerRow(field),
          }))}
        />
        <Line size={14} text={t('orgGeneral.defaultsNote')} />
      </View>
      <View style={styles.group}>
        <SectionHead title={t('orgGeneral.invitations')} />
        {pickerRow('locale')}
        <Line size={14} text={t('orgGeneral.languageHint')} />
      </View>
    </FocusedScreen>
  );
}

function changeCount(
  saved: OrganisationDetails,
  picked: Record<Picked, string>,
  typed: Record<Typed, string>,
): number {
  return Object.keys(organisationChanges(saved, { ...picked, ...typed })).length;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  tile: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.colorCard },
  accent: { color: tokens.colorAccentText },
  readOnly: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    marginTop: 'auto',
  },
  lock: { marginTop: 1 },
  group: { gap: tokens.spaceHair, paddingTop: tokens.spaceXs },
  notAvailable: { paddingTop: tokens.spaceSm },
});
