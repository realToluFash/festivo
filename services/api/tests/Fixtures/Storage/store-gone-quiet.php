<?php

declare(strict_types=1);

use Psl\IO;
use Psl\Regex;
use Psl\Str;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

/** Sends part of a file and goes quiet with the connection open, then gives the rest to whoever asks again. */
$store = \stream_socket_server('tcp://127.0.0.1:0') ?: exit(1);
IO\write_line((string) \stream_socket_get_name($store, false));

$asked = static function ($connection): string {
    $request = '';

    while (!Str\contains($request, "\r\n\r\n")) {
        $request .= \fgets($connection) ?: exit(1);
    }

    return $request;
};

$quiet = \stream_socket_accept($store, 300) ?: exit(1);
$asked($quiet);
\fwrite($quiet, "HTTP/1.1 200 OK\r\nETag: \"v1\"\r\nContent-Length: 10\r\n\r\nfirst ");

$again = \stream_socket_accept($store, 300) ?: exit(1);
$resumed = Regex\matches($asked($again), '/^range: bytes=6-\r$/im');
\fwrite($again, $resumed
    ? "HTTP/1.1 206 Partial Content\r\nETag: \"v1\"\r\nContent-Range: bytes 6-9/10\r\nContent-Length: 4\r\nConnection: close\r\n\r\nlast"
    : "HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
\fclose($again);
