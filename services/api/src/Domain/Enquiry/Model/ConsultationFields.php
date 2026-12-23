<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Model;

use App\Enum\ConsultationHow;
use DateTimeImmutable;

/** A consultation's fields once ConsultationRules has passed them: the start resolved in its zone, and only the place or link its How keeps. */
final readonly class ConsultationFields
{
    public function __construct(
        public DateTimeImmutable $startsAt,
        public string $timeZone,
        public int $minutes,
        public ConsultationHow $how,
        public ?string $where,
        public ?string $link,
    ) {
    }
}
