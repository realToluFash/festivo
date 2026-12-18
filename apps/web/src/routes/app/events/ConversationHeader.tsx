import type { ReactNode } from 'react';

import './conversationHeader.css';

export function ConversationHeader({
  lead,
  title,
  line,
  children,
}: {
  lead: ReactNode;
  title: string;
  line: string;
  children: ReactNode;
}) {
  return (
    <header className="mg-head mg-head-reflow">
      {lead}
      <div className="mg-head-words">
        <h2 tabIndex={-1} data-focus="heading">
          {title}
        </h2>
        {line !== '' && <p>{line}</p>}
      </div>
      <div className="mg-head-acts">{children}</div>
    </header>
  );
}
