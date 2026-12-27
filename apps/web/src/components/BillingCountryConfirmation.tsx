import { useId } from 'react';

import { Ask } from './SettingsParts.tsx';
import './billingCountry.css';

export function BillingCountryConfirmation({
  title,
  line,
  youPay,
  amount,
  billingLine,
  keep,
  go,
  onBack,
  onGo,
}: {
  title: string;
  line: string;
  youPay: string;
  amount: string;
  billingLine: string;
  keep: string;
  go: string;
  onBack: () => void;
  onGo: () => void;
}) {
  const contents = useId();

  return (
    <Ask
      title={title}
      keep={keep}
      go={go}
      red={false}
      describedBy={contents}
      onKeep={onBack}
      onGo={onGo}
    >
      <div id={contents} className="cp-ask cp-price-for">
        <p>{line}</p>
        <p className="cp-due">
          <span>{youPay}</span>
          <span className="cp-due-amount">{amount}</span>
        </p>
        <p>{billingLine}</p>
      </div>
    </Ask>
  );
}
