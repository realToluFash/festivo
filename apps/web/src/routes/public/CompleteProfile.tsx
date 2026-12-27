import { ApiError, type JoinOffers, type JoinRequest } from '@soirely/api-client';
import {
  answeringInvitation,
  countryChoices,
  deviceCountry,
  followCountry,
  formatDay,
  formatTimeOfDay,
  initials,
  phoneLengthProblem,
  pickPhoneCountry,
  startingPhoneCountry,
  waitingInvitations,
} from '@soirely/domain';
import { type FormEvent, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ManagedBanner } from '../../components/Managed.tsx';
import { Navigate, useNavigate } from 'react-router';

import { api } from '../../api.ts';
import { FieldError } from '../../components/FieldError.tsx';
import { NotAvailableLine } from '../../components/NotAvailableLine.tsx';
import { InvitationRows } from '../../components/InvitationRows.tsx';
import { LinkedNotice } from '../../components/LinkedNotice.tsx';
import { OrLine } from '../../components/OrLine.tsx';
import { AuthPage } from '../../components/AuthPage.tsx';
import { SignedInAs, StepLine } from '../../components/Onboarding.tsx';
import { PendingPage } from '../../components/Pending.tsx';
import { PhoneEntry } from '../../components/PhoneEntry.tsx';
import { StillSignedIn } from '../../components/StillSignedIn.tsx';
import { Notice } from '../../components/Notice.tsx';
import { TermsLine } from '../../components/TermsLine.tsx';
import { Unreachable } from '../../components/Unreachable.tsx';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import { useInvitationAnswers } from '../../invitations.ts';
import { offButton } from '../../offButton.ts';
import { focusWhereSent, offField } from '../../offField.ts';
import { notAvailableLine } from '../../notAvailable.ts';
import { noTextMessage, phoneProblemMessage } from '../../phoneProblem.ts';
import {
  adoptAccount,
  landingFor,
  rememberOrganisation,
  restoreSession,
  useSessionState,
} from '../../session.ts';
import { useFocusOnceShown, useStepFocus } from '../../stepFocus.ts';
import { useSignOut } from '../../signOut.ts';
import { useTermsInForce } from '../../termsInForce.ts';

type Field =
  'name' | 'organisationName' | 'countryCode' | 'timezone' | 'phoneCountryCode' | 'phoneNumber';
type Errors = Partial<Record<Field, string>>;

/** Each refusable field and the element its line sits under, in the form's order. */
const FIELD_IDS: readonly (readonly [Field, string])[] = [
  ['name', 'name'],
  ['organisationName', 'organisation'],
  ['countryCode', 'country'],
  ['phoneCountryCode', 'phone-number'],
  ['phoneNumber', 'phone-number'],
];

/** The second gate. Reached when the API says `profile_incomplete`, or straight after verifying. */
export function CompleteProfile() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { signOut, unreached } = useSignOut(() => navigate('/sign-in'));
  const state = useSessionState();
  const [waitingHeading, arriveAtWaiting] = useStepFocus();
  const [askedHere, setAskedHere] = useState(false);

  useEffect(() => {
    void restoreSession();
  }, []);

  if (state.status === 'signedOut') return <Navigate to="/sign-in" replace />;
  if (state.status === 'unreachable') return <Unreachable signedIn={false} bare />;
  if (state.status !== 'signedIn') return <PendingPage />;

  // Only the gate it is behind: an unverified account verifies first, a complete one is let in.
  const landing = landingFor(state.session.awaiting);
  const vouched = (name: string) => state.session.providers.some((p) => p.provider === name);
  const provider = vouched('google') ? 'Google' : vouched('apple') ? 'Apple' : null;
  if (landing !== '/complete-profile') return <Navigate to={landing} replace />;

  return (
    <AuthPage
      bare
      end={<SignedInAs email={state.session.email} onSignOut={() => void signOut()} />}
    >
      <LinkedNotice />

      {state.session.waitingFor != null ? (
        <Waiting
          request={state.session.waitingFor}
          email={state.session.email}
          pressed={askedHere}
          headingRef={waitingHeading}
        />
      ) : (
        <>
          <div className="auth-heading">
            <StepLine step={2} />
            <h1 tabIndex={-1}>{t('completeProfile.title')}</h1>
            <p>{t('completeProfile.intro')}</p>
            {provider != null && (
              <div className="auth-notice" role="status">
                <p>
                  {t('completeProfile.providerConfirmed', {
                    provider,
                    email: state.session.email,
                  })}
                </p>
              </div>
            )}
          </div>

          <Details
            name={state.session.name}
            needsOrganisation={state.session.needsOrganisation}
            organisationCountry={
              state.session.organisation?.countryCode ?? state.session.organisationCountry
            }
            onAsked={() => setAskedHere(true)}
            onSaved={(verificationNeeded, asked) => {
              // A phone to verify comes first; after it, an account that asked lands back here, waiting.
              if (verificationNeeded) navigate('/verify-phone?from=onboarding', { replace: true });
              else if (asked) arriveAtWaiting();
              else navigate('/app', { replace: true });
            }}
          />
        </>
      )}

      {unreached && <StillSignedIn />}
    </AuthPage>
  );
}

/** Asked to join at its domain, with nothing of that organisation's to see until somebody approves. */
function Waiting({
  request,
  email,
  pressed,
  headingRef,
}: {
  request: JoinRequest;
  email: string;
  pressed: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();
  const [withdrawing, setWithdrawing] = useState(false);
  const [failed, setFailed] = useState(false);
  const organisation = request.organisation.name;
  const locale = dateLocale();

  async function startOwn(): Promise<void> {
    setWithdrawing(true);
    setFailed(false);

    try {
      await api.withdrawJoinRequest();
      // Through the gate now: the product's no-organisation screen is where one is started.
      await adoptAccount(await api.me());
    } catch {
      setWithdrawing(false);
      setFailed(true);
    }
  }

  return (
    <>
      <div className="auth-heading">
        <h1 ref={headingRef} tabIndex={-1}>
          {t('domainJoining.waitingTitle', { organisation })}
        </h1>
        <p>{t('domainJoining.waitingIntro', { email })}</p>
      </div>

      {failed && (
        <div className="auth-notice" role="alert">
          <p className="auth-notice-title">{t('completeProfile.failedTitle')}</p>
          <p>{t('completeProfile.failedBody')}</p>
        </div>
      )}

      <div className="auth-waiting">
        <p role={pressed ? undefined : 'status'}>
          {t('domainJoining.waiting')}
          {' · '}
          {t('domainJoining.asked', {
            day: formatDay(request.askedAt, locale),
            time: formatTimeOfDay(request.askedAt, locale),
          })}
        </p>
        <p className="muted">{t('domainJoining.waitingBody', { organisation })}</p>
      </div>

      <button
        className="button"
        type="button"
        aria-busy={withdrawing}
        {...offButton(withdrawing)}
        onClick={() => void startOwn()}
      >
        {t('domainJoining.startOwnInstead')}
      </button>
    </>
  );
}

function Details({
  name,
  needsOrganisation,
  organisationCountry,
  onAsked,
  onSaved,
}: {
  name: string;
  needsOrganisation: boolean;
  organisationCountry: string | null;
  onAsked: () => void;
  onSaved: (verificationNeeded: boolean, asked: boolean) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const countries = useMemo(() => countryChoices(locale), [locale]);
  const [values, setValues] = useState(() => {
    // A browser exposes no Region setting, so its languages decide, and nothing named means blank.
    const country = deviceCountry(navigator.languages) ?? '';

    return {
      name,
      organisationName: '',
      countryCode: country,
      phoneCountryCode: startingPhoneCountry(
        needsOrganisation ? country : null,
        organisationCountry,
        country,
      ).code,
      phoneNumber: '',
    };
  });
  // The code follows the Country until the person picks one themselves (sc-485).
  const [phonePicked, setPhonePicked] = useState(false);
  // sc-150613's line is an alert once the person chose the country, and plain text when the page opened on it.
  const [countryChosen, setCountryChosen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // The refusal of a number no code can reach (sc-201615), until the number or its country changes.
  const [noText, setNoText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [askingToJoin, setAskingToJoin] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Read once, when the page opens asking for an organisation; the rows stay until the person leaves (sc-3353).
  const waiting = useInvitationAnswers(needsOrganisation);
  // Finishing lands in the first one accepted; another is a membership reached from the switcher.
  const firstJoined = waiting.firstJoined;
  const stillOpen = waitingInvitations(waiting.invitations, waiting.outcomes);
  const asksForOrganisation = needsOrganisation && firstJoined == null;
  const answering = answeringInvitation(waiting.outcomes);
  const nameInput = useRef<HTMLInputElement>(null);
  const organisationInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const countryInput = useRef<HTMLSelectElement>(null);
  // Only a self-registered account in no organisation is offered one at its domain (sc-561).
  const [offered, setOffered] = useState<JoinOffers | null>(null);
  const [own, setOwn] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [unavailableNotice, arriveAtUnavailable] = useStepFocus<HTMLDivElement>();
  const startOwnButton = useRef<HTMLButtonElement>(null);
  const land = useFocusOnceShown();

  // An account that came with no name, as Apple can send it, starts in the field it has to fill.
  useEffect(() => {
    if (name === '') nameInput.current?.focus();
  }, [name]);

  useEffect(() => {
    if (!needsOrganisation) return;

    let current = true;
    api.joinOffers().then(
      (found) => {
        if (current) setOffered(found);
      },
      // Without the offers the organisation fields show, as they would with none.
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [needsOrganisation]);

  const offers = offered?.offers ?? [];
  // A managed account (sc-563) is never offered Start my own organisation: the refusal takes its place.
  const managed = offered?.managed ?? null;
  const showOffers = asksForOrganisation && offers.length > 0 && (!own || managed != null);
  const founding = asksForOrganisation && !showOffers && managed == null;
  const termsRead = useTermsInForce();
  // Once a press is refused for them, the Terms the refusal named (sc-158263).
  const [termsNamed, setTermsNamed] = useState<string | null>(null);
  const [termsRefused, setTermsRefused] = useState(false);
  const terms = termsNamed ?? termsRead;
  const termsShown = founding && terms != null;
  const notAvailable = founding ? notAvailableLine(values.countryCode, t) : null;
  const closed = noText != null && errors.phoneNumber == null && errors.phoneCountryCode == null;
  const countryError = errors.countryCode ?? notAvailable;

  function change(field: Exclude<Field, 'timezone'>, value: string): void {
    if (field === 'countryCode') setCountryChosen(true);
    if (
      field === 'phoneNumber' ||
      field === 'phoneCountryCode' ||
      (field === 'countryCode' && !phonePicked)
    )
      setNoText(null);
    setValues((previous) => {
      const next = { ...previous, [field]: value };

      if (field === 'countryCode') {
        next.phoneCountryCode = followCountry(
          { code: previous.phoneCountryCode, picked: phonePicked },
          value,
        ).code;
      }

      return next;
    });
    setErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      // A number checked for one country says nothing about another, whether picked or followed.
      if (field === 'phoneCountryCode' || (field === 'countryCode' && !phonePicked)) {
        delete next.phoneNumber;
      }

      return next;
    });
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (answering || showOffers || saving) return;

    await send(null);
  }

  /** Saving, or asking to join `askToJoin` instead of founding: the same checks either way. An ask sends no number, since its field is hidden. */
  async function send(askToJoin: string | null, phoneNumber = values.phoneNumber): Promise<void> {
    if (saving) return;
    const founds = founding && askToJoin == null;
    setTermsRefused(false);
    // Checked before sending, every field at once, and the first one that needs attention is focused.
    const checked: Errors = {};
    if (values.name.trim() === '') checked.name = t('completeProfile.nameBlank');
    if (founds && values.organisationName.trim() === '') {
      checked.organisationName = t(
        stillOpen > 0
          ? 'completeProfile.organisationOrInvitation'
          : 'completeProfile.organisationBlank',
      );
    }
    if (founds && values.countryCode === '') {
      checked.countryCode = t('forms.countryBlank');
    }
    // Optional: an empty field is no phone, so only a typed number is checked.
    if (phoneNumber.trim() !== '') {
      const problem = phoneProblemMessage(
        phoneLengthProblem(phoneNumber, values.phoneCountryCode),
        values.phoneCountryCode,
        t,
      );
      if (problem != null) checked.phoneNumber = problem;
    }

    // A country Soirely is not available in already shows its line, so nothing is sent while it is chosen.
    const unavailable = founds && notAvailable != null;
    if (Object.keys(checked).length > 0 || unavailable) {
      setErrors(checked);
      const first =
        checked.name != null
          ? nameInput
          : checked.organisationName != null
            ? organisationInput
            : checked.countryCode != null || unavailable
              ? countryInput
              : phoneInput;
      first.current?.focus();
      return;
    }

    setSaving(true);
    setAskingToJoin(askToJoin);
    setFailed(false);
    setUnavailable(false);
    const land = focusWhereSent();

    try {
      const saved = await api.completeProfile({
        name: values.name.trim(),
        ...(askToJoin != null ? { askToJoin } : {}),
        ...(founds
          ? {
              organisationName: values.organisationName.trim(),
              countryCode: values.countryCode,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              termsAccepted: termsShown ? terms : null,
            }
          : {}),
        phoneCountryCode: values.phoneCountryCode,
        phoneNumber: phoneNumber.trim(),
      });

      if (firstJoined != null) rememberOrganisation(saved.account.id, firstJoined);
      // Before the session says it is waiting, so the waiting screen knows a click brought it as it mounts.
      if (askToJoin != null) onAsked();
      await adoptAccount(saved.account);
      onSaved(saved.verificationNeeded, askToJoin != null);
    } catch (error) {
      // Country and Code take focus only once they are on again.
      flushSync(() => setSaving(false));

      if (error instanceof ApiError && error.is('join_offer_unavailable')) {
        // Taken off the list since the screen opened: what is offered now, and the fields if nothing is.
        setOffered(await api.joinOffers().catch(() => null));
        setUnavailable(true);
        arriveAtUnavailable();
        return;
      }

      if (error instanceof ApiError && error.is('validation_failed')) {
        const refused = error.fieldErrors() as Errors;
        setErrors(refused);

        const first = FIELD_IDS.find(([field]) => refused[field] != null);
        if (first != null) land(first[1]);
        return;
      }

      const named =
        error instanceof ApiError && error.is('terms_not_accepted')
          ? error.problem.termsInForce
          : undefined;
      if (named != null) {
        setTermsNamed(named);
        setTermsRefused(true);
        return;
      }

      if (error instanceof ApiError && error.is('phone_code_undeliverable')) {
        setErrors({});
        setNoText(
          noTextMessage('verifyPhone.noText', values.phoneNumber, values.phoneCountryCode, t),
        );
        land('phone-number');
        return;
      }

      if (error instanceof ApiError && error.is('phone_taken')) {
        setErrors({ phoneNumber: t('verifyPhone.taken') });
        land('phone-number');
        return;
      }

      setFailed(true);
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={(event) => void save(event)}>
      {failed && (
        <div className="auth-notice" role="alert">
          <p className="auth-notice-title">{t('completeProfile.failedTitle')}</p>
          <p>{t('completeProfile.failedBody')}</p>
        </div>
      )}

      <div className="auth-fields">
        <div className="field">
          <label htmlFor="name">{t('completeProfile.name')}</label>
          <input
            ref={nameInput}
            className={errors.name == null ? 'input' : 'input input-wrong'}
            id="name"
            type="text"
            autoComplete="name"
            autoCorrect="off"
            spellCheck={false}
            value={values.name}
            {...offField(saving)}
            aria-invalid={errors.name != null}
            aria-describedby={errors.name == null ? undefined : 'name-error'}
            onChange={(event) => change('name', event.target.value)}
          />
          {errors.name != null && <FieldError id="name-error" message={errors.name} />}
        </div>

        {waiting.invitations.length > 0 && (
          <section className="profile-invitations" aria-labelledby="profile-invitations-heading">
            <div className="profile-invitations-head">
              <p id="profile-invitations-heading" className="profile-invitations-heading">
                {t('invitations.heading')}
              </p>
              <p className="profile-invitations-intro">
                {firstJoined != null
                  ? t('completeProfile.invitationsJoined')
                  : stillOpen === 0
                    ? t('completeProfile.invitationsNone')
                    : t('completeProfile.invitationsWaiting', { count: stillOpen })}
              </p>
            </div>
            <InvitationRows
              waiting={waiting}
              place="profile"
              after={{
                note: (id) => {
                  const outcome = waiting.outcomes[id];
                  const first =
                    outcome?.kind === 'accepted' && outcome.organisationId === firstJoined;

                  return t(
                    first ? 'completeProfile.joinedGoesThere' : 'completeProfile.joinedSwitchLater',
                  );
                },
              }}
            />
          </section>
        )}

        {asksForOrganisation && stillOpen > 0 && <OrLine words={t('completeProfile.orStartOwn')} />}

        {unavailable && (
          <div className="auth-notice" ref={unavailableNotice} tabIndex={-1}>
            <p>{t('domainJoining.unavailable')}</p>
          </div>
        )}

        {showOffers && (
          <div className="join-offers" role="group" aria-labelledby="join-offers-heading">
            <div className="join-offers-intro">
              <p className="join-offers-heading" id="join-offers-heading">
                {t('domainJoining.heading')}
              </p>
              {managed == null && (
                <p className="field-help">
                  {t('domainJoining.intro', { domain: offered?.domain ?? '' })}
                </p>
              )}
            </div>
            {offers.map((offer) => (
              <div className="join-offer" key={offer.id}>
                <span className="org-tile" aria-hidden="true">
                  {initials(offer.name)}
                </span>
                <div className="join-offer-text">
                  <p className="join-offer-title">
                    {t('domainJoining.usesSoirely', { organisation: offer.name })}
                  </p>
                  <p className="field-help">{t('domainJoining.approvesFirst')}</p>
                </div>
                <button
                  className={offers.length === 1 ? 'button button-primary' : 'button'}
                  type="button"
                  aria-label={t('domainJoining.askLabel', { organisation: offer.name })}
                  disabled={saving && askingToJoin !== offer.id}
                  {...offButton(saving && askingToJoin === offer.id)}
                  onClick={() => void send(offer.id, '')}
                >
                  {t('domainJoining.ask')}
                </button>
              </div>
            ))}
            {managed != null ? (
              <ManagedBanner managed={managed} level={3} way={false} />
            ) : (
              <button
                ref={startOwnButton}
                className="button"
                type="button"
                disabled={saving}
                onClick={() => {
                  setOwn(true);
                  land(() => organisationInput.current);
                }}
              >
                {t('domainJoining.startOwn')}
              </button>
            )}
          </div>
        )}

        {asksForOrganisation && !showOffers && managed != null && (
          <ManagedBanner managed={managed} level={3} way={false} />
        )}

        {asksForOrganisation && offers.length > 0 && own && (
          <button
            className="link-button join-offers-back"
            type="button"
            onClick={() => {
              setOwn(false);
              land(() => startOwnButton.current);
            }}
          >
            {t('domainJoining.askInstead', { domain: offered?.domain ?? '' })}
          </button>
        )}

        {founding && (
          <>
            <div className="field">
              <label htmlFor="organisation">{t('completeProfile.organisation')}</label>
              <input
                ref={organisationInput}
                className={errors.organisationName == null ? 'input' : 'input input-wrong'}
                id="organisation"
                type="text"
                autoComplete="organization"
                autoCorrect="off"
                spellCheck={false}
                value={values.organisationName}
                {...offField(saving)}
                aria-invalid={errors.organisationName != null}
                aria-describedby={
                  errors.organisationName == null
                    ? 'organisation-help'
                    : 'organisation-error organisation-help'
                }
                onChange={(event) => change('organisationName', event.target.value)}
              />
              {errors.organisationName != null && (
                <FieldError id="organisation-error" message={errors.organisationName} />
              )}
              <p className="field-help" id="organisation-help">
                {t('completeProfile.organisationHelp')}
              </p>
            </div>

            <div className={countryError == null ? 'field' : 'field field-wrong'}>
              <label htmlFor="country">{t('completeProfile.country')}</label>
              <select
                className={countryError == null ? 'input' : 'input input-wrong'}
                id="country"
                ref={countryInput}
                value={values.countryCode}
                disabled={saving}
                aria-invalid={countryError != null}
                aria-describedby={countryError == null ? undefined : 'country-error'}
                onChange={(event) => change('countryCode', event.target.value)}
              >
                <option value="" disabled hidden />
                {countries.map(({ code, name: countryName }) => (
                  <option key={code} value={code}>
                    {countryName}
                  </option>
                ))}
              </select>
              {countryError != null && (
                <NotAvailableLine
                  id="country-error"
                  line={countryError}
                  announce={errors.countryCode != null || countryChosen}
                />
              )}
            </div>

            {errors.timezone != null && (
              <FieldError id="timezone-error" message={errors.timezone} />
            )}
          </>
        )}

        {!showOffers && (
          <PhoneEntry
            label={
              <span className="auth-label-row">
                {t('verifyPhone.numberLabel')}
                <span className="auth-optional">{t('completeProfile.optional')}</span>
              </span>
            }
            country={values.phoneCountryCode}
            number={values.phoneNumber}
            error={errors.phoneNumber ?? errors.phoneCountryCode ?? noText}
            closed={closed}
            onCarryOn={() => {
              if (!answering) void send(null, '');
            }}
            disabled={saving}
            help={t('completeProfile.mobileHelp')}
            inputRef={phoneInput}
            onCountry={(code) => {
              setPhonePicked(pickPhoneCountry(code).picked);
              change('phoneCountryCode', code);
            }}
            onNumber={(typed) => change('phoneNumber', typed)}
          />
        )}
      </div>

      {!showOffers && (
        <div className="tf-close">
          {termsRefused && <Notice kind="attention">{t('termsAtFounding.refused')}</Notice>}
          {termsShown && <TermsLine id="terms-line" />}
          <button
            className="button button-primary"
            type="submit"
            aria-busy={saving}
            aria-describedby={termsShown ? 'terms-line' : undefined}
            disabled={answering}
          >
            {saving ? t('completeProfile.saving') : t('completeProfile.save')}
          </button>
        </div>
      )}
    </form>
  );
}
