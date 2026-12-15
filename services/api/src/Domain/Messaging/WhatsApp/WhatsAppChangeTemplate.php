<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Enum\WhatsAppCategory;
use Psl\Dict;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Throwable;

final class WhatsAppChangeTemplate
{
    public const int MAXIMUM_PARAMETER_LENGTH = 1024;

    private const int APPROVAL_TTL_SECONDS = 30;

    /** @var array<string, WhatsAppCategory> */
    private array $categories = [];

    private int $expires = 0;

    public function __construct(
        private readonly WhatsAppApprovalsInterface $approvals,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
        #[Autowire(env: 'WHATSAPP_CHANGE_TEMPLATE')]
        public readonly string $name,
    ) {}

    /** @return array<string, WhatsAppCategory> */
    public function utilityCategories(): array
    {
        try {
            $approved = $this->approvals->approvedCategories($this->name);
        } catch (Throwable $exception) {
            $this->logger->warning('Could not read the approved WhatsApp change notice categories.', [
                'template' => $this->name,
                'exception_class' => $exception::class,
            ]);

            return [];
        }

        return Dict\filter(
            $approved,
            static fn(WhatsAppCategory $category): bool => WhatsAppCategory::Utility === $category,
        );
    }

    public function approvedAtHandOver(string $locale): bool
    {
        $now = $this->clock->now()->getTimestamp();

        if ($now >= $this->expires) {
            $this->categories = $this->utilityCategories();
            $this->expires = $now + self::APPROVAL_TTL_SECONDS;
        }

        return isset($this->categories[$locale]);
    }
}
