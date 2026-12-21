import { Fragment } from 'react';

export function MenuTableMoney({ value }: { value: string }) {
  const currencyBoundary = /(?<=[\p{L}\p{Sc}]\s)(?=\d)|(?<=\d\s)(?=[\p{L}\p{Sc}])/u;
  const currencyParts = value.split(currencyBoundary);

  return currencyParts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      <span className="menu-table-money-group">{part}</span>
    </Fragment>
  ));
}
