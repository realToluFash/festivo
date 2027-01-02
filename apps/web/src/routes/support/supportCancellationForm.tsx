import { type ReactNode, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '../../components/EventFormParts.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { AskAlert, Choices, Dialog, Field } from '../../components/SettingsParts.tsx';
import type { Answers, useAnswers } from './supportCancellationAnswers.ts';
import { kc } from './supportCancellationWords.ts';

export function AnswersDialog({
  title,
  verb,
  answers,
  loose = [],
  onDismiss,
  onConfirm,
  children,
}: {
  title: string;
  verb: string;
  answers: ReturnType<typeof useAnswers>;
  /** Fields the API may refuse while the dialog does not show them: said above the rest. */
  loose?: readonly string[];
  onDismiss: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const said = [answers.refused, ...loose.map((name) => answers.errors[name])].filter(
    (words) => words != null,
  );

  return (
    <Dialog
      title={title}
      verb={verb}
      locked={answers.sending}
      onDismiss={() => {
        if (!answers.sending) onDismiss();
      }}
      onConfirm={onConfirm}
    >
      {said.length > 0 && <AskAlert>{said.join(' ')}</AskAlert>}
      {children}
    </Dialog>
  );
}

export function Typed({
  answers,
  name,
  type,
  label,
  help,
  inputRef,
}: {
  answers: Answers;
  name: string;
  type: 'date' | 'time';
  label: string;
  help?: string | undefined;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const error = answers.errors[name];
  const told = [help == null ? null : `${id}-help`, error == null ? null : `${id}-error`]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          ref={inputRef}
          id={id}
          type={type}
          value={answers.form[name] ?? ''}
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(event) => answers.set(name)(event.target.value)}
        />
      </div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

export function Written({
  answers,
  name,
  label,
  help,
}: {
  answers: Answers;
  name: string;
  label: string;
  help?: string;
}) {
  return (
    <Field
      label={label}
      value={answers.form[name] ?? ''}
      onChange={answers.set(name)}
      error={answers.errors[name] ?? null}
      {...(help == null ? {} : { help })}
    />
  );
}

export function Listed({
  answers,
  name,
  label,
  choices,
  help,
}: {
  answers: Answers;
  name: string;
  label: string;
  choices: readonly (readonly [string, string])[];
  help?: string;
}) {
  const { t } = useTranslation();

  return (
    <div className="sx-select">
      <Select
        label={label}
        value={answers.form[name] ?? ''}
        placeholder={t(kc('form.pick'))}
        choices={choices}
        error={answers.errors[name]}
        help={help}
        onChange={answers.set(name)}
      />
    </div>
  );
}

export function Picked({
  legend,
  choices,
  picked,
  error,
  onPick,
}: {
  legend: string;
  choices: readonly { id: string; name: string; line?: string }[];
  picked: string;
  error: string | undefined;
  onPick: (id: string) => void;
}) {
  const id = useId();

  return (
    <div
      role="group"
      aria-describedby={error == null ? undefined : id}
      className={error == null ? 'sx-pick' : 'sx-pick is-wrong'}
    >
      <Choices legend={legend} choices={choices} picked={picked} onPick={onPick} />
      {error != null && (
        <p id={id} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}
