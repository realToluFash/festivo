import { Fragment, type ReactNode } from 'react';

import './changeNoticeItems.css';

export function ChangeMessagePanel({ lines }: { lines: readonly string[] }) {
  return (
    <p className="mg-tell-box">
      {lines.map((line, index) => (
        <Fragment key={`${index}:${line}`}>
          {index > 0 && <br />}
          {line}
        </Fragment>
      ))}
    </p>
  );
}

export function ChangeSheetItem({
  heading,
  audience,
  children,
}: {
  heading: string;
  audience: string;
  children: ReactNode;
}) {
  return (
    <div className="mg-tell-change">
      <p className="mg-tell-head">{heading}</p>
      {children}
      <p className="mg-tell-hint mg-change-audience">{audience}</p>
    </div>
  );
}

export function ChangeReceiptItems({
  items,
}: {
  items: readonly { key?: string; line: string; audience: string }[];
}) {
  return (
    // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics when markers are hidden.
    <ul className="mg-soirely-items" role="list">
      {items.map(({ key, line, audience }) => (
        <li key={key ?? line}>
          <p>{line}</p>
          <p className="mg-change-audience">{audience}</p>
        </li>
      ))}
    </ul>
  );
}
