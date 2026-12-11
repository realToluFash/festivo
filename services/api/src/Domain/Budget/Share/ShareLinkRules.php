<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Domain\Budget\Model\ShareLinkDetails;
use App\Domain\Budget\Reminder\PaymentReminders;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Enum\CostCategory;
use App\Enum\ErrorCode;
use App\Enum\ShareScope;
use App\Http\Exception\ApiException;
use App\Repository\PayerRepository;
use DateTimeImmutable;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * @phpstan-type SentShareLink array{scope?: ?string, category?: ?string, payerId?: ?string, endsOn?: ?string, passphrase?: ?string}
 * @phpstan-type Violation array{propertyPath: string, message: string, code: string}
 */
final readonly class ShareLinkRules
{
    public const int PASSPHRASE_FEWEST = 8;

    public const int PASSPHRASE_MOST = 64;

    public function __construct(
        private TranslatorInterface $translator,
        private PayerRepository $payerRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return Type\TypeInterface<SentShareLink> */
    public static function sent(): Type\TypeInterface
    {
        return Type\shape([
            'scope' => Type\optional(Type\nullable(Type\string())),
            'category' => Type\optional(Type\nullable(Type\string())),
            'payerId' => Type\optional(Type\nullable(Type\string())),
            'endsOn' => Type\optional(Type\nullable(Type\string())),
            'passphrase' => Type\optional(Type\nullable(Type\string())),
        ]);
    }

    /** @param SentShareLink $sent */
    public function details(Event $event, array $sent): ShareLinkDetails
    {
        $violations = [];
        $scope = ShareScope::tryFrom($sent['scope'] ?? '');
        $category = null;
        $payer = null;

        if (null === $scope) {
            $violations[] = $this->violation('scope', 'validation.share_scope_required');
        }

        if (ShareScope::Category === $scope) {
            $category = CostCategory::tryFrom($sent['category'] ?? '');

            if (null === $category) {
                $violations[] = $this->violation('category', 'validation.share_category_required');
            }
        }

        if (ShareScope::Payer === $scope) {
            $payerId = $sent['payerId'] ?? '';
            $payer = '' === $payerId ? null : $this->payerRepository->findAnyInEvent($event, $payerId);

            if ('' === $payerId) {
                $violations[] = $this->violation('payerId', 'validation.share_payer_required');
            } elseif (null === $payer || $payer->isRemoved()) {
                $payer = null;
                $violations[] = $this->violation('payerId', 'validation.share_payer_gone');
            }
        }

        $endsOn = null;
        $typedEnd = Str\trim($sent['endsOn'] ?? '');

        if ('' !== $typedEnd) {
            $endsOn = self::day($typedEnd);

            if (null === $endsOn || $endsOn->format('Y-m-d') <= PaymentReminders::today($event, $this->clock->now())) {
                $endsOn = null;
                $violations[] = $this->violation('endsOn', 'validation.share_ends_on_after_today');
            }
        }

        $passphrase = $sent['passphrase'] ?? '';
        $length = Str\length($passphrase);

        if ($length > 0 && $length < self::PASSPHRASE_FEWEST) {
            $violations[] = $this->violation('passphrase', 'validation.share_passphrase_too_short', ['{min}' => (string) self::PASSPHRASE_FEWEST]);
        } elseif ($length > self::PASSPHRASE_MOST) {
            $violations[] = $this->violation('passphrase', 'validation.share_passphrase_too_long', ['{max}' => (string) self::PASSPHRASE_MOST]);
        }

        if ([] !== $violations || null === $scope) {
            throw ApiException::validation($violations);
        }

        return new ShareLinkDetails($scope, $category, $payer, $endsOn, '' === $passphrase ? null : $passphrase);
    }

    /** Through the end of its last date in the event's time zone, never once revoked, and a payer's share only while its payer is on the event (decided 6 Nov). */
    public static function opens(BudgetShareLink $link, string $today): bool
    {
        if (null !== $link->getRevokedAt()) {
            return false;
        }

        $endsOn = $link->getEndsOn();

        if (null !== $endsOn && $endsOn->format('Y-m-d') < $today) {
            return false;
        }

        if (ShareScope::Payer !== $link->getScope()) {
            return true;
        }

        $payer = $link->getPayer();

        return null !== $payer && !$payer->isRemoved();
    }

    public function opensNow(BudgetShareLink $link): bool
    {
        return self::opens($link, PaymentReminders::today($link->getEvent(), $this->clock->now()));
    }

    private static function day(string $typed): ?DateTimeImmutable
    {
        if (!Regex\matches($typed, '/^\d{4}-\d{2}-\d{2}$/')) {
            return null;
        }

        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $typed);

        return false !== $day && $day->format('Y-m-d') === $typed ? $day : null;
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return Violation
     */
    private function violation(string $path, string $key, array $parameters = []): array
    {
        return ['propertyPath' => $path, 'message' => $this->translator->trans($key, $parameters), 'code' => ErrorCode::ValidationFailed->value];
    }
}
