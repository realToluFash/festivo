<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Enum\WhatsAppCategory;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

final class WhatsAppApprovals
{
    private const int APPROVAL_TTL_SECONDS = 30;

    /** @var array<string, array{expires: int, categories: array<string, WhatsAppCategory>}> */
    private array $handoverApprovals = [];

    public function __construct(
        private readonly WhatsAppApprovalsInterface $approvals,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** @return array<string, WhatsAppCategory> */
    public function categories(string $template): array
    {
        return $this->readCategories($template) ?? [];
    }

    public function categoryAtHandOver(string $template, string $locale): ?WhatsAppCategory
    {
        return $this->categoriesAtHandOver($template)[$locale] ?? null;
    }

    /** @return array<string, WhatsAppCategory>|null */
    public function categoriesAtHandOver(string $template): ?array
    {
        $cached = $this->handoverApprovals[$template] ?? null;

        if (null === $cached || $this->clock->now()->getTimestamp() >= $cached['expires']) {
            $categories = $this->readCategories($template);

            if (null === $categories) {
                return null;
            }

            $cached = [
                'categories' => $categories,
                'expires' => $this->clock->now()->getTimestamp() + self::APPROVAL_TTL_SECONDS,
            ];
            $this->handoverApprovals[$template] = $cached;
        }

        return $cached['categories'];
    }

    /** @return array<string, WhatsAppCategory>|null */
    private function readCategories(string $template): ?array
    {
        try {
            return $this->approvals->approvedCategories($template);
        } catch (Throwable $exception) {
            $this->logger->warning('Could not read the approved WhatsApp template categories.', [
                'template' => $template,
                'exception_class' => $exception::class,
            ]);

            return null;
        }
    }
}
