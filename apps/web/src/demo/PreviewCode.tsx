import { shapeRecovery } from '@soirely/domain';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { FieldError } from '../components/FieldError.tsx';
import { ColumnBack } from '../components/Onboarding.tsx';
import { offButton } from '../offButton.ts';
import { offField } from '../offField.ts';
import { useBusy } from './parts.tsx';
import { REVIEWER_CODES, previewSignInPath } from './previewSignIn.ts';
import type { PricingLang } from './pricing.ts';
import { CODE_LENGTH, LOCK_MS, SAMPLE, TRIES, codeDigits, timeOfDay } from './rules.ts';

type Problem =
  | 'twoFactor.codeBlank'
  | 'twoFactor.codeLength'
  | 'twoFactor.codeWrong'
  | 'twoFactor.recoveryBlank'
  | 'twoFactor.recoveryUsed'
  | 'twoFactor.recoveryWrong';

const FILLS = [
  { name: 'the app’s code', code: SAMPLE.authenticator, recovery: false },
  { name: 'a wrong code', code: '000000', recovery: false },
  { name: 'a recovery code', code: SAMPLE.recovery, recovery: true },
] as const;

/** Enter your code while the site is in preview: the product's step with nothing that offers a reset, paused or not (sc-202137). */
export function PreviewCode({
  lang,
  foot,
  paused,
}: {
  lang: PricingLang;
  foot: (controls: ReactNode) => ReactNode;
  paused: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [wrongs, setWrongs] = useState(0);
  const [liftsAt, setLiftsAt] = useState<number | null>(() =>
    paused ? Date.now() + LOCK_MS : null,
  );
  /** A pause outlasts the sign-in's five minutes, so the next code meets a sign-in that timed out (sc-29956). */
  const [outlasted, setOutlasted] = useState(false);
  const [busy, after] = useBusy();
  const field = useRef<HTMLInputElement>(null);
  const until = liftsAt == null ? null : timeOfDay(liftsAt);

  useEffect(() => {
    if (liftsAt == null) return;

    const lift = window.setTimeout(
      () => {
        setLiftsAt(null);
        setOutlasted(true);
        field.current?.focus();
      },
      Math.max(0, liftsAt - Date.now()),
    );

    return () => window.clearTimeout(lift);
  }, [liftsAt]);

  function refuse(why: Problem): void {
    setProblem(why);
    field.current?.focus();
    field.current?.select();
  }

  function unfinished(): Problem | null {
    if (recovery) return code.trim() === '' ? 'twoFactor.recoveryBlank' : null;
    if (code === '') return 'twoFactor.codeBlank';

    return code.length < CODE_LENGTH ? 'twoFactor.codeLength' : null;
  }

  function verify(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy || until != null) return;

    const found = unfinished();
    if (found != null) return refuse(found);

    setProblem(null);
    after(() => {
      if (outlasted)
        return void navigate(previewSignInPath(lang, 'code-timed-out'), { replace: true });
      if (code === (recovery ? SAMPLE.recovery : SAMPLE.authenticator))
        return void navigate('/demo/today');
      if (wrongs + 1 >= TRIES) {
        setWrongs(0);
        setCode('');
        setLiftsAt(Date.now() + LOCK_MS);
        return;
      }

      setWrongs(wrongs + 1);
      refuse(
        !recovery
          ? 'twoFactor.codeWrong'
          : code === SAMPLE.usedRecovery
            ? 'twoFactor.recoveryUsed'
            : 'twoFactor.recoveryWrong',
      );
    });
  }

  function switchTo(next: boolean): void {
    setRecovery(next);
    setCode('');
    setProblem(null);
  }

  return (
    <>
      <header className="demo-page-header">
        <Brand lockup />
      </header>
      <main id="content" className="demo-page-main">
        <section className="auth-column">
          <ColumnBack onClick={() => void navigate(previewSignInPath(lang))} />
          <div className="auth-heading">
            <h1>{recovery ? t('twoFactor.recoveryTitle') : t('twoFactor.title')}</h1>
            <p>
              {recovery
                ? t('twoFactor.recoveryIntro')
                : t('twoFactor.intro', { email: REVIEWER_CODES.email })}
            </p>
            {until != null && (
              <div className="auth-notice" role="alert">
                <p className="auth-notice-title">{t('twoFactor.pausedTitle')}</p>
                <p>{t('twoFactor.pausedBody', { time: until })}</p>
              </div>
            )}
          </div>

          <form className="auth-form" noValidate onSubmit={verify}>
            <div className={problem == null ? 'field' : 'field field-wrong'}>
              <label htmlFor="code">
                {recovery ? t('twoFactor.recoveryCode') : t('twoFactor.code')}
              </label>
              <input
                className={problem == null ? 'input code-field' : 'input code-field input-wrong'}
                id="code"
                name="code"
                type="text"
                ref={field}
                {...(recovery
                  ? { autoComplete: 'off', autoCapitalize: 'none', maxLength: 9 }
                  : { inputMode: 'numeric' as const, autoComplete: 'one-time-code' })}
                autoCorrect="off"
                spellCheck={false}
                value={code}
                {...offField(busy || until != null)}
                aria-invalid={problem != null}
                aria-describedby={problem == null ? undefined : 'code-error'}
                onChange={(event) => {
                  setCode(
                    recovery ? shapeRecovery(event.target.value) : codeDigits(event.target.value),
                  );
                  setProblem(null);
                }}
              />
              {problem != null && <FieldError id="code-error" message={t(problem)} />}
            </div>
            <button
              className="button button-primary"
              type="submit"
              aria-busy={busy}
              {...offButton(until != null)}
            >
              {until != null
                ? t('twoFactor.tryAgainAt', { time: until })
                : recovery
                  ? t('twoFactor.useThisCode')
                  : t('twoFactor.verify')}
            </button>
          </form>

          <div className="auth-asides">
            <button className="link-button" type="button" onClick={() => switchTo(!recovery)}>
              {recovery ? t('twoFactor.useApp') : t('twoFactor.useRecovery')}
            </button>
          </div>
        </section>
      </main>
      {foot(
        until == null &&
          FILLS.map((fill) => (
            <button
              key={fill.name}
              className="link-button"
              type="button"
              onClick={() => {
                switchTo(fill.recovery);
                setCode(fill.code);
              }}
            >
              Demo: fill in {fill.name}
            </button>
          )),
      )}
    </>
  );
}
