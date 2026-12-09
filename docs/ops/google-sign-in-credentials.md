# Google sign-in credentials

The runbook for the Google Cloud consent screen and OAuth clients behind Google sign-in
(sc-554). The ids in `compose.yaml` are stand-ins for the local stack; production's ids live
only in production configuration.

## Who holds it

Ops's Google identity holds `roles/oauthconfig.editor` (OAuth Config Editor) on the Soirely
project, granted by the owner. It carries the `clientauthconfig.*` permissions for the
consent screen and OAuth clients and nothing for IAM, billing or the push service account.
The owner, as the project's administrator, can do every step here too; sc-127742 adds a second
administrator, so ops is not the only one who can change the consent screen and the clients.
If its permission list is found to reach wider, replace it with a custom role holding only
`clientauthconfig.*`.

## The clients

| Client             | Registered with                                                                                                                                                                                                   | Its id goes in                                                                                                                                                                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Production web     | the production web origin's callback, and `https://<production API origin>/api/auth/oauth/google/return` once that origin is fixed                                                                                | web `SOIRELY_GOOGLE_CLIENT_ID`; API `OAUTH_GOOGLE_WEB_CLIENT_ID` and `OAUTH_GOOGLE_CLIENT_IDS`; `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` at build                                                                                                                              |
| Production iOS     | bundle id `com.soirely.app`                                                                                                                                                                                       | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` at build; API `OAUTH_GOOGLE_CLIENT_IDS`                                                                                                                                                                                               |
| Production Android | package `com.soirely.app` and the SHA-1 of every key that signs an installed build: the EAS keystore and, once the app is on Play, Play's app signing key                                                         | nowhere: Google matches it by package and certificate; the build carries the web id instead                                                                                                                                                                              |
| Testing web        | `http://localhost:<API_PORT>/api/auth/oauth/google/return` on ports 8080, 48080, 33080, 43080, 18080, 28080, 38080, 13180, 13280, 13380 (dev5), 13480, 13580 and 13680 (testers 6 to 8): thirteen; none for `lan` | the repository (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `qa-env.mjs`, for `release --android` builds only, never Expo Go or `lan`; `OAUTH_GOOGLE_CLIENT_IDS`, `OAUTH_GOOGLE_APP_CLIENT_ID`); its secret in the stacks' `.env`, from `~/.config/soirely/google-testing.env` |
| Testing Android    | `com.soirely.app` and the dev/QA signing SHA-1 only                                                                                                                                                               | nowhere, as production's Android client                                                                                                                                                                                                                                  |

- `OAUTH_GOOGLE_CLIENT_IDS` lists the web and iOS ids only (token contract, #1109). Never an
  Android id. Android asks Credential Manager for a token whose audience is the web client, so
  its build carries the web id (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`), not its own.
- Only a web client has a secret, `OAUTH_GOOGLE_WEB_CLIENT_SECRET`. Production's goes from
  Google straight into the production secret store: not the repository, a build, a log, a
  comment or a ticket. The testing web client's secret is in the developers' and QA stacks'
  environment only, as `OAUTH_GOOGLE_WEB_CLIENT_SECRET` (kept, with the test account, in
  `~/.config/soirely/google-testing.env`, mode 600, on tolu-linux; each checkout's untracked root `.env` (never `services/api/.env`, which is tracked) takes the
  secret from there, mode 600), because Android's Confirm it's you
  redeems its code there (sc-135116). The sandbox takes any secret, so the web keeps working.
- Android's Confirm it's you redeems with `OAUTH_GOOGLE_APP_CLIENT_ID` at
  `OAUTH_GOOGLE_APP_TOKEN_URI`: production's web id (or left empty, which means the web
  id) and Google's token endpoint in production, and the testing web id on the developers' and QA stacks.
- Production accepts only production's clients. The testing clients never reach production,
  and no production client lists a localhost or testing redirect.
- The release keystore's SHA-1 never goes on a testing client.
- With Play App Signing, Play re-signs every install with Google's key, so an Android client
  holding only the EAS keystore's SHA-1 makes Credential Manager reject sign-in on every
  Play-installed phone while EAS and internal builds keep working. When the app first goes on
  Play, copy the app signing certificate's SHA-1 (Play Console, Test and release, App
  integrity) onto the production Android client, and smoke-test a Play-installed build.

## The consent screen

It asks for `openid`, `email` and `profile` and nothing more. While it is in testing, Google
refuses every account that is not a listed test user. A tester asks ops on sc-554 to list their
Google account. Publish it before launch, after the domains are verified in Google Search
Console.

Google's brand verification is part of publishing, and it has an order:

1. The privacy and terms pages (sc-28982) are live.
2. The domains are verified in Google Search Console.
3. The branding is filled in: app name, the 120×120 icon from `apps/mobile/assets/icon.png`,
   the support address, and the privacy and terms links.
4. Submit the screen for verification.
5. Publish it once verification passes.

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
