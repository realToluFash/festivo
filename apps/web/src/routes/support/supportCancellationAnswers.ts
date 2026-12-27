import { ApiError, type CancellationForm } from '@soirely/api-client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { kc } from './supportCancellationWords.ts';

type Errors = Readonly<Record<string, string>>;

export interface Answers {
  form: CancellationForm;
  errors: Errors;
  set: (key: string) => (value: string) => void;
}

/** One dialog's fields, sent as typed: the API holds every rule, and its refusal is shown under the field it names. */
export function useAnswers(first: CancellationForm) {
  const [form, setForm] = useState(first);
  const [errors, setErrors] = useState<Errors>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [tries, setTries] = useState(0);
  const { t } = useTranslation();

  useEffect(() => {
    if (tries === 0) return;
    document
      .querySelector<HTMLElement>(
        '.desk-dialog [aria-invalid="true"], .desk-dialog .sx-pick.is-wrong input',
      )
      ?.focus();
  }, [tries]);

  const set = (key: string) => (value: string) => {
    setForm((now) => ({ ...now, [key]: value }));
    setErrors((held) => Object.fromEntries(Object.entries(held).filter(([one]) => one !== key)));
    setRefused(null);
  };

  const send = <T>(ask: () => Promise<T>, onDone: (answer: T) => void, silent?: string) => {
    if (sending) return;
    setSending(true);
    setErrors({});
    setRefused(null);
    ask().then(onDone, (error: unknown) => {
      setSending(false);
      if (error instanceof ApiError && error.status === 422) {
        setErrors(error.fieldErrors());
        setTries((n) => n + 1);
        return;
      }
      const isUnanswered = !(error instanceof ApiError) || error.status >= 500;
      setRefused(
        isUnanswered
          ? (silent ?? `${t(kc('form.silent'))} ${t('support.billing.refund.reload')}`)
          : t('support.billing.credits.failed'),
      );
    });
  };

  return { form, errors, refused, sending, set, send };
}
