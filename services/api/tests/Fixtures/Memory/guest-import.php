<?php

declare(strict_types=1);

// A file at the row limit, each row with a companion and every column the import maps, sent to the production kernel with debug off under a memory limit, for GuestImportMemoryTest; prints the status, the guests created, any other answer's body and the peak as JSON.
// DATABASE_URL=<the test database> php -d opcache.enable_cli=1 guest-import.php <event id> <token> <memory limit>

use App\Domain\Guest\Import\GuestImportRules;
use App\Kernel;
use Psl\Filesystem;
use Psl\IO;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\CacheClearer\Psr6CacheClearer;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

[, $event, $token, $limit] = Type\shape([Type\string(), Type\string(), Type\string(), Type\string()])->coerce($argv);
$_SERVER['APP_ENV'] = 'prod';
$_ENV['APP_ENV'] = 'prod';
$_SERVER['APP_DEBUG'] = '0';
$_ENV['APP_DEBUG'] = '0';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

// Its own cache: a production container is never rebuilt when the code changes, so a shared one would run yesterday's code.
$cache = Filesystem\create_temporary_file(prefix: 'guest-import-prod-');
Filesystem\delete_file($cache);
$kernel = new class('prod', false, $cache) extends Kernel {
    public function __construct(string $environment, bool $debug, private readonly string $cache)
    {
        parent::__construct($environment, $debug);
    }

    public function getCacheDir(): string
    {
        return $this->cache;
    }
};

try {
    $kernel->boot();
    // Production keeps the catalogue in Redis for five minutes, so a process an earlier test started can have cached it before the version this event's organisation was given.
    Type\instance_of(Psr6CacheClearer::class)->coerce($kernel->getContainer()->get('cache.global_clearer'))->clearPool('cache.catalogue');
    $request = Request::create('/api/events/' . $event . '/guests/import', 'POST', server: [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer ' . $token,
        'HTTP_ACCEPT_LANGUAGE' => 'en',
        'HTTP_IDEMPOTENCY_KEY' => 'memory-' . SecureRandom\string(8),
    ], content: Json\encode(['file' => 'Guests.xlsx', 'read' => GuestImportRules::ROWS_MOST, 'rows' => Vec\map(Vec\range(1, GuestImportRules::ROWS_MOST), static fn (int $n): array => [
        'row' => $n + 1,
        'fullName' => 'Guest Number ' . $n,
        'email' => "guest{$n}@example.com",
        'mobile' => ['countryCode' => 'NG', 'number' => '0803' . Str\pad_left((string) $n, 7, '0')],
        'companions' => 1,
        'needs' => ['allergies' => ['tree_nuts', 'peanuts'], 'diet' => ['halal'], 'note' => 'Seated near the door, ' . SecureRandom\string(8)],
        'group' => ['name' => 'Table ' . ($n % 50)],
    ])]));

    \gc_collect_cycles();
    // @mago-expect lint:no-ini-set the limit a request starts under, once the kernel is booted as a server's worker would have it
    \ini_set('memory_limit', $limit);
    \memory_reset_peak_usage();
    $sent = \hrtime(true);
    $response = $kernel->handle($request);
    $seconds = (\hrtime(true) - $sent) / 1e9;
    $answered = \memory_get_peak_usage();
    $kernel->terminate($request, $response);

    $body = Json\decode((string) $response->getContent());
    IO\write(Json\encode([
        'status' => $response->getStatusCode(),
        'created' => Type\shape(['created' => Type\vec(Type\string())], true)->matches($body) ? Iter\count($body['created']) : 0,
        'body' => 201 === $response->getStatusCode() ? null : $body,
        'seconds' => $seconds,
        'answered' => $answered,
        'peak' => \memory_get_peak_usage(),
    ]));
} finally {
    if (Filesystem\is_directory($cache)) {
        Filesystem\delete_directory($cache, true);
    }
}
