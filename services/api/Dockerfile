# FrankenPHP: one container rather than nginx plus php-fpm. It is what Symfony
# recommends now, and a second container existing only to pass requests to the
# first is a moving part with no job here.
FROM dunglas/frankenphp:1.13.4-php8.4.27 AS base

# bcmath is a hard requirement of azjezz/psl, which every boundary in this
# service coerces through. Listed with the rest rather than as a special case,
# because a missing extension fails at composer install and the message names
# the extension without naming what wanted it.
RUN install-php-extensions \
    bcmath \
    imagick-3.8.1 \
    pdo_pgsql \
    intl \
    opcache \
    pcntl \
    redis-6.3.0 \
    zip-1.22.8

# PHP otherwise sends X-Powered-By: PHP/<patch release> on every response, and
# an exact release tells a prober which advisories apply. Set in base so the
# stacks and production cannot differ on it.
RUN echo 'expose_php = Off' > "$PHP_INI_DIR/conf.d/zz-soirely.ini"
# The bound on one request, read from the environment when PHP starts, so a server
# changes it in deploy/.env without a rebuild.
ENV PHP_MEMORY_LIMIT=128M
RUN echo 'memory_limit = ${PHP_MEMORY_LIMIT}' >> "$PHP_INI_DIR/conf.d/zz-soirely.ini"

# Caddy stamps each request with the millisecond it read it, before the request
# waits for a PHP thread, replacing any value the client sent. A print counts its
# 25 seconds from there (App\Pdf\Deadline, sc-144347): a container short of CPU
# kept requests waiting a second or more before PHP's own clock started.
ENV CADDY_SERVER_EXTRA_DIRECTIVES="request_header X-Request-Start {time.now.unix_ms}"

# Caddy cuts off a response whose reader stalls for a minute, which ended a paused
# export download part way (sc-209171). Bounded, since each one holds a PHP thread.
COPY docker/caddy/options.caddyfile /etc/frankenphp/options.caddyfile
ENV CADDY_GLOBAL_OPTIONS="import /etc/frankenphp/options.caddyfile"

# WeasyPrint makes the kitchen sheet's PDF (sc-3911, sc-5821). trixie packages
# 62.3 and the sheet needs at least 63, so it comes from PyPI at the versions in
# the lock, every file checked against its hash. Pango and HarfBuzz are what it
# draws with. The font is vendored so the PDF looks the same on every machine
# and nothing is fetched to draw it; --version fails the build on a broken
# install rather than the first Download PDF.
COPY docker/weasyprint/requirements.txt /tmp/weasyprint-requirements.txt
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      python3 python3-venv fontconfig poppler-utils \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/weasyprint \
    && /opt/weasyprint/bin/pip install --no-cache-dir --require-hashes --only-binary :all: \
      -r /tmp/weasyprint-requirements.txt \
    && rm /tmp/weasyprint-requirements.txt
ENV PATH="/opt/weasyprint/bin:$PATH"
# Fontconfig keeps a per-user cache under $HOME, which uid 1000 cannot write,
# and says so on every run; the system cache fc-cache writes below is the one
# that matters.
ENV XDG_CACHE_HOME=/tmp/.cache
COPY docker/fonts/instrument-sans /usr/share/fonts/soirely/instrument-sans
RUN fc-cache -f && fc-list | grep -q 'Instrument Sans' && weasyprint --version

WORKDIR /app

# --- dependencies -----------------------------------------------------------
FROM base AS vendor
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY composer.json composer.lock symfony.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction

# --- supercronic ------------------------------------------------------------
# One download for both images: production's scheduler and a QA stack's (compose.yaml).
FROM base AS supercronic
ARG TARGETARCH
ARG SUPERCRONIC_VERSION=v0.2.49
RUN case "$TARGETARCH" in \
      amd64) sum=a53ae236602c7338aba3fbaff40bda6300eae3b9fedb8261eb06cfe3724430c1 ;; \
      arm64) sum=02aa0cb229ba09050cba6638059dadb9eedc2276632ea43d6a57a2f8c1629dd5 ;; \
      *) echo "No supercronic for $TARGETARCH" >&2; exit 1 ;; \
    esac \
    && curl -fsSLo /usr/local/bin/supercronic \
      "https://github.com/aptible/supercronic/releases/download/${SUPERCRONIC_VERSION}/supercronic-linux-${TARGETARCH}" \
    && echo "${sum}  /usr/local/bin/supercronic" | sha256sum -c - \
    && chmod +x /usr/local/bin/supercronic

# --- development ------------------------------------------------------------
FROM base AS dev
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
ENV APP_ENV=dev
# A cold container compile of the test environment needs just under 128M: it passes
# locally and the CI runner tips it over (sc-127977). Here and not in base, so
# production keeps its own bound on one request.
ENV PHP_MEMORY_LIMIT=256M
# veraPDF checks the kitchen sheet against PDF/UA-1 in the tests
# (KitchenSheetTest), and CI builds this stage. Here and not in base, so the
# prod image carries no JVM. The installer asks its questions through the
# answers file.
ARG VERAPDF_VERSION=1.30.4
COPY docker/verapdf/auto-install.xml /tmp/verapdf-auto-install.xml
RUN mkdir -p /usr/share/man/man1 \
    && apt-get update \
    && apt-get install -y --no-install-recommends default-jre-headless socat \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSLo /tmp/verapdf.zip \
      "https://software.verapdf.org/releases/${VERAPDF_VERSION%.*}/verapdf-greenfield-${VERAPDF_VERSION}-installer.zip" \
    && echo "04415ef3f149526a3048b9889723e81320ddf013bd891bcc7f0f297f3eadcc23  /tmp/verapdf.zip" | sha256sum -c - \
    && python3 -m zipfile -e /tmp/verapdf.zip /tmp/verapdf \
    && java -jar "/tmp/verapdf/verapdf-greenfield-${VERAPDF_VERSION}/verapdf-izpack-installer-${VERAPDF_VERSION}.jar" \
      /tmp/verapdf-auto-install.xml \
    && ln -s /opt/verapdf/verapdf /usr/local/bin/verapdf \
    && rm -rf /tmp/verapdf /tmp/verapdf.zip /tmp/verapdf-auto-install.xml \
    && verapdf --version

COPY composer.json composer.lock symfony.lock ./
# WITH dev dependencies, unlike the vendor stage — the test runner lives in
# them, and a container you cannot run the tests in is a container that makes
# everyone install PHP locally after all.
RUN composer install --no-scripts --prefer-dist --no-interaction
COPY --from=supercronic /usr/local/bin/supercronic /usr/local/bin/supercronic
COPY . .

# A non-root user, because a container that runs as root is one bug away from
# being a root shell on the host's bind mount.
#
# Caddy keeps its certificate authority under /data and its state under /config
# even when serving plain HTTP, so both must belong to the user or it refuses to
# start — with an error about a PKI directory that says nothing about ownership.
RUN mkdir -p /app/var /data/caddy /config/caddy \
    && chown -R 1000:1000 /app/var /data /config
USER 1000:1000
ENTRYPOINT ["/app/bin/docker-entrypoint"]
# Setting ENTRYPOINT clears the CMD inherited from the base image; this is that CMD.
CMD ["--config", "/etc/frankenphp/Caddyfile", "--adapter", "caddyfile"]

# --- autoloader -------------------------------------------------------------
# The vendor stage installs without an autoloader, so it is written here, where
# the classes it maps have arrived, and only the result reaches prod.
FROM vendor AS autoload
COPY . .
RUN composer dump-autoload --no-dev --classmap-authoritative --no-interaction

# --- production -------------------------------------------------------------
FROM base AS prod
ENV APP_ENV=prod
COPY --from=autoload /app /app
# The warmup compiles the whole container, which no longer fits in 128M. This limit
# is the build step's alone; a request still runs at PHP_MEMORY_LIMIT.
ARG PHP_BUILD_MEMORY_LIMIT=512M
RUN php -d memory_limit="$PHP_BUILD_MEMORY_LIMIT" bin/console cache:warmup --no-interaction
# The scheduler runs config/crontab from this image: `supercronic /app/config/crontab`.
COPY --from=supercronic /usr/local/bin/supercronic /usr/local/bin/supercronic
RUN mkdir -p /app/var /data/caddy /config/caddy \
    && chown -R 1000:1000 /app/var /data /config
USER 1000:1000
ENTRYPOINT ["/app/bin/docker-entrypoint"]
# Setting ENTRYPOINT clears the CMD inherited from the base image; this is that CMD.
CMD ["--config", "/etc/frankenphp/Caddyfile", "--adapter", "caddyfile"]
