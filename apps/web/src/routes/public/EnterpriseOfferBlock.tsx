import type { ReactNode } from 'react';

export function EnterpriseOfferBlock({
  heading,
  price,
  terms,
  after,
}: {
  heading: ReactNode;
  price: ReactNode;
  terms: ReactNode;
  after: ReactNode;
}) {
  return (
    <div className="pr-offer">
      <p className="pr-offer-title">{heading}</p>
      {price != null && <div className="pr-price">{price}</div>}
      <p>{terms}</p>
      {after != null && <p className="pr-offer-after">{after}</p>}
    </div>
  );
}
