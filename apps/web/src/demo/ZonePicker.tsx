import { type RefObject, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ActionPair } from '../components/ActionPair.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { RowWords } from '../components/SettingsParts.tsx';
import { LayersContext, useDeskDialog } from '../layers.ts';
import { heldZoneName, pickerRows, ZONE_LISTS, ZONE_WORDS, type ZoneLanguage } from './zoneRows.ts';
import '../components/GeneralParts.css';
import '../components/ZonePicker.css';

export interface ZonePickerProps {
  /** The dialog under it, to go back to; with none, the picker is the first layer and is cancelled. */
  back: string | null;
  value: string;
  language?: ZoneLanguage | undefined;
  startTyped?: string | undefined;
  onBack: () => void;
  onChoose: (zone: string) => void;
}

/** The shared time zone list (sc-125903): search by Account's rules, each row Account's words, the held one ticked. */
export function ZonePicker(props: ZonePickerProps) {
  const { host } = useContext(LayersContext);

  return host == null ? null : createPortal(<ZoneList {...props} />, host);
}

function ZoneList({
  back,
  value,
  language = 'en',
  startTyped = '',
  onBack,
  onChoose,
}: ZonePickerProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState(startTyped);
  const covered = useDeskDialog(box, searchBox, onBack);
  const rows = pickerRows(ZONE_LISTS[language], value, typed, language);

  useEffect(() => {
    current.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  return (
    <div
      ref={box}
      className="desk-dialog general-picker"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      inert={covered}
      lang={language}
    >
      <ActionPair
        className="desk-nav"
        dismiss={
          back == null ? (
            <button type="button" className="desk-nav-cancel" onClick={onBack}>
              {ZONE_WORDS.cancel}
            </button>
          ) : (
            <button type="button" className="desk-nav-cancel general-back" onClick={onBack}>
              <Glyph name="back" size={20} weight={2.4} />
              {back}
            </button>
          )
        }
        between={
          <h2 id={`${id}-title`} className="desk-nav-title">
            {ZONE_WORDS.title}
          </h2>
        }
        confirm={<span className="general-room" aria-hidden="true" />}
      />
      <div className="general-search">
        <div className="desk-box">
          <Glyph name="search" size={18} weight={2.2} />
          <input
            ref={searchBox}
            type="search"
            value={typed}
            aria-label={ZONE_WORDS.search}
            placeholder={ZONE_WORDS.search}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      </div>
      <div className="desk-dialog-body general-choices">
        <ul className="desk-rows">
          {rows.map((row) => {
            const on = row.id === value;

            return (
              <li key={row.id}>
                <button
                  ref={on ? current : undefined}
                  type="button"
                  className={on ? 'desk-row is-picked' : 'desk-row'}
                  aria-current={on ? 'true' : undefined}
                  onClick={() => onChoose(row.id)}
                >
                  <RowWords title={row.title} lines={row.line == null ? [] : [row.line]} />
                  {on && <Glyph name="tick" size={18} weight={2.6} />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** New event's and an event's Time zone: the held zone as its row names it, opening the shared list; a native list could not search or carry the row. */
export function ZoneField({
  label,
  value,
  error,
  help,
  off = false,
  refTo,
  startOpen = false,
  onChange,
}: {
  label: string;
  value: string;
  error?: string | undefined;
  help?: string | undefined;
  off?: boolean;
  refTo?: RefObject<HTMLDivElement | null> | undefined;
  startOpen?: boolean;
  onChange: (zone: string) => void;
}) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(startOpen);
  const told = [error == null ? null : `${id}-error`, help == null ? null : `${id}-help`]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={refTo} className="desk-field">
      <span id={`${id}-label`} className="desk-label">
        {label}
      </span>
      <div className={error == null ? 'desk-box zone-field' : 'desk-box zone-field is-wrong'}>
        <button
          ref={opener}
          type="button"
          className="zone-open"
          aria-labelledby={`${id}-label ${id}-value`}
          aria-haspopup="dialog"
          aria-disabled={off || undefined}
          aria-describedby={told === '' ? undefined : told}
          onClick={() => {
            if (!off) setOpen(true);
          }}
        >
          <span id={`${id}-value`}>{heldZoneName(value, ZONE_LISTS.en)}</span>
        </button>
        <Glyph name="chevdown" size={18} weight={2.3} />
      </div>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {open && (
        <ZonePicker
          back={null}
          value={value}
          onBack={() => setOpen(false)}
          onChoose={(zone) => {
            setOpen(false);
            onChange(zone);
          }}
        />
      )}
    </div>
  );
}
