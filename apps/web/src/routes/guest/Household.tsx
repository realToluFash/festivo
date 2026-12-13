import { listFormat } from '@soirely/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../components/Glyph.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { offButton } from '../../offButton.ts';
import { Filled, Mark, Notice, Pencil, TextAction } from './GuestParts.tsx';
import {
  type Party,
  type PartyPerson,
  householdCount,
  householdNames,
  labelOf,
  ownToggled,
  renamed,
  renaming,
  toggled,
} from './party.ts';
import './household.css';

type Translate = ReturnType<typeof useTranslation>['t'];

type Change = (change: (was: Party) => Party, focus?: string) => void;

export function placeWords(t: Translate) {
  return {
    yourGuest: t('guestKitchen.yourGuest'),
    yourGuestN: (n: number) => t('guestKitchen.yourGuestN', { n }),
  };
}

export function label(party: Party, one: PartyPerson, t: Translate): string {
  return labelOf(party, one, placeWords(t));
}

/** One place on the list: its name or label to rename, and its Coming / Not coming toggle (sc-3779, sc-48740). */
export function PartyRow({
  party,
  one,
  onChange,
}: {
  party: Party;
  one: PartyPerson;
  onChange: Change;
}) {
  const { t } = useTranslation();
  const id = useId();
  const called = label(party, one, t);

  return (
    <li className={one.coming ? 'gp-with-row is-on' : 'gp-with-row'}>
      <span className="gp-with-words">
        {party.renaming === one.id ? (
          <span className="gp-with-edit">
            <label htmlFor={`${id}-rename`} className="gp-with-label">
              {t('guest.withYouTheirName')}
            </label>
            <input
              id={`${id}-rename`}
              className="gp-with-input"
              type="text"
              value={party.draft}
              autoComplete="off"
              data-focus="renameField"
              aria-invalid={party.tried}
              onChange={(event) => {
                const draft = event.target.value;
                onChange((was) => ({ ...was, draft, tried: false }));
              }}
            />
            <button
              type="button"
              className="gp-outlined"
              onClick={() => onChange(renamed, `rename-${one.id}`)}
            >
              {party.tried ? t('guest.withYouTypeTheirName') : t('guest.withYouDone')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="gp-with-name is-button"
            aria-label={
              one.name == null
                ? t('guest.withYouAddName', { label: called })
                : t('guest.withYouRename', { name: called })
            }
            data-focus={`rename-${one.id}`}
            onClick={() => onChange((was) => renaming(was, one.id), 'renameField')}
          >
            <span>{called}</span>
            <Pencil />
          </button>
        )}
        <span className="gp-with-sub">
          {one.name == null
            ? t('guest.withYouNoName')
            : one.byGuest
              ? t('guest.withYouByYou')
              : t('guest.withYouByInvitation')}
        </span>
      </span>
      <ComingToggle
        coming={one.coming}
        name={called}
        onToggle={() => onChange((was) => toggled(was, one.id))}
      />
    </li>
  );
}

function ComingToggle({
  coming,
  name,
  onToggle,
}: {
  coming: boolean;
  name: string;
  onToggle: () => void;
}) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className={coming ? 'gp-with-toggle is-on' : 'gp-with-toggle'}
      aria-pressed={coming}
      aria-label={t('guest.withYouIsComing', { name })}
      onClick={onToggle}
    >
      {coming && <Glyph name="tick" size={16} weight={2.6} />}
      <span>{coming ? t('guest.withYouComing') : t('guest.withYouNotComing')}</span>
    </button>
  );
}

/** sc-5223: a household's first question, in place of the three answers; also what Change my answer reopens, with Keep my answer. */
export function WhoComing({
  party,
  fullName,
  hosts,
  oneHost,
  replyBy,
  busy,
  failed,
  onChange,
  onNext,
  onNotSure,
  onKeep,
}: {
  party: Party;
  fullName: string;
  hosts: string;
  oneHost: boolean;
  replyBy: string | null;
  busy: boolean;
  failed: boolean;
  onChange: Change;
  /** Continue: on to the kitchen step, or with every row on Not coming straight to Check and send. */
  onNext: () => void;
  onNotSure: () => void;
  onKeep?: () => void;
}) {
  const { t } = useTranslation();
  const count = householdCount(party);

  return (
    <section className="gp-with gh" aria-labelledby="gh-h" aria-busy={busy}>
      <h2 id="gh-h" className="gp-h2 is-24" tabIndex={-1} data-focus="whoHead">
        {t('guestHousehold.title')}
      </h2>
      <p className="gp-sub">
        {t(oneHost ? 'guestHousehold.invitedByOne' : 'guestHousehold.invited', {
          hosts,
          people: party.places + 1,
        })}
      </p>
      {replyBy != null && <p className="gp-sub">{t('guest.replyBy', { date: replyBy })}</p>}
      <ul className="gp-with-rows">
        <li className={party.own ? 'gp-with-row is-on' : 'gp-with-row'}>
          <span className="gp-with-words">
            <span className="gp-with-name">{fullName}</span>
            <span className="gp-with-sub">{t('guestHousehold.holder')}</span>
          </span>
          <ComingToggle coming={party.own} name={fullName} onToggle={() => onChange(ownToggled)} />
        </li>
        {party.people.map((one) => (
          <PartyRow key={one.id} party={party} one={one} onChange={onChange} />
        ))}
      </ul>
      <p className="gh-count" role="status">
        {t('guestHousehold.count', count)}
      </p>
      {failed && <Notice kind="broken">{t('guest.notSentTap')}</Notice>}
      <Filled busy={false} focus="whoNext" onClick={onNext}>
        {t('guestHousehold.next')}
      </Filled>
      <div className="gh-unsure">
        <button
          type="button"
          className="gp-outlined"
          data-focus="notSure"
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={onNotSure}
        >
          {t('guestHousehold.notSure')}
        </button>
        <p className="gp-small">{t('guestHousehold.notSureLine')}</p>
      </div>
      {onKeep != null && (
        <TextAction focus="keep" onClick={onKeep}>
          {t('guest.keep')}
        </TextAction>
      )}
    </section>
  );
}

/** Who is coming and who is not, each with its mark: on Check and send and on the returning page. */
export function HouseholdLines({ party, fullName }: { party: Party; fullName: string }) {
  const { t } = useTranslation();
  const names = householdNames(party, fullName, placeWords(t));
  const listed = (all: readonly string[]) =>
    listFormat(currentLocale(), { type: 'conjunction' }).format(all);

  return (
    <ul className="gh-lines">
      {names.coming.length > 0 && (
        <li className="gh-line">
          <Mark answer="coming" size={20} />
          <span>{t('guestHousehold.coming', { names: listed(names.coming) })}</span>
        </li>
      )}
      {names.notComing.length > 0 && (
        <li className="gh-line">
          <Mark answer="notComing" size={20} />
          <span>{t('guestHousehold.notComing', { names: listed(names.notComing) })}</span>
        </li>
      )}
    </ul>
  );
}

/** Nobody from the household is coming: heads Check and send, and stays when the send was refused. */
export function HouseholdNobody() {
  const { t } = useTranslation();

  return (
    <div className="gh-nobody">
      <Mark answer="notComing" />
      <div>
        <p className="gh-nobody-head">{t('guestHousehold.nobody')}</p>
        <p className="gp-sub">{t('guestHousehold.nobodyLine')}</p>
      </div>
    </div>
  );
}

/** Check and send with every row on Not coming: no kitchen step, and the reply it will record. */
export function HouseholdCheck({
  party,
  fullName,
  hosts,
  busy,
  failed,
  changed,
  onBack,
  onSend,
  onReload,
  reloadFailed,
}: {
  party: Party;
  fullName: string;
  hosts: string;
  busy: boolean;
  failed: boolean;
  changed: boolean;
  reloadFailed: boolean;
  onBack: () => void;
  onSend: () => void;
  onReload: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="gp-check" aria-labelledby="gp-check-h">
      <TextAction ink icon={<Glyph name="back" size={18} weight={2.2} />} onClick={onBack}>
        {t('guest.back')}
      </TextAction>
      <h2 id="gp-check-h" className="gp-h2 is-24" tabIndex={-1} data-focus="checkHead">
        {t('guest.check')}
      </h2>
      <HouseholdNobody />
      <div className="gk-rows">
        <div className="gk-row">
          <div className="gk-row-words">
            <p className="gk-label">{t('guestHousehold.row')}</p>
            <HouseholdLines party={party} fullName={fullName} />
          </div>
          <TextAction off={busy} onClick={onBack}>
            <span className="visually-hidden">{t('guestHousehold.change')}</span>
            <span aria-hidden="true">{t('guest.changeShort')}</span>
          </TextAction>
        </div>
      </div>
      {changed ? (
        <HouseholdChanged hosts={hosts} failed={reloadFailed} onReload={onReload} />
      ) : (
        <>
          {failed && <Notice kind="broken">{t('guest.notSent')}</Notice>}
          <Filled busy={busy} focus="send" onClick={onSend}>
            {t('guest.send')}
          </Filled>
          <p className="gp-small">{t('guest.nothingSent')}</p>
        </>
      )}
    </section>
  );
}

/** The 422 on Check and send: the hosts changed the invitation, so the answer can only be reloaded; a reload that failed says so above the button, which stays pressable. */
export function HouseholdChanged({
  hosts,
  failed,
  onReload,
}: {
  hosts: string;
  failed: boolean;
  onReload: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <Notice kind="broken" alert={!failed}>
        {t('guestHousehold.changed', { hosts })}
      </Notice>
      {failed && <Notice kind="broken">{t('guestHousehold.reloadFailed')}</Notice>}
      <Filled busy={false} focus="reload" onClick={onReload}>
        {t('guestHousehold.reload')}
      </Filled>
    </>
  );
}
