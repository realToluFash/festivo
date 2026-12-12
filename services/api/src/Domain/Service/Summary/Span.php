<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use DateTimeImmutable;

/**
 * What something was from one moment until another, the last one open to the end of service (sc-4029).
 *
 * @template-covariant T
 */
final readonly class Span
{
    /** @param T $was */
    public function __construct(
        public ?DateTimeImmutable $from,
        public ?DateTimeImmutable $until,
        public mixed $was,
    ) {
    }

    public function holdsAt(DateTimeImmutable $at): bool
    {
        return (null === $this->from || $this->from <= $at) && (null === $this->until || $at < $this->until);
    }
}
