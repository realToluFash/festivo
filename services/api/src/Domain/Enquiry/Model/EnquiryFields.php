<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Model;

use App\Domain\User\Phone\ParsedPhone;
use App\Enum\EnquiryReach;
use App\Enum\EnquirySource;
use App\Enum\EventType;
use DateTimeImmutable;

/** An enquiry's fields once EnquiryRules has passed them, each blank one null. */
final readonly class EnquiryFields
{
    public function __construct(
        public string $clientName,
        public ?ParsedPhone $phone,
        public ?string $email,
        public ?EnquiryReach $bestWay,
        public ?EventType $eventType,
        public ?DateTimeImmutable $date,
        public ?int $guests,
        public ?string $where,
        public ?int $budgetMinor,
        public ?string $budgetCurrency,
        public ?EnquirySource $foundVia,
    ) {
    }
}
