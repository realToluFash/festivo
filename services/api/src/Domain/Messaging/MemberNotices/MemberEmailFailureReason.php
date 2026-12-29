<?php

declare(strict_types=1);

namespace App\Domain\Messaging\MemberNotices;

use App\Domain\Messaging\NotificationWorker;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Mailer\Exception\HttpTransportException;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Throwable;

/** Everything a member email's delivery may keep of why it failed: a provider's own text can name an address (UK GDPR Art. 5(1)(c), sc-217316). */
final readonly class MemberEmailFailureReason
{
    /** Any failure with no code, or with one that is not listed here. */
    public const string UNSPECIFIED = 'delivery failed';

    /** Postmark's API error codes for a send. */
    private const array POSTMARK_CODES = [10, 100, 300, 400, 401, 402, 403, 405, 406, 409, 410, 411, 412, 413, 429, 1235];

    /** SMTP reply codes (RFC 5321, RFC 4954). */
    private const array SMTP_CODES = [421, 450, 451, 452, 454, 500, 501, 502, 503, 504, 530, 534, 535, 538, 550, 551, 552, 553, 554, 555];

    /** The worker's own words for a member email it did not hand over. */
    private const array WORKER_REASONS = [
        NotificationWorker::SUPPRESSED,
        'No email address.',
        'code expired',
        'no longer due',
        'no longer in the audience',
        'nothing sends email yet',
        'the event no longer takes it',
        'too late',
        'unregistered type',
    ];

    public static function of(Throwable $failure): string
    {
        $code = self::code($failure);

        return Iter\contains(self::codes(), $code) ? self::forCode($code) : self::UNSPECIFIED;
    }

    /** @return non-empty-list<string> */
    public static function all(): array
    {
        return [self::UNSPECIFIED, ...self::WORKER_REASONS, ...Vec\map(self::codes(), self::forCode(...))];
    }

    /** @return non-empty-list<int> */
    private static function codes(): array
    {
        return [...self::POSTMARK_CODES, ...self::SMTP_CODES];
    }

    private static function forCode(int $code): string
    {
        return Str\format('provider %d', $code);
    }

    /** Postmark's API transport leaves its error code in the response and the exception's own code at 0. */
    private static function code(Throwable $failure): int
    {
        if (!$failure instanceof HttpTransportException) {
            return Type\int()->matches($failure->getCode()) ? $failure->getCode() : 0;
        }

        try {
            $code = $failure->getResponse()->toArray(false)['ErrorCode'] ?? null;
        } catch (ExceptionInterface) {
            return 0;
        }

        return Type\int()->matches($code) ? $code : 0;
    }
}
