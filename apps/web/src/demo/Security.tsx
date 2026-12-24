import { DemoBell } from './DemoBell.tsx';
import { DemoOffline } from './DemoOffline.tsx';
import { type Provider as ApiProvider } from '@soirely/api-client';
import { formatTimeOfDay, formattingLocale } from '@soirely/domain';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Lead } from '../components/AccountParts.tsx';
import { Bones } from '../components/GeneralParts.tsx';
import { FieldError } from '../components/FieldError.tsx';
import { KeptAction, Openable, SaidLine, ShieldCard } from '../components/SecurityParts.tsx';
import {
  ASK_WORDS as A,
  type AskKind,
  CODES_MADE,
  FACTOR_LOADING_MS,
  type Device,
  type DialogStart,
  type EverywhereRefusal,
  NEW_CODES,
  OFF,
  PROOF_MINUTES,
  PROVIDERS,
  type Provider,
  RECOVERY_CODES,
  SEND_MS,
  RESULT_WORDS as R,
  type Purpose,
  SECURITY_WORDS as W,
  type SecurityPage,
  cardOf,
  dayAtTime,
  dayOf,
  deviceLine,
  devicesOf,
  everywhereRetryAt,
  keptByRule,
  linkedProviders,
  onlyWayIn,
  opening,
  otherProvider,
  othersOf,
  proveAsks,
  securityStart,
  stillLine,
  yourSecurity,
} from './security.ts';
import { ProveDialog } from '../components/AccountDialogs.tsx';
import {
  ChangePasswordDialog,
  ChoosePasswordDialog,
  FactorDialog,
  ForgotDialog,
  RecoveryDialog,
  SentDialog,
  SectionFailed,
  SetCodeDialog,
  SetupDialog,
} from '../components/SecurityDialogs.tsx';
import { afterSending } from './account.ts';
import { PreviewPasswordDialog } from './PreviewPassword.tsx';
import { PreviewWords } from './PreviewWords.tsx';
import { PREVIEW_WRONG, proveWords } from './previewWords.ts';
import {
  sampleActivate,
  sampleBegin,
  sampleChange,
  sampleEnrol,
  sampleFactor,
  samplePass,
  sampleSavePassword,
  sampleSecurityProof,
  sampleSend,
} from './securitySamples.ts';
import type { Viewer } from './settings.ts';
import {
  Ask,
  Chevron,
  Dialog,
  Field,
  Head,
  Note,
  RedAction,
  RowWords,
  TitleRow,
} from '../components/SettingsParts.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import { useLater } from '../useLater.ts';
import {
  AddAppWords,
  SaveWords,
  AddRow,
  ChoiceDialog,
  CodeStepDialog,
  FactorOpenable,
  MakeDialog,
  PasskeyDialog,
} from './Passkeys.tsx';
import {
  type FactorRow,
  PASSKEY_RESULTS as PR,
  PASSKEY_WORDS as P,
  REMOVE_WORDS as RM,
  atMost,
  codeStepOf,
  factorRows,
  firstStep,
  heldOf,
  madePasskey,
  offersApp,
  offersPasskey,
  turnOffAt,
} from './passkeys.ts';
import { SAMPLE } from './rules.ts';

/** Security at a desk in B · Summary first (Web-Security-*.dc.html): the app's page, the same for every role. */
export function Security({ viewer, state, tell }: { viewer: Viewer; state: string; tell: Tell }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const locale = useMemo(() => formattingLocale('en', navigator.language), []);
  const you = yourSecurity(viewer);
  const [start] = useState(() => securityStart(state, viewer));
  const [page, setPage] = useState(start.page);
  const [said, setSaid] = useState(start.said);
  const [open, setOpen] = useState(start.open);
  const [ask, setAsk] = useState<AskKind | null>(start.ask);
  const [dialog, setDialog] = useState<DialogStart | null>(start.dialog);
  const [proved, setProved] = useState(false);
  const later = useLater();
  const [loadMs, setLoadMs] = useState(FACTOR_LOADING_MS);
  const [deviceLoad, setDeviceLoad] = useState(start.devices);
  const [everywhereRefused, setEverywhereRefused] = useState<EverywhereRefusal | null>(
    start.everywhereRefused,
  );
  const keyFails = useRef(start.keyFails);
  const keyTry = useRef<ReturnType<typeof sampleEnrol> | null>(null);
  const [devicesTry, setDevicesTry] = useState(0);
  const [factorTry, setFactorTry] = useState(0);
  const column = useRef<HTMLDivElement>(null);
  const saidLine = useRef<HTMLParagraphElement | null>(null);
  const lineHeld = useRef(false);
  const card = cardOf(page, said);
  const devices = devicesOf(page);
  const others = othersOf(page);
  const openProvider = PROVIDERS.find((provider) => provider === open) ?? null;
  const openDevice = devices.find((device) => device.id === open) ?? null;

  function done(words: string, next: Partial<SecurityPage> = {}): void {
    setPage((now) => ({ ...now, ...next }));
    setDialog(null);
    setAsk(null);
    setOpen(null);
    setSaid(words);
  }

  function prove(purpose: Purpose, provider: Provider | null = null): void {
    setAsk(null);
    if (proved && (purpose === 'link' || purpose === 'unlink')) return provedFor(purpose, provider);
    if (
      page.passkeys.length > 0 &&
      (purpose === 'link' || purpose === 'unlink' || purpose === 'everywhere')
    )
      return setDialog(
        page.ways.password
          ? opening('password', { purpose, provider })
          : factorStep(purpose, provider),
      );
    if (purpose === 'turnOff' || purpose === 'newCodes')
      return setDialog(
        page.passkeys.length === 0 ? opening('prove', { purpose }) : factorStep(purpose),
      );
    setDialog(opening('prove', { purpose, provider }));
  }

  /** The current factor: the sheet while there is a passkey this browser can use, else the code step. */
  function factorStep(
    purpose: Purpose,
    provider: Provider | null = null,
    factor: string | null = null,
  ): DialogStart {
    return firstStep(page, page.webauthn) === 'passkey'
      ? opening('passkey', { purpose, provider, factor, sheet: true })
      : opening('codeStep', { purpose, provider, factor });
  }

  function factorPassed(start: DialogStart): void {
    const { purpose, provider, factor } = start;
    if (purpose === 'addPasskey') return setDialog(opening('make'));
    if (purpose === 'addApp') return setDialog(opening('addApp'));
    if (purpose === 'remove') {
      const gone = page.passkeys.find((one) => one.id === factor);
      if (gone == null) return done(PR.appRemoved(you.email), { app: null });
      return done(PR.passkeyRemoved(gone, you.email), {
        passkeys: page.passkeys.filter((one) => one.id !== factor),
      });
    }
    if (purpose === 'turnOff') return done(R.off(you.email), { ...OFF });
    if (purpose != null) provedFor(purpose, provider);
  }

  function turnOn(): void {
    setDialog(opening(page.webauthn ? 'choice' : 'setup'));
  }

  function provedFor(purpose: Purpose, provider: Provider | null): void {
    if (purpose === 'link' || purpose === 'unlink') {
      setProved(true);
      later(PROOF_MINUTES * 60_000, () => setProved(false));
    }
    if (purpose === 'link' && provider != null)
      done(R.linked(provider), { ways: { ...page.ways, [provider]: true } });
    else if (purpose === 'unlink' && provider != null)
      done(R.unlinked(provider), { ways: { ...page.ways, [provider]: false } });
    else if (purpose === 'everywhere') done(R.everywhere(others), { devices: here(page) });
    else if (purpose === 'turnOff') done(R.off(you.email), { ...OFF });
    else setDialog(opening('recovery', { purpose: 'newCodes' }));
  }

  function signOut(device: Device): void {
    if (device.here) {
      void navigate('/demo/sign-in');
      return;
    }
    done(R.device(device.name), { devices: page.devices.filter((id) => id !== device.id) });
  }

  useEffect(() => {
    if (said != null) focusWhenFree(() => saidLine.current);
  }, [said]);

  useEffect(() => {
    if (page.factor !== 'loading') return;
    const timer = setTimeout(() => {
      lineHeld.current = saidLine.current != null && document.activeElement === saidLine.current;
      setPage((now) => ({ ...now, factor: start.again ? 'failed' : 'loaded' }));
    }, loadMs);
    return () => clearTimeout(timer);
  }, [page.factor, loadMs, start.again]);

  useLayoutEffect(() => {
    if (page.factor !== 'loaded' || !lineHeld.current) return;
    lineHeld.current = false;
    saidLine.current?.focus();
  }, [page.factor]);

  useEffect(() => {
    if (deviceLoad !== 'loading') return;
    const timer = setTimeout(() => setDeviceLoad(start.again ? 'failed' : 'loaded'), loadMs);
    return () => clearTimeout(timer);
  }, [deviceLoad, loadMs, start.again]);

  /** The new key, failing as many tries as the state asks before it arrives. A call while a try is out joins it, so StrictMode's second mount is not a try. */
  function enrol(): ReturnType<typeof sampleEnrol> {
    if (keyTry.current != null) return keyTry.current;
    const made =
      keyFails.current <= 0
        ? sampleEnrol()
        : afterSending<Awaited<ReturnType<typeof sampleEnrol>>>(() => {
            throw new Error('two_factor_key_unavailable');
          });
    if (keyFails.current > 0) keyFails.current -= 1;
    keyTry.current = made;
    const over = () => {
      if (keyTry.current === made) keyTry.current = null;
    };
    made.then(over, over);
    return made;
  }

  function retryFactor(): void {
    setFactorTry((was) => was + 1);
    setLoadMs(SEND_MS);
    setPage((now) => ({ ...now, factor: 'loading' }));
  }

  useEffect(() => {
    if (start.everywhereRefused == null) return;
    focusWhenFree(() => document.getElementById('security-everywhere-error'));
  }, [start.everywhereRefused]);

  useEffect(() => {
    if (start.open == null) return;
    const opened = column.current?.querySelector('.account-open');
    if (opened != null && 'scrollIntoView' in opened) opened.scrollIntoView({ block: 'center' });
  }, [start.open]);

  const toggle = (key: string) => setOpen((now) => (now === key ? null : key));

  return (
    <div className="desk-page">
      <div ref={column} className="desk-column">
        <DemoOffline />
        <TitleRow title={W.title} bell={<DemoBell tell={tell} />} />
        {page.factor === 'loaded' ? (
          <ShieldCard
            says={card.says}
            summary={card.summary}
            said={card.line == null ? null : { text: card.line, done: card.done }}
            saidRef={(line) => {
              saidLine.current = line;
            }}
            step={card.step == null ? null : { label: card.step, onClick: turnOn }}
          />
        ) : (
          <SaidLine
            alone
            said={said == null ? null : { text: said, done: true }}
            saidRef={(line) => {
              saidLine.current = line;
            }}
          />
        )}
        <section className="desk-block">
          <Head title={W.ways} />
          <ul className="desk-rows account-rows">
            <li>
              <button
                type="button"
                className="desk-row account-row"
                onClick={() => setDialog(opening(page.ways.password ? 'change' : 'setCode'))}
              >
                <Lead name="keyRound" />
                <RowWords
                  title={W.password}
                  lines={[page.ways.password ? W.passwordSet : W.passwordNone]}
                />
                <Chevron />
              </button>
            </li>
            {PROVIDERS.map((provider) => {
              const line = page.ways[provider] ? W.linked(you.address[provider]) : W.notLinked;

              if (onlyWayIn(page.ways, provider))
                return (
                  <li key={provider} className="desk-row">
                    <Lead name="link" />
                    <RowWords title={provider} lines={[line]} />
                  </li>
                );

              return (
                <Openable
                  key={provider}
                  title={provider}
                  line={line}
                  lead="link"
                  on={open === provider}
                  onToggle={() => toggle(provider)}
                >
                  <WayInside
                    page={page}
                    provider={provider}
                    email={you.email}
                    onLink={() => prove('link', provider)}
                    onUnlink={() => setAsk('unlink')}
                  />
                </Openable>
              );
            })}
          </ul>
          {PROVIDERS.filter((provider) => onlyWayIn(page.ways, provider)).map((provider) => (
            <p key={provider} className="desk-foot">
              {W.last(provider)}
            </p>
          ))}
        </section>
        <section className="desk-block">
          <Head title={W.twoFactor} />
          {page.factor === 'failed' ? (
            <SectionFailed
              title={W.factorFailed}
              line={W.factorFailedLine}
              announce={factorTry === 0 && said == null ? 'alert' : null}
              onRetry={retryFactor}
            />
          ) : page.factor === 'loading' ? (
            <Bones count={1} label={W.loading} />
          ) : page.on ? (
            <FactorsCard
              page={page}
              email={you.email}
              locale={locale}
              open={open}
              onToggle={toggle}
              onRemove={() => setAsk('remove')}
              onTurnOff={() => setAsk('turnOff')}
              onNewCodes={() => setAsk('newCodes')}
              onAddPasskey={() => setDialog(factorStep('addPasskey'))}
              onAddApp={() => setDialog(factorStep('addApp'))}
            />
          ) : (
            <>
              <ul className="desk-rows account-rows">
                <li>
                  <button type="button" className="desk-row account-row" onClick={turnOn}>
                    <Lead name="shield" />
                    <RowWords
                      title={page.webauthn ? W.turnOn : W.authenticator}
                      lines={[W.offRow]}
                    />
                    <Chevron />
                  </button>
                </li>
              </ul>
              <p className="desk-foot">{page.webauthn ? W.offFootPasskey : W.offFoot}</p>
            </>
          )}
        </section>
        <section className="desk-block">
          <Head title={W.devices} />
          {deviceLoad === 'failed' ? (
            <SectionFailed
              title={t('devices.failedTitle')}
              line={t('devices.failedBody')}
              announce={devicesTry > 0 ? null : said == null ? 'alert' : 'status'}
              onRetry={() => {
                setDevicesTry((was) => was + 1);
                setLoadMs(SEND_MS);
                setDeviceLoad('loading');
              }}
            />
          ) : deviceLoad === 'loading' ? (
            <Bones count={2} label={W.loading} />
          ) : (
            <ul className="desk-rows account-rows">
              {devices.map((device) => (
                <Openable
                  key={device.id}
                  title={device.name}
                  line={deviceLine(device, locale)}
                  lead={device.kind}
                  on={open === device.id}
                  onToggle={() => toggle(device.id)}
                >
                  <p className="security-meta">
                    {W.signedFrom(dayAtTime(device.signedIn, locale), device.ip)}
                  </p>
                  <p className="security-meta">{W.expires(dayOf(device.expires, locale))}</p>
                  <div className="account-acts">
                    {device.here ? (
                      <button type="button" className="desk-text" onClick={() => signOut(device)}>
                        <Glyph name="signOut" size={17} weight={2.3} />
                        {W.signOut}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="desk-text is-red"
                        onClick={() => setAsk('signOut')}
                      >
                        {W.signOutAsking}
                      </button>
                    )}
                  </div>
                  <p className="desk-note">{device.here ? W.hereOut : W.signInAgain}</p>
                </Openable>
              ))}
            </ul>
          )}
          {deviceLoad === 'loaded' && <p className="desk-foot">{W.devicesFoot}</p>}
        </section>
        {deviceLoad === 'loaded' && others > 0 && (
          <>
            <RedAction
              label={W.everywhere}
              line={W.everywhereHint}
              onClick={() => {
                setEverywhereRefused(null);
                setAsk('everywhere');
              }}
            />
            {everywhereRefused != null && (
              <FieldError
                id="security-everywhere-error"
                message={
                  everywhereRefused === 'limited'
                    ? t('devices.everywhereLimitedBody', {
                        time: formatTimeOfDay(everywhereRetryAt(), locale),
                      })
                    : everywhereRefused === 'limitedSoon'
                      ? t('devices.everywhereLimitedSoon')
                      : t('devices.everywhereFailedBody')
                }
                focusable
              />
            )}
          </>
        )}
      </div>
      {ask === 'unlink' && openProvider != null && (
        <Ask
          title={A.unlinkTitle(openProvider)}
          line={A.unlinkLine(
            openProvider,
            you.address[openProvider],
            stillLine(page.ways, openProvider),
          )}
          keep={A.keepLinked}
          go={A.unlinkGo(openProvider)}
          onKeep={() => setAsk(null)}
          onGo={() => prove('unlink', openProvider)}
        />
      )}
      {ask === 'turnOff' && (
        <Ask
          title={A.turnOffTitle}
          line={W.turnOffLine(you.email)}
          keep={A.keepOn}
          go={A.turnOffGo}
          onKeep={() => setAsk(null)}
          onGo={() => prove('turnOff')}
        />
      )}
      {ask === 'newCodes' && (
        <Ask
          title={A.newCodesTitle}
          line={W.newCodesLine}
          keep={A.keepCodes}
          go={W.newCodes}
          red={false}
          onKeep={() => setAsk(null)}
          onGo={() => prove('newCodes')}
        />
      )}
      {ask === 'signOut' && openDevice != null && (
        <Ask
          title={A.signOutTitle(openDevice.name)}
          line={A.signOutLine}
          keep={A.keepSignedIn}
          go={A.signOutGo}
          onKeep={() => setAsk(null)}
          onGo={() => signOut(openDevice)}
        />
      )}
      {ask === 'everywhere' && (
        <Ask
          title={A.everywhereTitle}
          line={A.everywhereLine(others)}
          keep={A.keepThem(others)}
          go={A.everywhereGo(others)}
          onKeep={() => setAsk(null)}
          onGo={() => prove('everywhere')}
        />
      )}
      {ask === 'remove' && open != null && (
        <RemoveAsk
          page={page}
          open={open}
          email={you.email}
          onKeep={() => setAsk(null)}
          onGo={() => {
            setAsk(null);
            setDialog(factorStep('remove', null, open));
          }}
        />
      )}
      {dialog?.kind === 'choice' && (
        <ChoiceDialog
          making={dialog.sheet}
          onClose={() => setDialog(null)}
          onApp={() => setDialog(opening('setup'))}
          onMade={() => {
            setPage((now) => ({
              ...now,
              on: true,
              passkeys: [madePasskey(new Date(), 0)],
              unused: CODES_MADE,
            }));
            setDialog(opening('recovery', { byPasskey: true }));
          }}
        />
      )}
      {dialog?.kind === 'password' && (
        <PasswordFirst
          lead={
            proveAsks(
              dialog.purpose === 'everywhere' ? 'everywhere' : (dialog.purpose ?? 'everywhere'),
              dialog.provider,
              page,
              you.email,
            ).lead
          }
          {...(start.preview && { wrong: PREVIEW_WRONG.en['waysCard.passwordWrong'] })}
          onClose={() => setDialog(null)}
          onPassed={() =>
            dialog.purpose != null && setDialog(factorStep(dialog.purpose, dialog.provider))
          }
        />
      )}
      {dialog?.kind === 'passkey' && (
        <PasskeyDialog
          key={`${dialog.purpose ?? ''}:${dialog.factor ?? ''}`}
          lead={stepLead(dialog.purpose, dialog.provider, you.email)}
          start={{
            sheet: dialog.sheet,
            refused: dialog.refused,
            wrongs: dialog.refused ? 1 : 0,
            paused: dialog.paused,
          }}
          onClose={() => setDialog(null)}
          onPassed={() => factorPassed(dialog)}
          onCode={() => setDialog({ ...dialog, kind: 'codeStep', sheet: false })}
        />
      )}
      {dialog?.kind === 'codeStep' && (
        <CodeStepDialog
          step={codeStepOf(page)}
          webauthn={page.webauthn}
          lead={stepLead(dialog.purpose, dialog.provider, you.email)}
          onClose={() => setDialog(null)}
          onPassed={() => factorPassed(dialog)}
          onPasskey={
            firstStep(page, page.webauthn) === 'passkey'
              ? () => setDialog({ ...dialog, kind: 'passkey', sheet: true })
              : null
          }
        />
      )}
      {dialog?.kind === 'make' && (
        <MakeDialog
          exists={dialog.refused}
          onClose={() => setDialog(null)}
          onExists={() => setDialog(opening('make', { refused: true }))}
          onMade={() =>
            done(PR.passkeyAdded(you.email), {
              passkeys: [madePasskey(new Date(), page.passkeys.length), ...page.passkeys],
            })
          }
        />
      )}
      {dialog?.kind === 'addApp' && (
        <AddAppWords>
          <SetupDialog
            start={dialog}
            enrol={enrol}
            activate={sampleActivate}
            onClose={() => setDialog(null)}
            onOn={() => done(PR.appAdded(you.email), { app: new Date() })}
          />
        </AddAppWords>
      )}
      {dialog?.kind === 'change' && start.preview && (
        <PreviewWords>
          <PreviewPasswordDialog
            start={dialog}
            email={you.email}
            change={(current, next) => sampleChange(current, next, others)}
            onClose={() => setDialog(null)}
            onChanged={() => done(R.changed(others), { devices: here(page) })}
          />
        </PreviewWords>
      )}
      {dialog?.kind === 'change' && !start.preview && (
        <ChangePasswordDialog
          start={dialog}
          email={you.email}
          change={(current, next) => sampleChange(current, next, others)}
          onClose={() => setDialog(null)}
          onForgot={() => setDialog(opening('forgot', { typed: you.email }))}
          onChanged={() => done(R.changed(others), { devices: here(page) })}
        />
      )}
      {dialog?.kind === 'forgot' && (
        <ForgotDialog
          start={dialog}
          send={sampleSend}
          onClose={() => setDialog(null)}
          onSent={() => setDialog(opening('sent'))}
        />
      )}
      {dialog?.kind === 'sent' && (
        <SentDialog
          onDone={() => setDialog(null)}
          onAgain={() => setDialog(opening('forgot', { typed: you.email }))}
        />
      )}
      {dialog?.kind === 'setCode' && (
        <SetCodeDialog
          start={dialog}
          email={you.email}
          begin={sampleBegin}
          pass={samplePass}
          onClose={() => setDialog(null)}
          onPassed={() => setDialog(opening('choose'))}
        />
      )}
      {dialog?.kind === 'choose' && (
        <ChoosePasswordDialog
          start={dialog}
          email={you.email}
          save={sampleSavePassword}
          onClose={() => setDialog(null)}
          onExpired={() => setDialog(opening('setCode', { expired: true }))}
          onAdded={() =>
            done(R.added(linkedProviders(page.ways)[0] ?? 'Google'), {
              ways: { ...page.ways, password: true },
            })
          }
        />
      )}
      {dialog?.kind === 'prove' &&
        (dialog.purpose === 'turnOff' || dialog.purpose === 'newCodes') && (
          <FactorDialog
            purpose={dialog.purpose}
            email={you.email}
            start={{ typed: dialog.second, tried: dialog.tried }}
            submit={(current) => sampleFactor('code' in current ? current.code : '')}
            onClose={() => setDialog(null)}
            onDone={() => dialog.purpose != null && provedFor(dialog.purpose, null)}
            onKept={() => setDialog(null)}
          />
        )}
      {dialog?.kind === 'prove' &&
        (dialog.purpose === 'link' ||
          dialog.purpose === 'unlink' ||
          dialog.purpose === 'everywhere') &&
        (start.preview ? (
          <PreviewWords>
            <PreviewProve
              dialog={dialog}
              purpose={dialog.purpose}
              page={page}
              email={you.email}
              onClose={() => setDialog(null)}
              onProved={(purpose, provider) => provedFor(purpose, provider)}
            />
          </PreviewWords>
        ) : (
          <ProveSample
            dialog={dialog}
            purpose={dialog.purpose}
            page={page}
            email={you.email}
            onClose={() => setDialog(null)}
            onProved={(purpose, provider) => provedFor(purpose, provider)}
          />
        ))}
      {dialog?.kind === 'setup' && (
        <SetupDialog
          start={dialog}
          enrol={enrol}
          activate={sampleActivate}
          onClose={() => setDialog(null)}
          onOn={() => {
            setPage((now) => ({ ...now, on: true, app: new Date(), unused: CODES_MADE }));
            setDialog(opening('recovery'));
          }}
        />
      )}
      {dialog?.kind === 'recovery' && (
        <SaveWords held={heldOf(page)}>
          <RecoveryDialog
            start={dialog}
            codes={dialog.purpose === 'newCodes' ? NEW_CODES : RECOVERY_CODES}
            onFinish={() =>
              done(
                dialog.purpose === 'newCodes' ? R.newCodes : dialog.byPasskey ? PR.onPasskey : R.on,
                { unused: CODES_MADE },
              )
            }
          />
        </SaveWords>
      )}
    </div>
  );
}

const ID: Record<Provider, ApiProvider> = { Google: 'google', Apple: 'apple' };

interface ProveSampleProps {
  dialog: DialogStart;
  purpose: 'link' | 'unlink' | 'everywhere';
  page: SecurityPage;
  email: string;
  onClose: () => void;
  onProved: (purpose: Purpose, provider: Provider | null) => void;
}

function PreviewProve(props: ProveSampleProps) {
  const { t } = useTranslation();

  return (
    <ProveSample
      {...props}
      words={proveWords(t, props.purpose, props.dialog.provider, props.email)}
    />
  );
}

/** Confirm it's you for a link, an unlink or signing out everywhere else; with no password, the provider comes back at once. */
function ProveSample({
  dialog,
  purpose,
  page,
  email,
  words,
  onClose,
  onProved,
}: ProveSampleProps & { words?: ReturnType<typeof proveWords> }) {
  const asks = { ...proveAsks(purpose, dialog.provider, page, email), ...words };
  const by = asks.provider == null ? null : ID[asks.provider];

  return (
    <ProveDialog
      via={asks.password ? 'password' : by}
      twoFactorOn={page.on}
      returned={null}
      purpose={
        purpose === 'everywhere' || dialog.provider == null
          ? { kind: 'signOutOthers' }
          : { kind: 'prove', then: { action: purpose, provider: ID[dialog.provider] } }
      }
      start={{ password: dialog.typed, typed: dialog.second, tried: dialog.tried }}
      lead={asks.lead}
      note={asks.note ?? undefined}
      codeHelp={asks.codeHelp}
      prove={sampleSecurityProof}
      leave={() => afterSending(() => onProved(purpose, dialog.provider))}
      onClose={onClose}
      onProved={() => onProved(purpose, dialog.provider)}
    />
  );
}

function here(page: SecurityPage): string[] {
  return devicesOf(page)
    .filter((device) => device.here)
    .map((device) => device.id);
}

function WayInside({
  page,
  provider,
  email,
  onLink,
  onUnlink,
}: {
  page: SecurityPage;
  provider: Provider;
  email: string;
  onLink: () => void;
  onUnlink: () => void;
}) {
  if (!page.ways[provider])
    return (
      <>
        <div className="account-acts">
          <button type="button" className="desk-text" onClick={onLink}>
            {W.link(provider)}
          </button>
        </div>
        <p className="desk-note">{W.linkNote(provider, email)}</p>
      </>
    );

  if (keptByRule(page, provider))
    return (
      <>
        <div className="account-acts">
          <KeptAction label={W.unlinkKept} />
        </div>
        <p className="desk-note">{W.keptWay(provider, otherProvider(provider))}</p>
      </>
    );

  return (
    <>
      <div className="account-acts">
        <button type="button" className="desk-text is-red" onClick={onUnlink}>
          {W.unlinkAsking}
        </button>
      </div>
      <p className="desk-note">{W.unlinkLine(provider, stillLine(page.ways, provider))}</p>
    </>
  );
}

/** What the current-factor step is for, over the waiting state or the code. */
function stepLead(purpose: Purpose | null, provider: Provider | null, email: string): string {
  switch (purpose) {
    case 'addPasskey':
      return 'To add a passkey, confirm it’s you.';
    case 'addApp':
      return 'To add an authenticator app, confirm it’s you.';
    case 'remove':
      return `To remove it, confirm it’s you. We will email ${email} to say it was removed.`;
    case 'turnOff':
      return `To turn off two-factor, confirm it’s you. We will email ${email} to say it was turned off.`;
    case 'newCodes':
      return 'To make new recovery codes, confirm it’s you.';
    case 'link':
    case 'unlink':
      return `To ${purpose} ${provider ?? 'Google'}, confirm it’s you. You won’t be asked again for ${PROOF_MINUTES} minutes.`;
    default:
      return 'So that nobody who picks up this device can do this without you.';
  }
}

/** Confirm it's you's first step for a member with passkeys: the password, then the passkey in its own step. */
function PasswordFirst({
  lead,
  wrong = 'That password is not right. Try again, or reset it from Your password.',
  onClose,
  onPassed,
}: {
  lead: string;
  wrong?: string;
  onClose: () => void;
  onPassed: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function go(): void {
    if (busy) return;
    if (typed === '') {
      setError('Enter your password.');
      return input.current?.focus();
    }
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      if (typed === SAMPLE.password) return onPassed();
      setError(wrong);
      input.current?.focus();
    }, SEND_MS);
  }

  return (
    <Dialog
      title={P.proveTitle}
      verb={P.continue}
      on={!busy}
      locked={busy}
      first={input}
      onDismiss={onClose}
      onConfirm={go}
    >
      <Note>{lead}</Note>
      <div className="desk-fields">
        <Field
          label="Your password"
          value={typed}
          secret
          autoComplete="current-password"
          inputRef={input}
          error={error}
          onChange={(value) => {
            setTyped(value);
            setError(null);
          }}
        />
      </div>
    </Dialog>
  );
}

/** Two-factor once on: each factor, newest first, Recovery codes, the rows that add, and Turn off two-factor… once. */
function FactorsCard({
  page,
  email,
  locale,
  open,
  onToggle,
  onRemove,
  onTurnOff,
  onNewCodes,
  onAddPasskey,
  onAddApp,
}: {
  page: SecurityPage;
  email: string;
  locale: string;
  open: string | null;
  onToggle: (key: string) => void;
  onRemove: () => void;
  onTurnOff: () => void;
  onNewCodes: () => void;
  onAddPasskey: () => void;
  onAddApp: () => void;
}) {
  const rows = factorRows(page);
  const offAt = turnOffAt(page);
  const turnOff = (
    <>
      <div className="account-acts">
        {page.twoFactorRule ? (
          <KeptAction label={W.turnOffKept} />
        ) : (
          <button type="button" className="desk-text is-red" onClick={onTurnOff}>
            {W.turnOffAsking}
          </button>
        )}
      </div>
      <p className="desk-note">{page.twoFactorRule ? W.keptTwoFactor : W.turnOffLine(email)}</p>
    </>
  );

  return (
    <>
      <ul className="desk-rows account-rows">
        {rows.map((row: FactorRow) => (
          <FactorOpenable
            key={row.key}
            row={row}
            day={(when) => dayOf(when, locale)}
            on={open === row.key}
            onToggle={() => onToggle(row.key)}
          >
            {offAt === 'row' ? (
              turnOff
            ) : (
              <>
                <div className="account-acts">
                  <button type="button" className="desk-text is-red" onClick={onRemove}>
                    {P.remove}
                  </button>
                </div>
                <p className="desk-note">{P.removeLine}</p>
              </>
            )}
          </FactorOpenable>
        ))}
        <Openable
          title={W.recoveryCodes}
          line={W.codesLine(page.unused)}
          lead="lock"
          on={open === 'codes'}
          onToggle={() => onToggle('codes')}
        >
          <div className="account-acts">
            <button type="button" className="desk-text" onClick={onNewCodes}>
              {W.newCodes}
            </button>
          </div>
          <p className="desk-note">{W.newCodesLine}</p>
        </Openable>
        {offersPasskey(page, page.webauthn) && (
          <AddRow label={P.addPasskey} onClick={onAddPasskey} />
        )}
        {offersApp(page) && <AddRow label={P.addApp} onClick={onAddApp} />}
      </ul>
      {atMost(page, page.webauthn) && <p className="desk-foot">{P.atMost}</p>}
      {page.webauthn && <p className="desk-foot">{P.ownDevice}</p>}
      {offAt === 'end' && <div className="passkey-end">{turnOff}</div>}
    </>
  );
}

function RemoveAsk({
  page,
  open,
  email,
  onKeep,
  onGo,
}: {
  page: SecurityPage;
  open: string;
  email: string;
  onKeep: () => void;
  onGo: () => void;
}) {
  const passkey = page.passkeys.find((one) => one.id === open);

  return passkey == null ? (
    <Ask
      title={RM.appTitle}
      line={RM.appLine(email)}
      keep={RM.keep}
      go={RM.appGo}
      onKeep={onKeep}
      onGo={onGo}
    />
  ) : (
    <Ask
      title={RM.passkeyTitle(passkey)}
      line={RM.passkeyLine(passkey, email)}
      keep={RM.keep}
      go={RM.passkeyGo}
      onKeep={onKeep}
      onGo={onGo}
    />
  );
}
