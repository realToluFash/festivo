import { useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { CLOCK, ENDS, MATCHES, MW, UNKNOWN, ZONE, channelWord, filled } from './messages.ts';
import { NW, type Sender, latestSenderOf } from './messagesNotice.ts';
import { Dialog } from '../components/SettingsParts.tsx';

const FOLD = (text: string) =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Who is this? (sc-3976): a guest for a sender Soirely could not match, or for a number guests share, found by name. */
export function MatchPicker({
  onMatch,
  onCancel,
  picks = MATCHES,
  first = { query: 'Dubois', picked: 'Camille Dubois' },
  hinted = true,
  addressed = true,
  senders = [],
  number,
  failed = null,
}: {
  failed?: string | null;
  onMatch: (name: string) => void;
  onCancel: () => void;
  picks?: readonly { name: string; line: string }[];
  first?: { query: string; picked: string };
  hinted?: boolean;
  /** False without guests.manage: the hint names no address (AC 37). */
  addressed?: boolean;
  senders?: readonly Sender[];
  /** Change guest with one movable sender: its number as formatPhone shows it, absent without guests.manage (#193541). */
  number?: string;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [sender, setSender] = useState(() => latestSenderOf(senders));
  const several = senders.length > 1;
  const moving = senders[sender];
  const senderName = useId();
  const [query, setQuery] = useState(first.query);
  const [picked, setPicked] = useState(first.picked);
  const name = useId();
  const hintId = useId();
  const found = picks.filter((one) => FOLD(one.name).includes(FOLD(query.trim())));

  return (
    <Dialog
      title={MW.whoIsThis}
      verb={filled(MW.thisIs, { name: picked })}
      dismiss={MW.cancel}
      first={search}
      on={found.some((one) => one.name === picked)}
      onDismiss={onCancel}
      onConfirm={() => onMatch(picked)}
    >
      <div className="mg-pick">
        {several && (
          <fieldset className="mg-radios">
            <legend className="mg-pick-legend">{NW.whichSender}</legend>
            {senders.map((one, index) => (
              <label key={one.id} className="mg-radio-row is-person">
                <input
                  type="radio"
                  name={senderName}
                  className="desk-radio"
                  checked={index === sender}
                  onChange={() => setSender(index)}
                />
                <span className="mg-pick-name">{senderTitle(one, senders)}</span>
                <span className="mg-pick-line">{senderLine(one, senders)}</span>
              </label>
            ))}
          </fieldset>
        )}
        {!several && number != null && <p className="mg-pick-sender">{number}</p>}
        <label className="mg-search">
          <Glyph name="search" size={16} />
          <input
            ref={search}
            type="search"
            aria-label={MW.searchGuests}
            placeholder={MW.searchGuests}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <fieldset className="mg-radios" aria-describedby={hinted || several ? hintId : undefined}>
          <legend className="desk-unseen">{MW.whoIsThis}</legend>
          {found.map((one) => (
            <label key={one.name} className="mg-radio-row is-person">
              <input
                type="radio"
                name={name}
                className="desk-radio"
                checked={one.name === picked}
                onChange={() => setPicked(one.name)}
              />
              <span className="mg-pick-name">{one.name}</span>
              {one.line !== '' && <span className="mg-pick-line">{one.line}</span>}
            </label>
          ))}
        </fieldset>
        {(hinted || several) && (
          <p id={hintId} className="mg-tell-hint">
            {several && moving != null
              ? moveHintOf(moving, picked)
              : addressed
                ? filled(MW.matchHint, { address: UNKNOWN.address, name: picked })
                : filled(NW.matchHintNoAddress, { name: picked })}
          </p>
        )}
        {failed != null && (
          <p className="desk-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {failed}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** Without guests.manage the sender has no address to show (AC 27), so its channel names it, numbered in the conversation's order when another sender would read the same (#175588). */
function senderTitle(sender: Sender, senders: readonly Sender[]): string {
  if (sender.address != null) return sender.address;

  const email = sender.channel === 'email';
  const alike = alikeOf(sender, senders);
  if (alike.length < 2) return email ? NW.senderEmail : NW.senderNumber;

  return filled(email ? NW.senderEmailNth : NW.senderNumberNth, { n: alike.indexOf(sender) + 1 });
}

function alikeOf(sender: Sender, senders: readonly Sender[]): readonly Sender[] {
  return senders.filter(
    (one) => one.address == null && one.channel === sender.channel && one.why === sender.why,
  );
}

/** Only a numbered sender shows its last message time: the others already differ by channel or match reason (pm, sc-192410, 18 Dec). */
function senderLine(sender: Sender, senders: readonly Sender[]): string {
  const line =
    sender.why === 'byHand'
      ? filled(NW.senderByHand, { channel: channelWord(sender.channel) })
      : filled(NW.senderShared, { channel: channelWord(sender.channel), count: sender.count });
  const numbered = sender.address == null && alikeOf(sender, senders).length > 1;

  return numbered && sender.last != null
    ? filled(NW.senderLast, { line, time: sender.last })
    : line;
}

function moveHintOf(sender: Sender, name: string): string {
  if (sender.address != null) return filled(NW.moveHint, { address: sender.address, name });

  return filled(sender.channel === 'email' ? NW.moveHintEmail : NW.moveHintNumber, { name });
}

const SOONEST = Date.parse(CLOCK) + 5 * 60 * 1000;

/** When it goes (sc-3963): Now or Later, the day and time in the event's zone, refused beside the fields when too soon or too late. */
export function LaterDialog({
  day,
  time,
  onSchedule,
  onNow,
  onCancel,
}: {
  day: string;
  time: string;
  onSchedule: (day: string, time: string) => void;
  onNow: () => void;
  onCancel: () => void;
}) {
  const later = useRef<HTMLButtonElement>(null);
  const timeField = useRef<HTMLInputElement>(null);
  const [when, setWhen] = useState({ day, time });
  const [wrong, setWrong] = useState(false);
  const labelId = useId();
  const ruleId = useId();

  function schedule(): void {
    const at = Date.parse(`${when.day}T${when.time}:00Z`);

    if (Number.isNaN(at) || at < SOONEST || at >= Date.parse(ENDS.at)) {
      setWrong(true);
      timeField.current?.focus();
      return;
    }
    onSchedule(when.day, when.time);
  }

  return (
    <Dialog
      title={MW.whenItGoes}
      verb={MW.schedule}
      dismiss={MW.cancel}
      first={later}
      onDismiss={onCancel}
      onConfirm={schedule}
    >
      <div className="mg-later">
        <div className="mg-seg" role="radiogroup" aria-label={MW.whenItGoes}>
          <button type="button" role="radio" aria-checked="false" onClick={onNow}>
            {MW.segNow}
          </button>
          <button ref={later} type="button" role="radio" aria-checked="true" className="is-on">
            <Glyph name="tick" size={15} weight={2.6} />
            {MW.segLater}
          </button>
        </div>
        <p id={labelId} className="mg-tell-label">
          {MW.dateAndTime} · {filled(MW.zoneLine, { zone: ZONE })}
        </p>
        <div className="mg-when-fields" role="group" aria-labelledby={labelId}>
          <input
            type="date"
            className={wrong ? 'mg-when-field is-wrong' : 'mg-when-field'}
            aria-label={MW.dateLabel}
            aria-invalid={wrong}
            aria-describedby={ruleId}
            value={when.day}
            onChange={(event) => {
              setWhen((now) => ({ ...now, day: event.target.value }));
              setWrong(false);
            }}
          />
          <input
            ref={timeField}
            type="time"
            className={wrong ? 'mg-when-field is-time is-wrong' : 'mg-when-field is-time'}
            aria-label={MW.timeLabel}
            aria-invalid={wrong}
            aria-describedby={ruleId}
            value={when.time}
            onChange={(event) => {
              setWhen((now) => ({ ...now, time: event.target.value }));
              setWrong(false);
            }}
          />
        </div>
        <p
          id={ruleId}
          className={wrong ? 'mg-tell-hint is-wrong' : 'mg-tell-hint'}
          role={wrong ? 'alert' : undefined}
        >
          {wrong && <Glyph name="alert" size={15} weight={2.2} />}
          {filled(MW.laterRule, { date: ENDS.date, time: ENDS.time })}
        </p>
        <p className="mg-tell-hint">{MW.workedOut}</p>
      </div>
    </Dialog>
  );
}
