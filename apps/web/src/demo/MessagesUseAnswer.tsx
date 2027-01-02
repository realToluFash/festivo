import {
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';

import { Glyph } from '../components/Glyph.tsx';
import type { AnswerPicker } from './useAnswerPicker.ts';
import './messagesUseAnswer.css';

const EDGE = 24;
const GAP = 6;
const TALLEST = 520;
const SHORTEST = 120;

export function AnswerNote({ picker }: { picker: AnswerPicker }) {
  const { note, words } = picker;

  if (note == null) return null;
  const over = note !== 'gone';

  return (
    <p
      className={over ? 'mg-use-note is-over' : 'mg-use-note'}
      role={over ? 'alert' : 'status'}
      lang={words.lang}
    >
      <Glyph name={over ? 'warn' : 'info'} size={15} weight={2.2} />
      {words[note]}
    </p>
  );
}

function rowsIn(panel: HTMLElement | null): HTMLElement[] {
  return [...(panel?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
}

/** The action on its own row above the box, and the menu it opens upwards. */
export function UseAnswer({ picker: use, name }: { picker: AnswerPicker; name: string }) {
  const { words, picker } = use;
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const open = picker != null;
  const kind = picker?.kind;

  useLayoutEffect(() => {
    if (kind == null || panel.current == null || button.current == null) return;
    const room = button.current.getBoundingClientRect().top - GAP - EDGE;

    panel.current.style.setProperty(
      'max-height',
      `${Math.max(SHORTEST, Math.min(TALLEST, room))}px`,
    );
    const first =
      kind === 'list'
        ? rowsIn(panel.current)[0]
        : kind === 'failed'
          ? panel.current.querySelector<HTMLElement>('button')
          : list.current;

    first?.focus();
  }, [kind]);

  const outside = useEffectEvent((event: PointerEvent) => {
    const target = event.target as Element;

    if (panel.current?.contains(target) || button.current?.contains(target)) return;
    const takesFocus = target.closest('a, button, input, textarea, select, [tabindex]') != null;

    if (!takesFocus) event.preventDefault();
    use.close(!takesFocus);
  });

  useEffect(() => {
    if (!open) return;
    const listen = (event: PointerEvent) => outside(event);

    document.addEventListener('pointerdown', listen);

    return () => document.removeEventListener('pointerdown', listen);
  }, [open]);

  function keys(event: KeyboardEvent<HTMLElement>): void {
    if (!open) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      use.close(true);
      return;
    }
    const all = rowsIn(panel.current);

    if (all.length === 0) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (at + 1) % all.length,
      ArrowUp: (at - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key];

    if (to == null) return;
    event.preventDefault();
    all[to]?.focus();
  }

  return (
    <div className="mg-use-at" role="presentation" lang={words.lang} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className="desk-text mg-use"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        data-focus="use-answer"
        onClick={() => (open ? use.close(true) : use.open())}
      >
        {words.use}
      </button>
      {picker != null && (
        <div ref={panel} className="mg-pop mg-use-panel">
          <p className="mg-use-for" dir="auto">
            {name}
          </p>
          <div
            ref={list}
            id={`${id}-panel`}
            className="mg-use-list"
            role={picker.kind === 'list' ? 'menu' : 'group'}
            aria-label={words.use}
            tabIndex={-1}
          >
            {picker.kind === 'loading' && (
              <p className="mg-use-loading" role="status">
                <span className="mg-spin" aria-hidden="true" />
                {words.loading}
              </p>
            )}
            {picker.kind === 'failed' && (
              <div className="mg-use-failed">
                <p role="alert">
                  <Glyph name="warn" size={15} weight={2.2} />
                  {words.failed}
                </p>
                <button type="button" className="button" onClick={use.again}>
                  {words.tryAgain}
                </button>
              </div>
            )}
            {picker.kind === 'list' &&
              picker.pairs.map((pair, at) => (
                <button
                  key={pair.question}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="mg-use-row"
                  aria-labelledby={`${id}-q${at}`}
                  aria-describedby={`${id}-a${at}`}
                  onClick={() => use.pick(pair)}
                >
                  <span id={`${id}-q${at}`} className="mg-use-question" dir="auto">
                    {pair.question}
                  </span>
                  <span id={`${id}-a${at}`} className="mg-use-answer" dir="auto">
                    {pair.answer}
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
