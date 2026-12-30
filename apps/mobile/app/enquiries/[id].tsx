import { useLocalSearchParams } from 'expo-router';

import { EnquiryScreen } from '../../src/components/EnquiryScreen.tsx';

/** An enquiry's page; ?saved=1 says it was just saved, ?tell= names the consultation a notification opened it at. A link that swaps the id starts the page afresh. */
export default function EnquiryPage() {
  const {
    id = '',
    saved,
    tell,
    notice,
  } = useLocalSearchParams<{ id?: string; saved?: string; tell?: string; notice?: string }>();

  return (
    <EnquiryScreen
      key={id}
      id={id}
      saved={saved === '1'}
      arrived={tell == null || tell === '' ? null : { id: tell, notice: notice ?? null }}
    />
  );
}
