<?php

declare(strict_types=1);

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

File\write(\sys_get_temp_dir() . '/anthropic-request-' . $_SERVER['SERVER_PORT'] . '.json', (string) \file_get_contents('php://input'), File\WriteMode::Truncate);

/** @var array{status: int, headers?: array<string, string>, body: mixed} $answer */
$answer = \json_decode((string) \file_get_contents(__DIR__ . '/' . $match[1] . '.json'), true, flags: \JSON_THROW_ON_ERROR)['anthropic'];

\http_response_code($answer['status']);
\header('content-type: application/json');

foreach ($answer['headers'] ?? [] as $name => $value) {
    \header($name . ': ' . $value);
}

IO\write(\json_encode($answer['body'], \JSON_THROW_ON_ERROR));
