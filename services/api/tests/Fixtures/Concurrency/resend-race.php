<?php

declare(strict_types=1);

// Resend to the not reached pressed at an agreed instant, in its own process, for ResendRaceTest; prints the response's status, or late.
// php resend-race.php <unix start> <event id> <message id> <token>

use App\Kernel;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\IO;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpFoundation\Request;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

[, $startAt, $eventId, $messageId, $token] = Type\shape([Type\string(), Type\string(), Type\string(), Type\string(), Type\string()])->coerce($argv);
$_SERVER['APP_ENV'] = 'test';
$_ENV['APP_ENV'] = 'test';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

$kernel = new Kernel('test', true);
$kernel->boot();
$request = Request::create('/api/events/' . $eventId . '/messages/' . $messageId . '/resend', 'POST', server: [
    'CONTENT_TYPE' => 'application/json',
    'HTTP_AUTHORIZATION' => 'Bearer ' . $token,
], content: Json\encode(['channels' => ['email']]));

$wait = Type\float()->coerce($startAt) - \microtime(true);
// Late means staggered, and staggered presses pass with or without the lock: the test must know.
if ($wait <= 0) {
    IO\write('late');

    exit(0);
}

Async\sleep(Duration::milliseconds((int) ($wait * 1_000)));

IO\write((string) $kernel->handle($request)->getStatusCode());
