<?php

declare(strict_types=1);

use Psl\Async;
use Psl\DateTime\Duration;
use Psl\IO;
use Psl\Regex;
use Psl\Str;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

// A stand-in for the range API, picked by the path's first segment: `/<behaviour>/range/<prefix>`.
$behaviour = Regex\first_match((string) \parse_url($_SERVER['REQUEST_URI'], \PHP_URL_PATH), '#^/([a-z0-9]+)/range/#')[1] ?? '';
$status = Regex\first_match($behaviour, '#^status(\d{3})$#');

if ('trickle' === $behaviour) {
    \header('Content-Type: text/plain');
    while (\ob_get_level() > 0) {
        \ob_end_flush();
    }

    for ($i = 0; $i < 40; ++$i) {
        IO\write(Str\repeat('0', 35) . ":0\r\n");
        \flush();
        Async\sleep(Duration::milliseconds(250));
    }
} elseif (null !== $status) {
    \http_response_code((int) $status[1]);
} else {
    \header('Content-Type: text/plain');
    IO\write("0123456789ABCDEF0123456789ABCDEF012:0\r\n" . Str\slice(Str\uppercase(\sha1('passwordpassword')), 5) . ":3\r\n");
}
