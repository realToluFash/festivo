import { type ReactNode, useEffect, useId, useRef } from 'react';

import { Glyph } from '../../../components/Glyph.tsx';
import './guestImportPaste.css';

export function GuestImportPasteBox({
  text,
  nothing,
  focusBox,
  words,
  onText,
  onRead,
  onFile,
  children,
}: {
  text: string;
  nothing: boolean;
  focusBox: boolean;
  words: { label: string; nothing: string; hint: string; useFile: string; read: string };
  onText: (text: string) => void;
  onRead: () => void;
  onFile: () => void;
  children?: ReactNode;
}) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focusBox) area.current?.focus();
  }, [focusBox]);

  return (
    <div className="desk-field gi-paste">
      <label htmlFor={id} className="desk-label gs-label">
        {words.label}
      </label>
      <div className={nothing ? 'desk-box gi-paste-box is-wrong' : 'desk-box gi-paste-box'}>
        <textarea
          ref={area}
          id={id}
          className="gi-paste-text"
          rows={9}
          value={text}
          spellCheck={false}
          aria-invalid={nothing}
          aria-describedby={nothing ? `${id}-error ${id}-hint` : `${id}-hint`}
          onChange={(event) => onText(event.target.value)}
        />
      </div>
      {nothing && (
        <p id={`${id}-error`} className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {words.nothing}
        </p>
      )}
      <p id={`${id}-hint`} className="desk-help">
        {words.hint}
      </p>
      <div className="gi-foot">
        <button type="button" className="desk-text" onClick={onFile}>
          {words.useFile}
        </button>
        <button
          type="button"
          className="gs-pill is-primary gi-pill"
          onClick={() => {
            onRead();
            area.current?.focus();
          }}
        >
          {words.read}
        </button>
      </div>
      {children}
    </div>
  );
}
