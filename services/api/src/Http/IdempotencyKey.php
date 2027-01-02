<?php

declare(strict_types=1);

namespace App\Http;

use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Psl\Str;
use Symfony\Component\HttpFoundation\Request;

/** A write's Idempotency-Key (draft-ietf-httpapi-idempotency-key-header) and the request it came with, hashed, so a key sent again with other values can be told apart. */
final readonly class IdempotencyKey
{
    private function __construct(
        public string $key,
        public string $fingerprint,
    ) {
    }

    /** @param string $refusal the message an absent, blank or over-long key is refused with */
    public static function sent(Request $request, int $maximum, string $refusal): self
    {
        $key = self::keyWithin($request->headers->get('Idempotency-Key') ?? '', $maximum, $refusal);

        return new self($key, \hash('sha256', $request->getMethod() . ' ' . $request->getPathInfo() . "\n" . $request->getContent()));
    }

    /** @param string $refusal the message a blank or over-long key is refused with */
    public static function keyWithin(string $key, int $maximum, string $refusal): string
    {
        $key = Str\trim($key);

        if ('' === $key || Str\length($key) > $maximum) {
            throw new ApiException(ErrorCode::IdempotencyKeyRequired, $refusal);
        }

        return $key;
    }
}
