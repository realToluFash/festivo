<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use App\Domain\Messaging\MessagesStop;
use App\Domain\Messaging\NotificationWorker;
use App\Enum\NotificationAudienceKind;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Throwable;

/** Everything the delivery of a member's or an account email may keep of why it failed: a provider's own text can name an address (UK GDPR Art. 5(1)(c), sc-217316, sc-220698). */
final readonly class EmailFailureReason
{
    /** Any failure with no code, or with one that is not listed here. */
    public const string UNSPECIFIED = 'delivery failed';

    /** The HTTP statuses SES's API refuses a send with. */
    private const array SES_CODES = [400, 403, 404, 413, 429, 500, 503];

    /** Postmark's API error codes, which deliveries from before SES still hold (sc-218916). */
    private const array FORMER_CODES = [10, 100, 300, 400, 401, 402, 403, 405, 406, 409, 410, 411, 412, 413, 429, 1235];

    /** SMTP reply codes (RFC 5321, RFC 4954). */
    private const array SMTP_CODES = [421, 450, 451, 452, 454, 500, 501, 502, 503, 504, 530, 534, 535, 538, 550, 551, 552, 553, 554, 555];

    /** The worker's own words for one it did not hand over. */
    private const array WORKER_REASONS = [
        NotificationWorker::SUPPRESSED,
        MessagesStop::OUTCOME,
        'No email address.',
        'code expired',
        'no longer due',
        'no longer in the audience',
        'nothing sends email yet',
        'the event no longer takes it',
        'too late',
        'unregistered type',
    ];

    /** @return non-empty-list<string> whose email it covers */
    public static function recipientKinds(): array
    {
        return [NotificationAudienceKind::Member->value, NotificationAudienceKind::Person->value];
    }

    public static function of(Throwable $failure): string
    {
        $code = $failure->getCode();

        return \is_int($code) && Iter\contains([...self::SES_CODES, ...self::SMTP_CODES], $code) ? self::forCode($code) : self::UNSPECIFIED;
    }

    /** @return non-empty-list<string> */
    public static function all(): array
    {
        return [self::UNSPECIFIED, ...self::WORKER_REASONS, ...Vec\map(self::codes(), self::forCode(...))];
    }

    /** @return list<int> */
    private static function codes(): array
    {
        return Vec\values(Dict\unique([...self::SES_CODES, ...self::SMTP_CODES, ...self::FORMER_CODES]));
    }

    private static function forCode(int $code): string
    {
        return Str\format('provider %d', $code);
    }
}
