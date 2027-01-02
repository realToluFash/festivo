import { Redirect } from 'expo-router';

import { guestHref } from '../src/state/nav.ts';

export default function Home() {
  return <Redirect href={guestHref('list')} />;
}
