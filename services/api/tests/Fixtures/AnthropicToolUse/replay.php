<?php

declare(strict_types=1);

use Psl\File;
use Psl\IO;
use Psl\Regex;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

$path = (string) \parse_url($_SERVER['REQUEST_URI'], \PHP_URL_PATH);
$match = Regex\first_match($path, '#^/([a-z_]+)/v1/messages$#');

if (null === $match) {
    \http_response_code(404);

    return;
}

File\write(\sys_get_temp_dir() . '/anthropic-request-' . $_SERVER['SERVER_PORT'] . '.json', (string) \file_get_contents('php://input'));

\http_response_code(200);
\header('content-type: application/json');
IO\write((string) \file_get_contents(__DIR__ . '/' . $match[1] . '.json'));
