import {
  ORGANISATION_FIELDS,
  type OrganisationDetails,
  type OrganisationField,
  organisationChanges,
  organisationProblem,
} from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { checkAll, type FieldErrors } from '../../kit/formChecks.ts';
import { savedWords } from '../../kit/organisationSave.ts';
import { focusPicker } from '../../components/CountryPicker.tsx';
import { FailureLine } from '../../components/FailureLine.tsx';
import {
  Field,
  FieldError,
  focusChecked,
  focusRefused,
  keysStayDown,
  TextField,
} from '../../components/Field.tsx';
import {
  type DetailsOpening,
  type DetailsOutcome,
  FRESH_DETAILS,
} from '../../components/OrganisationDetails.tsx';
import {
  type Choices,
  choiceName,
  type Picked,
  usePickers,
} from '../../components/OrganisationPicker.tsx';
import { PickerEdge } from '../../components/PickerEdge.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import {
  type AskProps,
  FocusedScreen,
  Line,
  Row,
  RowList,
  SectionHead,
} from '../../components/Summary.tsx';
import { useLeaveAsk } from '../../components/useLeaveAsk.ts';
import { usePickerBack } from '../../components/usePickerBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { ZoneSearchList } from '../zoneRow/ZoneLists.tsx';
import { NotAvailableLine } from '../countryNotAvailable/NotAvailableLine.tsx';
import { refusedChange } from '../countryNotAvailable/rules.ts';
import type { ZoneLanguage } from '../zoneRow/zoneRows.ts';
import { PickerSearchList } from './PickerSearchList.tsx';

type Typed = 'name' | 'contactAddress';

export interface ZoneOpening {
  typed: string;
  language: ZoneLanguage;
}

/** DetailsScreen with sc-125903's Time zone list and sc-200765's no-match lines in its pickers, until dev builds them in. */
export function ZoneDetailsScreen({
  saved,
  choices,
  open,
  opening = FRESH_DETAILS,
  zone = null,
  searched = '',
  pickedCountry = null,
  opener,
  onSave,
  onClose,
  onSaved,
}: {
  saved: OrganisationDetails;
  choices: Choices;
  open: boolean;
  opening?: DetailsOpening;
  zone?: ZoneOpening | null;
  /** What the picker a state opens on already has in its search. */
  searched?: string;
  pickedCountry?: string | null;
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
    countryCode: pickedCountry ?? saved.countryCode,
    currency: saved.currency,
    timezone: saved.timezone,
    locale: saved.locale,
  });
  const {
    picker: picking,
    show: setPicking,
    keysBack: pickerKeysBack,
  } = usePickerBack<Picked>(zone == null ? opening.picking : 'timezone');
  const [startTyped, setStartTyped] = useState(zone?.typed ?? searched);
  const refusalOf = (country: string) =>
    refusedChange(saved.countryCode, country) ? t('forms.countryNotReleased') : null;
  const countryRefused = pickedCountry == null ? null : refusalOf(pickedCountry);
  const [errors, setErrors] = useState<FieldErrors<OrganisationField>>(() => ({
    ...(opening.contactWrong != null && { contactAddress: t('orgGeneral.contactInvalid') }),
    ...(opening.currencyBlank && { currency: t('orgGeneral.currencyBlank') }),
    ...(countryRefused != null && { countryCode: countryRefused }),
  }));
  const [pressed, setPressed] = useState(
    opening.contactWrong != null || opening.currencyBlank || countryRefused != null,
  );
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
    if (field === 'countryCode') return refusalOf(value);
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
    setPicking(null);
    setStartTyped('');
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
    if (found.first != null) return;

    keysStayDown();
    setSaving(true);
    setFailed(null);

    const outcome = await onSave(values);

    setSaving(false);
    if (outcome.kind === 'saved') {
      leaves.release();
      onSaved(outcome.details, savedWords(t, outcome.details, saved));
      return;
    }
    if (outcome.kind === 'refused') {
      setErrors(outcome.errors);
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

  const keysBack = pickerKeysBack(leaves.leave);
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
            value={picked.timezone}
            search={pickers.timezone.search}
            language={zone?.language ?? 'en'}
            startTyped={startTyped}
            testID="organisation.zone"
            onChoose={(code) => backFrom('timezone', code)}
          />
        ) : (
          <PickerSearchList
            field={picking}
            choices={choices[picking]}
            search={pickers[picking].search}
            startTyped={startTyped}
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
    const notAvailable = field === 'countryCode' && error != null;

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
            <NotAvailableLine
              words={error}
              announce
              answer={picked.countryCode}
              testID="orgGeneral.country.notAvailable"
            />
          </View>
        ) : (
          error != null && <FieldError message={error} />
        )}
      </View>
    );
  };

  return (
    <FocusedScreen
      open={open}
      title={t('orgGeneral.editTitle')}
      verb={{
        label: saving ? t('orgGeneral.saving') : t('orgGeneral.saveVerb'),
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
      <Field label={t('orgGeneral.name')} error={errors.name}>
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
      <Field label={t('orgGeneral.contact')} error={errors.contactAddress}>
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
  group: { gap: tokens.spaceHair, paddingTop: tokens.spaceXs },
  notAvailable: { paddingTop: tokens.spaceSm },
});
