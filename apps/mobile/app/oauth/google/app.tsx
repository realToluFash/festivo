import { Redirect } from 'expo-router';

/** The App Link opened the app outside Confirm it's you, so there is no attempt to finish: start again. */
export default function GoogleAppLink() {
  return <Redirect href="/sign-in" />;
}
