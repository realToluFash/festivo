import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useComboboxKeys } from '../comboboxKeys.ts';
import { currentLocale } from '../i18n/index.ts';
import { countryName, countryOptions } from '../routes/public/pricing.ts';
import { Glyph } from './Glyph.tsx';
import '../routes/public/pricing.css';

/** A combobox: type to narrow the list, arrows to move, Enter or a click to choose. Leaving it puts the chosen country's name back. */
export function CountryField({
  label,
  country,
  inputRef,
  className,
  onChoose,
}: {
  label: string;
  country: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
  onChoose: (country: string) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const id = useId();
  const own = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const options = useMemo(() => countryOptions(locale, typed ?? ''), [locale, typed]);
  const shown = typed ?? countryName(country, locale);

  function close() {
    setOpen(false);
    setTyped(null);
    keys.setActive(-1);
  }

  function choose(code: string) {
    onChoose(code);
    close();
    input.current?.focus();
  }

  const keys = useComboboxKeys({
    count: options.length,
    onPick: (index) => {
      const picked = options[index];
      if (picked != null) choose(picked.code);
    },
    onEscape: close,
  });
  const { active } = keys;

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, active, options]);

  return (
    <div className={className == null ? 'pr-country' : `pr-country ${className}`}>
      <label className="pr-label" htmlFor={`${id}-input`}>
        {label}
      </label>
      <div className="pr-combo">
        <input
          ref={input}
          id={`${id}-input`}
          className="pr-combo-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={shown}
          onClick={() => setOpen(true)}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setTyped(event.target.value);
            setOpen(true);
            keys.setActive(0);
          }}
          onKeyDown={(event) => {
            if (!open) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setOpen(true);
              }
              return;
            }
            // Escape closes the list only, never a dialog it sits in.
            if (event.key === 'Escape') event.stopPropagation();
            keys.onKeyDown(event);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) close();
          }}
        />
        <Glyph name="chevdown" size={18} weight={2.3} className="pr-combo-chev" />
        {open && (
          <ul
            id={`${id}-list`}
            className="pr-combo-list"
            role="listbox"
            aria-label={t('pricing.countries')}
          >
            {options.length === 0 && (
              <li className="pr-combo-none" role="presentation">
                {t('pricing.noCountry', { typed: typed ?? '' })}
              </li>
            )}
            {options.map((option, index) => (
              <li
                key={option.code}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? 'pr-combo-option is-active' : 'pr-combo-option'}
                onMouseMove={keys.pointAt(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.code)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') choose(option.code);
                }}
              >
                <span>{option.name}</span>
                {option.code === country && (
                  <Glyph name="tick" size={18} weight={2.6} className="pr-combo-tick" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** A sentence of copy with its amount kept whole: the amount never breaks across two lines, the words around it may. */
