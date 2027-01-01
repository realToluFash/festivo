import { codePoints, GUEST_PAGE_MESSAGE_MAXIMUM } from '@soirely/domain';
import { useEffect, useRef } from 'react';

import { Glyph } from '../../components/Glyph.tsx';
import { offButton } from '../../offButton.ts';
import { Notice } from './GuestParts.tsx';
import './guestHostMessages.css';

const MESSAGE_COUNT_FROM = 900;

export function GuestMessageComposer({
  draft,
  tried,
  failure,
  busy = false,
  canSend = true,
  words,
  onDraft,
  onSend,
}: {
  draft: string;
  tried: boolean;
  failure?: string | undefined;
  busy?: boolean | undefined;
  canSend?: boolean | undefined;
  words: {
    writeTo: string;
    sendMessage: string;
    messageTooLong: string;
    messageCount: (count: number) => string;
  };
  onDraft: (draft: string) => void;
  onSend: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const live = canSend && !busy && draft.trim() !== '';
  const length = codePoints(draft);
  const tooLong = tried && length > GUEST_PAGE_MESSAGE_MAXIMUM;
  const counting = length >= MESSAGE_COUNT_FROM;

  useEffect(() => {
    const field = box.current;
    if (field == null) return;
    field.style.height = 'auto';
    field.style.height = `${Math.max(48, field.scrollHeight)}px`;
  }, [draft]);

  useEffect(() => {
    const field = box.current;
    const toCaret = () => {
      if (field != null) field.scrollTop = field.scrollHeight;
    };
    toCaret();
    void document.fonts.ready.then(toCaret);
  }, []);

  return (
    <div className="gp-compose">
      <label htmlFor="gp-box">{words.writeTo}</label>
      {failure != null && <Notice kind="broken">{failure}</Notice>}
      <div className={tooLong ? 'gp-compose-row is-wrong' : 'gp-compose-row'}>
        <textarea
          ref={box}
          id="gp-box"
          className="gp-box"
          rows={1}
          readOnly={busy}
          value={draft}
          data-focus="box"
          aria-invalid={tooLong}
          aria-describedby={
            tooLong ? 'gp-box-error gp-box-count' : counting ? 'gp-box-count' : undefined
          }
          onChange={(event) => onDraft(event.target.value)}
        />
        <button
          className={live ? 'gp-send is-live' : 'gp-send'}
          type="button"
          aria-label={words.sendMessage}
          data-focus="sendMessage"
          {...offButton(!live, { dim: false })}
          onClick={onSend}
        >
          <Glyph name="send" size={20} weight={2.6} />
        </button>
      </div>
      {counting && (
        <p id="gp-box-count" className={tooLong ? 'gp-count is-over' : 'gp-count'}>
          {tooLong && <Glyph name="alert" size={14} weight={2.4} />}
          {words.messageCount(length)}
        </p>
      )}
      {tooLong && (
        <p id="gp-box-error" className="gp-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {words.messageTooLong}
        </p>
      )}
    </div>
  );
}

export function GuestWrittenMessage({
  text,
  when,
  sent,
  sending,
}: {
  text: string;
  when?: string | undefined;
  sent: string;
  sending: string;
}) {
  return (
    <article className="gp-message is-mine">
      <p className="gp-bubble" dir="auto">
        {text}
      </p>
      <p className="gp-meta" role="status" aria-live="polite">
        {when != null ? (
          <>
            <Glyph name="tick" size={13} weight={3} className="gp-sent" />
            {`${sent} · ${when}`}
          </>
        ) : (
          <>
            <span className="gp-spinner gp-message-spinner" aria-hidden="true" />
            {sending}
          </>
        )}
      </p>
    </article>
  );
}
