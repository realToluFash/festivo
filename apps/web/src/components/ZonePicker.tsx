import { pickerZones, pickerZoneTitle, withCurrent } from '@soirely/domain';
import { type RefObject, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { LayersContext, useDeskDialog } from '../layers.ts';
import { useNamedZones } from '../zoneCities.ts';
import { ActionPair } from './ActionPair.tsx';
import { Glyph } from './Glyph.tsx';
import { RowWords } from './SettingsParts.tsx';
import './GeneralParts.css';
import './ZonePicker.css';

export interface ZonePickerProps {
  /** The dialog under it, to go back to; with none, the picker is the first layer and is cancelled. */
  back: string | null;
  value: string;
  onBack: () => void;
  onChoose: (zone: string) => void;
}

/** The held zone as the closed field and General's summary name it: "Lagos (UTC+01:00)", or its city alone while the names are on their way. */
export function useZoneTitle(held: string): string {
  const { named } = useNamedZones();

  return pickerZoneTitle(held, named);
}

/** The shared time zone list (sc-125903): every zone the browser knows, found by Account's rules, each row in Account's words, the held one ticked. */
export function ZonePicker(props: ZonePickerProps) {
  const { host } = useContext(LayersContext);

  return host == null ? null : createPortal(<ZoneList {...props} />, host);
}

function ZoneList({ back, value, onBack, onChoose }: ZonePickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState('');
  const covered = useDeskDialog(box, searchBox, onBack);
  const { named, language } = useNamedZones();
  const offered = useMemo(() => withCurrent(Intl.supportedValuesOf('timeZone'), value), [value]);
  const rows = useMemo(
    () =>
      pickerZones(offered, named, value, typed, language, {
        was: (name) => t('timeZone.was', { name }),
        countryWas: (country, name) => t('timeZone.countryWas', { country, name }),
      }),
    [offered, named, value, typed, language, t],
  );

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
    >
      <ActionPair
        className="desk-nav"
        dismiss={
          back == null ? (
            <button type="button" className="desk-nav-cancel" onClick={onBack}>
              {t('timeZone.cancel')}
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
            {t('orgGeneral.timezone')}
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
            aria-label={t('generalDesk.searchTimezone')}
            placeholder={t('generalDesk.searchTimezone')}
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

/** New event's and an event's Time zone: the held zone as its row names it, opening the shared list; a native list could neither search by country nor carry the row. */
export function ZoneField({
  id: given,
  label,
  value,
  error,
  help,
  off = false,
  refTo,
  onChange,
}: {
  id?: string;
  label: string;
  value: string;
  error?: string | undefined;
  help?: string | undefined;
  off?: boolean;
  refTo?: RefObject<HTMLDivElement | null> | undefined;
  onChange: (zone: string) => void;
}) {
  const made = useId();
  const id = given ?? made;
  const [open, setOpen] = useState(false);
  const title = useZoneTitle(value);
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
          id={id}
          type="button"
          className="zone-open"
          value={value}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-haspopup="dialog"
          aria-disabled={off || undefined}
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onClick={() => {
            if (!off) setOpen(true);
          }}
        >
          <span id={`${id}-value`}>{title}</span>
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
