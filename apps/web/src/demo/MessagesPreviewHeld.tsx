import type { HeldPreview } from './messagesPreviewHeld.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';

/** The demo's own switch for the preview it keeps back. A pointer press leaves the focus where it is. */
export function PreviewHeld({
  name,
  preview,
  onKeyboard,
}: {
  name: string;
  preview: HeldPreview;
  /** Pressed from the keyboard, so the focus was on the switch, which goes. */
  onKeyboard: () => void;
}) {
  if (!preview.waits) return null;

  return (
    <div className="mgi-preview-held">
      <DemoOnly>
        <p>{`${name}’s preview is held back.`}</p>
        <button
          type="button"
          className="desk-text"
          onMouseDown={(press) => press.preventDefault()}
          onClick={(press) => {
            const focused = document.activeElement === press.currentTarget;

            preview.letThrough();
            if (focused) onKeyboard();
          }}
        >
          Let it through
        </button>
      </DemoOnly>
    </div>
  );
}
