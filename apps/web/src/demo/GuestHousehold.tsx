import { Glyph } from '../components/Glyph.tsx';
import { type Answer, REPLY_BY, type Visit, type Words, dayOf } from './guest.ts';
import { ComingToggle, PartyRow } from './GuestCompanions.tsx';
import { partyWords } from './guestCompanions.ts';
import {
  householdCount,
  householdNames,
  householdReply,
  householdWords,
  ownToggled,
} from './guestHouseholdAnswer.ts';
import { Filled, Mark, Notice, TextAction } from './GuestParts.tsx';
import type { PartyActions } from './guestPartyActions.ts';
import './guestHouseholdAnswer.css';

const H = householdWords();

/** sc-5223: a household's first question, in place of the three answers; also what Change my answer reopens. */
export function WhoComing({
  visit,
  words,
  actions,
  busy,
  onNotSure,
  onKeep,
}: {
  visit: Visit;
  words: Words;
  actions: PartyActions;
  busy: Answer | null;
  onNotSure: () => void;
  onKeep?: () => void;
}) {
  const { party } = visit;
  const P = partyWords(visit.lang);

  return (
    <section className="gp-with gh" aria-labelledby="gh-h" aria-busy={busy != null}>
      <h2 id="gh-h" className="gp-h2 is-24" tabIndex={-1} data-focus="whoHead">
        {H.title}
      </h2>
      <p className="gp-sub">{H.invited(words.hosts, party.places)}</p>
      {visit.replyBy != null && (
        <p className="gp-sub">{words.replyBy(dayOf(REPLY_BY, visit.lang))}</p>
      )}
      <ul className="gp-with-rows">
        <li className={party.own ? 'gp-with-row is-on' : 'gp-with-row'}>
          <span className="gp-with-words">
            <span className="gp-with-name">{visit.guestName}</span>
            <span className="gp-with-sub">{H.holder}</span>
          </span>
          <ComingToggle
            coming={party.own}
            label={P.isComing(visit.guestName)}
            words={P}
            onToggle={() => actions.change(ownToggled)}
          />
        </li>
        {party.people.map((one) => (
          <PartyRow key={one.key} visit={visit} one={one} actions={actions} />
        ))}
      </ul>
      <p className="gh-count" role="status">
        {H.count(householdCount(party))}
      </p>
      <Filled
        focus="whoNext"
        onClick={householdReply(party) === 'coming' ? actions.next : actions.nobody}
      >
        {H.next}
      </Filled>
      <div className="gh-unsure">
        <button
          type="button"
          className="gp-outlined"
          data-focus="notSure"
          aria-busy={busy === 'notSure'}
          onClick={onNotSure}
        >
          {H.notSure}
        </button>
        <p className="gp-small">{H.notSureLine}</p>
      </div>
      {onKeep != null && (
        <TextAction focus="keep" onClick={onKeep}>
          {words.keep}
        </TextAction>
      )}
    </section>
  );
}

/** Who is coming and who is not, each with its mark: on Check and send and on the returning page. */
export function HouseholdLines({ visit }: { visit: Visit }) {
  const names = householdNames(visit.party, visit.lang, visit.guestName);

  return (
    <ul className="gh-lines">
      {names.coming.length > 0 && (
        <li className="gh-line">
          <Mark answer="coming" size={20} />
          <span>{H.coming(names.coming)}</span>
        </li>
      )}
      {names.notComing.length > 0 && (
        <li className="gh-line">
          <Mark answer="notComing" size={20} />
          <span>{H.notComing(names.notComing)}</span>
        </li>
      )}
    </ul>
  );
}

/** Check and send's Who's coming row, in the kitchen check's own row shape. */
export function HouseholdCheckRow({
  visit,
  words,
  busy,
  onChange,
}: {
  visit: Visit;
  words: Words;
  busy: boolean;
  onChange: () => void;
}) {
  return (
    <div className="gk-row">
      <div className="gk-row-words">
        <p className="gk-label">{H.row}</p>
        <HouseholdLines visit={visit} />
      </div>
      <TextAction off={busy} onClick={onChange}>
        <span className="visually-hidden">{H.change}</span>
        <span aria-hidden="true">{words.changeShort}</span>
      </TextAction>
    </div>
  );
}

/** Check and send with every row on Not coming: no kitchen step, and the reply it will record. */
export function HouseholdCheck({
  visit,
  words,
  busy,
  failed,
  changed,
  reloadFailed,
  onBack,
  onSend,
  onReload,
}: {
  visit: Visit;
  words: Words;
  busy: boolean;
  failed: boolean;
  changed: boolean;
  reloadFailed: boolean;
  onBack: () => void;
  onSend: () => void;
  onReload: () => void;
}) {
  return (
    <section className="gp-check" aria-labelledby="gp-check-h">
      <TextAction ink icon={<Glyph name="back" size={18} weight={2.2} />} onClick={onBack}>
        {words.back}
      </TextAction>
      <h2 id="gp-check-h" className="gp-h2 is-24" tabIndex={-1} data-focus="checkHead">
        {words.check}
      </h2>
      <div className="gh-nobody">
        <Mark answer="notComing" />
        <div>
          <p className="gh-nobody-head">{H.nobody}</p>
          <p className="gp-sub">{H.nobodyLine}</p>
        </div>
      </div>
      <div className="gk-rows">
        <HouseholdCheckRow visit={visit} words={words} busy={busy} onChange={onBack} />
      </div>
      {changed ? (
        <HouseholdChanged words={words} failed={reloadFailed} onReload={onReload} />
      ) : (
        <>
          {failed && <Notice kind="broken">{words.notSent}</Notice>}
          <Filled busy={busy} focus="send" onClick={onSend}>
            {words.send}
          </Filled>
          <p className="gp-small">{words.nothingSent}</p>
        </>
      )}
    </section>
  );
}

/** The 422 on Check and send: the hosts changed the invitation, so the answer can only be reloaded; a reload that failed says so above the button, which stays pressable. */
export function HouseholdChanged({
  words,
  failed,
  onReload,
}: {
  words: Words;
  failed: boolean;
  onReload: () => void;
}) {
  return (
    <>
      <Notice kind="broken" alert={!failed}>
        {H.changed(words.hosts)}
      </Notice>
      {failed && <Notice kind="broken">{H.reloadFailed}</Notice>}
      <Filled focus="reload" onClick={onReload}>
        {H.reload}
      </Filled>
    </>
  );
}
