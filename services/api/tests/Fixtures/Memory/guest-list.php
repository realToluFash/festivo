<?php

declare(strict_types=1);

// Guests read, or one guest added, at an event of 10,000 people, by the production kernel with debug off under a memory limit, for GuestListMemoryTest; prints the status, the body and the peak as JSON.
// DATABASE_URL=<the test database> php -d opcache.enable_cli=1 guest-list.php <list|add> <event id> <token> <memory limit>

use App\Kernel;
use Psl\Filesystem;
use Psl\IO;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\CacheClearer\Psr6CacheClearer;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

[, $what, $event, $token, $limit] = Type\shape([Type\string(), Type\union(Type\literal_scalar('list'), Type\literal_scalar('add')), Type\string(), Type\string(), Type\string()])->coerce($argv);
$_SERVER['APP_ENV'] = 'prod';
$_ENV['APP_ENV'] = 'prod';
$_SERVER['APP_DEBUG'] = '0';
$_ENV['APP_DEBUG'] = '0';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

// Its own cache: a production container is never rebuilt when the code changes, so a shared one would run yesterday's code.
$cache = Filesystem\create_temporary_file(prefix: 'guest-list-prod-');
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
    $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => 'Bearer ' . $token, 'HTTP_ACCEPT_LANGUAGE' => 'en'];
    $request = 'list' === $what
        ? Request::create('/api/events/' . $event . '/guests', 'GET', server: $server)
        : Request::create('/api/events/' . $event . '/guests', 'POST', server: $server, content: Json\encode([
            'fullName' => 'One More Guest',
            'email' => 'one.more@example.com',
            'companions' => [['fullName' => 'Their Companion']],
            'needs' => ['allergies' => ['peanuts'], 'diet' => ['halal'], 'note' => 'Near the door'],
            'allowDuplicate' => true,
        ]));

    \gc_collect_cycles();
    // @mago-expect lint:no-ini-set the limit a request starts under, once the kernel is booted as a server's worker would have it
    \ini_set('memory_limit', $limit);
    \memory_reset_peak_usage();
    $response = $kernel->handle($request);
    $kernel->terminate($request, $response);

    IO\write(Json\encode([
        'status' => $response->getStatusCode(),
        'body' => Json\decode((string) $response->getContent()),
        'peak' => \memory_get_peak_usage(),
    ]));
} finally {
    if (Filesystem\is_directory($cache)) {
        Filesystem\delete_directory($cache, true);
    }
}
