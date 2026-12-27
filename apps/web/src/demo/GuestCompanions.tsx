import { useId } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { type Visit, type Words } from './guest.ts';
import {
  type Companion,
  type PartyWords,
  hasStep,
  labelOf,
  partyLine,
  partyWords,
  renamed,
  renaming,
  toggled,
} from './guestCompanions.ts';
import { Filled, Line, TextAction } from './GuestParts.tsx';
import type { PartyActions } from './guestPartyActions.ts';
import './guestCompanions.css';

export function WithYou({
  visit,
  words,
  actions,
}: {
  visit: Visit;
  words: Words;
  actions: PartyActions;
}) {
  const { party } = visit;
  const P = partyWords(visit.lang);
  const busyName = party.tried ? P.typeTheirName : null;

  return (
    <section className="gp-with" aria-labelledby="gp-with-h">
      <TextAction ink icon={<Glyph name="back" size={18} weight={2.2} />} onClick={actions.back}>
        {words.back}
      </TextAction>
      <h2 id="gp-with-h" className="gp-h2 is-24" tabIndex={-1} data-focus="withYouHead">
        {P.title}
      </h2>
      <p className="gp-sub">{P.places(words.hosts, party.places)}</p>
      <ul className="gp-with-rows">
        <li className="gp-with-row is-on">
          <span className="gp-with-words">
            <span className="gp-with-name">{visit.guestName}</span>
            <span className="gp-with-sub">{P.you}</span>
          </span>
          <span className="gp-with-tag">{P.coming}</span>
        </li>
        {party.people.map((one) => (
          <PartyRow key={one.key} visit={visit} one={one} actions={actions} />
        ))}
      </ul>
      <p className="visually-hidden" role="status">
        {busyName}
      </p>
      <Filled focus="withYouNext" onClick={actions.next}>
        {P.next}
      </Filled>
    </section>
  );
}

/** One place on the list: its name or label to rename, and its Coming / Not coming toggle. */
export function PartyRow({
  visit,
  one,
  actions,
}: {
  visit: Visit;
  one: Companion;
  actions: Pick<PartyActions, 'change'>;
}) {
  const id = useId();
  const { party } = visit;
  const P = partyWords(visit.lang);
  const label = labelOf(party, one, visit.lang);

  return (
    <li className={one.coming ? 'gp-with-row is-on' : 'gp-with-row'}>
      <span className="gp-with-words">
        {party.renaming === one.key ? (
          <span className="gp-with-edit">
            <label htmlFor={`${id}-rename`} className="gp-with-label">
              {P.theirName}
            </label>
            <input
              id={`${id}-rename`}
              className="gp-with-input"
              type="text"
              value={party.draft}
              autoComplete="off"
              data-focus="renameField"
              aria-invalid={party.tried}
              onChange={(event) =>
                actions.change((was) => ({
                  ...was,
                  draft: event.target.value,
                  tried: false,
                }))
              }
            />
            <button
              type="button"
              className="gp-outlined gp-with-small"
              onClick={() => actions.change(renamed, `rename-${one.key}`)}
            >
              {party.tried ? P.typeTheirName : P.done}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="gp-with-name is-button"
            aria-label={one.name == null ? P.name(label) : P.rename(label)}
            data-focus={`rename-${one.key}`}
            onClick={() => actions.change((was) => renaming(was, one.key), 'renameField')}
          >
            <span>{label}</span>
            <Line name="pencil" size={15} weight={2.2} />
          </button>
        )}
        <span className="gp-with-sub">
          {one.by == null ? P.unnamed : one.by === 'invitation' ? P.invitation : P.byYou}
        </span>
      </span>
      <ComingToggle
        coming={one.coming}
        label={P.isComing(label)}
        words={P}
        onToggle={() => actions.change((was) => toggled(was, one.key))}
      />
    </li>
  );
}

export function ComingToggle({
  coming,
  label,
  words,
  onToggle,
}: {
  coming: boolean;
  label: string;
  words: PartyWords;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={coming ? 'gp-with-toggle is-on' : 'gp-with-toggle'}
      aria-pressed={coming}
      aria-label={label}
      onClick={onToggle}
    >
      {coming && <Glyph name="tick" size={16} weight={2.6} />}
      <span>{coming ? words.coming : words.notComing}</span>
    </button>
  );
}

/** Check and send's row for who is coming, in the kitchen check's own row shape. */
export function PartyCheckRow({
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
  if (!hasStep(visit.party)) return null;
  const P = partyWords(visit.lang);

  return (
    <div className="gk-row">
      <div className="gk-row-words">
        <p className="gk-label">{P.row}</p>
        <p className="gk-value">{partyLine(visit.party, visit.lang)}</p>
      </div>
      <TextAction off={busy} onClick={onChange}>
        <span className="visually-hidden">{P.change}</span>
        <span aria-hidden="true">{words.changeShort}</span>
      </TextAction>
    </div>
  );
}
