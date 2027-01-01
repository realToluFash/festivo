import {
  changeEmail,
  firstUnverified,
  primaryOf,
  undeliverableAddresses,
  zoneLabel,
} from '@soirely/domain';
import { useLocalSearchParams } from 'expo-router';
import type { TFunction } from 'i18next';
import { createRef, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { type ScrollViewInstance, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AddScreen } from '../../components/AccountAdd.tsx';
import { AboutSection, YouCard } from '../../components/AccountCard.tsx';
import { ConfirmScreen } from '../../components/AccountConfirm.tsx';
import { ContactsSection } from '../../components/AccountContacts.tsx';
import { UndeliverableLines } from '../../components/AccountUndeliverable.tsx';
import { NameScreen } from '../../components/AccountName.tsx';
import { ZoneScreen } from '../../components/AccountZone.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { Ask, bringIntoView, useRowClear } from '../../components/Summary.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import {
  cardLine,
  codeErrors,
  type Contact,
  type ContactKind,
  KIND_KEYS,
  type NotAdded,
  promotedWords,
  verifiedWords,
  verifyWords,
  zoneLine,
} from '../../kit/accountPage.ts';
import { DeleteFlow, DeleteSection } from '../deleteAccount/DeleteFlow.tsx';
import {
  type Flow,
  deleteStart,
  fromAccount,
  fromNight,
} from '../deleteAccount/deleteAccountModel.ts';
import { useDeletion } from '../deleteAccount/useDeletion.ts';
import { InSpanish } from '../InSpanish.tsx';
import { SAMPLE } from '../samples.ts';
import {
  type AccountScreen,
  type AccountStart,
  accountProof,
  accountStart,
  accountStateOf,
  ADD_SENDING_MS,
  addRefusal,
  type Channel,
  CHANNEL_LINE,
  COUNTDOWN_SECONDS,
  editing,
  entered,
  type NumberStart,
  numberRefusal,
  PART_CODE,
  PROMOTE_SENDING_MS,
  sampleContinue,
  type Verifying,
  WRONG_CODE,
} from './AccountModel.ts';
import { useCountdown, useZoneHeld } from './AccountParts.tsx';
import { type Sending, VerifyPasteScreen } from './AccountVerifyPaste.tsx';
import { HOME_ZONE, PHONE_COUNTRY, phoneShown, sentCodeProblem, ZONES } from './AccountSample.ts';
import { saveName, useSavedName, useStarts } from './savedName.ts';
import { SummaryPage } from './SummaryPage.tsx';
import { codeCase, NO_TEXT } from '../numberNoText.ts';
import { useWhatsAppFails } from '../useWhatsAppFails.ts';

export { ACCOUNT_STATES } from './AccountModel.ts';

type Target =
  | 'card'
  | 'step'
  | 'name'
  | 'zone'
  | 'addEmail'
  | 'addPhone'
  | 'send'
  | 'promote'
  | 'remove'
  | 'change';

/** Settings › Your account in B, summary first, on sample data that stays on the device. */
export function AccountSection() {
  const { t } = useTranslation();
  const { state } = useLocalSearchParams<{ state?: string }>();
  const name = accountStateOf(state);
  const starts = useStarts();

  const start = accountStart(name, t);
  const page = (
    <AccountPage
      key={`${name}:${starts}:${state ?? ''}`}
      start={start}
      deleting={deleteStart(state ?? '')}
    />
  );

  return start.spanish ? <InSpanish>{page}</InSpanish> : page;
}

function AccountPage({ start, deleting }: { start: AccountStart; deleting: Flow | null }) {
  const { t } = useTranslation();
  const shell = useShell();
  const clear = useRowClear();
  const yours = shell.viewer !== 'member';
  const saved = useSavedName();
  const [theirs, setTheirs] = useState<string>(SAMPLE.name);
  const name = yours ? (saved ?? SAMPLE.name) : theirs;
  const [zone, setZone] = useState(HOME_ZONE);
  const [emails, setEmails] = useState(start.emails);
  const [phones, setPhones] = useState(start.phones);
  const [suppressed, setSuppressed] = useState(start.undeliverable);
  const [said, setSaid] = useState(start.said);
  const [opened, setOpened] = useState(start.opened);
  const [ask, setAsk] = useState(start.ask);
  const [promoting, setPromoting] = useState(start.promoting === 'held');
  const [screen, setScreen] = useState<AccountScreen | null>(start.screen);
  const [verifying, setVerifying] = useState<Verifying | null>(start.verifying);
  const [draft, setDraft] = useState<NumberStart | null>(start.draft);
  const [visit, setVisit] = useState(0);
  const zoneWaiting = useZoneHeld(start.zoneHeld);
  const scroll = useRef<ScrollViewInstance>(null);
  const blocks = useRef<Partial<Record<string, ViewInstance | null>>>({});
  const changes = useRef<Partial<Record<string, ViewInstance | null>>>({});
  const changed = useRef('');
  const [targets] = useState(() => ({
    card: createRef<TextHandle>(),
    step: createRef<ViewInstance>(),
    name: createRef<ViewInstance>(),
    zone: createRef<ViewInstance>(),
    addEmail: createRef<ViewInstance>(),
    addPhone: createRef<ViewInstance>(),
    send: createRef<ViewInstance>(),
    promote: createRef<ViewInstance>(),
    remove: createRef<ViewInstance>(),
    change: {
      get current() {
        return changes.current[changed.current] ?? null;
      },
    },
  }));
  const from = useRef<Target>(startTarget(start));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const opener = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return targets[from.current].current ?? targets.card.current;
      },
    }),
    [targets],
  );
  const first = visit === 0;
  const waiting = firstUnverified(emails, phones);
  const primaryEmail = primaryOf(emails)?.shown ?? SAMPLE.email;
  const openedRow = [...emails, ...phones].find((row) => row.id === opened) ?? null;

  useEffect(() => {
    if (said != null) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [said]);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (start.opened == null) return;
    const frame = requestAnimationFrame(() =>
      bringIntoView(blocks.current[start.opened ?? ''], scroll.current, clear, false),
    );

    return () => cancelAnimationFrame(frame);
  }, [start.opened, clear]);

  function show(next: AccountScreen, target: Target): void {
    from.current = target;
    setVisit((count) => count + 1);
    setScreen(next);
  }

  function done(words: string): void {
    from.current = 'card';
    setSaid(words);
    setOpened(null);
    setAsk(null);
    setScreen(null);
  }

  function doneAtOnce(words: string): void {
    done(words);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => moveScreenReaderFocus(targets.card.current), SETTLED_MS);
  }

  function asking(question: 'promote' | 'remove', row: Contact): void {
    setAsk(question);
    bringIntoView(blocks.current[row.id], scroll.current, clear, true);
  }

  function rowsOf(kind: ContactKind): [Contact[], (rows: Contact[]) => void] {
    return kind === 'email' ? [emails, setEmails] : [phones, setPhones];
  }

  function verify(kind: ContactKind, row: Contact, target: Target): void {
    const code = kind === 'phone' ? { code: codeCase('', row.shown) } : {};
    setVerifying({ kind, id: row.id, stage: 'entering', ...code });
    show('verify', target);
  }

  function makePrimary(kind: ContactKind, id: string): void {
    const [rows, setRows] = rowsOf(kind);
    setRows(rows.map((row) => ({ ...row, primary: row.id === id })));
    const shown = rows.find((row) => row.id === id)?.shown ?? '';
    if (kind === 'email') done(promotedWords(kind, shown, t));
    else doneAtOnce(promotedWords(kind, shown, t));
  }

  function promote(sendingSaid: () => Promise<void>): void {
    if (start.promoting == null) {
      setAsk(null);
      show('confirm', 'promote');
      return;
    }
    setPromoting(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void sendingSaid().then(() => {
        setPromoting(false);
        if (openedRow != null) makePrimary('email', openedRow.id);
      });
    }, PROMOTE_SENDING_MS);
  }

  function remove(kind: ContactKind, row: Contact, atOnce: boolean): void {
    const [rows, setRows] = rowsOf(kind);
    setRows(rows.filter((each) => each.id !== row.id));
    setSuppressed((ids) => ids.filter((id) => id !== row.id));
    const words = t('contacts.removed', { address: row.shown });
    if (atOnce) doneAtOnce(words);
    else done(words);
  }

  const contacts = (kind: ContactKind) => {
    const [rows] = rowsOf(kind);
    const adding = kind === 'email' ? 'addEmail' : 'addPhone';

    return (
      <ContactsSection
        kind={kind}
        rows={rows}
        opened={opened}
        addRef={targets[adding]}
        sendRef={targets.send}
        promoteRef={targets.promote}
        removeRef={targets.remove}
        onAdd={() => {
          setDraft(null);
          show(adding, adding);
        }}
        onBlock={(id, block) => {
          blocks.current[id] = block;
        }}
        onToggle={(id) => setOpened((now) => (now === id ? null : id))}
        onVerify={(row) => verify(kind, row, 'send')}
        onMakePrimary={(row) => {
          from.current = 'promote';
          if (kind === 'email') asking('promote', row);
          else makePrimary(kind, row.id);
        }}
        onRemove={(row) => {
          from.current = 'remove';
          if (row.verified) asking('remove', row);
          else remove(kind, row, true);
        }}
      />
    );
  };

  function change(row: Contact): void {
    changed.current = row.id;
    const goes = changeEmail(emails);
    if (goes.to === 'add') {
      show('addEmail', 'change');
      return;
    }
    from.current = 'change';
    setOpened(goes.id);
    bringIntoView(blocks.current[goes.id], scroll.current, clear, true);
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => moveScreenReaderFocus(blocks.current[goes.id] ?? null),
      SETTLED_MS,
    );
  }

  const openedKind: ContactKind = emails.some((row) => row.id === opened) ? 'email' : 'phone';
  const proof = accountProof(t);
  const deleteOpener = useRef<ViewInstance>(null);
  const deletion = useDeletion(deleting);

  return (
    <>
      <SummaryPage title={t('account.title')} scrollRef={scroll} showsRefreshing>
        <YouCard
          name={name}
          email={primaryEmail}
          line={cardLine(emails, phones, said, t)}
          wide={shell.layout === 'portrait'}
          nameRef={targets.card}
          step={
            waiting == null
              ? null
              : {
                  label: t('contacts.verify'),
                  onPress: () => verify(waiting.kind, waiting.row, 'step'),
                  testID: 'account.step',
                  ref: targets.step,
                }
          }
        />
        <AboutSection
          name={name}
          zone={zoneWaiting ? 'waiting' : { title: zoneLabel(zone), line: zoneLine(zone.id, t) }}
          nameRef={targets.name}
          zoneRef={targets.zone}
          onName={() => show('name', 'name')}
          onZone={() => show('zone', 'zone')}
        />
        <View>
          {contacts('email')}
          <UndeliverableLines
            rows={undeliverableAddresses(
              emails.map((row) => ({ ...row, undeliverable: suppressed.includes(row.id) })),
            )}
            onChange={change}
            onAction={(id, action) => {
              changes.current[id] = action;
            }}
          />
        </View>
        {contacts('phone')}
        <DeleteSection
          opener={deleteOpener}
          onOpen={() => deletion.setFlow(shell.viewer === 'noOrg' ? fromNight() : fromAccount())}
        />
      </SummaryPage>
      <DeleteFlow deletion={deletion} opener={deleteOpener} />
      <Ask
        open={ask === 'promote' && openedRow != null}
        opener={opener}
        title={t('contacts.promoteTitle')}
        line={t('contacts.promoteBody', { old: primaryEmail })}
        keep={{
          label: t('contacts.promoteKeep', { old: primaryEmail }),
          testID: 'account.promote.keep',
          off: promoting,
        }}
        confirm={{
          label: t('contacts.promoteConfirm'),
          testID: 'account.promote.confirm',
          busy: promoting ? t('contacts.promoting') : undefined,
          busyWords: t('contacts.promoting'),
        }}
        onKeep={() => {
          if (!promoting) setAsk(null);
        }}
        onConfirm={promote}
        testID="account.promote"
      />
      <Ask
        open={ask === 'remove' && openedRow != null}
        opener={opener}
        title={t(KIND_KEYS[openedKind].removeTitle)}
        line={t('contacts.removeBody')}
        keep={{ label: t('contacts.removeKeep'), testID: 'account.remove.keep' }}
        confirm={{
          label: t('contacts.removeConfirm'),
          testID: 'account.remove.confirm',
          removes: true,
        }}
        onKeep={() => setAsk(null)}
        onConfirm={() => {
          if (openedRow != null) remove(openedKind, openedRow, false);
        }}
        testID="account.remove"
      />
      <NameScreen
        key={`name.${visit}`}
        open={screen === 'name'}
        held={name}
        opener={opener}
        onClose={() => setScreen(null)}
        onSave={(next) => {
          if (yours) saveName(next);
          else setTheirs(next);
          done(t('nameCard.saved', { name: next }));

          return Promise.resolve(null);
        }}
      />
      <ZoneScreen
        key={`zone.${visit}`}
        open={screen === 'zone'}
        zones={ZONES}
        now={zoneLabel(zone)}
        startTyped={first ? start.typedZone : ''}
        opener={opener}
        onClose={() => setScreen(null)}
        onSave={(next) => {
          setZone(next);
          done(t('timeZone.saved', { zone: zoneLabel(next) }));

          return Promise.resolve(null);
        }}
      />
      <AddScreen
        key={`email.${visit}`}
        kind="email"
        open={screen === 'addEmail'}
        startCountry={PHONE_COUNTRY}
        opener={opener}
        onClose={() => setScreen(null)}
        onAdd={({ typed }) =>
          afterSending(emailRefusal(typed, emails, t), () => {
            setEmails([...emails, unverified('email', typed)]);
            done(t('contacts.added'));
          })
        }
      />
      <AddScreen
        kind="phone"
        key={`phone.${visit}`}
        open={screen === 'addPhone'}
        startCountry={first ? start.phoneCountry : PHONE_COUNTRY}
        draft={draft}
        startRefused={
          first && draft?.tried === true
            ? numberRefusal(draft.number, draft.country, phones, t)
            : null
        }
        opener={opener}
        onClose={() => setScreen(null)}
        onAdd={({ typed, country }) =>
          afterSending(numberRefusal(typed, country, phones, t), () => {
            const row = unverified('phone', phoneShown(country, typed));
            setPhones(entered(phones, row, draft?.replaces ?? null));
            done(t('contacts.added'));
          })
        }
      />
      <ConfirmScreen
        key={`confirm.${visit}`}
        open={screen === 'confirm' && openedRow != null}
        asks={proof}
        opener={opener}
        onClose={() => setScreen(null)}
        onContinue={(password, code) =>
          sampleContinue(proof, () => {
            if (openedRow != null) makePrimary('email', openedRow.id);
          })(password, code)
        }
      />
      {verifying != null && (
        <SampleVerify
          key={`verify.${verifying.id}.${visit}`}
          open={screen === 'verify'}
          verifying={verifying}
          row={rowsOf(verifying.kind)[0].find((row) => row.id === verifying.id) ?? null}
          start={first ? verifying.stage : 'entering'}
          opener={opener}
          onClose={() => setScreen(null)}
          onEdit={(row) => {
            setDraft(editing(row));
            show('addPhone', 'addPhone');
          }}
          onVerified={(row) => {
            const [rows, setRows] = rowsOf(verifying.kind);
            setRows(rows.map((each) => (each.id === row.id ? { ...each, verified: true } : each)));
            setSuppressed((ids) => ids.filter((id) => id !== row.id));
            done(verifiedWords(row, verifying.kind, t));
          }}
        />
      )}
    </>
  );
}

function unverified(kind: ContactKind, shown: string): Contact {
  return { id: `${kind}-${shown}`, shown, verified: false, primary: false };
}

function emailRefusal(typed: string, rows: readonly Contact[], t: TFunction): NotAdded | null {
  const words = addRefusal('email', typed, rows, t);

  return words == null ? null : { words, closed: false };
}

/** The sample's add answer, after the time it takes: why it was refused, or null once `taken` has run. */
function afterSending<Refusal>(
  refused: Refusal | null,
  taken: () => void,
): Promise<Refusal | null> {
  return new Promise((resolve) =>
    setTimeout(() => {
      if (refused == null) taken();
      resolve(refused);
    }, ADD_SENDING_MS),
  );
}

/** The sample's code: only the demo's own passes, and a new one waits the demo's countdown. */
function SampleVerify({
  open,
  verifying,
  row,
  start,
  opener,
  onClose,
  onEdit,
  onVerified,
}: {
  open: boolean;
  verifying: Verifying;
  row: Contact | null;
  start: Verifying['stage'];
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onEdit: (row: Contact) => void;
  onVerified: (row: Contact) => void;
}) {
  const { t } = useTranslation();
  const { code } = verifying;
  const [channel, setChannel] = useState<Channel>(
    verifying.kind === 'email' ? 'email' : code?.sent === 'text' ? 'textOnly' : 'whatsApp',
  );
  const { failed, sentAgain } = useWhatsAppFails(code?.fails ?? 'never');
  const textClosed = code != null && code.text !== 'open';
  const texted = channel === 'text' || channel === 'textOnly';
  const [closed, setClosed] = useState(code?.refused ?? null);
  const refused = start === 'refused';
  const [expired, setExpired] = useState(start === 'expired');
  const countdown = useCountdown(
    COUNTDOWN_SECONDS,
    start !== 'expired' && !refused && closed !== 'resend',
  );
  const [note, setNote] = useState<{ words: string; answer: object } | null>(
    closed == null ? null : { words: NO_TEXT[closed], answer: {} },
  );
  const answer = (words: string) => setNote({ words, answer: {} });
  const refuse = (which: 'text' | 'resend'): Promise<Sending> => {
    setClosed(which);
    answer(expired ? NO_TEXT.spent : NO_TEXT[which]);

    return Promise.resolve('refused');
  };
  const words = verifyWords(CHANNEL_LINE[channel], row?.shown ?? '', t);

  return (
    <VerifyPasteScreen
      pastes={verifying.kind === 'phone'}
      open={open && row != null}
      title={words.title}
      lead={words.lead}
      codeLabel={words.codeLabel}
      errors={codeErrors(words, t)}
      spent={expired ? words.expired : null}
      wait={countdown.left}
      prefill={start === 'wrong' ? WRONG_CODE : refused ? PART_CODE : ''}
      startError={start === 'wrong' ? 'wrong' : null}
      autoFocus={start === 'entering' || refused}
      opener={opener}
      onClose={onClose}
      onVerify={(typed) => {
        const problem = sentCodeProblem(typed);
        if (problem == null) {
          if (row != null) onVerified(row);
          return Promise.resolve(null);
        }
        return Promise.resolve({ error: problem, checked: problem !== 'wrong' });
      }}
      onResend={() => {
        if (refused) {
          answer(t('verifyEmail.failedBody'));
          return Promise.resolve('failed');
        }
        if (texted && textClosed) return refuse('resend');
        sentAgain();
        if (closed == null) setNote(null);
        setExpired(false);
        countdown.restart();

        return Promise.resolve('sent');
      }}
      onTextInstead={
        channel === 'whatsApp' && !failed && code?.text !== 'closed' && closed == null
          ? () => {
              if (refused) {
                answer(t('verifyPhone.textInsteadFailed'));
                return Promise.resolve('failed');
              }
              if (textClosed) return refuse('text');
              setChannel('text');
              return Promise.resolve('sent');
            }
          : null
      }
      undelivered={failed ? NO_TEXT.failed(row?.shown ?? '') : null}
      onEdit={() => {
        if (row != null) onEdit(row);
      }}
      note={note}
    />
  );
}

function startTarget(start: AccountStart): Target {
  if (start.ask != null) return start.ask;
  switch (start.screen) {
    case 'name':
    case 'zone':
    case 'addEmail':
    case 'addPhone':
      return start.screen;
    case 'confirm':
      return 'promote';
    case 'verify':
      return 'step';
    case null:
      return 'card';
  }
}
