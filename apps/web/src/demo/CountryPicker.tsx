import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';

import { useComboboxKeys } from '../comboboxKeys.ts';
import { Glyph } from '../components/Glyph.tsx';
import { PRICING_WORDS, type PricingLang, countryName, countryOptions } from './pricing.ts';
import '../routes/public/pricing.css';

/** The demo's country combobox (sc-127912), on Pricing and in Message rates: type to narrow, arrows to move, Enter or a click to choose. Leaving it puts the chosen country's name back. */
export function CountryPicker({
  ref,
  lang,
  label,
  country,
  startOpen = false,
  startTyped = null,
  className,
  onChoose,
}: {
  ref?: RefObject<HTMLInputElement | null>;
  lang: PricingLang;
  label: string;
  country: string;
  startOpen?: boolean;
  startTyped?: string | null;
  className?: string;
  onChoose: (country: string) => void;
}) {
  const w = PRICING_WORDS[lang];
  const id = useId();
  const own = useRef<HTMLInputElement>(null);
  const input = ref ?? own;
  const [open, setOpen] = useState(startOpen || startTyped != null);
  const [typed, setTyped] = useState<string | null>(startTyped);
  const options = useMemo(() => countryOptions(lang, typed ?? ''), [lang, typed]);
  const shown = typed ?? countryName(country, lang);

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
  const { active, setActive } = keys;

  useEffect(() => {
    if (startTyped != null) setActive(0);
  }, [startTyped, setActive]);

  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, open, active]);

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
          aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={shown}
          onClick={() => setOpen(true)}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setTyped(event.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (!open) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setOpen(true);
              }
              return;
            }
            if (event.key === 'Escape') event.stopPropagation();
            keys.onKeyDown(event);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) close();
          }}
        />
        <Glyph name="chevdown" size={18} weight={2.3} className="pr-combo-chev" />
        {open && (
          <ul id={`${id}-list`} className="pr-combo-list" role="listbox" aria-label={w.countries}>
            {options.length === 0 && (
              <li className="pr-combo-none" role="presentation">
                {w.noCountry(typed ?? '')}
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
