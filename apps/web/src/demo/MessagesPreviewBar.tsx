import { Glyph } from '../components/Glyph.tsx';
import { useFooterWords } from './useFooterWords.ts';

/** The Preview's footer, shared by the Invitation and New message: Edit and the pressed Preview toggle both go back to writing, and the row wraps in whole words, send keeping the right edge (sc-166736). */
export function PreviewBar({
  onEdit,
  onSend,
  saves = false,
}: {
  onEdit: () => void;
  onSend: () => void;
  /** A Scheduled message's Edit ends in Save, not send (sc-204243). */
  saves?: boolean;
}) {
  const words = useFooterWords();

  return (
    <div className="mg-preview-bar" lang={words.lang}>
      <button type="button" className="desk-text" data-focus="preview-edit" onClick={onEdit}>
        <Glyph name="pen" size={17} weight={2.2} />
        {words.edit}
      </button>
      <button type="button" className="desk-text" aria-pressed="true" onClick={onEdit}>
        <Glyph name="eye" size={17} weight={2.2} />
        {words.previewOn}
      </button>
      {saves ? (
        <button
          type="button"
          className="button button-primary mg-save"
          data-focus="save"
          onClick={onSend}
        >
          {words.save}
        </button>
      ) : (
        <button type="button" className="mg-send" aria-label={words.send} onClick={onSend}>
          <Glyph name="send" size={20} weight={2.4} />
        </button>
      )}
    </div>
  );
}
