import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const run = (env) => {
  const root = mkdtempSync(join(tmpdir(), 'web-entrypoint-'));
  execFileSync('sh', ['apps/web/docker-entrypoint.sh'], {
    env: {
      PATH: process.env.PATH,
      SOIRELY_WEB_ROOT: root,
      SOIRELY_HEADERS_FILE: join(root, 'headers.conf'),
      SOIRELY_PREVIEW_CONF_FILE: join(root, 'preview.conf'),
      SOIRELY_API_CONF_FILE: join(root, 'api.conf'),
      SOIRELY_API_URL: 'https://api.example.test',
      ...env,
    },
    stdio: 'pipe',
  });
  return root;
};

const json = (root, file) => JSON.parse(readFileSync(join(root, file), 'utf8'));

const logMap = (conf, source, target) => {
  const start = conf.indexOf(`map ${source} ${target} {\n`);
  expect(start).toBeGreaterThanOrEqual(0);

  const rules = conf.slice(start, conf.indexOf('\n}', start)).split('\n').slice(1);
  const fallback = rules.find((rule) => rule.trimStart().startsWith('default '));
  expect(fallback?.trim()).toBe(`default ${source};`);

  const patterns = rules
    .filter((rule) => rule !== fallback)
    .map((rule) => {
      const [, insensitive, pattern, value] = rule.trim().match(/^~(\*?)(\S+)\s+(\S+);$/);
      return [new RegExp(pattern, insensitive ? 'i' : ''), value];
    });

  return (input) => {
    for (const [pattern, value] of patterns) {
      const match = pattern.exec(input);
      if (match) {
        return value.startsWith('$') ? match.groups[value.slice(1)] : value;
      }
    }
    return input;
  };
};

describe('Paddle review preview', () => {
  it.each([
    ['0', false, ''],
    ['1', true, 'noindex'],
  ])(
    'sets registration and HTML indexing together when the switch is %s',
    (value, closed, robots) => {
      const root = run({ PADDLE_REVIEW_PREVIEW: value });

      expect(json(root, 'config.json').paddleReviewPreview).toBe(closed);
      expect(readFileSync(join(root, 'preview.conf'), 'utf8')).toContain(
        `~^text/html "${robots}";`,
      );
    },
  );

  const conf = readFileSync('apps/web/nginx.conf', 'utf8');
  const start = conf.indexOf('map $request_uri $soirely_robots {');
  const rules = conf
    .slice(start, conf.indexOf('\n}', start))
    .split('\n')
    .slice(1)
    .map((rule) =>
      rule
        .trim()
        .match(/^(\S+)\s+(.+);$/)
        .slice(1),
    );
  const robotsFor = (uri) =>
    rules.find(([key]) => key.startsWith('~') && new RegExp(key.slice(1)).test(uri))?.[1] ??
    rules.find(([key]) => key === 'default')?.[1];

  it.each(['/', '/pricing', '/terms', '/privacy', '/refund-policy', '/pricing?lang=fr'])(
    'takes the indexing directive for %s from the preview switch',
    (uri) => {
      expect(start).toBeGreaterThanOrEqual(0);
      expect(robotsFor(uri)).toBe('$soirely_preview_robots');
      expect(readFileSync(join(run({}), 'headers.conf'), 'utf8')).toContain(
        'add_header X-Robots-Tag $soirely_robots always;',
      );
    },
  );

  it.each([
    '/i/token',
    '/unsubscribe/guest',
    '/your-messages',
    '/b/token',
    '/c/token',
    '/crew/token',
  ])('keeps %s out of indexes whatever the switch says', (uri) => {
    expect(robotsFor(uri)).toBe('"noindex, nofollow"');
  });

  it('lets crawlers fetch every page, so they can read the directive', () => {
    const lines = readFileSync('apps/web/public/robots.txt', 'utf8').trim().split('\n');

    expect(lines.map((line) => line.trim())).toEqual(['User-agent: *', 'Disallow:']);
  });
});

describe('the web access log', () => {
  const conf = readFileSync('apps/web/nginx.conf', 'utf8');
  const guestCardStart = conf.indexOf('location ~ ^/i/(?<soirely_guest_link>');
  const origin = 'https://soirely.example';
  const query = '?utm_source=meta&fbclid=x&gclid=z&utm_campaign=launch&unlisted=y';

  it('uses the redacted request target and referrer in the access log', () => {
    expect(conf).toMatch(
      /log_format soirely [^\n]*"\$request_method \$soirely_logged_uri \$server_protocol"[^;]*\$status[^;]*"\$soirely_logged_referer"[^;]*;/,
    );
    expect(conf).toMatch(/access_log \S+ soirely;/);
  });

  it('masks the request target whenever nginx selects the guest invitation location', () => {
    const guestLocation = conf.slice(conf.indexOf('location ~* ^/i/'), guestCardStart);
    expect(guestLocation).toMatch(/^location ~\* \^\/i\/ \{/);
    expect(guestLocation).toMatch(/access_log \S+ soirely_guest;/);
    expect(guestLocation).toContain('set $soirely_referrer_policy no-referrer;');
    expect(guestLocation).toContain('set $soirely_robots "noindex, nofollow";');
    expect(guestLocation).toContain('try_files /index.html =404;');
    expect(conf).toMatch(
      /log_format soirely_guest [^\n]*"\$request_method \/i\/- \$server_protocol"[^;]*\$status[^;]*"\$soirely_logged_referer"[^;]*;/,
    );
  });

  it('applies guest privacy headers in the nested link-card location', () => {
    expect(guestCardStart).toBeGreaterThanOrEqual(0);
    const guestCardEnd = conf.indexOf('\n        }', guestCardStart);
    expect(guestCardEnd).toBeGreaterThan(guestCardStart);
    const guestCardLocation = conf.slice(guestCardStart, guestCardEnd);

    expect(guestCardLocation).toContain('set $soirely_referrer_policy no-referrer;');
    expect(guestCardLocation).toContain('set $soirely_robots "noindex, nofollow";');
  });

  it.each([
    '/',
    '/pricing',
    '/register',
    '/sign-in',
    '/pricing/',
    '/Pricing',
    '/%70ricing',
    '//pricing',
    '/index.html',
    '/about',
    '/assets/site.js',
    '/unknown',
    '/_front-card',
    '/_pricing-card',
  ])('drops the entire query from the request target %s', (path) => {
    const loggedUri = logMap(conf, '$request_uri', '$soirely_logged_uri');
    expect(loggedUri(path + query)).toBe(path);
  });

  it.each([`${origin}/pricing`, `${origin}/about`, 'http://external.example:8080/docs'])(
    'keeps the referrer URL %s without its query',
    (referer) => {
      const loggedReferer = logMap(conf, '$http_referer', '$soirely_logged_referer');
      expect(loggedReferer(`${referer}?ref_test=example&next=/i/query-only`)).toBe(referer);
    },
  );

  it('logs a bare path and an empty query the same way', () => {
    const loggedUri = logMap(conf, '$request_uri', '$soirely_logged_uri');
    const loggedReferer = logMap(conf, '$http_referer', '$soirely_logged_referer');

    expect(loggedUri('/pricing')).toBe('/pricing');
    expect(loggedUri('/pricing?')).toBe('/pricing');
    expect(loggedReferer(origin + '/pricing')).toBe(origin + '/pricing');
    expect(loggedReferer(origin + '/pricing?')).toBe(origin + '/pricing');
  });

  it.each([
    '/i/sample-token/messages',
    '/i/whatsapp/sample-token',
    '/i/whatsapp/reminder/sample-token',
    '/%69/sample-token',
    '/I/sample-token',
    '/i%2Fsample-token',
  ])('masks guest referrers at %s', (path) => {
    const loggedReferer = logMap(conf, '$http_referer', '$soirely_logged_referer');

    expect(loggedReferer(origin + path)).toBe('-');
    expect(loggedReferer(origin + path + query)).toBe('-');
  });

  it.each(['', query])('masks invitation tokens with query suffix %j', (suffix) => {
    const loggedUri = logMap(conf, '$request_uri', '$soirely_logged_uri');
    const loggedReferer = logMap(conf, '$http_referer', '$soirely_logged_referer');
    const invitation = `/i/sample-token${suffix}`;

    expect(loggedUri(invitation)).toBe('/i/-');
    expect(loggedReferer(origin + invitation)).toBe('-');
  });

  it.each(['c', 'crew'])('masks the token of a /%s/ link in both logged fields', (page) => {
    const loggedUri = logMap(conf, '$request_uri', '$soirely_logged_uri');
    const loggedReferer = logMap(conf, '$http_referer', '$soirely_logged_referer');

    for (const suffix of ['', query]) {
      expect(loggedUri(`/${page}/sample-token${suffix}`)).toBe(`/${page}/-`);
      expect(loggedReferer(`${origin}/${page}/sample-token${suffix}`)).toBe('-');
    }
  });

  it.each([
    '/C/sample-token',
    '/%63/sample-token',
    '/%43rew/sample-token',
    '/cr%65w%2Fsample-token',
  ])('masks the referrer when a schedule link is written as %s', (path) => {
    const loggedReferer = logMap(conf, '$http_referer', '$soirely_logged_referer');

    expect(loggedReferer(origin + path)).toBe('-');
  });

  it('logs a path that only starts like a schedule link whole', () => {
    const loggedUri = logMap(conf, '$request_uri', '$soirely_logged_uri');

    expect(loggedUri('/crews/list')).toBe('/crews/list');
    expect(loggedUri('/config.json')).toBe('/config.json');
  });

  it('keeps the schedule links private however nginx decodes the path', () => {
    const start = conf.indexOf('location ~* ^/(?<soirely_schedule_page>c|crew)/ {');
    expect(start).toBeGreaterThanOrEqual(0);
    const location = conf.slice(start, conf.indexOf('\n    }', start));

    expect(location).toContain('set $soirely_logged_uri /$soirely_schedule_page/-;');
    expect(location).toContain('set $soirely_referrer_policy no-referrer;');
    expect(location).toContain('set $soirely_robots "noindex, nofollow";');
    expect(location).toContain('try_files /index.html =404;');
  });
});

describe('web request errors', () => {
  const conf = readFileSync('apps/web/nginx.conf', 'utf8');

  it('discards raw HTTP server error records without overriding the main error log', () => {
    expect(conf).toMatch(/^server \{\n(?:^ {4}[^\n]*\n)*?^ {4}error_log \/dev\/null;/m);
    expect(conf.match(/^\s*error_log\b.*;$/gm)).toHaveLength(1);
  });

  it('returns a 404 with security headers for missing well-known files', () => {
    expect(conf).toMatch(
      /location \/\.well-known\/ \{\s+include \/etc\/nginx\/soirely-security-headers\.conf;\s+try_files \$uri =404;\s+\}/,
    );
  });
});

describe('the web entrypoint', () => {
  it('names the API inside the network for a guest link card, resolved when asked', () => {
    expect(readFileSync(join(run({}), 'api.conf'), 'utf8')).toBe(
      'resolver 127.0.0.11 valid=30s ipv6=off;\nset $soirely_api http://api;\n',
    );
    expect(
      readFileSync(join(run({ SOIRELY_API_INTERNAL_URL: 'http://api:8080' }), 'api.conf'), 'utf8'),
    ).toContain('set $soirely_api http://api:8080;');
    expect(() => run({ SOIRELY_API_INTERNAL_URL: 'http://api; return 200' })).toThrow();
  });

  it("serves today's title, not the API's error body, when a guest link card fails", () => {
    const conf = readFileSync('apps/web/nginx.conf', 'utf8');
    const card = conf.slice(conf.indexOf('location = /_link-card'));

    expect(card).toMatch(
      /proxy_intercept_errors on;\s+error_page 400 403 404 429 500 502 503 504 = @no_link_card;/,
    );
    expect(conf).toMatch(/location @no_link_card \{\s+return 204;\s+\}/);
  });

  it("serves today's title when a payer's budget link card fails, and keeps /b/ out of search (sc-1300)", () => {
    const conf = readFileSync('apps/web/nginx.conf', 'utf8');
    const card = conf.slice(conf.indexOf('location = /_share-card'));

    expect(card).toMatch(/proxy_set_header X-Budget-Share \$soirely_budget_share;/);
    expect(card).toMatch(
      /proxy_intercept_errors on;\s+error_page 400 403 404 429 500 502 503 504 = @no_link_card;/,
    );
    expect(conf).toMatch(/~\^\/b\/\s+"noindex, nofollow";/);
  });

  it.each([
    ['the front page (sc-182343)', '/', '/_front-card', '/api/front-page/card'],
    ['Pricing (sc-216911)', '/pricing', '/_pricing-card', '/api/pricing/card'],
  ])(
    "answers the card of %s in the fetch's language alone, with today's title if it fails",
    (_, path, include, endpoint) => {
      const conf = readFileSync('apps/web/nginx.conf', 'utf8');
      const location = (uri) => {
        const start = conf.indexOf(`location = ${uri} {`);
        expect(start).toBeGreaterThanOrEqual(0);
        return conf.slice(start, conf.indexOf('\n    }', start));
      };
      const page = location(path);
      const card = location(include);

      expect(page).toMatch(/add_header Vary Accept-Language always;/);
      expect(page).toContain(`include virtual="${include}" stub="soirely_title"`);
      expect(page).toContain('try_files /index.html =404;');
      expect(card).toMatch(/^\s+internal;$/m);
      expect(card).toMatch(/proxy_pass_request_headers off;/);
      expect(card).toMatch(/proxy_set_header Accept-Language \$http_accept_language;/);
      expect(card).toContain(`proxy_pass $soirely_api${endpoint};`);
      expect(card).toMatch(
        /proxy_intercept_errors on;\s+error_page 400 403 404 429 500 502 503 504 = @no_link_card;/,
      );
    },
  );

  it('writes a quote or backslash in a value into config.json as it was given', () => {
    const root = run({ SOIRELY_SCHEME: 'a"b\\c', SOIRELY_GOOGLE_CLIENT_ID: 'x"y' });

    expect(json(root, 'config.json')).toMatchObject({
      scheme: 'a"b\\c',
      google: { clientId: 'x"y' },
    });
  });

  it("names support's address, Soirely's own when none is given", () => {
    expect(json(run({}), 'config.json').supportAddress).toBe('support@soirely.com');
    expect(
      json(run({ SOIRELY_SUPPORT_EMAIL: 'help@example.test' }), 'config.json').supportAddress,
    ).toBe('help@example.test');
  });

  it('names the privacy mailbox the same way', () => {
    expect(json(run({}), 'config.json').privacyAddress).toBe('support@soirely.com');
    expect(
      json(run({ SOIRELY_PRIVACY_EMAIL: 'privacy@example.test' }), 'config.json').privacyAddress,
    ).toBe('privacy@example.test');
  });

  it('keeps every fingerprint in assetlinks.json when one holds a quote', () => {
    const root = run({ SOIRELY_ANDROID_CERT_SHA256: 'AA:BB, CC"\\,DD' });

    expect(json(root, '.well-known/assetlinks.json')[0].target.sha256_cert_fingerprints).toEqual([
      'AA:BB',
      'CC"\\',
      'DD',
    ]);
  });

  it('lets the app use the passkeys and the links of this host on Android (sc-87083)', () => {
    const [statement] = json(
      run({ SOIRELY_ANDROID_CERT_SHA256: 'AA:BB' }),
      '.well-known/assetlinks.json',
    );

    expect(statement.relation).toEqual([
      'delegate_permission/common.handle_all_urls',
      'delegate_permission/common.get_login_creds',
    ]);
    expect(statement.target.package_name).toBe('com.soirely.app');
  });

  it('names the iOS app for passkeys and door code links in apple-app-site-association (sc-87083, sc-72)', () => {
    const root = run({ SOIRELY_APPLE_APP_ID: 'TEAM123.com.soirely.app' });

    expect(json(root, '.well-known/apple-app-site-association')).toEqual({
      webcredentials: { apps: ['TEAM123.com.soirely.app'] },
      applinks: {
        details: [
          {
            appIDs: ['TEAM123.com.soirely.app'],
            components: [{ '/': '/d/*/*', exclude: true }, { '/': '/d/????????' }],
          },
        ],
      },
    });
  });

  it.each([
    ['/d/K7P2QX9M', true],
    ['/d/k7p2qx9m', true],
    ['/d/', false],
    ['/d/K7P2QX9', false],
    ['/d/K7P2QX9/', false],
    ['/d/K7P2QX9MA', false],
    ['/d/K7P2QX9M/again', false],
    ['/d/in/12345', false],
    ['/d/in/01977b1c-4f0e-7a51-9d3e-2f6b8c1d4e5a', false],
  ])('on iOS, %s opens the app: %s (sc-224301)', (path, opens) => {
    const root = run({ SOIRELY_APPLE_APP_ID: 'TEAM123.com.soirely.app' });
    const [{ components }] = json(root, '.well-known/apple-app-site-association').applinks.details;
    // As iOS reads them: the first component that matches decides, and both wildcards match a slash.
    const matches = (pattern) =>
      new RegExp(`^${pattern.replaceAll('*', '.*').replaceAll('?', '.')}$`).test(path);
    const first = components.find((component) => matches(component['/']));

    expect(first != null && first.exclude !== true).toBe(opens);
  });

  it('writes neither passkey file when nothing names the app', () => {
    const root = run({});

    expect(existsSync(join(root, '.well-known/assetlinks.json'))).toBe(false);
    expect(existsSync(join(root, '.well-known/apple-app-site-association'))).toBe(false);
  });

  it('lets styles and fonts come from its own origin alone (sc-80882)', () => {
    const policy = readFileSync(join(run({}), 'headers.conf'), 'utf8');

    expect(policy).toMatch(/style-src 'self';/);
    expect(policy).toMatch(/font-src 'self';/);
  });

  it("lets Paddle's script and checkout frame in only where a client token is configured (sc-3934)", () => {
    const none = readFileSync(join(run({}), 'headers.conf'), 'utf8');
    const sandbox = readFileSync(
      join(run({ SOIRELY_PADDLE_CLIENT_TOKEN: 'test_abc' }), 'headers.conf'),
      'utf8',
    );
    const live = readFileSync(
      join(run({ SOIRELY_PADDLE_CLIENT_TOKEN: 'live_abc' }), 'headers.conf'),
      'utf8',
    );

    expect(none).not.toContain('paddle');
    expect(none).toMatch(/script-src 'self'; style-src 'self';.*frame-src 'self';/);
    expect(sandbox).toMatch(/script-src 'self' https:\/\/cdn\.paddle\.com;/);
    expect(sandbox).toMatch(/frame-src 'self' https:\/\/sandbox-buy\.paddle\.com;/);
    expect(live).toMatch(/frame-src 'self' https:\/\/buy\.paddle\.com;/);
    expect(json(run({ SOIRELY_PADDLE_CLIENT_TOKEN: 'test_abc' }), 'config.json')).toMatchObject({
      paddleClientToken: 'test_abc',
    });
  });

  it("admits a QA stub's origin for the script and its call, and no other origin (sc-135113)", () => {
    const env = {
      SOIRELY_PADDLE_CLIENT_TOKEN: 'test_qa_stub',
      SOIRELY_PADDLE_SCRIPT_URL: 'http://127.0.0.1:8097/paddle.js',
    };
    const policy = readFileSync(join(run(env), 'headers.conf'), 'utf8');

    expect(policy).toMatch(
      /script-src 'self' https:\/\/cdn\.paddle\.com http:\/\/127\.0\.0\.1:8097;/,
    );
    expect(policy).toMatch(/connect-src [^;]*http:\/\/127\.0\.0\.1:8097;/);
    expect(json(run(env), 'config.json')).toMatchObject({
      paddleScriptUrl: 'http://127.0.0.1:8097/paddle.js',
    });
    expect(readFileSync(join(run({}), 'headers.conf'), 'utf8')).not.toContain('8097');
  });

  it('refuses to start on a control character, naming the variable', () => {
    expect(() => run({ SOIRELY_SCHEME: 'a\tb' })).toThrow(
      /SOIRELY_SCHEME contains a control character/,
    );
  });
});
