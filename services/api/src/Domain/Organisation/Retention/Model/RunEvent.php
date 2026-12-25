<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Retention\Model;

use DateTimeImmutable;

/** An event a run takes, as its notice and Settings name it: when it was ended, or its scheduled end if nobody ended it, and which of its data goes (sc-206777). `service` is who did what during its service, and `serviceReport` whether How service went shows it, as it does once anybody started service (sc-207713). */
final readonly class RunEvent
{
    public function __construct(
        public string $id,
        public string $name,
        public DateTimeImmutable $endedAt,
        public bool $guests,
        public bool $staffing,
        public bool $service,
        public bool $serviceReport,
    ) {
    }

    /** Both are staff data to whoever reads the notice or Settings. */
    public function isStaff(): bool
    {
        return $this->staffing || $this->service;
    }
}
