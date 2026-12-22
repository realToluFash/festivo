# Stand-in SAML identity provider (sc-107455)

A local https IdP for QA stacks, so Safari or a browser runs the real SP-initiated SAML round trip.
It answers each AuthnRequest with a response built by the API's own test fixture,
`services/api/tests/Fixtures/Saml/TestIdentityProvider`, inside the stack's `api` container.

The product refuses an http sign-on URL, so the IdP serves https with a self-signed certificate
that is its own CA, trusted as a root on each simulator.

## Setup, once per stack

Run from the QA worktree (ports shown for qa3; any free pair works).

```sh
D=.qa/saml-idp && mkdir -p $D
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout $D/idp.key -out $D/idp.crt \
  -subj '/CN=stand-in idp' -addext 'subjectAltName=IP:127.0.0.1' \
  -addext 'basicConstraints=critical,CA:TRUE'
xcrun simctl keychain "Soirely QA3 iPhone" add-root-cert $D/idp.crt   # and the iPad
docker compose cp scripts/saml-idp/idp.php api:/tmp/idp.php
docker compose exec -T api php /tmp/idp.php okta metadata > $D/metadata.xml
IDP_STATE=$D IDP_PORT=38099 IDP_POST_PORT=38098 QA_WORKTREE=$PWD \
  python3 scripts/saml-idp/idpserver.py
```

Give the organisation `metadata.xml` (upload it, or serve it over https and use its URL).
The SingleSignOnService URL in it must point at `https://127.0.0.1:<IDP_PORT>/`; edit the
Location in the file if the fixture writes another.

## Choosing the answer

`scripts/saml-idp/mode.sh failed|checks|passed` sets the next answer:

- `failed`: the provider's own refusal ("User is not assigned to this application."), test_failed
- `checks`: a wrong audience, refused by Soirely's checks, test_failed_checks
- `passed`: a good response, test_passed

Any other override `TestIdentityProvider::response()` takes can be sent as JSON to `/mode?m=…`.

## Flows that use it

`apps/mobile/.maestro/checks/sso-saml-test.yaml` (Test sign-on) and `sso-saml-sign-in.yaml`.
In landscape Maestro cannot see iOS's "wants to use … to Sign In" alert; tap Continue by point.

## Known limits

The stack's Reply URL is plain http, so Safari warns "This form is not secure" on the post back;
the IdP sends the browser to a plain http page on `IDP_POST_PORT` first to avoid it.
