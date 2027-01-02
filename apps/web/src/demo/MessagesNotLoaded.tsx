import { narrowLocale } from '@soirely/domain';
import { useSearchParams } from 'react-router';

import { NotLoaded as ListNotLoaded } from '../routes/app/events/MessagesNotLoaded.tsx';

/** The product's block, in English unless `?locale=` names another language (sc-223494). */
export function NotLoaded({ focus, onAgain }: { focus: string; onAgain: () => void }) {
  const [params] = useSearchParams();

  return (
    <ListNotLoaded
      focus={focus}
      lng={narrowLocale(params.get('locale') ?? 'en')}
      onAgain={onAgain}
    />
  );
}
