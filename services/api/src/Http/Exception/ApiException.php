<?php

declare(strict_types=1);

namespace App\Http\Exception;

use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Math;
use Psr\Log\LogLevel;
use RuntimeException;
use Symfony\Component\HttpKernel\Attribute\WithLogLevel;
use Symfony\Contracts\Translation\TranslatableInterface;
use Throwable;

/** An answer we chose, not an accident: JsonExceptionListener writes the `error` line a 5xx deserves, so the framework's own line stays out of the alerts (sc-80876). */
#[WithLogLevel(LogLevel::INFO)]
class ApiException extends RuntimeException
{
    /**
     * @param list<array{propertyPath: string, message: string, code: string, parameters?: array<string, int|string>}> $violations each message a key, its slots in parameters
     * @param array<string, string>                                                                                    $headers    Retry-After on a 429, and little else
     * @param array<string, mixed>                                                                                     $members    extra problem members, such as the permission, or a 412's item as it now stands
     * @param array<string, int|string|TranslatableInterface>                                                          $parameters the slots in the message's key, a translatable one worded in the reader's locale
     */
    public function __construct(
        public readonly ErrorCode $errorCode,
        string $message = '',
        public readonly array $violations = [],
        ?Throwable $previous = null,
        public readonly array $headers = [],
        public readonly array $members = [],
        public readonly array $parameters = [],
    ) {
        parent::__construct($message, $errorCode->status(), $previous);
    }

    public static function notFound(string $message = ''): self
    {
        return new self(ErrorCode::NotFound, $message);
    }

    public static function forbidden(string $message = ''): self
    {
        return new self(ErrorCode::Forbidden, $message);
    }

    public static function conflict(string $message = ''): self
    {
        return new self(ErrorCode::Conflict, $message);
    }

    /** @param array<string, string> $members */
    public static function permissionRequired(Permission $permission, array $members = []): self
    {
        return new self(ErrorCode::PermissionRequired, 'access.permission_required', [], null, [], ['permission' => $permission->value, ...$members], ['{permission}' => $permission->value]);
    }

    public static function planRequired(PlanFeature $feature, ?Plan $availableOn = null): self
    {
        if (null === $availableOn) {
            return new self(ErrorCode::PlanRequired, members: ['feature' => $feature->value]);
        }

        return new self(
            ErrorCode::PlanRequired,
            'access.plan_required',
            members: ['feature' => $feature->value, 'availableOn' => $availableOn->value],
            parameters: ['{plan}' => $availableOn->name()],
        );
    }

    public static function twoFactorRequired(Permission $permission): self
    {
        return new self(ErrorCode::OrganisationTwoFactorRequired, 'access.two_factor_required', [], null, [], ['permission' => $permission->value]);
    }

    /** @param list<array{propertyPath: string, message: string, code: string, parameters?: array<string, int|string>}> $violations */
    public static function validation(array $violations, string $message = ''): self
    {
        return new self(ErrorCode::ValidationFailed, $message, $violations);
    }

    /** A 429 that names the minute the window ends, in UTC and saying so: its key has {time}, and {hour} for the article es and pt agree with it. */
    public static function tooManyAttempts(string $refusal, DateTimeImmutable $windowEnd, ?DateTimeImmutable $now = null): self
    {
        $minute = self::statedMinute($windowEnd)->setTimezone(new DateTimeZone('UTC'));

        return new self(
            ErrorCode::TooManyAttempts,
            $refusal,
            [],
            null,
            ['Retry-After' => (string) self::secondsUntil($windowEnd, $now)],
            [],
            ['{time}' => $minute->format('H:i') . ' UTC', '{hour}' => (int) $minute->format('G')],
        );
    }

    /**
     * The same 429, its minute written for the reader ("Sunday, Oct 18 at 17:09 GMT+1"), carried as `retryAt` and
     * given to the key's {when} slot.
     *
     * @param callable(DateTimeImmutable): string $written
     */
    public static function tooManyAttemptsUntil(string $refusal, DateTimeImmutable $windowEnd, callable $written): self
    {
        $when = $written(self::statedMinute($windowEnd));

        return self::until($refusal, $windowEnd, $when, ['retryAt' => $when]);
    }

    /**
     * The same 429 with its day and minute in the key's {when} slot only, for a limit no screen quotes (sc-12379).
     *
     * @param callable(DateTimeImmutable): string $written
     */
    public static function tooManyAttemptsOn(string $refusal, DateTimeImmutable $windowEnd, callable $written): self
    {
        return self::until($refusal, $windowEnd, $written(self::statedMinute($windowEnd)), []);
    }

    /** @param array<string, string> $members */
    private static function until(string $refusal, DateTimeImmutable $windowEnd, string $when, array $members): self
    {
        return new self(
            ErrorCode::TooManyAttempts,
            $refusal,
            [],
            null,
            ['Retry-After' => (string) self::secondsUntil($windowEnd)],
            $members,
            ['{when}' => $when],
        );
    }

    /** Rounded up, as the clients round it: told 22:46, whoever tries at 22:46:01 gets in. A screen naming the same window's end writes this minute too. */
    public static function statedMinute(DateTimeImmutable $windowEnd): DateTimeImmutable
    {
        $lifts = $windowEnd->getTimestamp() + 1;

        return $windowEnd->setTimestamp(Math\div($lifts + 59, 60) * 60);
    }

    /** One past the window's end: a fixed window still counts its hits at the end second itself. */
    private static function secondsUntil(DateTimeImmutable $moment, ?DateTimeImmutable $now = null): int
    {
        return Math\maxva(1, $moment->getTimestamp() - ($now ?? new DateTimeImmutable())->getTimestamp() + 1);
    }
}
