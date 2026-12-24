<?php

declare(strict_types=1);

use Psl\Async;
use Psl\DateTime\Duration;
use Psl\File;
use Psl\IO;
use Psl\Regex;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

$path = (string) \parse_url($_SERVER['REQUEST_URI'], \PHP_URL_PATH);
$match = Regex\first_match($path, '#^/([a-z0-9_]+)/v1/messages$#');

if (null === $match) {
    \http_response_code(404);

    return;
}

$request = (string) \file_get_contents('php://input');
File\write(\sys_get_temp_dir() . '/anthropic-request-' . $_SERVER['SERVER_PORT'] . '.json', $request, File\WriteMode::Truncate);
File\write(\sys_get_temp_dir() . '/anthropic-requests-' . $_SERVER['SERVER_PORT'] . '.jsonl', $request . "\n", File\WriteMode::Append);

/** @var array{byModel?: array<string, string>, anthropic: mixed} $fixture */
$fixture = \json_decode((string) \file_get_contents(__DIR__ . '/' . $match[1] . '.json'), true, flags: \JSON_THROW_ON_ERROR);

if (isset($fixture['byModel'])) {
    /** @var array{model: string} $sent */
    $sent = \json_decode($request, true, flags: \JSON_THROW_ON_ERROR);
    $fixture = \json_decode((string) \file_get_contents(__DIR__ . '/' . $fixture['byModel'][$sent['model']] . '.json'), true, flags: \JSON_THROW_ON_ERROR);
}

/** @var array{status: int, sleep?: non-negative-int, headers?: array<string, string>, body?: mixed, stream?: list<array{type: string, ...}>} $answer */
$answer = $fixture['anthropic'];
Async\sleep(Duration::seconds($answer['sleep'] ?? 0));

\http_response_code($answer['status']);

if (isset($answer['stream'])) {
    \header('content-type: text/event-stream');

    foreach ($answer['stream'] as $event) {
        IO\write('event: ' . $event['type'] . "\ndata: " . \json_encode($event, \JSON_THROW_ON_ERROR) . "\n\n");
    }

    return;
}

\header('content-type: application/json');

foreach ($answer['headers'] ?? [] as $name => $value) {
    \header($name . ': ' . $value);
}

IO\write(\json_encode($answer['body'] ?? null, \JSON_THROW_ON_ERROR));
