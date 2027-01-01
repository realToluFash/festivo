import { DemoBell } from './DemoBell.tsx';
import { DemoOffline } from './DemoOffline.tsx';
import { LanguageChoices } from './LanguageChoices.tsx';
import {
  LOCALES,
  changeEmail,
  contactActions,
  initials,
  primaryOf,
  undeliverableAddresses,
  zoneLabel,
} from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ACCOUNT_WORDS as W,
  type Contact,
  type DialogStart,
  KIND_WORDS,
  type Kind,
  PHONE_COUNTRY,
  ZONES,
  accountStart,
  canAdd,
  cardLine,
  held,
  contactsFoot,
  editing,
  lifted,
  madePrimary,
  opening,
  phoneShown,
  rowLine,
  sampleCodeSource,
  sampleProof,
  sampleSave,
  verifiedWords,
} from './account.ts';
import {
  AddEmailDialog,
  AddPhoneDialog,
  NameDialog,
  ProveDialog,
  ZoneDialog,
} from '../components/AccountDialogs.tsx';
import { NO_TEXT, closedCountry, codeCase } from './numberNoText.ts';
import { VerifyPasteDialog } from './AccountVerifyPaste.tsx';
import { STATUS_SAMPLES, type StatusSource, statusCase, statusSource } from './phoneStatus.ts';
import { SAMPLE } from './rules.ts';
import type { Viewer } from './settings.ts';
import { saveName, savedNameOf } from './savedName.ts';
import {
  AboutRow,
  ContactsBlock,
  PersonCard,
  RowOffers,
  UndeliverableLines,
} from '../components/AccountParts.tsx';
import { Bones } from '../components/GeneralParts.tsx';
import { DeleteDialogs, DeleteOrgs, DeleteSection } from './DeleteAccount.tsx';
import { useDeletion } from './useDeletion.ts';
import { deleteStart, fromAccount } from './deleteAccount.ts';
import { Ask, Head, TextAction, TitleRow } from '../components/SettingsParts.tsx';
import type { Tell } from '../components/SettingsParts.tsx';

/** Your account at a desk in B · Summary first (Web-Account-*.dc.html): the app's page, the same for every role. */
export function Account({ viewer, state, tell }: { viewer: Viewer; state: string; tell: Tell }) {
  const { t } = useTranslation();
  const [start] = useState(() => accountStart(state, viewer));
  const [load, setLoad] = useState<'loading' | 'failed' | 'loaded'>(
    state === 'loading' || state === 'failed' ? state : 'loaded',
  );
  const [name, setName] = useState(() => savedNameOf(viewer.key) ?? start.name);
  const [zone, setZone] = useState(start.zone);
  const [language, setLanguage] = useState(start.language);
  const [emails, setEmails] = useState(start.emails);
  const [phones, setPhones] = useState(start.phones);
  const [suppressed, setSuppressed] = useState(start.undeliverable);
  const [revealed, setRevealed] = useState(0);
  const emailBlock = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState(start.said);
  const [open, setOpen] = useState(start.open);
  const [ask, setAsk] = useState(start.ask);
  const [dialog, setDialog] = useState<DialogStart | null>(start.dialog);
  const [statuses] = useState(() => phoneStatuses(state, start.phones));
  const all = [...emails, ...phones];
  const opened = all.find((row) => row.id === open) ?? null;
  const card = cardLine(emails, phones, said);
  const primary = primaryOf(emails);
  const target = all.find((row) => row.id === dialog?.contact) ?? null;
  const setRows = (kind: Kind) => (kind === 'email' ? setEmails : setPhones);

  useEffect(() => {
    if (revealed > 0)
      emailBlock.current?.querySelector<HTMLElement>('.account-row.is-open')?.focus();
  }, [revealed]);

  const deletion = useDeletion(deleteStart(state), () => undefined);

  function changeTo(): void {
    const goes = changeEmail(emails);
    if (goes.to === 'add') {
      setDialog(opening('addEmail'));
      return;
    }
    setOpen(goes.id);
    setRevealed((count) => count + 1);
  }

  function finish(words: string): void {
    setDialog(null);
    setOpen(null);
    setSaid(words);
  }

  function verify(row: Contact): void {
    setDialog(
      opening('verify', {
        contact: row.id,
        channel: row.kind === 'email' ? 'email' : 'whatsApp',
        code: row.kind === 'email' ? null : codeCase('', row.shown),
      }),
    );
  }

  function remove(row: Contact): void {
    setRows(row.kind)((rows) => rows.filter((other) => other.id !== row.id));
    setSuppressed((ids) => lifted(ids, row.id));
    setOpen(null);
    setAsk(null);
    setSaid(W.removed(row.shown));
  }

  function promote(row: Contact): void {
    setRows(row.kind)((rows) => madePrimary(rows, row.id));
    finish(KIND_WORDS[row.kind].madePrimary(row.shown));
  }

  function act(row: Contact, action: 'verify' | 'primary' | 'remove'): void {
    const offers = contactActions(row);
    if (action === 'verify') verify(row);
    else if (action === 'primary') {
      if (row.kind === 'email') setAsk('promote');
      else promote(row);
    } else if (offers.askBeforeRemoving) setAsk('remove');
    else remove(row);
  }

  if (deletion.flow?.step.at === 'orgs')
    return <DeleteOrgs deletion={deletion} onBack={() => deletion.setFlow(null)} />;

  return (
    <div className="desk-page">
      <div className="desk-column">
        <DemoOffline />
        <TitleRow title={W.title} bell={<DemoBell tell={tell} />} />
        <PersonCard
          initials={initials(name)}
          name={name}
          address={primary?.shown ?? null}
          said={card.line == null ? null : { text: card.line, done: card.done }}
          step={
            card.waiting == null
              ? null
              : { label: W.verify, onClick: () => card.waiting && verify(card.waiting) }
          }
        />
        <section className="desk-block">
          <Head title={W.about} />
          <ul className="desk-rows account-rows">
            <AboutRow
              lead="user"
              title={name}
              line={W.yourName}
              onOpen={() => setDialog(opening('name', { typed: name }))}
            />
            <AboutRow
              lead="globe"
              title={zoneLabel(zone)}
              line={W.zoneLine(zone.id)}
              onOpen={() => setDialog(opening('zone'))}
            />
          </ul>
        </section>
        <section className="desk-block">
          <Head title={W.language} />
          <LanguageChoices
            legend={W.language}
            picked={language}
            onPick={(code) => {
              setLanguage(code);
              setOpen(null);
              setSaid(
                W.languageSaved(LOCALES.find((locale) => locale.code === code)?.nativeName ?? code),
              );
            }}
            foot={W.languageFoot}
          />
        </section>
        {load !== 'loaded'
          ? (['email', 'phone'] as const).map((kind) => (
              <section key={kind} className="desk-block">
                <Head title={KIND_WORDS[kind].title} />
                {load === 'failed' ? (
                  <div className="desk-failed" role="alert">
                    <p className="desk-line">
                      {t(kind === 'email' ? 'contacts.emailsFailed' : 'contacts.phonesFailed')}
                    </p>
                    <TextAction
                      label={t('error.retry')}
                      onClick={() => {
                        setLoad('loading');
                        window.setTimeout(() => setLoad('loaded'), 700);
                      }}
                    />
                  </div>
                ) : (
                  <Bones count={kind === 'email' ? 2 : 1} label={KIND_WORDS[kind].loading} />
                )}
              </section>
            ))
          : (['email', 'phone'] as const).map((kind) => {
              const contacts = (
                <Contacts
                  key={kind}
                  kind={kind}
                  rows={kind === 'email' ? emails : phones}
                  open={open}
                  onToggle={(row) => setOpen((now) => (now === row.id ? null : row.id))}
                  onAct={act}
                  onAdd={() => setDialog(opening(kind === 'email' ? 'addEmail' : 'addPhone'))}
                />
              );
              if (kind === 'phone') return contacts;

              return (
                <div key={kind} ref={emailBlock}>
                  {contacts}
                  <UndeliverableLines
                    rows={undeliverableAddresses(
                      emails.map((row) => ({
                        ...row,
                        undeliverable: suppressed.includes(row.id),
                      })),
                    )}
                    onChange={changeTo}
                  />
                </div>
              );
            })}
        <DeleteSection onOpen={() => deletion.setFlow(fromAccount())} />
      </div>
      <DeleteDialogs deletion={deletion} />
      {ask === 'promote' && opened != null && (
        <Ask
          title={W.promoteTitle}
          line={W.promoteLine(primary?.shown ?? '')}
          keep={W.keepPrimary(primary?.shown ?? '')}
          go={W.promoteGo}
          red={false}
          onKeep={() => setAsk(null)}
          onGo={() => {
            setAsk(null);
            setDialog(opening('confirm', { contact: opened.id }));
          }}
        />
      )}
      {ask === 'remove' && opened != null && (
        <Ask
          title={KIND_WORDS[opened.kind].removeTitle}
          line={W.removeLine}
          keep={W.keepIt}
          go={W.removeIt}
          onKeep={() => setAsk(null)}
          onGo={() => remove(opened)}
        />
      )}
      {dialog?.kind === 'name' && (
        <NameDialog
          start={dialog}
          saved={name}
          onClose={() => setDialog(null)}
          onSave={(next) =>
            sampleSave(null, () => {
              setName(next);
              saveName(viewer.key, next);
              finish(W.nameSaved(next));
            })
          }
        />
      )}
      {dialog?.kind === 'zone' && (
        <ZoneDialog
          zones={ZONES}
          now={zoneLabel(zone)}
          start={dialog}
          onClose={() => setDialog(null)}
          onSave={(next) =>
            sampleSave(null, () => {
              setZone(next);
              finish(W.zoneSaved(zoneLabel(next)));
            })
          }
        />
      )}
      {dialog?.kind === 'addEmail' && (
        <AddEmailDialog
          start={dialog}
          onClose={() => setDialog(null)}
          onAdd={(address) =>
            dialog.held
              ? held()
              : sampleSave(linked(emails, address) ? KIND_WORDS.email.linked : null, () => {
                  setEmails((rows) => [...rows, added('email', address)]);
                  finish(W.added);
                })
          }
        />
      )}
      {dialog?.kind === 'addPhone' && (
        <AddPhoneDialog
          key={dialog.replaces}
          startCountry={dialog.country ?? PHONE_COUNTRY}
          edits={dialog.replaces != null}
          start={dialog}
          onClose={() => setDialog(null)}
          onAdd={async (country, number) => {
            const shown = phoneShown(country, number);
            if (dialog.held) return held();

            const closed = closedCountry(number, country);
            const words =
              closed != null
                ? NO_TEXT.settings(closed, phones.length > 0)
                : linked(phones, shown)
                  ? KIND_WORDS.phone.linked
                  : null;
            const refused = await sampleSave(words, () => {
              setPhones((rows) => entered(rows, added('phone', shown), dialog.replaces));
              finish(W.added);
            });

            return refused == null ? null : { words: refused, closed: closed != null };
          }}
        />
      )}
      {dialog?.kind === 'confirm' && target != null && (
        <ProveDialog
          via="password"
          twoFactorOn
          returned={null}
          purpose={{ kind: 'makePrimary', address: target.id }}
          start={{
            password: dialog.tried ? SAMPLE.password : '',
            typed: dialog.typed,
            tried: dialog.tried,
          }}
          prove={sampleProof}
          onClose={() => setDialog(null)}
          onProved={() => promote(target)}
        />
      )}
      {dialog?.kind === 'verify' && target != null && (
        <VerifyPasteDialog
          kind={target.kind}
          source={statuses[target.id] ?? sampleCodeSource(dialog)}
          start={dialog}
          row={target}
          code={dialog.code}
          onEdit={() => setDialog(editing(target))}
          onClose={() => {
            statuses[target.id]?.closed();
            setDialog(null);
          }}
          onVerified={async () => {
            setRows(target.kind)((rows) =>
              rows.map((row) => (row.id === target.id ? { ...row, verified: true } : row)),
            );
            setSuppressed((ids) => lifted(ids, target.id));
            finish(verifiedWords(target));
          }}
        />
      )}
    </div>
  );
}

/** On a status state, each unverified number's own source, kept while its dialog closes and opens. */
function phoneStatuses(state: string, phones: readonly Contact[]): Record<string, StatusSource> {
  const name = statusCase(state);
  if (name == null) return {};
  const unverified = phones.filter((row) => !row.verified);

  return Object.fromEntries(
    STATUS_SAMPLES[name].flatMap((sample, at) => {
      const row = unverified[at];

      return row == null ? [] : [[row.id, statusSource(sample)]];
    }),
  );
}

function added(kind: Kind, shown: string): Contact {
  return { id: `${kind}-${shown}`, kind, shown, verified: false, primary: false };
}

/** The new number takes the place of the one it replaces, or joins the end. */
function entered(rows: readonly Contact[], row: Contact, replaces: string | null): Contact[] {
  if (replaces == null) return [...rows, row];

  return rows.map((each) => (each.id === replaces ? { ...row, primary: each.primary } : each));
}

function linked(rows: readonly Contact[], shown: string): boolean {
  return rows.some((row) => row.shown.toLowerCase() === shown.trim().toLowerCase());
}

/** A section of addresses or numbers, with the offers its opened row makes. */
function Contacts({
  kind,
  rows,
  open,
  onToggle,
  onAct,
  onAdd,
}: {
  kind: Kind;
  rows: readonly Contact[];
  open: string | null;
  onToggle: (row: Contact) => void;
  onAct: (row: Contact, action: 'verify' | 'primary' | 'remove') => void;
  onAdd: () => void;
}) {
  const words = KIND_WORDS[kind];

  return (
    <ContactsBlock
      kind={kind}
      title={words.title}
      add={canAdd(rows) ? words.add : null}
      rows={rows}
      open={open}
      unverified={W.unverified}
      lineOf={rowLine}
      foot={contactsFoot(kind, rows)}
      onToggle={onToggle}
      onAdd={onAdd}
      renderOffers={(row) => {
        const offers = contactActions(row);

        return (
          <RowOffers line={W.removeLine}>
            {offers.verify && (
              <button type="button" className="desk-text" onClick={() => onAct(row, 'verify')}>
                {W.verify}
              </button>
            )}
            {offers.makePrimary && (
              <button type="button" className="desk-text" onClick={() => onAct(row, 'primary')}>
                {W.makePrimary}
              </button>
            )}
            {offers.remove && (
              <button
                type="button"
                className="desk-text is-red"
                onClick={() => onAct(row, 'remove')}
              >
                {offers.askBeforeRemoving ? W.removeAsking : W.remove}
              </button>
            )}
          </RowOffers>
        );
      }}
    />
  );
}
