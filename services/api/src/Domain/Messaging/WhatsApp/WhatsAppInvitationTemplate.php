<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Enum\WhatsAppCategory;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Throwable;

/** Soirely's WhatsApp invitation (sc-45251): its two templates at Meta, with a reply-by date and without, and the category Meta approved each in per language, read from Meta and never fixed in the build. */
final class WhatsAppInvitationTemplate
{
    private const int APPROVAL_TTL_SECONDS = 30;

    /** @var array<string, array{expires: int, categories: array<string, WhatsAppCategory>}> */
    private array $handoverApprovals = [];

    public function __construct(
        private readonly WhatsAppApprovalsInterface $approvals,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
        #[Autowire(env: 'WHATSAPP_INVITATION_TEMPLATE')]
        private readonly string $name,
        #[Autowire(env: 'WHATSAPP_INVITATION_NO_DATE_TEMPLATE')]
        private readonly string $noDateName,
    ) {
    }

    public static function excludesUsNumber(?WhatsAppCategory $category, ?string $number): bool
    {
        return WhatsAppCategory::Marketing === $category && 'US' === SmsMeteredUse::countryOf($number);
    }

    public function name(bool $noDate): string
    {
        return $noDate ? $this->noDateName : $this->name;
    }

    /** @return array<string, WhatsAppCategory> */
    public function categories(bool $noDate): array
    {
        $name = $this->name($noDate);

        try {
            return $this->approvals->approvedCategories($name);
        } catch (Throwable $exception) {
            $this->logger->warning('Could not read the approved WhatsApp invitation categories.', [
                'template' => $name,
                'exception_class' => $exception::class,
            ]);

            return [];
        }
    }

    public function categoryAtHandOver(bool $noDate, string $locale): ?WhatsAppCategory
    {
        $name = $this->name($noDate);
        $cached = $this->handoverApprovals[$name] ?? null;

        if (null === $cached || $this->clock->now()->getTimestamp() >= $cached['expires']) {
            $cached = [
                'categories' => $this->categories($noDate),
                'expires' => $this->clock->now()->getTimestamp() + self::APPROVAL_TTL_SECONDS,
            ];
            $this->handoverApprovals[$name] = $cached;
        }

        return $cached['categories'][$locale] ?? null;
    }
}
