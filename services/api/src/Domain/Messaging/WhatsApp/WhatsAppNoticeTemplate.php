<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Enum\WhatsAppCategory;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Throwable;

/** Soirely's approved WhatsApp notice that the hosts have written (sc-110578): its name at Meta, and the category Meta approved it in, which prices it before the send. */
final class WhatsAppNoticeTemplate
{
    public readonly WhatsAppCategory $category;

    /** @var array<string, WhatsAppCategory> */
    private array $approvals = [];
    private int $expiresAt = 0;

    public function __construct(
        #[Autowire(env: 'WHATSAPP_NOTICE_TEMPLATE')]
        public readonly string $name,
        #[Autowire(env: 'WHATSAPP_NOTICE_CATEGORY')]
        string $category,
        private readonly WhatsAppApprovalsInterface $provider,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
    ) {
        $this->category = WhatsAppCategory::from($category);
    }

    public function available(string $locale): bool
    {
        $now = $this->clock->now()->getTimestamp();
        if ($now >= $this->expiresAt) {
            try {
                $this->approvals = $this->provider->approvedCategories($this->name);
                $this->expiresAt = $now + 30;
            } catch (Throwable $exception) {
                $this->logger->warning('Could not read the approved WhatsApp notice languages.', ['exception_class' => $exception::class]);
                $this->approvals = [];
            }
        }

        return isset($this->approvals[$locale]);
    }
}
