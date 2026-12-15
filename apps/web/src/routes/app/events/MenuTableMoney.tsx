import { Fragment } from 'react';

import { figureGroups } from './exactMoney.ts';

export function MenuTableMoney({ value }: { value: string }) {
  const currencyBoundary = /(?<=[\p{L}\p{Sc}]\s)(?=\d)|(?<=\d\s)(?=[\p{L}\p{Sc}])/u;
  const currencyParts = value.split(currencyBoundary);
  const groups = currencyParts.length > 1 ? currencyParts.flatMap(figureGroups) : currencyParts;

  return groups.map((group, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      <span className="menu-table-money-group">{group}</span>
    </Fragment>
  ));
}
