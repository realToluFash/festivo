import type { WhatsAppInvitationAnswers } from '@soirely/api-client';

import { Glyph } from '../../../components/Glyph.tsx';
import './whatsAppInvitationPreview.css';

function OpensLink() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function AnswerButtons({ answers }: { answers: WhatsAppInvitationAnswers }) {
  return (
    <>
      <span>
        <OpensLink />
        {answers.yes}
      </span>
      <span>
        <Glyph name="undo" size={15} weight={2.2} />
        {answers.no}
      </span>
      <span>
        <Glyph name="undo" size={15} weight={2.2} />
        {answers.maybe}
      </span>
    </>
  );
}

export function WhatsAppInvitationPreview({
  label,
  lines,
  lang,
  button,
  answers,
}: {
  label: string;
  lines: readonly string[];
  lang: string | undefined;
  button: string;
  answers?: WhatsAppInvitationAnswers | null | undefined;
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
        {answers == null ? <span>{button}</span> : <AnswerButtons answers={answers} />}
      </div>
    </div>
  );
}
