import type { ReactNode } from 'react';

import { Glyph } from '../../../components/Glyph.tsx';
import './whatsAppInvitationPreview.css';

export function WhatsAppInvitationPreview({
  label,
  lines,
  lang,
  reply,
}: {
  label: string;
  lines: readonly string[];
  lang: string | undefined;
  reply: ReactNode;
}) {
  return (
    <div className="mg-notice">
      <p className="mg-notice-head" data-testid="whatsapp-head">
        <Glyph name="whatsApp" size={14} weight={2} />
        {label}
      </p>
      <div className="mg-notice-bubble is-wa mi-wa" lang={lang}>
        {lines.map((line, index) => (
          <p key={index}>{line}</p>
        ))}
        {reply}
      </div>
    </div>
  );
}
