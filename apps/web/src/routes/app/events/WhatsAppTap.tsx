import { Glyph } from '../../../components/Glyph.tsx';
import { DeliveryMark, type Mark } from './DeliveryMark.tsx';

export function WhatsAppTapLine({ id, line }: { id?: string; line: string }) {
  return (
    <li className="mg-system" data-newest={id}>
      <Glyph name="whatsApp" size={15} weight={2.1} />
      <p>{line}</p>
    </li>
  );
}

export function WhatsAppTapMessage({
  lines,
  language,
  receipt,
}: {
  lines: readonly string[];
  language?: string | undefined;
  receipt?: { mark: Mark; word: string } | undefined;
}) {
  return (
    <li className="mg-said is-host">
      {lines.length > 0 && (
        <div className="mg-soirely" lang={language}>
          <Glyph name="whatsApp" size={16} />
          <div className="mg-soirely-words">
            {lines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>
        </div>
      )}
      {receipt != null && (
        <p className="mg-meta is-end">
          <span className="mg-bit">
            <DeliveryMark kind={receipt.mark} />
            {receipt.word}
          </span>
        </p>
      )}
    </li>
  );
}
