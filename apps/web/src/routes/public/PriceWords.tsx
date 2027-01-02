import type { ReactNode } from 'react';

import { AMOUNT, GAP, PRICES } from './pricing.ts';

/** A sentence of copy with its amount kept whole: the amount never breaks across two lines, the words around it may. */
export function Written({
  text,
  amount,
  amountClass = 'pr-whole',
  wordsClass,
}: {
  text: string;
  amount: string;
  amountClass?: string | undefined;
  wordsClass?: string | undefined;
}) {
  const [before = '', ...after] = text.split(AMOUNT);
  const rest = after.join('');

  return (
    <>
      {before}
      <span className={amountClass}>{amount}</span>
      {wordsClass == null ? rest : <span className={wordsClass}>{rest}</span>}
    </>
  );
}

/** Words the plan will show, as a grey bar of their own size, so each line wraps and stands as it will. */
export function Bar({ text = GAP, className = '' }: { text?: ReactNode; className?: string }) {
  return <span className={`pr-ghost ${className}`}>{text}</span>;
}

/** A price line's words as bars, its amount a bar of an amount's width. */
export function BarWritten({
  text,
  amount = GAP,
  amountClass,
  wordsClass,
}: {
  text: string;
  amount?: string;
  amountClass: string;
  wordsClass?: string | undefined;
}) {
  const [before = '', ...after] = text.split(AMOUNT);
  const rest = after.join('');

  return (
    <>
      {before !== '' && <Bar text={before} />}
      <Bar text={amount} className={amountClass} />
      {rest !== '' &&
        (wordsClass == null ? (
          <Bar text={rest} />
        ) : (
          <span className={wordsClass}>
            <Bar text={rest} />
          </span>
        ))}
    </>
  );
}

/** A price over the forms it could have taken, which keep their room unseen: the tallest sets the height, so the rows below hold still (sc-219436). */
export function PriceRoom({
  rooms,
  children,
}: {
  rooms: readonly ReactNode[];
  children: ReactNode;
}) {
  return (
    <div className="pr-either">
      <div className="pr-form">{children}</div>
      {rooms.map((room, i) => (
        <div key={i} className="pr-form pr-form-room" aria-hidden="true">
          {room}
        </div>
      ))}
    </div>
  );
}

/** What new contracts pay after the offer: each price on its own line, so its width moves no other word. */
export function OfferAfter({
  sentence,
  date,
  prices,
  pending = false,
}: {
  sentence: string;
  date: string;
  prices: readonly { text: string; amount: string; wordsClass: string | undefined }[];
  pending?: boolean;
}) {
  const [lead = '', end = ''] = sentence.split(PRICES);
  const drawn = (words: ReactNode) => (pending ? <Bar text={words} /> : words);

  return (
    <>
      {drawn(<Written text={lead} amount={date} />)}
      {prices.map(({ text, amount, wordsClass }, i) => {
        const last = i === prices.length - 1;
        const price = { text: `${text}${last ? end : ' '}`, amount, wordsClass };

        return (
          <span key={text} className="pr-after-price">
            {pending && wordsClass != null ? (
              <BarWritten {...price} amountClass="pr-whole" />
            ) : (
              drawn(<Written {...price} />)
            )}
          </span>
        );
      })}
    </>
  );
}
