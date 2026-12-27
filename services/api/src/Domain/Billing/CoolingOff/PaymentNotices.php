<?php

declare(strict_types=1);

namespace App\Domain\Billing\CoolingOff;

use App\Domain\Billing\Cancellation\NoticeOutcome;
use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Enum\NoticeEvidenceKind as Kind;
use Psl\Iter;
use Psl\Vec;

/** @phpstan-import-type Notice from CoolingOffDeadline */
final readonly class PaymentNotices
{
    /** @param list<NoticeEvidence> $standing the entries no later one corrects, newest first */
    public function __construct(private array $standing)
    {
    }

    public function isLaterReported(): bool
    {
        return Iter\any($this->standing, static fn (NoticeEvidence $entry): bool => Kind::LaterReported === $entry->getKind());
    }

    /** @return ?array{kind: Kind, on: ?string, source: non-empty-string} */
    public function outcomeOn(Invoice $payment): ?array
    {
        return NoticeOutcome::of(Vec\map(
            Vec\filter($this->standing, static fn (NoticeEvidence $entry): bool => $entry->getInvoice() === $payment),
            static fn (NoticeEvidence $entry): array => ['kind' => $entry->getKind(), 'on' => $entry->getOnDay()?->format('Y-m-d'), 'source' => self::source($entry)],
        ));
    }

    /** @return Notice */
    public function noticeOn(Invoice $payment): array
    {
        $outcome = $this->outcomeOn($payment);

        if (null === $outcome) {
            return [];
        }

        return match ($outcome['kind']) {
            Kind::Late => ['late' => ['receivedOn' => $outcome['on'], 'source' => $outcome['source']]],
            Kind::OnTime => ['timely' => $outcome['source']],
            default => ['failed' => true],
        };
    }

    /** @return list<array{at: string, source: non-empty-string}> */
    public function givenOnAnyPayment(): array
    {
        $given = [];

        foreach ($this->standing as $entry) {
            $day = $entry->getOnDay();

            if (Kind::LaterGiven === $entry->getKind() && null !== $day) {
                $given[] = ['at' => $day->format('Y-m-d'), 'source' => self::source($entry)];
            }
        }

        return $given;
    }

    /** @return non-empty-string */
    private static function source(NoticeEvidence $entry): string
    {
        return 'notice_evidence:' . $entry->getId()->toRfc4122();
    }
}
