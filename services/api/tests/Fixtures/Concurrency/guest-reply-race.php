<?php

declare(strict_types=1);

// One guest's request at an agreed instant, in its own process, for GuestReplyRaceTest; prints the status code, then the reply the page shows or a refusal's type.
// php guest-reply-race.php <unix start, or now> <path under /api/guest-links> <JSON body>

use App\Kernel;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\IO;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpFoundation\Request;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

[, $startAt, $path, $body] = Type\shape([Type\string(), Type\string(), Type\string(), Type\string()])->coerce($argv);
$_SERVER['APP_ENV'] = 'test';
$_ENV['APP_ENV'] = 'test';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

$kernel = new Kernel('test', true);
$kernel->boot();

$wait = 'now' === $startAt ? null : Type\float()->coerce($startAt) - \microtime(true);
// Late means staggered, and staggered replies pass with or without the lock: the test must know.
if (null !== $wait && $wait <= 0) {
    IO\write('late');

    exit(0);
}

if (null !== $wait) {
    Async\sleep(Duration::milliseconds((int) ($wait * 1_000)));
}

$response = $kernel->handle(Request::create('/api/guest-links/' . $path, 'POST', server: ['CONTENT_TYPE' => 'application/json'], content: $body));

$page = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode((string) $response->getContent()));
$shown = 200 === $response->getStatusCode()
    ? Type\shape(['guest' => Type\shape(['reply' => Type\shape(['answer' => Type\string()], true)], true)], true)->coerce($page)['guest']['reply']['answer']
    : Type\string()->coerce($page['type'] ?? '');
IO\write(Str\trim($response->getStatusCode() . ' ' . $shown));
