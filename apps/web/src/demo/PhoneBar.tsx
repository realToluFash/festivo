import { type ReactNode, useCallback, useContext, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LOCALES } from '@soirely/domain';
import { Link } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { type DeskPerson, DeskPersonFace } from '../components/DeskSidebar.tsx';
import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { LayersContext, useDeskDialog } from '../layers.ts';
import { usePhoneWidth } from '../phoneWidth.ts';
import { HW } from './handoff.ts';
import { useBarSteps } from './phoneBar.ts';
import { useWhere } from './switcher.ts';

/** The bar's Menu and the sheet it opens, as the product's shell draws them (sc-13413): the places come from the sidebar, then Settings, the person and the language. */
export function BarMenu({
  person,
  settingsOn = false,
  tell,
  children,
}: {
  person: DeskPerson;
  settingsOn?: boolean;
  tell: Tell;
  children: (close: () => void) => ReactNode;
}) {
  const atPhone = usePhoneWidth();
  const [open, setOpen] = useState(false);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  const button = useRef<HTMLButtonElement>(null);
  const where = useWhere();
  const steps = useBarSteps(button, atPhone, `${where.current} ${where.paused}`);

  if (open && !atPhone) setOpen(false);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={[
          'dp-menu',
          steps >= 1 && 'is-tight',
          steps >= 2 && 'is-icon',
          steps >= 3 && 'is-markless',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(true)}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M2 4h12M2 8h12M2 12h12" strokeLinecap="round" />
        </svg>
        <span className="dp-menu-word">{HW.menu}</span>
      </button>
      {open && (
        <MenuSheet id={id} person={person} settingsOn={settingsOn} tell={tell} onClose={close}>
          {children(close)}
        </MenuSheet>
      )}
    </>
  );
}

export function MenuSheet({
  id,
  person,
  settingsOn = false,
  tell,
  onClose,
  children,
}: {
  id: string;
  person: DeskPerson;
  settingsOn?: boolean;
  tell: Tell;
  onClose: () => void;
  children: ReactNode;
}) {
  const { host } = useContext(LayersContext);
  const dialog = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const [language, setLanguage] = useState('en');
  const covered = useDeskDialog(dialog, first, onClose);

  return createPortal(
    <>
      <button
        type="button"
        className="dialog-scrim"
        tabIndex={-1}
        aria-label={HW.closeMenu}
        onClick={onClose}
      />
      <div
        ref={dialog}
        id={id}
        className="shell-menu"
        role="dialog"
        aria-modal="true"
        aria-label={HW.menu}
        tabIndex={-1}
        inert={covered}
      >
        <button
          ref={first}
          type="button"
          className="dialog-close"
          aria-label={HW.closeMenu}
          onClick={onClose}
        >
          ✕
        </button>
        <Brand />
        {children}
        <div className="today-places">
          <Link
            className={settingsOn ? 'today-place is-on' : 'today-place'}
            to="/demo/settings"
            aria-current={settingsOn ? 'page' : undefined}
            onClick={onClose}
          >
            <Glyph name="settings" />
            Settings
          </Link>
          <Link
            className="today-person"
            to="/demo/settings/account"
            aria-label={person.role == null ? person.name : `${person.name}, ${person.role}`}
            onClick={onClose}
          >
            <DeskPersonFace person={person} />
          </Link>
        </div>
        <label className="language-picker">
          <span className="visually-hidden">{HW.language}</span>
          <select
            value={language}
            aria-label={HW.language}
            onChange={(e) => {
              setLanguage(e.target.value);
              tell(HW.languageSaved);
            }}
          >
            {LOCALES.map((locale) => (
              <option key={locale.code} value={locale.code}>
                {locale.nativeName}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>,
    host ?? document.body,
  );
}
