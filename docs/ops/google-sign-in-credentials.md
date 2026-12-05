# Google sign-in credentials

The runbook for the Google Cloud consent screen and OAuth clients behind Google sign-in
(sc-554). The ids in `compose.yaml` are stand-ins for the local stack; production's ids live
only in production configuration.

## Who holds it

Ops's Google identity holds `roles/oauthconfig.editor` (OAuth Config Editor) on the Soirely
project, granted by the owner. It carries the `clientauthconfig.*` permissions for the
consent screen and OAuth clients and nothing for IAM, billing or the push service account.
If its permission list is found to reach wider, replace it with a custom role holding only
`clientauthconfig.*`.

## The clients

| Client             | Registered with                                       | Its id goes in                                                                                 |
| ------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Production web     | the production web origin's callback, and no other    | web `SOIRELY_GOOGLE_CLIENT_ID`; API `OAUTH_GOOGLE_WEB_CLIENT_ID` and `OAUTH_GOOGLE_CLIENT_IDS` |
| Production iOS     | bundle id `com.soirely.app`                           | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` at build; API `OAUTH_GOOGLE_CLIENT_IDS`                     |
| Production Android | package `com.soirely.app` and the release key's SHA-1 | `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` at build, **not** the API                               |
| Testing web        | no redirect URIs                                      | the repository; it is only the audience Android's token carries                                |
| Testing Android    | `com.soirely.app` and the dev/QA signing SHA-1 only   | the repository and the development and QA stacks                                               |

- `OAUTH_GOOGLE_CLIENT_IDS` lists the web and iOS ids only (token contract, #1109). Never an
  Android id.
- Only a web client has a secret, `OAUTH_GOOGLE_WEB_CLIENT_SECRET`. Production's goes from
  Google straight into the production secret store: not the repository, a build, a log, a
  comment or a ticket. The testing web client's secret is kept nowhere.
- Production accepts only production's clients. The testing clients never reach production,
  and no production client lists a localhost or staging redirect.
- The release keystore's SHA-1 never goes on a testing client.

## The consent screen

It asks for `openid`, `email` and `profile` and nothing more. While it is in testing, Google
refuses every account that is not a listed test user. A tester asks ops on sc-554 to list their
Google account. Publish it before launch, after the domains are verified in Google Search
Console.

## Rotating the web secret

A web client holds two secrets at once, so sign-in never fails during a rotation.

1. In the console (APIs & Services, Credentials) open the web client and add a secret. Copy it
   at once: Google shows it only when made.
2. Put it in the secret store as `OAUTH_GOOGLE_WEB_CLIENT_SECRET` and deploy the API.
3. Sign in with Google on the web. If it fails, stop with the old secret still enabled.
4. Disable the old secret, sign in again, then delete it.

After a suspected leak, do step 4 as soon as step 2 is deployed.

iOS and Android clients have no secret. Replacing one means a new client, its id in a new
build, and the old id kept (iOS: in `OAUTH_GOOGLE_CLIENT_IDS`) until that build is the only
one in use.

## Expiry

Secrets do not expire. Google deletes a client unused for six months, which a client made
before launch can reach. Smoke-test each client once it is made and again in the month before
launch.
